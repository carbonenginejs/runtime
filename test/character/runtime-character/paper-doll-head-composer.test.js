import test from "node:test";
import assert from "node:assert/strict";
import { CjsPaperDollComposition, CjsPaperDollDefinition, CjsPaperDollHeadComposer, CjsPaperDollInstance, CjsPaperDollMapDecalSource, PaperDollBlend, PaperDollTarget } from "../../../npm/dist/character/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";
import { Tr2Effect } from "../../../npm/dist/trinity/index.js";
import "../../support/frameLoop.js";

const ROOT = "res:/graphics/character/female/paperdoll/";

function makeupFixture(t, outputs = [ [ "head", "DiffuseMap" ] ])
{
  const composition = new CjsPaperDollComposition(null, new AbortController().signal), draws = [], bound = [];
  const c = composition.compositor;
  t.mock.method(c, "TargetTexture", () => ({ target: {}, resource: {} }));
  t.mock.method(c, "Draw", (...args) => draws.push(args));
  t.mock.method(c.blitter, "Destruct", () => {});
  t.after(() => composition.Destruct());
  for (const [ region, channel ] of outputs) composition.AddOutput({ target: PaperDollTarget.HEAD, region, channel,
    width: 16, height: 8, base: () => "base", consumers: [ resource => bound.push(resource) ] });
  return { composition, head: new CjsPaperDollHeadComposer(composition, {}), draws, bound };
}

test("makeup selectors run lazily only for head diffuse and receive the current captured value unchanged", t =>
{
  const f = makeupFixture(t, [ [ "body", "DiffuseMap" ], [ "head", "NormalMap" ], [ "head", "DiffuseMap" ] ]);
  const effect = {}, region = Float32Array.of(.25, .5, .5, .25), values = [];
  f.head.AddMakeupLayers("paint", value => { values.push(value); return { effect, region, writeRGBA: true }; });
  assert.deepEqual(values, []);
  const first = {}, second = {};
  for (const value of [ first, second ]) f.composition.Apply(PaperDollTarget.HEAD, { paint: value, lists: { order: [ "paint" ] } });
  assert.deepEqual(values, [ first, second ]);
  assert.equal(values[0], first);
  assert.equal(values[1], second);
  const layers = f.draws.filter(args => args[3] === effect);
  assert.equal(layers.length, 2);
  assert.ok(layers.every(args => args[4] === region));
  assert.ok(layers.every(args => args[6] === false), "makeup projection does not carry writeRGBA");
  assert.equal(f.bound.length, 6);
});

test("makeup source arrays retain ordered duplicates and project only effect and region", t =>
{
  const f = makeupFixture(t), region = [], a = { effect: {}, region, writeRGBA: true, extra: "discard" }, b = { effect: {}, region: [] };
  f.head.AddMakeupLayers("paint", () => ({ effect: "ignored outer", sources: [ a, { effect: null }, b, a, { effect: false } ] }));
  const layers = f.composition._sources.get("paint").GetLayers({}, "head", "DiffuseMap");
  assert.deepEqual(layers.map(layer => Object.keys(layer).sort()), [ [ "effect", "region" ], [ "effect", "region" ], [ "effect", "region" ] ]);
  assert.notEqual(layers[0], a);
  assert.equal(layers[0].effect, a.effect);
  assert.equal(layers[0].region, a.region);
  assert.notEqual(layers[0], layers[2]);
  f.composition.Render(PaperDollTarget.HEAD, { paint: {}, lists: { order: [ "paint" ] } });
  assert.deepEqual(f.draws.slice(1).map(args => args[3]), [ a.effect, b.effect, a.effect ]);
});

