import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterLibraryManager, CjsPaperDollDefinition, CjsPaperDollMaterialSource, CjsCharacterTextureRoles, PaperDollPalettes } from "../../../npm/dist/character/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";
import { blue } from "../../../npm/dist/blue/blue.js";

const ROOT = "res:/graphics/character/female/paperdoll/";
const TOP = ROOT + "topmiddle/shirtaf01/";
const UNDER = ROOT + "topunderwear/";
const FILES = [
  // A top: the part folder holds the maps; v1 holds its own zone map and a name today's rules do not draw.
  TOP + "types/shirtaf01_amarr.type", TOP + "types/shirtaf01_plain.type", TOP + "metadata.yaml",
  TOP + "colorize_body_l.png", TOP + "colorize_body_z.png", TOP + "shirtaf01_n.png", TOP + "shirtaf01_s_4k.png", TOP + "comp_body_s_512.png",
  TOP + "amarr.color", TOP + "default.color",
  TOP + "v1/colorize_body_z.png", TOP + "v1/comb_body_s.png", TOP + "v1/metadata.yaml", TOP + "v1/comp_body_m.png",
  TOP + "shirtaf01.black", TOP + "shirtaf01_lod1.black",
  ROOT + "dependants/masktuck/standard/comp_body_m.png",
  // Underwear: one option per folder, typed per bloodline.
  UNDER + "bra01/types/bra01_amarr.type", UNDER + "bra01/comp_body_d.png", UNDER + "bra01/default.color",
  UNDER + "bra02/types/bra02_deteis.type", UNDER + "bra02/comp_body_d.png", UNDER + "bra02/white.color", UNDER + "bra02/default.color",
  // The bloodline heads: which archetype each depends on.
  ROOT + "head/amarr_amarr/metadata.yaml", ROOT + "head/caldari_deteis/metadata.yaml"
];
const ARCHETYPES = { Amarr: "archetypes/aashape", Deteis: "archetypes/cdshape" };
const META = "!!python/object:paperDoll.AvatarPartMetaData\n";
const TEXT = {
  [TOP + "types/shirtaf01_amarr.type"]: "!!python/tuple [topmiddle/shirtaf01, v1, amarr]\n",
  [TOP + "metadata.yaml"]: META + "dependantModifiers: []\noccludesModifiers: []\nnumColorAreas: -1\n",
  [TOP + "v1/metadata.yaml"]: META + "dependantModifiers: [dependants/masktuck/standard###0.5, utilityshapes/x]\noccludesModifiers: [topunderwear###1]\nnumColorAreas: 2\n",
  [ROOT + "head/amarr_amarr/metadata.yaml"]: META + "dependantModifiers: [archetypes/aashape###1.0]\noccludesModifiers: null\n",
  [ROOT + "head/caldari_deteis/metadata.yaml"]: META + "dependantModifiers: [archetypes/cdshape###1.0]\noccludesModifiers: null\n"
};

function services(t)
{
  installPartsLibrary(t, ROOT, FILES, { text: TEXT, overrides: {
    FetchPalette: async (path, { specular = false } = {}) => ({ colors: [ 0, 1, 2 ].map(() => Float32Array.of(.5, .5, .5, 1)), specularColors: specular ? [ 0, 1, 2 ].map(() => Float32Array.of(1, 1, 1, 1)) : null, pattern: null, path }),
    FetchMaterialMaskAreas: async () => [ 1, 2, 3 ]
  } });
}

/** A compositor recording textures and layers. */
class StubCompositor
{
  async Texture(path) { return { path, cutoutX: 0, cutoutY: 0, cutoutWidth: 1, cutoutHeight: 1, width: 64, height: 64, IsGood: () => true }; }
  async ColorAreas() { return [ 1, 2, 3 ]; }
  async Simple(source, region, mask = source) { const effect = new Tr2Effect(); return Object.assign(effect, { kind: "simple", source, mask }); }
  async CreateMaterialLayer(maps, palette)
  {
    const region = Float32Array.of(0, 0, 1, 1);
    return { maps, palette, DiffuseMap: { region }, DiffuseFor: value => ({ diffuse: maps.detail.path, colors: value.colors }),
      NormalMap: maps.normal ? { effect: "normal " + maps.normal.path, region } : null, SpecularMap: maps.specular ? { effect: "specular " + maps.specular.path, region } : null };
  }
}

