import { blue, BlueResMan } from "../../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import test from "node:test";

import { Tr2GrannyStateRes, TriGrannyRes } from "../../../npm/dist/trinity/resources/index.js";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import "../../support/ioHandlers.js";

/** Runs each level's _Destructor, most derived first, as C++ destruction does (RootRefLock::FinalDelete). Nothing else. */
function RunDestructors(object)
{
  for (const destructor of ClassInfo.exposeToBlue(object.constructor).compiled.teardown.destructors) destructor.call(object);
}

// The reader and the resource were never tested together, which is how a guard
// demanding fields no reader emits survived. This asserts the join directly.


/** The minimum reflected Granny root `isGsfRaw` accepts as a GState. */
function gsfRaw()
{
  return {
    version: 6,
    secCount: 8,
    fileInfo: {
      StateMachine: { Name: "locomotion", Nodes: [] },
      AnimationSlots: [ { Name: "base" } ],
      AnimationSets: [ { SourceFileReference: "../anim/idle.gr2" } ],
      NumUniqueTokenized: 3,
      ModelNameHint: "male_generic",
      ModelIndexHint: 0
    }
  };
}


test("what readGsf produces is what the native GState load accepts", async t =>
{
  const projected = CjsGr2Format.readGsf(gsfRaw());
  const manager = managerFor(t, gsfRaw());
  manager.RegisterExtension("gsf", Tr2GrannyStateRes);
  const resource = await manager.FetchResource("res:/state.gsf");
  assert.deepEqual(resource.GetStateMachine(), projected.stateMachine);
  assert.deepEqual(resource.GetAnimationSets(), projected.animationSets);
  assert.equal(manager.GetResourcePayload(resource), null);
});


test("a GSF carries animation references, not geometry or a skeleton", () =>
{
  // The skeleton lives in the referenced .gr2, which is why the old guard's
  // `skeleton` field could never have been present.
  const projected = CjsGr2Format.readGsf(gsfRaw());

  assert.equal("models" in projected, false);
  assert.equal("meshes" in projected, false);
  assert.equal("skeleton" in projected, false);
  assert.equal("additiveAnimations" in projected, false);
  assert.deepEqual(
    projected.animationSets[0].sourceFileReferences,
    [ "../anim/idle.gr2" ],
    "animation sets name external .gr2 clips by relative path"
  );
});

test("loaded GState destruction releases its file and map without destroying shared animation resources", async t =>
{
  const manager = managerFor(t, gsfRaw());
  manager.RegisterExtension("gsf", Tr2GrannyStateRes);
  const owner = await manager.FetchResource("res:/owner.gsf");
  const peer = await manager.FetchResource("res:/peer.gsf");
  const animation = new TriGrannyRes();
  const destroy = t.mock.method(animation, "Destruct", () => assert.fail("shared animation must not be destroyed"));
  const path = Tr2GrannyStateRes.ResolveAnimPath(owner.GetGStateAnimFileRefPaths()[0], owner.GetPath());
  owner.SetAnimationResource(path, animation);
  peer.SetAnimationResource(path, animation);
  const retained = owner.GetStateMachine();
  assert.ok(retained);
  assert.equal(owner.IsFullyLoaded(), true);
  for (let repeat = 0; repeat < 2; repeat++)
  {
    RunDestructors(owner);
    assert.equal(owner.GetStateMachine(), null);
    assert.equal(owner.GetAnimationResource(path), null);
    assert.equal(owner.IsFullyLoaded(), false);
    assert.equal(peer.GetStateMachine(), retained);
    assert.equal(peer.GetAnimationResource(path), animation);
    assert.equal(destroy.mock.callCount(), 0);
  }
  RunDestructors(peer);
});


test("geometry is not mistaken for a GState during native loading", async t =>
{
  const manager = managerFor(t, { version: 6, secCount: 8, fileInfo: { Models: [], Meshes: [] } });
  manager.RegisterExtension("gsf", Tr2GrannyStateRes);
  await assert.rejects(manager.FetchResource("res:/wrong.gsf"), /expected Granny State root schema/);
});


test("authored references resolve against the GSF's own directory", () =>
{
  // References are authored relative to the .gsf, so a consumer asking for
  // them verbatim asks for a path that does not exist. Ported from Carbon
  // GetFullAnimPath (Tr2GrannyStateRes.cpp:80-103).
  const owner = "res:/graphics/character/male/gstate/locomotion.gsf";
  const resolve = (reference) => Tr2GrannyStateRes.ResolveAnimPath(reference, owner);

  assert.equal(resolve("../anim/idle.gr2"), "res:/graphics/character/male/anim/idle.gr2");
  assert.equal(resolve("../../shared/walk.gr2"), "res:/graphics/character/shared/walk.gr2");
  assert.equal(resolve("./local.gr2"), "res:/graphics/character/male/gstate/local.gr2");
  assert.equal(resolve("sibling.gr2"), "res:/graphics/character/male/gstate/sibling.gr2");

  // Backslashes are authoring-tool output, not a different meaning.
  assert.equal(resolve("..\\anim\\back.gr2"), "res:/graphics/character/male/anim/back.gr2");

  // Carbon tests only the dots, then erases three characters for ".." and two for ".", so a name that begins with
  // dots loses its first characters (cpp:83-93; Carbon known defect CE-442).
  assert.equal(resolve("..oddname.gr2"), "res:/graphics/character/male/ddname.gr2");
  assert.equal(resolve(".hidden.gr2"), "res:/graphics/character/male/gstate/idden.gr2");
});