test("falsy makeup selections and empty source arrays draw nothing while null sources use the single layer", t =>
{
  const f = makeupFixture(t), effect = {}, region = [];
  let selected;
  f.head.AddMakeupLayers("paint", () => selected);
  for (const value of [ undefined, null, false, 0, { effect: null }, { effect, region, sources: [] } ])
  {
    selected = value;
    f.draws.length = 0;
    f.composition.Render(PaperDollTarget.HEAD, { paint: {}, lists: { order: [ "paint" ] } });
    assert.deepEqual(f.draws.map(args => args[3]), [ "base" ]);
  }
  selected = { effect, region, sources: null };
  f.draws.length = 0;
  f.composition.Render(PaperDollTarget.HEAD, { paint: {}, lists: { order: [ "paint" ] } });
  assert.equal(f.draws[1][3], effect);
  assert.equal(f.draws[1][4], region);
});

test("makeup preserves source conflicts, selector failures and malformed source errors without partial layer draws", t =>
{
  const f = makeupFixture(t), failure = Error("selection failed"), direct = { GetLayers: () => [] };
  f.composition.SetSource("direct", direct);
  assert.throws(() => f.head.AddMakeupLayers("direct", () => []), error => error.message === "direct has a runtime source");
  assert.equal(f.composition._sources.get("direct"), direct);
  let selected = () => { throw failure; };
  f.head.AddMakeupLayers("paint", value => selected(value));
  const render = () => f.composition.Apply(PaperDollTarget.HEAD, { paint: {}, lists: { order: [ "paint" ] } });
  assert.throws(render, error => error === failure);
  assert.deepEqual(f.bound, []);
  for (const sources of [ [ { effect: {}, region: [] }, null ], {} ])
  {
    selected = () => ({ sources });
    f.draws.length = 0;
    assert.throws(render, TypeError);
    assert.deepEqual(f.draws.map(args => args[3]), [ "base" ]);
    assert.deepEqual(f.bound, []);
  }
});
const SCAR = ROOT + "scars/head/heroscar01/";
const FRECKLES = ROOT + "makeup/freckles/freckles_01/";
const AUG = ROOT + "makeup/augmentations/face_paint/";
const FILES = [
  SCAR + "types/heroscar01_v0.type", SCAR + "types/heroscar01_v1.type",
  SCAR + "comp_head_d.png", SCAR + "comp_head_d_256.dds", SCAR + "comp_head_mn.png", SCAR + "comp_head_tn.png", SCAR + "comp_head_s.png",
  SCAR + "v1/comp_head_d.png",
  FRECKLES + "types/freckles_01.type", FRECKLES + "comp_head_d.png", FRECKLES + "comp_body_d.png",
  AUG + "types/face_paint_v0.type", AUG + "comp_head_d.png", AUG + "comp_head_n.png", AUG + "metadata.yaml"
];

/** The parts library over FILES (its types name their folder and the variation their name ends in). */
function services(t)
{
  installPartsLibrary(t, ROOT, FILES, {
    text: { [AUG + "metadata.yaml"]: "!!python/object:paperDoll.AvatarPartMetaData\ndependantModifiers: null\noccludesModifiers: [accessories/browbase###0.5, accessories/browbase]\n" }
  });
}

/** A compositor recording draws and how each layer was made. */
class StubCompositor
{
  draws = [];
  finished = [];
  made = 0;
  async Texture(path)
  {
    const small = !path.endsWith("comp_head_s.png") && !path.includes("_base");
    return { path, cutoutX: 0, cutoutY: 0, cutoutWidth: small ? .25 : 1, cutoutHeight: small ? .125 : 1, width: 512, height: small ? 128 : 1024 };
  }
  effect(kind, source, mask = null) { const effect = new Tr2Effect(); Object.assign(effect, { kind, source, mask }); return effect; }
  async Copy(source) { const effect = this.effect("copy", source); effect.bound = null; effect.GetResourceByName = () => ({ SetResource: value => { effect.bound = value; } }); return effect; }
  async Simple(source, region, mask = source) { return this.effect("simple", source, mask === source ? null : mask); }
  async Twist(source) { return this.effect("twist", source); }
  async MaskedNormal(source) { return this.effect("masked", source); }
  TargetTexture(width, height, mips) { const index = this.made++; return { target: { index, width, height, mips }, resource: { index } }; }
  Draw(target, width, height, value, region, clear = false) { this.draws.push({ target: target.index, value, region: Array.from(region), clear }); }
  Finish(target) { this.finished.push(target.index); }
}

