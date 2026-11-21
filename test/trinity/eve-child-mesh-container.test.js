import { EveSpriteSet } from "../../npm/dist/trinity/eve/attachment/sprite/EveSpriteSet.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import {
  EveEntity,
  EveChildContainer,
  EveChildEffectPropagator,
  EveChildExplosion,
  EveChildInstancedMesh,
  EveChildInstancedMeshArea,
  EveChildInstancedMeshInstance,
  EveChildInstancedMeshes,
  EveChildMesh,
  EveChildPartData,
  EveChildPartDataPartData,
  EveChildParticleSystem,
  EveChildProceduralContainer,
  EveChildQuad,
  EveChildRef,
  EveChildSocket,
  EveChildTransform,
  EveSpaceObjectChild,
  EveUpdateContext,
  Tr2Effect,
  IEveSpaceObjectChild,
  Locator
} from "../../npm/dist/trinity/index.js";
import { EveChildLineSet } from "../../npm/dist/trinity/eve/child/EveChildLineSet.js";
import { Tr2Mesh } from "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { MarkerTag } from "../support/markerTags.js";
const { fieldRow, fieldType } = classRows(ClassInfo, carbonTypeOfEntry);


test("generated Eve children inherit maintained local-transform rebuilding", () =>
{
  new EveChildTransform();
  assert.equal(
    MarkerTag("EveChildTransform", "RebuildLocalTransform"),
    "implemented"
  );
  const affected = [
    EveChildRef,
    EveChildParticleSystem,
    EveChildQuad,
    EveChildSocket,
    EveChildEffectPropagator,
    EveChildExplosion,
    EveChildProceduralContainer
  ];

  for (const Child of affected)
  {
    const child = new Child();
    assert.equal(Object.hasOwn(Child.prototype, "RebuildLocalTransform"), false,
      Child.name);
    assert.equal(
      Child.prototype.RebuildLocalTransform,
      EveChildTransform.prototype.RebuildLocalTransform,
      Child.name
    );
    assert.equal(
      MarkerTag(getRegisteredClassName(Child), "RebuildLocalTransform"),
      "implemented",
      Child.name
    );
    assert.doesNotThrow(() => child.Setup(
      [2, 3, 4],
      [0, 0, 0, 1],
      [5, 6, 7]
    ), Child.name);
    assert.deepEqual(
      Array.from(child.localTransform),
      Array.from(mat4.fromRotationTranslationScale(
        mat4.create(),
        [0, 0, 0, 1],
        [5, 6, 7],
        [2, 3, 4]
      )),
      Child.name
    );
  }
});


test("EveChildMesh owns Carbon child transforms and detached instance matrices", () =>
{
  const child = new EveChildMesh();
  assert.equal(child instanceof EveChildTransform, true);
  assert.equal(getRegisteredConstructor("EveChildMesh"), EveChildMesh);
  assert.equal(child.reflectionMode, 3);
  assert.equal(child.display, true);
  assert.equal(child.castShadow, false);
  assert.equal(child.lowestLodVisible, 0);
  assert.equal(child.currentScreenSize, -1);
  assert.equal(child.currentInstanceScreenSize, -1);
  assert.deepEqual(Array.from(child.scaling), [1, 1, 1]);

  child.Setup([2, 3, 4], [0, 0, 0, 1], [5, 6, 7], 2);
  assert.deepEqual(Array.from(child.scaling), [2, 3, 4]);
  assert.deepEqual(Array.from(child.translation), [5, 6, 7]);
  assert.equal(child.lowestLodVisible, 2);

  const first = mat4.fromTranslation(mat4.create(), [1, 2, 3]);
  const second = mat4.fromScaling(mat4.create(), [2, 3, 4]);
  child.SetInstanceTransforms([first, second]);
  first[12] = 99;
  second[0] = 99;
  assert.equal(child.instanceTransforms.length, 2);
  assert.equal(child.instanceTransforms[0][12], 1);
  assert.equal(child.instanceTransforms[1][0], 2);
  assert.notEqual(child.instanceTransforms[0], first);
  assert.throws(() => child.SetInstanceTransforms([[1, 2, 3]]), TypeError);
});