async function configured(t, bloodline = "Amarr")
{
  services(t);
  const build = { content: { root: ROOT, sex: "female" }, closed: false, errors: [], notes: [], Error(m) { this.errors.push(m); }, Note(m) { this.notes.push(m); }, CheckActive() {}, Ready: value => value };
  const definition = new CjsPaperDollDefinition();
  definition.archetype.option = ARCHETYPES[bloodline];
  let rebuilt = 0;
  definition.Rebuild = () => { rebuilt++; };
  const composition = { compositor: new StubCompositor(), sources: new Map(), SetSource(name, source) { this.sources.set(name, source); } };
  const sources = await CjsPaperDollMaterialSource.prepareAll(composition, definition, build);
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  return { build, definition, sources, composition, rebuilt: () => rebuilt, settle };
}

test("the garment parts are the MATERIAL parts with the body target, their palettes each option's own", async t =>
{
  const { sources, definition } = await configured(t);
  assert.deepEqual([ ...sources.keys() ].sort(), [ "armLeft", "armRight", "bodyAugmentation", "bottomMiddle", "bottomOuter", "bottomUnderwear", "feet", "outer", "topMiddle", "topOuter", "topUnderwear" ]);
  assert.ok([ ...sources.keys() ].every(name => definition[name].constructor.palettes === PaperDollPalettes.OWN));
  assert.equal(sources.has("hair"), false);
});

test("underwear lists one option per folder; every garment starts with no option and off", async t =>
{
  const deteis = await configured(t, "Deteis");
  assert.deepEqual(deteis.definition.topUnderwear.GetOptions().map(option => [ option.id, option.path ]), [ [ "bra01", "topunderwear/bra01" ], [ "bra02", "topunderwear/bra02" ] ], "no recipe option while no recipe names the part's folder");
  deteis.definition.topUnderwear.recipePath = "topunderwear/bra01";
  assert.deepEqual(deteis.definition.topUnderwear.GetOptions().map(option => option.id), [ "bra01", "bra02", "recipe" ], "then the recipe option");
  deteis.definition.topUnderwear.recipePath = "";
  assert.deepEqual([ deteis.definition.topUnderwear.option, deteis.definition.topUnderwear.enabled ], [ "", false ], "no code-picked underwear: the character factory's defaults set it");
  assert.equal(deteis.definition.topMiddle.enabled, false, "a typed garment starts off");
  const [ bra ] = (await deteis.definition.topUnderwear.ResolveOption("bra02")).palettes.length ? [] : [ null ];
  assert.equal(bra, null, "a garment without a zone map offers no palettes");
});

test("a typed option resolves its variation, colour variant and metadata; the host reads its mesh facts first", async t =>
{
  const { definition, sources } = await configured(t);
  const hooked = [];
  sources.get("topMiddle").SetResolveHook(async (part, resolved) => { hooked.push([ part, resolved.id, resolved.type !== null, resolved.folders, resolved.dependants, resolved.shapes ]); });
  const option = await definition.topMiddle.ResolveOption("shirtaf01_amarr");
  assert.deepEqual(option.occludes, [ "topunderwear" ]);
  assert.deepEqual(option.colorAreas, [ 1, 2 ], "numColorAreas from the variation's metadata");
  assert.equal(option.defaultPalette, TOP + "amarr.color", "the colour variant");
  assert.deepEqual(option.palettes.map(record => record.name), [ "amarr", "default" ]);
  assert.deepEqual(hooked, [ [ "topMiddle", "shirtaf01_amarr", true, [ TOP + "v1/", TOP ], [ "dependants/masktuck/standard" ],
    { requests: [ { modifierPath: "utilityshapes/x", targetName: "x", weight: 1, explicitWeight: false } ], occlusions: [] } ] ], "the utility shape decoded, not a dependant");
  assert.equal((await definition.topMiddle.ResolveOption("shirtaf01_plain")).defaultPalette, TOP + "default.color", "no variant: its default palette (ResolveColors)");
});