test("a GState is fully loaded only once every referenced animation has arrived", () =>
{
  const resource = new Tr2GrannyStateRes();
  resource.path = "res:/char/gstate/loco.gsf";
  assert.equal(resource.IsFullyLoaded(), false);
  // Query fixture: the native load owns this decoded state file.
  resource._gStateFile = {stateMachine: {states: []}, animationSets: [
    {index: 0, sourceFileReferences: ["../anim/idle.gr2", "../anim/walk.gr2"]},
    {index: 1, sourceFileReferences: ["../anim/idle.gr2"]}
  ]};
  // Carbon returns the authored references with duplicates (Tr2GrannyStateRes.cpp:236-254) and resolves them
  // when it loads them (cpp:258-267).
  assert.deepEqual(resource.GetGStateAnimFileRefPaths(), ["../anim/idle.gr2", "../anim/walk.gr2", "../anim/idle.gr2"]);
  const paths = ["res:/char/anim/idle.gr2", "res:/char/anim/walk.gr2"];
  assert.equal(resource.IsFullyLoaded(), false);
  resource.SetAnimationResource(paths[0], {name: "idle"});
  assert.equal(resource.IsFullyLoaded(), false);
  resource.SetAnimationResource(paths[1], {name: "walk"});
  // Three references, idle twice, against two animations: Carbon's count test never passes (cpp:149-153); the port
  // fixes Carbon known defect CE-443 and counts idle once.
  assert.equal(resource.IsFullyLoaded(), true, "every distinct reference has arrived");
  resource._gStateFile.animationSets[1].sourceFileReferences = ["../anim/run.gr2"];
  assert.equal(resource.IsFullyLoaded(), false, "a reference that has not arrived");
  assert.deepEqual(resource.GetAnimationResource(paths[0]), {name: "idle"});
  assert.equal(resource.GetAnimationResource("res:/nope.gr2"), null);
});


test("the native load hook reads the GState through readGsf", async t =>
{
  const manager = managerFor(t, gsfRaw());
  manager.RegisterExtension("gsf", Tr2GrannyStateRes);
  const resource = await manager.FetchResource("res:/read.gsf");
  assert.deepEqual(resource.GetAnimationSlots(), [{Name: "base"}]);
  assert.ok(resource.GetCharacterInfo());
  // GetCharacterFile (Tr2GrannyStateRes.h:48-51): the decoded file, whose character record GetCharacterInfo reads.
  assert.equal(resource.GetCharacterFile().character, resource.GetCharacterInfo());
  assert.equal(new Tr2GrannyStateRes().GetCharacterFile(), null);
});


test("native resource families retain no per-resource format-store attachment", () =>
{
  const resource = new Tr2GrannyStateRes();
  assert.equal("SetFormatStore" in resource, false);
});


test("a GSF read as geometry succeeds and yields nothing, which is why content must route", () =>
{
  // The asymmetry worth knowing about. projectGsf guards its input and throws
  // on a geometry root, but the geometry path does not guard at all: it walks
  // `json.meshes || []`, so a state machine read as geometry produces a valid
  // document with no meshes and NO ERROR.
  //
  // That is the whole argument for routing on content rather than on the
  // suffix. Get it wrong toward GSF and you get a thrown error; get it wrong
  // toward geometry and you get a model that silently has nothing in it.
  const gsf = gsfRaw();

  assert.equal(CjsGr2Format.isGsf(gsf), true);
  assert.throws(
    () => CjsGr2Format.read(gsf, { emit: "raw" }) && CjsGr2Format.readGsf({ version: 6, secCount: 8, fileInfo: {} }),
    /Granny State root schema/u,
    "the state-machine projection refuses a root that is not one"
  );

  const asGeometry = CjsGr2Format.read(gsf);
  assert.ok(asGeometry, "reading a state machine as geometry does not throw");
  assert.equal((asGeometry.meshes || []).length, 0, "it just has no meshes");
});


test("an empty Granny container loads, as Carbon's DoLoad fails only without a file or file info (TriGrannyRes.cpp:241-251)", async t =>
{
  // The application's gr2raw route (CjsLibrary's configuration) reads real bytes.
  const manager = managerFor(t, null);
  await configureResourceManager(manager);
  let data = CjsGr2Format.writeShared({meshes: [], models: [], animations: []});
  manager.SetSource({Read: () => data});
  const empty = await manager.FetchResource("res:/empty.gr2", {ex: "raw"});
  assert.equal(empty.GetGrannyFile().meshes.length + empty.GetGrannyFile().models.length + empty.GetGrannyFile().animations.length, 0);
  data = CjsGr2Format.writeShared({meshes: [], models: [], animations: [{name: "idle"}]});
  const clip = await manager.FetchResource("res:/clip.gr2", {ex: "raw"});
  assert.equal(clip.GetGrannyFile().animations.length, 1);
  data = CjsGr2Format.writeShared({meshes: [{name: "hull"}]});
  assert.ok(await manager.FetchResource("res:/mesh.gr2", {ex: "raw"}));
});

/** Route fixture data through the real native load/prepare path. */
function managerFor(t, data)
{
  const previous = blue.resMan;
  const manager = new BlueResMan({source: {Read: () => data}});
  blue.resMan = manager;
  t.after(() => { try { manager.Clear(); } finally { blue.resMan = previous; } });
  return manager;
}