async function prepared(t)
{
  services(t);
  const build = { content: { root: ROOT, sex: "female" }, report: {}, CheckActive() {}, Ready: value => value };
  const composition = new CjsPaperDollComposition(null, new AbortController().signal);
  const compositor = composition.compositor = new StubCompositor();
  const definition = new CjsPaperDollDefinition();
  const decals = await CjsPaperDollMapDecalSource.prepareAll(composition, definition, build);
  return { build, composition, compositor, definition, decals };
}

const short = path => path.slice(ROOT.length);

test("prepareAll makes a source for each part whose class blends as a decal; every part starts with no option, off", async t =>
{
  const { composition, definition, decals } = await prepared(t);
  assert.deepEqual([ ...decals.keys() ].sort(), [ "aging", "augmentations", "freckles", "scarring", "scars" ]);
  assert.ok([ ...decals.keys() ].every(name => definition[name].constructor.blend === PaperDollBlend.DECAL));
  assert.ok(composition.HasSource("scars") && composition.HasSource("freckles"));
  assert.deepEqual(definition.scars.GetOptions().map(option => option.id), [ "heroscar01_v0", "heroscar01_v1" ], "an option is its type file's name");
  assert.equal(definition.scars.option, "", "no code-picked option: the character factory's defaults set what starts on");
  assert.equal(definition.scars.enabled, false);
  assert.equal(definition.freckles.enabled, false);
});

test("a scar draws its masked normal before its twist, and its specular through its diffuse alpha at the diffuse's cutout", async t =>
{
  const { decals } = await prepared(t);
  const scars = decals.get("scars");
  await scars.Prepare("heroscar01_v0");
  const value = { option: "heroscar01_v0" };
  assert.deepEqual(scars.GetLayers(value, "head", "NormalMap").map(layer => layer.effect.kind), [ "masked", "twist" ]);
  const [ diffuse ] = scars.GetLayers(value, "head", "DiffuseMap"), [ specular ] = scars.GetLayers(value, "head", "SpecularMap");
  assert.equal(short(diffuse.effect.source.path), "scars/head/heroscar01/comp_head_d.png", "the png, not the legacy dds");
  assert.equal(short(specular.effect.source.path), "scars/head/heroscar01/comp_head_s.png");
  assert.equal(specular.effect.mask, diffuse.effect.source, "masked by the diffuse");
  assert.deepEqual(Array.from(specular.region), Array.from(diffuse.region), "placed at the diffuse's cutout, not its own full one");
  assert.deepEqual(scars.GetLayers(value, "body", "DiffuseMap"), []);
});

test("a variation's maps replace the part folder's of the same name; the others stay", async t =>
{
  const { decals } = await prepared(t);
  const scars = decals.get("scars");
  await scars.Prepare("heroscar01_v1");
  const value = { option: "heroscar01_v1" };
  assert.equal(short(scars.GetLayers(value, "head", "DiffuseMap")[0].effect.source.path), "scars/head/heroscar01/v1/comp_head_d.png");
  assert.equal(short(scars.GetLayers(value, "head", "SpecularMap")[0].effect.source.path), "scars/head/heroscar01/comp_head_s.png");
  assert.equal(scars.GetLayers(value, "head", "SpecularMap")[0].effect.mask.path.endsWith("v1/comp_head_d.png"), true, "masked by the variation's diffuse");
});