test("a resolved garment carries its own utility shapes and reports a dependant without metadata", async t =>
{
  const { definition, sources } = await configured(t);
  await definition.topMiddle.ResolveOption("shirtaf01_amarr");
  const resolved = sources.get("topMiddle").GetResolved("shirtaf01_amarr");
  assert.deepEqual(resolved.fitting, {
    utility: { requests: [ { modifierPath: "utilityshapes/x", targetName: "x", weight: 1, explicitWeight: false } ], occlusions: [] },
    promoted: { dependants: [], withoutMetadata: [ ROOT + "dependants/masktuck/standard/" ] }
  });
});

test("a resolved garment carries decoded fitting shapes from its dependant", async t =>
{
  const { definition, sources } = await configured(t);
  const request = { modifierPath: "utilityshapes/tuckshape", targetName: "tuckshape", weight: 0.5, explicitWeight: true };
  const occlusion = { modifierPath: "utilityshapes/pinchshape", targetName: "pinchshape", weight: null, protectedOwner: null };
  t.mock.method(blue.characterLibrary, "FetchDependantPart", async (sex, path, variation) =>
  {
    assert.deepEqual([ sex, path, variation ], [ "female", "dependants/masktuck/standard", "v1" ]);
    return { path, occludes: [], shapes: { requests: [ request ], occlusions: [ occlusion ] } };
  });
  await definition.topMiddle.ResolveOption("shirtaf01_amarr");
  assert.deepEqual(sources.get("topMiddle").GetResolved("shirtaf01_amarr").fitting.promoted, {
    dependants: [ { path: "dependants/masktuck/standard", requests: [ request ], occlusions: [ occlusion ] } ],
    withoutMetadata: []
  });
});

test("the mesh hook receives the library option for typed selections and each recipe target", async t =>
{
  const { definition, sources } = await configured(t);
  const source = sources.get("topMiddle"), received = [];
  source.SetResolveHook(async (part, resolved, entry) =>
  {
    assert.equal(part, "topMiddle");
    assert.equal(resolved.path, entry.path);
    received.push(entry);
  });
  await definition.topMiddle.ResolveOption("shirtaf01_amarr");
  assert.equal(received[0], source._options.get("shirtaf01_amarr").option);
  assert.equal(received[0].typePath, TOP + "types/shirtaf01_amarr.type");

  definition.topMiddle.recipePath = "topmiddle/shirtaf01";
  definition.topMiddle.recipeVariation = "v1";
  await definition.topMiddle.ResolveOption("recipe");
  assert.equal(received[1], source._options.get("recipe").option);
  assert.equal(received[1].typePath, null);
  assert.equal(received[1].variation, "v1");

  definition.topMiddle.recipeVariation = "";
  definition.topMiddle.ForgetResolution("recipe");
  await definition.topMiddle.ResolveOption("recipe");
  assert.equal(received.at(-1).variation, "");
  assert.notEqual(received.at(-1), received[1], "a changed recipe supplies its current target");
});

