// The graph's compiled selection on production declarations and real content. Every root is a real file or a SOF
// ship built through the library, on the classes as the runtime registers them: no adapter, no re-declaration. For
// each root, `GetResources` must equal the resources a full traversal reaches over the same edges, in the same order
// and with no duplicates, and two other selections (effects and curves) must equal the full traversal's matches.
// The selection skips branches whose classes cannot reach a match; the full traversal reads every one, so an equal
// answer shows the skipping loses nothing on real graphs.
//
// Game files are never committed. The content comes through tools-core's service, and the tests skip when it is not
// running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Counts change per build, so none are pinned. A
// controller `.red` ships as `.black` and is read from that, as controller-reference-corpus.test.js does.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { CjsLibrary } from "../../npm/dist/core/CjsLibrary.js";
import { AllReferences, BlueResMan, GetResources, MotherLode, blue } from "../../npm/dist/blue/index.js";
import { CjsBlackFormat } from "../../npm/dist/blue/formats/black/index.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarDollSlot } from "../../npm/dist/character/index.js";
import "../support/frameLoop.js";
import { clientResources } from "../support/clientResources.js";

const resources = await clientResources();
const skip = resources.skip ?? false;

/** The edges GetResources follows, and its member rule: a structure list holds records, not objects. */
const EDGES = [ "embed", "ref", "refWeak" ];
const acceptMember = member => member.iid !== "IBlueStructureList";

/** Six SOF ships, one per race and size the earlier gate used. */
const SHIPS = [
  "ab1_t1:amarrbase:amarr", "ab3_t1:amarrbase:amarr", "af1_t1:amarrbase:amarr",
  "gc3_t1:gallentebase:gallente", "cb1_t1:caldaribase:caldari", "mb1_t1:minmatarbase:minmatar"
];

/** Real files: explosions, missiles, interiors and hangars. */
const FILES = [
  "res:/fisfx/explosion/ecx_generic_explosive_01b.black",
  "res:/fisfx/explosion/ecx_generic_pod_explosive_01a.black",
  "res:/fisfx/explosion/ecx_titan_angel_explosive_01a.black",
  "res:/fisfx/explosion/ecx_upwell_explosive_short_01a.black",
  "res:/dx9/model/turret/launcher/heavy/heavy_missile.black",
  "res:/dx9/model/turret/launcher/cruise/cruise_missile.black",
  "res:/dx9/model/turret/launcher/torpedo/torpedo_missile.black",
  "res:/dx9/model/turret/launcher/light/light_missile.black",
  "res:/graphics/interior/charactercreation/customization.black",
  "res:/graphics/interior/charactercreation/preview.black",
  "res:/graphics/interior/charactercreation/plane/plane_res.black",
  "res:/graphics/interior/charactercreation/plane/floor_res.black",
  "res:/dx9/model/hangar/amarr/ah1/ah1_scene.black",
  "res:/dx9/model/hangar/caldari/chjita/chjita_scene.black"
];

/** The roots, by label, filled once before the tests. */
const roots = new Map();
let library = null, manager = null, previous = null;

/** A selection by class, with GetResources's edges and member rule. */
function Plan(matchClass)
{
  return { matchClass, edges: EDGES, acceptMember };
}

/** What GetResources selects: a class whose instances are resources. */
const isResource = info => info.ctor.resourceHandlerMode === ResourceHandlerMode.RESOURCE;

/** Two more selections: effects and curves, matched by registered name. */
const PLANS = {
  resources: Plan(isResource),
  effects: Plan(info => info.declared.name === "Tr2Effect"),
  curves: Plan(info => info.declared.name.endsWith("Curve"))
};
const compiled = Object.fromEntries(Object.entries(PLANS).map(([ name, plan ]) => [ name, CjsGraph.compileSelection(plan) ]));

/**
 * Every object a full traversal reaches over the plan's edges whose class the plan matches, in visit order.
 * @param {object} root The root.
 * @param {{ matchClass: function(object): boolean }} plan The plan.
 * @returns {object[]} The matches.
 */
function FullMatches(root, plan)
{
  const found = [];
  CjsGraph.traverse(root, (object, info) => { if (plan.matchClass(info)) found.push(object); }, plan);
  return found;
}

/**
 * The doll: a body slot holding the first female body carrier's geometry and two textures of the body folder, and a
 * head slot sharing one of those textures, as the catalogue names them.
 * @returns {CjsAvatarDoll} The doll.
 */