test("EveChildContainer owns Carbon quality defaults and effect-child recursion", () =>
{
  const container = new EveChildContainer();
  assert.equal(container instanceof EveChildTransform, true);
  assert.equal(getRegisteredConstructor("EveChildContainer"), EveChildContainer);
  assert.equal(container.isRendering, container.IsRendering());
  assert.equal(container.isUpdating, container.IsUpdating());
  assert.equal(container.displayFilter, EveChildContainer.DisplayQualityModifier.SHADER_ALL);
  assert.equal(EveChildContainer.DisplayQualityModifier.ONLY_REFLECTIONS, 6);
  assert.equal(container.Empty(), true);

  const calls = [];
  const child = Object.assign(new EveChildContainer(), {
    name: "Instanced Mesh",
    SetControllerVariable(name, value)
    {
      calls.push(["variable", name, value]);
    },
    HandleControllerEvent(name)
    {
      calls.push(["event", name]);
    },
    StartControllers()
    {
      calls.push(["start"]);
    },
    SetProceduralContainerVariable(name, value)
    {
      calls.push(["procedural", name, value]);
    },
    SetMute(value)
    {
      calls.push(["mute", value]);
    }
  });

  container.SetControllerVariable("speed", 4);
  container.AddToEffectChildrenList(child);
  assert.equal(container.GetEffectChildByName("Instanced Mesh"), child);
  assert.deepEqual(calls.slice(0, 1), [["variable", "speed", 4]]);
  container.HandleControllerEvent("fire");
  container.StartControllers();
  container.SetProceduralContainerVariable("seed", 7);
  container.SetMute(true);
  assert.deepEqual(calls.slice(1), [
    ["event", "fire"],
    ["start"],
    ["procedural", "seed", 7],
    ["mute", true]
  ]);
  assert.equal(container.Empty(), false);
  assert.equal(container.RemoveFromEffectChildrenList(child), true);
  assert.equal(container.GetEffectChildByName("Instanced Mesh"), null);
  assert.equal(container.Empty(), true);
});

test("EveChildContainer initializes and drives controller CPU lifecycle", () =>
{
  const calls = [];
  const controller = Object.assign(new Tr2Controller(), {
    linked: false,
    IsLinked()
    {
      return this.linked;
    },
    Link(owner)
    {
      this.linked = true;
      calls.push(["link", owner]);
    },
    SetVariable(name, value)
    {
      calls.push(["variable", name, value]);
    },
    HandleEvent(name)
    {
      calls.push(["event", name]);
    },
    Start()
    {
      calls.push(["start"]);
    }
  });
  const container = new EveChildContainer();
  container.AddController(controller);
  container.SetControllerVariable("strength", 0.5);
  container.HandleControllerEvent("activate");
  container.StartControllers();
  assert.equal(container.Initialize(), true);
  assert.equal(calls[0][0], "link");
  assert.equal(calls[0][1], container);
  assert.deepEqual(calls.slice(1), [
    ["variable", "strength", 0.5],
    ["event", "activate"],
    ["start"]
  ]);
});