test("maps follow today's precedence: folder, then tier, then name; undrawn names are reported", async t =>
{
  const { definition, sources, build, rebuilt, settle } = await configured(t);
  await definition.topMiddle.ResolveOption("shirtaf01_amarr");
  const resolved = sources.get("topMiddle").GetResolved("shirtaf01_amarr");
  assert.equal(resolved.maps.zone, TOP + "v1/colorize_body_z.png", "the variation's zone map");
  assert.equal(resolved.maps.detail, TOP + "colorize_body_l.png", "falls back to the part folder");
  assert.equal(resolved.maps.normal, TOP + "shirtaf01_n.png", "<part>_n");
  // The variation folder comes first: its `comb_body_s` (drawn as a comp specular) beats the part folder's.
  assert.equal(resolved.maps.specular, TOP + "v1/comb_body_s.png");
  assert.equal(resolved.maps.cutMask, TOP + "v1/comp_body_m.png");
  const source = sources.get("topMiddle"), value = { option: "shirtaf01_amarr", colors: [] };
  assert.deepEqual(source.GetLayers(value, "body", "DiffuseMap"), [], "maps load on the first draw");
  assert.equal(source.MapsWaiting("shirtaf01_amarr"), true);
  await settle(); await settle();
  assert.equal(rebuilt(), 1, "a landed load rebuilds the definition");
  assert.equal(source.MapsWaiting("shirtaf01_amarr"), false);
  const [ diffuse ] = source.GetLayers(value, "body", "DiffuseMap");
  assert.equal(diffuse.effect.diffuse, TOP + "colorize_body_l.png");
  assert.deepEqual(source.GetLayers(value, "body", "CutMaskMap").map(mask => mask.effect.source.path), [ TOP + "v1/comp_body_m.png", ROOT + "dependants/masktuck/standard/comp_body_m.png" ], "its own mask, then each dependant folder's");
  const [ clear, normal ] = source.GetLayers(value, "body", "NormalMap");
  assert.equal(clear.effect.source.path, "dynamic:/color/0.5,0.5,1,1");
  assert.equal(normal.effect, "normal " + TOP + "shirtaf01_n.png");
  assert.deepEqual(source.GetLayers(value, "head", "DiffuseMap"), []);
  assert.deepEqual(source.GetCutMaskPaths(value), [ TOP + "v1/comp_body_m.png", ROOT + "dependants/masktuck/standard/comp_body_m.png" ]);
  assert.deepEqual(source.Describe()[0].skipped, { overridden: [ "shirtaf01/colorize_body_z", "shirtaf01/shirtaf01_s", "shirtaf01/comp_body_s" ].sort(), unruled: [] },
    "maps a better one hides, apart from names no rule draws");
  assert.deepEqual(build.errors, []);
});

test("the garment names: today's first, then the ruled ones, with folder, tier, name precedence and a `*` fallback", () =>
{
  const F = "res:/graphics/character/female/paperdoll/outer/robef01/";
  const ROLES = new CjsCharacterLibraryManager().GetTextureRoles();
  // A 4k `<part>_s` beats a 512 `comp_body_s` in the same folder: the tier comes before the name.
  assert.equal(CjsCharacterTextureRoles.pickGarmentMaps(ROLES, [ F ], [ F + "robef01_s_4k.png", F + "comp_body_s_512.png" ]).specular, F + "robef01_s_4k.png");
  // Another part's name (`robeam01_n` in `robef01`) draws where nothing else does; two such candidates throw.
  assert.equal(CjsCharacterTextureRoles.pickGarmentMaps(ROLES, [ F ], [ F + "robeam01_n.png" ]).normal, F + "robeam01_n.png");
  assert.throws(() => CjsCharacterTextureRoles.pickGarmentMaps(ROLES, [ F ], [ F + "a_n.png", F + "b_n.png" ]), /Ambiguous garment maps/);
  // A masked normal and a twist normal, and a variation's own authored diffuse ahead of the part folder's detail.
  const maps = CjsCharacterTextureRoles.pickGarmentMaps(ROLES, [ F + "v4/", F ], [ F + "comp_body_mn.png", F + "_tn.png", F + "v4/robef01_d.png", F + "colorize_body_l.png" ]);
  assert.deepEqual([ maps.normal, maps.twist, maps.detail ], [ F + "comp_body_mn.png", F + "_tn.png", F + "v4/robef01_d.png" ]);
  assert.deepEqual(ROLES.garment.specular, [ "comp_body_s", "<part>_s", "_s", "colorize_body_s", "comb_body_s", "<part>_body_s", "*_s" ]);
  // Junk names stay unruled.
  assert.deepEqual(CjsCharacterTextureRoles.garmentSkipped(ROLES, [ F ], [ F + "dots_prv.png", F + "colorize_body_s_resize.png" ], []).unruled.sort(), [ "robef01/colorize_body_s_resize", "robef01/dots_prv" ]);
});