function Doll()
{
  const mgr = new CjsAvatarDataMgr();
  assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
  const generic = mgr.GetGenericData();
  const sex = generic.sexes.find(value => value.name === "female");
  const carrier = sex.root + generic.bodyCarriers[0].path + "/";
  const body = sex.root + sex.body + "/";
  const geometry = resources.Paths(".gr2").find(path => path.startsWith(carrier));
  const textures = resources.Paths(".dds").filter(path => path.startsWith(body)).slice(0, 2);
  assert.ok(geometry, "the carrier ships a geometry");
  assert.equal(textures.length, 2, "the body folder ships two textures");

  const doll = new CjsAvatarDoll();
  const bodySlot = new CjsAvatarDollSlot();
  bodySlot.SetGeometry(geometry);
  textures.forEach(path => bodySlot.SetTexture(path));
  doll.SetSlot("body", bodySlot);
  const headSlot = new CjsAvatarDollSlot();
  headSlot.SetTexture(textures[0]);
  doll.SetSlot("head", headSlot);
  return doll;
}

before(async () =>
{
  if (skip) return;
  previous = blue.resMan;
  manager = new BlueResMan({ motherLode: new MotherLode(), autoPurgePolicy: false, source: { Read: path => resources.Read(path.replace(/\.red$/i, ".black")) } });
  manager.RegisterObjectBuilder("red", input => CjsBlackFormat.createObjectBuilder(input));
  library = new CjsLibrary();
  await library.Initialize({ resMan: manager });

  for (const dna of SHIPS) roots.set(`sof ${dna}`, await library.Fetch(dna, { awaitResources: true }));
  for (const path of FILES) roots.set(path, await library.Fetch(path, { awaitResources: true }));

  // A populated scene: the nebula scene with the six ships in it, which share textures and effects.
  const scene = await library.Fetch("res:/dx9/scene/universe/a01_cube.black");
  for (const dna of SHIPS) scene.objects.Append(await library.Fetch(dna));
  await manager.Watch(scene);
  roots.set("a01_cube with the six ships", scene);

  const doll = Doll();
  await manager.Watch(doll);
  roots.set("doll: body and head slots", doll);
});

after(async () =>
{
  if (skip) return;
  try { await library.Shutdown(); }
  finally
  {
    manager.Clear();
    blue.resMan = previous;
  }
});

test("every root loaded", { skip }, () =>
{
  assert.equal(roots.size, SHIPS.length + FILES.length + 2);
  for (const [ label, root ] of roots) assert.ok(root, `${label} loaded`);
});

test("GetResources equals the resources a full traversal reaches, in order, once each", { skip }, t =>
{
  for (const [ label, root ] of roots)
  {
    const expected = FullMatches(root, PLANS.resources);
    const actual = GetResources(root, []);
    assert.equal(new Set(actual).size, actual.length, `${label}: no duplicates`);
    assert.deepEqual(actual, expected, `${label}: the selection's resources are the full traversal's`);
    t.diagnostic(`${label}: ${actual.length} resources`);
  }
  for (const label of [ ...SHIPS.map(dna => `sof ${dna}`), "a01_cube with the six ships", "doll: body and head slots" ])
    assert.ok(GetResources(roots.get(label), []).length > 0, `${label} holds resources`);
});

test("effect and curve selections equal the full traversal's matches", { skip }, t =>
{
  for (const name of [ "effects", "curves" ])
  {
    let total = 0;
    for (const [ label, root ] of roots)
    {
      const expected = FullMatches(root, PLANS[name]);
      const actual = [];
      CjsGraph.select(root, compiled[name], object => { actual.push(object); });
      assert.deepEqual(actual, expected, `${label}: ${name}`);
      total += actual.length;
    }
    assert.ok(total > 0, `the roots hold ${name}`);
    t.diagnostic(`${name}: ${total} over all roots`);
  }
});

test("AllReferences indexes every resource GetResources reaches through Carbon's exposed members", { skip }, t =>
{
  const root = roots.get("a01_cube with the six ships");
  const index = new AllReferences();
  index.SetRoot(root);
  let calls = 1;
  while (!index.Update(0.005)) calls++;

  // AllReferences walks Carbon's member tables (Find.h:70-91), as CjsGraph.enumerateChildren does by default; a
  // resource held only through a member Carbon does not expose is not Carbon's to index.
  const exposed = new Set();
  CjsGraph.traverse(root, object => { exposed.add(object); }, { edges: EDGES, acceptMember: member => acceptMember(member) && member.origin === ClassInfo.Origin.BLUE });

  const resources = GetResources(root, []);
  assert.ok(resources.length > 0, "the scene holds resources");
  const indexed = resource => resource === root || index.GetReferences(resource).length > 0;
  const wrong = resources.filter(resource => indexed(resource) !== exposed.has(resource));
  assert.equal(wrong.length, 0, "a resource is indexed exactly when Carbon's members reach it");
  const hidden = resources.filter(resource => !exposed.has(resource)).length;
  assert.ok(resources.length - hidden > 0, "the index holds resources");
  t.diagnostic(`${index._references.size} objects indexed in ${calls} calls; ${resources.length} resources, ${hidden} reached only through members Carbon does not expose`);
  index.SetRoot(null);
});