test("maintained Eve child classes replace generated fallbacks", () =>
{
  const generatedMesh = new URL("../../src/trinity/generated/eve/child/EveChildMesh.js", import.meta.url);
  const generatedContainer = new URL("../../src/trinity/generated/eve/child/EveChildContainer.js", import.meta.url);
  const generatedShared = new URL("../../src/trinity/generated/eve/child/EveChildInstancedMeshes.js", import.meta.url);
  const generatedInterface = new URL("../../src/trinity/generated/eve/child/IEveSpaceObjectChild.js", import.meta.url);
  const generatedBase = new URL("../../src/trinity/generated/eve/EveSpaceObjectChild.js", import.meta.url);
  const generatedPartData = new URL("../../src/trinity/generated/eve/EveChildPartData.js", import.meta.url);
  assert.equal(existsSync(generatedMesh), false);
  assert.equal(existsSync(generatedContainer), false);
  assert.equal(existsSync(generatedShared), false);
  assert.equal(existsSync(generatedInterface), false);
  assert.equal(existsSync(generatedBase), false);
  assert.equal(existsSync(generatedPartData), false);

  const summary = JSON.parse(readFileSync(new URL("../../src/trinity/generated/summary.json", import.meta.url), "utf8"));
  const skipped = summary.skipped.filter(entry =>
    [
      "EveChildContainer",
      "EveChildInstancedMeshes",
      "EveChildMesh"
    ].includes(entry.className)
  );
  assert.deepEqual(skipped.map(entry => entry.className).sort(), [
    "EveChildContainer",
    "EveChildInstancedMeshes",
    "EveChildMesh"
  ]);
  assert.equal(skipped.every(entry => entry.reason === "hand-maintained source exists"), true);

  const interfaceFallback = summary.generation.fallbacks.find(entry =>
    entry.className === "IEveSpaceObjectChild"
  );
  assert.equal(interfaceFallback?.reason,
    "schema carries no field or method detail (interface/no-detail class)");
});

test("generated Eve child classes enforce format-carbon inheritance through maintained parents", () =>
{
  assert.equal(new EveChildLineSet() instanceof EveChildTransform, true);
});

test("EveSpaceObjectChild owns Carbon's child identity and hierarchy state", () =>
{
  const parent = new EveSpaceObjectChild();
  const child = new EveSpaceObjectChild();
  const owner = {};

  assert.equal(parent.name, "");
  assert.equal(parent.GetPartTag(), EveSpaceObjectChild.NO_PART_TAG);
  assert.equal(parent.GetOwner(), null);
  assert.equal(parent.GetParent(), null);
  assert.equal(parent.GetBoundingSphere(null, null), false);
  assert.equal(parent.IsAlwaysOn(), false);
  assert.equal(fieldType(EveSpaceObjectChild, "partTag")?.kind, "uint32");
  assert.equal(((fieldRow(EveSpaceObjectChild, "partTag")?.flags & EDITFLAGS.READ) !== 0), true);
  assert.equal(fieldType(Locator, "partTag")?.kind, "uint32");
  assert.equal(CjsGraph.from("Locator", { partTag: 29 }).partTag, 29);

  child.SetPartTag(17);
  parent.SetOwner(owner);
  parent.RegisterChild(child);
  assert.equal(child.GetParent(), parent);
  assert.equal(child.GetOwner(), owner);
  assert.equal(child.GetPartTag(), 17, "a zero parent tag does not replace the child tag");

  parent.SetPartTag(23);
  parent.RegisterChild(child);
  assert.equal(child.GetPartTag(), 23);
  parent.UnregisterChild(child);
  assert.equal(child.GetParent(), null);
  assert.equal(child.GetOwner(), null);
  assert.equal(child.GetPartTag(), 23, "unregister retains the now-meaningless part tag");

  child.SetParent(new EveSpaceObjectChild());
  assert.throws(() => parent.UnregisterChild(child), /another parent/);
  assert.equal(new EveChildTransform() instanceof EveSpaceObjectChild, true);
  assert.equal(new EveChildInstancedMeshes() instanceof EveSpaceObjectChild, true);

  assert.deepEqual(EveSpaceObjectChild.Origin, { SPACE: 0, SOF: 1 });
  assert.equal(IEveSpaceObjectChild.Origin, EveSpaceObjectChild.Origin);
  assert.equal(fieldRow(IEveSpaceObjectChild, "false"), null);
});