test("the recipe option takes the part folder and variation the component names, read again when forgotten", async t =>
{
  const { definition } = await configured(t);
  const component = definition.topMiddle;
  component.recipePath = "topmiddle/shirtaf01";
  component.recipeVariation = "v1";
  const first = await component.ResolveOption("recipe");
  assert.equal(first.path, "topmiddle/shirtaf01", "the option takes the folder it names");
  assert.deepEqual(first.occludes, [ "topunderwear" ], "the variation folder's metadata");
  component.recipeVariation = "";
  component.ForgetResolution("recipe");
  const second = await component.ResolveOption("recipe");
  assert.deepEqual(second.occludes, [], "the part folder's metadata, once forgotten and read again");
  component.recipePath = "topmiddle/missing01";
  component.ForgetResolution("recipe");
  await assert.rejects(component.ResolveOption("recipe"), /No topMiddle part folder topmiddle\/missing01/);
});


test("superseded recipe facts cannot replace the current component or fitting hook result", async t =>
{
  const { definition, sources } = await configured(t);
  const source = sources.get("topMiddle"), component = definition.topMiddle;
  let release, entered;
  const wait = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const published = [];
  source.SetResolveHook(async (_name, resolved, _option, checkCurrent) =>
  {
    if (resolved.variation === "v1") { entered(); await wait; }
    checkCurrent();
    published.push(resolved.variation);
  });
  component.recipePath = "topmiddle/shirtaf01";
  component.recipeVariation = "v1";
  const stale = component.ResolveOption("recipe");
  const rejected = assert.rejects(stale, /superseded/);
  await started;
  component.recipeVariation = "";
  component.ForgetResolution("recipe");
  await component.ResolveOption("recipe");
  release();
  await rejected;
  assert.deepEqual(published, [ "" ]);
  assert.deepEqual(component.GetOptions().find(value => value.id === "recipe").occludes, []);
  assert.deepEqual(source.GetResolved("recipe").occludes, []);
  assert.deepEqual(source.GetResolved("recipe").fitting, {
    utility: { requests: [], occlusions: [] },
    promoted: { dependants: [], withoutMetadata: [] }
  }, "the current recipe publishes only its own fitting facts");
});

test("forgetting an in-flight component resolution prevents its late fields from publishing", async () =>
{
  const definition = new CjsPaperDollDefinition(), component = definition.feet;
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  let count = 0;
  component.Configure([ { id: "one", path: "feet/a" } ], { resolve: () => ++count === 1 ? wait : Promise.resolve({ occludes: [], colorAreas: [] }) });
  const old = component.ResolveOption("one");
  const rejected = assert.rejects(old, /superseded/);
  component.ForgetResolution("one");
  await component.ResolveOption("one");
  finish({ occludes: [ "hair" ], colorAreas: [ 1 ] });
  await rejected;
  assert.deepEqual(component.GetOptions()[0].occludes, []);
  assert.deepEqual(component.GetOptions()[0].colorAreas, []);
});