test("an augmentation draws its normal through its diffuse, and its option reports its path and what its metadata occludes", async t =>
{
  const { definition, decals } = await prepared(t);
  const augmentations = decals.get("augmentations");
  const record = await definition.augmentations.ResolveOption("face_paint_v0");
  assert.equal(record.path, "makeup/augmentations/face_paint");
  assert.deepEqual(record.occludes, [ "accessories/browbase" ], "weights dropped, repeats merged");
  assert.ok(augmentations.IsPrepared("face_paint_v0"));
  const [ normal ] = augmentations.GetLayers({ option: "face_paint_v0" }, "head", "NormalMap");
  assert.equal(normal.effect.mask.path, AUG + "comp_head_d.png");
});

test("a composition row draws its base into its region and draws the ready list it names, as given", async t =>
{
  const { composition, compositor } = await prepared(t);
  const layer = name => ({ GetLayers: () => [ { effect: name, region: new Float32Array(4) } ] });
  for (const name of [ "a", "eyebrows", "b" ]) composition.SetSource(name, layer(name));
  composition.AddOutput({ target: PaperDollTarget.HEAD, region: "head", channel: "DiffuseMap", width: 4, height: 2, base: () => "base", baseRegion: () => Float32Array.of(.5, .5, .25, .25), list: "brow" });
  composition.Render(PaperDollTarget.HEAD, { order: [ "a", "eyebrows", "b" ], lists: { order: [ "a", "eyebrows", "b" ], brow: [ "b" ] } });
  assert.deepEqual(compositor.draws.map(draw => draw.value), [ "base", "b" ]);
  assert.deepEqual(compositor.draws[0].region, [ .5, .5, .25, .25 ]);
  assert.throws(() => composition.Render(PaperDollTarget.HEAD, { order: [ "a", "b" ], lists: { order: [ "a", "b" ] } }), /no ready list brow/);
  assert.throws(() => composition.GetOutput(PaperDollTarget.HEAD, "head", "DiffuseMap"), /No composition output/, "a row drawing another list is not an output");
});

test("the head composer sizes both outputs from the foundation's head diffuse, bases the face on the skin's head output and draws its first state", async t =>
{
  const { composition, compositor, definition } = await prepared(t);
  const skinRow = composition.AddOutput({ target: PaperDollTarget.SKIN, region: "head", channel: "DiffuseMap", width: 512, height: 256, base: () => "skin" });
  const brow = { effect: "carrier" }, bound = [], browBound = [];
  composition.SetSource("eyebrows", { GetLayers: (value, region) => region === "head" ? [ { effect: "brow paint", region: new Float32Array(4) } ] : [] });
  const head = new CjsPaperDollHeadComposer(composition, { Ready: value => value });
  await head.Prepare(definition, ROOT + "f_head_base.png", [ resource => bound.push(resource) ], {
    base: () => brow, region: () => Float32Array.of(.1, .1, .2, .2), consumers: [ resource => browBound.push(resource) ]
  });
  const rows = composition._rows.filter(row => row.target === PaperDollTarget.HEAD);
  assert.deepEqual(rows.map(row => [ row.width, row.height, row.mips, row.list ]), [ [ 512, 1024, true, "order" ], [ 512, 1024, true, "brow" ] ]);
  const faceBase = compositor.draws.find(draw => draw.value.kind === "copy");
  assert.equal(faceBase.value.bound, skinRow.buffers[skinRow.active].resource, "the face's base is the skin's head output");
  assert.equal(compositor.draws.filter(draw => draw.value === "brow paint").length, 1, "the brow paint draws on the face, not on the brow target");
  assert.equal(head.GetBrowTexture(), rows[1].buffers[rows[1].active].resource);
  assert.deepEqual([ bound.length, browBound.length ], [ 0, 0 ], "the first draw binds nothing");
  head.Apply(CjsPaperDollInstance.ready(definition, PaperDollTarget.HEAD));
  assert.deepEqual([ bound.length, browBound.length ], [ 1, 1 ]);
});