test("EveChildPartData owns persistent modular part state", () =>
{
  const data = new EveChildPartData();
  const first = new EveChildPartDataPartData();
  const second = new EveChildPartData.PartData();

  first.partId = 4;
  first.position.set([1, 2, 3]);
  first.rotation.set([0, 0.5, 0, 0.5]);
  first.scale.set([2, 3, 4]);
  first.boundingSphere.set([5, 6, 7, 8]);
  second.partId = 9;
  data.faction = "amarr";
  data.race = "hull";
  data.parts.push(first, second);

  assert.equal(data instanceof EveSpaceObjectChild, true);
  assert.equal(getRegisteredConstructor("EveChildPartData"), EveChildPartData);
  assert.equal(
    getRegisteredConstructor("EveChildPartData::PartData"),
    EveChildPartDataPartData
  );
  assert.deepEqual(
    fieldType(EveChildPartData, "parts")?.itemType,
    { kind: "root", className: "EveChildPartData::PartData" }
  );
  assert.equal(data.GetUnusedPartID(), 10);
  assert.deepEqual(CjsGraph.get(data, { full: true, persistOnly: true }), {
    name: "",
    faction: "amarr",
    race: "hull",
    parts: [
      {
        partId: 4,
        position: [1, 2, 3],
        rotation: [0, 0.5, 0, 0.5],
        scale: [2, 3, 4],
        boundingSphere: [5, 6, 7, 8]
      },
      {
        partId: 9,
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
        boundingSphere: [0, 0, 0, 0]
      }
    ]
  });
});

test("EveChildInstancedMeshes owns shared SOF mesh records without backend state", () =>
{
  const calls = [];
  // A real Tr2Effect: the area's effect is a Tr2EffectPtr (EveChildInstancedMeshes.h:76).
  const effect = Object.assign(new Tr2Effect(), {
    hash: 7,
    SetOption(name, value)
    {
      calls.push([name, value]);
      this.hash++;
    },
    GetHashValue()
    {
      return this.hash;
    }
  });
  const first = mat4.fromTranslation(mat4.create(), [1, 2, 3]);
  const second = mat4.fromScaling(mat4.create(), [2, 3, 4]);
  const child = new EveChildInstancedMeshes();
  child.SetName("SharedInstancedMeshes");
  child.SetOrigin(IEveSpaceObjectChild.Origin.SOF);
  assert.equal(child.GetName(), "SharedInstancedMeshes");
  assert.equal(child.IsAlwaysOn(), false);
  assert.deepEqual(fieldType(EveChildInstancedMeshes, "meshes")?.itemType, { kind: "root", className: "EveChildInstancedMeshes::Mesh" });
  assert.equal(child.AddMesh("res:/empty.gr2", false, 3, 0, [], [first]), false);
  assert.equal(child.AddMesh(
    "res:/extension.gr2",
    true,
    2,
    0,
    [{ effect, batchType: 0, areaIndex: 4, areaCount: 2 }],
    [first, second],
    "hull_alpha",
    "layout_a",
    17
  ), true);
  first[12] = 99;
  second[0] = 99;

  assert.equal(child.GetMeshCount(), 1);
  assert.ok(child.meshes[0] instanceof EveChildInstancedMesh);
  assert.ok(child.meshes[0].areas[0] instanceof EveChildInstancedMeshArea);
  assert.equal(fieldType(EveChildInstancedMeshArea, "effectHash")?.kind, "uint64");
  assert.ok(child.meshes[0].instances[0] instanceof EveChildInstancedMeshInstance);
  assert.deepEqual(child.GetMeshInfo(0), ["res:/extension.gr2", null, 0, true, 2, 1, 2]);
  assert.deepEqual(child.GetAreaInfo(0, 0), [effect, 0, 4, 2]);
  assert.deepEqual(child.GetSofSourceLocator(1), ["hull_alpha", "layout_a", 1]);
  assert.equal(child.GetSofSourceLocator(1 << 16), null);
  assert.equal(child.GetMeshDisplay(0), true);

  const revision = child.GetRevision();
  child.SetMeshDisplay(0, false);
  assert.equal(child.GetMeshDisplay(0), false);
  assert.equal(child.GetRevision(), revision + 1);
  child.SetMeshDisplay(0, false);
  assert.equal(child.GetRevision(), revision + 1);

  const geometry = {};
  child.SetGeometryResource(0, geometry);
  assert.equal(child.GetMeshInfo(0)[1], geometry);
  const snapshot = child.GetMeshData(0);
  assert.equal(snapshot.instances[0].transform[12], 1);
  assert.equal(snapshot.instances[1].transform[0], 2);
  snapshot.instances[0].transform[12] = 500;
  assert.equal(child.GetMeshData(0).instances[0].transform[12], 1);

  child.SetShaderOption("SPACE_OBJECT_INSTANCED_ATTACHMENT", "SOIA_SHARED");
  assert.deepEqual(calls, [["SPACE_OBJECT_INSTANCED_ATTACHMENT", "SOIA_SHARED"]]);
  assert.equal(child.GetMeshData(0).areas[0].effectHash, 8);
  assert.throws(() => child.GetMeshInfo(1), RangeError);
  assert.throws(() => child.GetAreaInfo(0, 1), RangeError);

  const values = CjsGraph.get(child, { full: true, persistOnly: true });
  assert.equal(values.meshes[0].geometryPath, "res:/extension.gr2");
  assert.equal(values.meshes[0].areas[0].areaIndex, 4);
  assert.deepEqual(values.meshes[0].instances[0].transform.slice(12, 15), [1, 2, 3]);
  assert.deepEqual(values.meshes[0].partTags, [17, 17]);

  const restored = CjsGraph.from("EveChildInstancedMeshes", values);
  assert.ok(restored.meshes[0] instanceof EveChildInstancedMesh);
  assert.ok(restored.meshes[0].areas[0] instanceof EveChildInstancedMeshArea);
  assert.ok(restored.meshes[0].instances[0] instanceof EveChildInstancedMeshInstance);
  assert.equal(restored.GetMeshCount(), 1);
  assert.deepEqual(Array.from(restored.meshes[0].instances[0].transform.slice(12, 15)), [1, 2, 3]);
  assert.deepEqual(restored.meshes[0].partTags, [17, 17]);
  restored.meshes[0].partTags[1] = 18;
  assert.equal(restored.RemoveInstancesByPartTag(17), true);
  assert.equal(restored.GetMeshCount(), 1);
  assert.deepEqual(restored.meshes[0].partTags, [18]);
  assert.equal(restored.meshes[0].instances[0].sphereIndex, 0);
  assert.equal(restored.RemoveInstancesByPartTag(18), true);
  assert.equal(restored.GetMeshCount(), 0);
  assert.equal(restored.RemoveInstancesByPartTag(17), false);
});