test("map preparation awaits cut masks and renewals, then explicitly retries failed handles", async t =>
{
  const { definition, sources, composition } = await configured(t);
  const source = sources.get("topMiddle"), id = "shirtaf01_amarr";
  await definition.topMiddle.ResolveOption(id);
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const textures = new Map(), texture = composition.compositor.Texture.bind(composition.compositor);
  t.mock.method(composition.compositor, "Texture", async path =>
  {
    if (path.endsWith("comp_body_m.png")) { entered(); await gate; }
    if (!textures.has(path)) textures.set(path, Object.assign(await texture(path), {
      phase: "prepared", IsGood() { return this.phase === "prepared"; }, Reload() { this.phase = "prepared"; }
    }));
    return textures.get(path);
  });
  t.mock.method(blue.resMan, "Ready", async value => { if (value.phase === "failed") throw Error("map failed"); return value; });
  t.mock.method(blue.resMan, "GetResourceStatus", value => ({ phase: value.phase, error: Error("map failed") }));
  let done = false;
  const pending = source.PrepareMaps(id).then(() => { done = true; });
  await started;
  assert.equal(done, false);
  assert.equal(source.MapsWaiting(id, true), true);
  release();
  await pending;
  assert.equal(source.MapsWaiting(id, true), false);
  const resource = textures.values().next().value;
  resource.phase = "failed";
  assert.throws(() => source.MapsWaiting(id, true), /map failed/);
  await source.PrepareMaps(id, true);
  assert.equal(resource.phase, "prepared");
  assert.equal(source.MapsWaiting(id, true), false);
});

test("retry renews a failed nested compositor prerequisite before rebuilding maps", async t =>
{
  const { definition, sources, composition } = await configured(t);
  const source = sources.get("topMiddle"), id = "shirtaf01_amarr";
  await definition.topMiddle.ResolveOption(id);
  const nested = { phase: "failed", reloads: 0, Reload() { this.phase = "prepared"; this.reloads++; } };
  const original = composition.compositor.CreateMaterialLayer.bind(composition.compositor);
  t.mock.method(composition.compositor, "CreateMaterialLayer", async (...args) =>
  {
    if (nested.phase === "failed") throw Object.assign(Error("nested shader failed"), { resource: nested });
    return original(...args);
  });
  t.mock.method(blue.resMan, "GetResourceStatus", value => ({ phase: value.phase || "prepared" }));
  t.mock.method(blue.resMan, "Ready", async value => value);
  await assert.rejects(source.PrepareMaps(id), /nested shader failed/);
  await source.PrepareMaps(id, true);
  assert.equal(nested.reloads, 1);
  assert.equal(source.GetLayers({ option: id, colors: [] }, "body", "DiffuseMap").length, 1);
});

test("a purged cached map is rebound through the compositor to its current shared handle", async t =>
{
  const { definition, sources, composition } = await configured(t);
  const source = sources.get("topMiddle"), id = "shirtaf01_amarr";
  await definition.topMiddle.ResolveOption(id);
  const original = composition.compositor.Texture.bind(composition.compositor), handles = new Map();
  t.mock.method(composition.compositor, "Texture", async path =>
  {
    if (!handles.has(path)) handles.set(path, Object.assign(await original(path), {
      phase: "prepared", IsGood() { return this.phase === "prepared"; }
    }));
    return handles.get(path);
  });
  t.mock.method(blue.resMan, "GetResourceStatus", value => ({ phase: value.phase }));
  t.mock.method(blue.resMan, "Ready", async value => { assert.notEqual(value.phase, "purged", "obsolete handle awaited"); return value; });
  await source.PrepareMaps(id);
  const [ path, old ] = handles.entries().next().value;
  old.phase = "purged";
  const replacement = Object.assign(await original(path), { phase: "prepared", IsGood: () => true });
  handles.set(path, replacement);
  assert.equal(source.MapsWaiting(id, true), true);
  await source.PrepareMaps(id);
  assert.equal(source.MapsWaiting(id, true), false);
  assert.equal(source._options.get(id).maps.resources.get(path), replacement);
});

test("selection identity ignores recipe controls for named options", async t =>
{
  const { definition, sources } = await configured(t);
  const source = sources.get("topMiddle");
  definition.topMiddle.recipePath = "topmiddle/shirtaf01";
  definition.topMiddle.recipeVariation = "v1";
  assert.deepEqual(source.GetSelectionKey("shirtaf01_amarr"), []);
  assert.deepEqual(source.GetSelectionKey("recipe"), [ "topmiddle/shirtaf01", "v1" ]);
});