test("EveChildInstancedMeshes follows Carbon child update semantics", () =>
{
  const child = new EveChildInstancedMeshes();
  const updateContext = new EveUpdateContext();
  const parentTransform = mat4.fromTranslation(mat4.create(), [4, 5, 6]);
  child.UpdateSyncronous(updateContext, { localToWorldTransform: parentTransform });
  parentTransform[12] = 100;
  assert.deepEqual(Array.from(child.GetLocalToWorldTransform(mat4.create()).slice(12, 15)), [4, 5, 6]);
  assert.equal(child.hasUpdated, false);
  child.UpdateAsyncronous(updateContext, {});
  assert.equal(child.hasUpdated, true);
  assert.equal(child.GetBoundingSphere(), false);
  assert.deepEqual(child.GetRenderables([]), []);
});

const TRIBATCHTYPE_OPAQUE = 1;

test("EveChildMesh passes Carbon's LOD screen size and mirrored-winding flag", () =>
{
  const child = new EveChildMesh();
  const seen = [];
  // A real Tr2Mesh recording the batch request; everything else is the real class.
  child.mesh = new (class extends Tr2Mesh
  {
    GetBounds() { return null; }
    GetAreas() { return []; }
    GetBatches(_batches, _areas, _perObjectData, screenSize, reverseWinding)
    {
      seen.push({ screenSize, reverseWinding });
      return true;
    }
  })();

  child.currentScreenSize = 40;
  child.currentInstanceScreenSize = 12;
  child.GetBatches({}, TRIBATCHTYPE_OPAQUE, null);
  assert.deepEqual(seen.at(-1), { screenSize: 12, reverseWinding: false },
    "the smaller of the two screen sizes, unmirrored");

  // A negative-determinant world transform mirrors, which flips triangle facing.
  mat4.scale(child.worldTransform, child.worldTransform, [ -1, 1, 1 ]);
  child.GetBatches({}, TRIBATCHTYPE_OPAQUE, null);
  assert.equal(seen.at(-1).reverseWinding, true, "mirrored transform reverses winding");

  assert.equal(child.GetShadowBatches({}, null, 256), false,
    "a child that has never updated casts no shadow batches");

  child.UpdateAsyncronous(null, {});
  child.GetShadowBatches({}, null, 256);
  assert.equal(seen.at(-1).screenSize, 256,
    "shadow batches use the caller's shadow pixel size, not the child's own");
});

// Carbon EveChildMesh::OnModified (cpp:197-216) is three independent tests, and
// none of them existed here - the class had no OnModified at all, so a display,
// mesh or shadow edit never re-registered its components and a transform edit
// never told the owner its merged locators were stale.

test("EveChildMesh acts on what changed, the way Carbon's three tests do", () =>
{
  const child = new EveChildMesh();
  const calls = [];
  child.ReRegister = () => calls.push("reregister");
  child.InitializeAnimation = () => calls.push("animation");

  const owner = { reasons: [], InvalidateMergedLocators(reason) { this.reasons.push(reason); } };
  child.GetOwner = () => owner;

  // First test: reflectionMode, display, mesh or castShadow re-register.
  child.OnModified("display");
  assert.deepEqual(calls, [ "reregister" ]);

  // Second: mesh or animationUpdater re-initialize the animation. A mesh edit
  // satisfies BOTH tests, which is why the donor uses ifs rather than a chain.
  calls.length = 0;
  child.OnModified("mesh");
  assert.deepEqual(calls, [ "reregister", "animation" ]);

  calls.length = 0;
  child.OnModified("animationUpdater");
  assert.deepEqual(calls, [ "animation" ], "an updater edit must not re-register");

  // Third: a transform edit invalidates the owner's merged locators, but ONLY
  // for a child that owns locator sets.
  calls.length = 0;
  child.OnModified("translation");
  assert.deepEqual(calls, [], "a transform edit must not re-register");
  assert.deepEqual(owner.reasons, [], "a child owning no locator sets must not invalidate");

  child.ownedLocatorSets = [ { name: "locators" } ];
  child.OnModified("translation");
  assert.deepEqual(owner.reasons, [ "partMoved" ], "Carbon passes PartMoved, not StructureChanged");

  // A notification without an identity matches no native member.
  calls.length = 0;
  owner.reasons.length = 0;
  child.OnModified();
  assert.deepEqual(calls, []);
  assert.deepEqual(owner.reasons, []);
  CjsGraph.set(child, { translation: [1, 2, 3] });
  assert.deepEqual(owner.reasons, ["partMoved"]);
});

test("EveChildMesh tells its owner through Carbon's own helper", () =>
{
  const child = new EveChildMesh();
  const owner = { reasons: [], InvalidateMergedLocators(reason) { this.reasons.push(reason); } };
  child.GetOwner = () => owner;

  child.InvalidateOwnerMergedLocators("structure");
  assert.deepEqual(owner.reasons, [ "structure" ]);

  // Negative control: no owner is not an error (cpp:2085-2091 guards on it).
  child.GetOwner = () => null;
  assert.doesNotThrow(() => child.InvalidateOwnerMergedLocators("partMoved"));
});

// Carbon installs EveChildContainer on four of its lists (cpp:42-45) and they
// notify it (cpp:113-215). We had no OnListModified, so entity registration
// never happened for objects OR attachments, and controllers linked inline.

test("EveChildContainer registers what it holds, once it is in a registry", () =>
{
  const container = new EveChildContainer();
  const calls = [];
  const registry = { name: "registry" };
  container.GetComponentRegistry = () => registry;

  // Carbon casts to EveEntityPtr before registering, so the fixtures must BE
  // entities - a plain object is correctly skipped by that cast.
  const makeEntity = name => Object.assign(new EveChildContainer(), {
    name,
    Register(r) { calls.push([ "Register", name, r ]); },
    UnRegister(r) { calls.push([ "UnRegister", name, r ]); },
    SetControllerVariable() {},
    // RegisterChild reaches for the child surface (EveSpaceObjectChild.js:217).
    parent: null,
    SetParent(p) { this.parent = p; },
    GetParent() { return this.parent; },
    SetOwner() {},
    SetPartTag() {}
  });

  const makeAttachment = name => Object.assign(new EveSpriteSet(), {
    name,
    Register(r) { calls.push([ "Register", name, r ]); },
    UnRegister(r) { calls.push([ "UnRegister", name, r ]); }
  });

  // Negative control first: OUT of a registry, nothing registers (cpp:148).
  container.IsInRegistry = () => false;
  container.AddToEffectChildrenList(makeEntity("early"));
  container.AddAttachment(makeAttachment("earlyAttachment"));
  assert.deepEqual(calls, [], "registered while out of a registry");

  container.IsInRegistry = () => true;
  const child = makeEntity("child");
  const attachment = makeAttachment("attachment");

  container.AddToEffectChildrenList(child);
  container.AddAttachment(attachment);
  assert.deepEqual(calls, [
    [ "Register", "child", registry ],
    [ "Register", "attachment", registry ]
  ], "an inserted object and attachment both register");

  calls.length = 0;
  assert.equal(container.RemoveFromEffectChildrenList(child), true);
  assert.deepEqual(calls, [ [ "UnRegister", "child", registry ] ]);

  // Control: removing something absent notifies nobody.
  calls.length = 0;
  assert.equal(container.RemoveFromEffectChildrenList(makeEntity("stranger")), false);
  assert.deepEqual(calls, []);
});

test("EveChildContainer links a controller through the hook, not inline", () =>
{
  const container = new EveChildContainer();
  container.SetControllerVariable("Speed", 2);

  const calls = [];
  const controller = Object.assign(new Tr2Controller(), {
    Link(owner) { calls.push([ "Link", owner ]); },
    Unlink() { calls.push([ "Unlink" ]); },
    SetVariable(name, value) { calls.push([ "SetVariable", name, value ]); }
  });

  container.AddController(controller);
  assert.deepEqual(calls, [
    [ "Link", container ],
    [ "SetVariable", "Speed", 2 ]
  ]);
});


test("a propagated effect keeps its locator's bone, so it follows the hull's animation (CE-171)", async () =>
{
  const { EveShip2, EveLocatorSets, EveChildInstanceContainer, EveChildContainer, EveChildModifierAttachToBone } =
    await import("../../npm/dist/trinity/index.js");
  const ship = new EveShip2();
  const set = new EveLocatorSets();
  set.name = "vds_trail";
  const locator = new Locator();
  locator.position.set([ 1, 2, 3 ]);
  locator.boneIndex = 0;
  set.locators.push(locator);
  ship.locatorSets.push(set);

  const container = new EveChildInstanceContainer();
  container.source = new EveChildContainer();
  const propagator = new EveChildEffectPropagator();
  propagator.effect = container;
  propagator.propagationType = EveChildEffectPropagator.PropagationType.LOCATOR_SET_BY_REF;
  propagator.locatorSetName = "vds_trail";
  propagator.ProcessLocators(ship);
  propagator.Play();
  propagator.UpdateTriggerInterval({ GetDeltaT: () => 2 });

  // Carbon drops the bone (EveChildEffectPropagator.cpp:465-477); ours hands it
  // to CreateInstance, which wraps the instance in an attach-to-bone container
  // (EveChildInstanceContainer.cpp:265-273).
  assert.equal(container.instances.length, 1);
  const [ modifier ] = container.instances[0].transformModifiers;
  assert.ok(modifier instanceof EveChildModifierAttachToBone);
  assert.equal(modifier.boneIndex, 0);
});
