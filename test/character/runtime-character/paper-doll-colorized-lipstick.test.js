import test from "node:test";
import assert from "node:assert/strict";
import { CjsPaperDollColorizedSource, CjsPaperDollDefinition } from "../../../npm/dist/character/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const ROOT = "res:/graphics/character/female/paperdoll/";
const LIP = ROOT + "makeup/lipstick/";
const FILES = [
  LIP + "lipstick_01/types/lipstick_01.type", LIP + "lipstick_01/colorize_head_l.png", LIP + "lipstick_01/colorize_head_z.png", LIP + "lipstick_01/comp_head_s.png",
  LIP + "lipstick_01/red_medium.color",
  // A style without a specular map, as every male lipstick is.
  LIP + "lipstick_02/types/lipstick_02.type", LIP + "lipstick_02/colorize_head_l.png", LIP + "lipstick_02/colorize_head_z.png", LIP + "lipstick_02/pink.color"
];

function services(t)
{
  const grey = () => [ 0, 1, 2 ].map(() => Float32Array.of(.5, .5, .5, 1));
  const overrides = {
    FetchPalette: async () => ({ colors: grey(), specularColors: grey() }),
    FetchMaterialMaskAreas__Zone: async () => [ 1 ]
  };
  installPartsLibrary(t, ROOT, FILES, { overrides });
}

/** A compositor recording each effect and the parameters set on it. */
class StubCompositor
{
  async Texture(path) { return { path, cutoutX: 0, cutoutY: 0, cutoutWidth: .25, cutoutHeight: .125, width: 256, height: 128 }; }
  effect(kind, source) { const effect = new Tr2Effect(); Object.assign(effect, { kind, source, recorded: {} }); effect.SetParameter = (name, value) => { effect.recorded[name] = value; }; effect.SetParameter__Vector4 = (name, value) => { effect.recorded[name] = Array.from(value); }; return effect; }
  async Colorized(detail) { return this.effect("colorized", detail); }
  async ColorizedMasked(source) { return this.effect("colorizedMasked", source); }
  async BlitIntoAlphaWithZones(source, region, zone, zoneRegion, detail, detailRegion, value) { const effect = this.effect("gloss", source); effect.initialGloss = Array.from(value); return effect; }
}

async function configured(t)
{
  services(t);
  const build = { content: { root: ROOT, sex: "female" }, CheckActive() {}, Ready: value => value };
  const definition = new CjsPaperDollDefinition();
  const source = new CjsPaperDollColorizedSource(new StubCompositor(), build, "lipstick");
  await source.Configure(definition);
  return { definition, source };
}

const specular = [ Float32Array.of(.1, .2, .3, 1.3), Float32Array.of(.4, .5, .6, 1.2), Float32Array.of(.7, .8, .9, 0) ];

test("a style with a specular map draws its specular colour and gloss in the applied palette's specular colours", async t =>
{
  const { definition, source } = await configured(t);
  await definition.lipstick.ResolveOption("lipstick_01");
  const value = { option: "lipstick_01", palette: LIP + "lipstick_01/red_medium.color", colors: specular, specularColors: specular };
  const [ colour, gloss ] = source.GetLayers(value, "head", "SpecularMap");
  assert.equal(colour.effect.kind, "colorizedMasked");
  assert.equal(colour.effect.source.path, LIP + "lipstick_01/comp_head_s.png");
  assert.deepEqual(colour.effect.recorded.Color1.map(v => Math.round(v * 10) / 10), [ .1, .2, .3, 1.3 ]);
  assert.equal(gloss.effect.kind, "gloss");
  assert.deepEqual(gloss.effect.initialGloss, [ 1, 0, 0, 0 ], "initial gloss uses final supported slots too");
  assert.equal(colour.effect.recorded.Color2, undefined);
  assert.equal(colour.effect.recorded.Color3, undefined);
  assert.deepEqual(gloss.effect.recorded.Color1.map(v => Math.round(v * 10) / 10), [ 1.3, 0, 0, 0 ], "only supported areas contribute their specular colour's W");
  assert.deepEqual(source.GetLayers({ ...value, palette: "" }, "head", "SpecularMap"), [], "custom colours: no palette, no specular");
  assert.equal(source.GetLayers(value, "head", "DiffuseMap").length, 1);
  assert.equal(source.GetLayers(value, "head", "DiffuseMap")[0].effect.recorded.Strength, undefined, "lipstick has no weight: full strength");
});

test("a style without a specular map draws its diffuse only (the male lipstick)", async t =>
{
  const { definition, source } = await configured(t);
  await definition.lipstick.ResolveOption("lipstick_02");
  const value = { option: "lipstick_02", palette: LIP + "lipstick_02/pink.color", colors: specular, specularColors: specular };
  assert.deepEqual(source.GetLayers(value, "head", "SpecularMap"), []);
  assert.equal(source.GetLayers(value, "head", "DiffuseMap").length, 1);
});


test("lipstick preparation stays unpublished if cancelled during its final gloss await", async t =>
{
  services(t);
  const controller = new AbortController();
  const build = {
    content: { root: ROOT, sex: "female" },
    CheckActive() { controller.signal.throwIfAborted(); },
    async Ready(value) { const result = await value; this.CheckActive(); return result; }
  };
  let entered, release;
  const started = new Promise(resolve => { entered = resolve; });
  const finish = new Promise(resolve => { release = resolve; });
  const compositor = new StubCompositor();
  const original = compositor.BlitIntoAlphaWithZones;
  compositor.BlitIntoAlphaWithZones = async (...args) =>
  {
    const effect = await original.apply(compositor, args);
    entered();
    await finish;
    return effect;
  };
  const definition = new CjsPaperDollDefinition();
  const source = new CjsPaperDollColorizedSource(compositor, build, "lipstick");
  await source.Configure(definition);
  const pending = definition.lipstick.ResolveOption("lipstick_01");
  await Promise.race([ started, pending ]);
  const value = { option: "lipstick_01", colors: specular, palette: "", specularColors: specular };
  assert.equal(source.IsPrepared("lipstick_01"), false, "diffuse cannot publish ahead of gloss");
  assert.deepEqual(source.GetLayers(value, "head", "DiffuseMap"), []);
  assert.deepEqual(source.Describe(), []);
  const reason = new Error("character replaced");
  controller.abort(reason);
  const rejected = assert.rejects(pending, error => error === reason);
  release();
  await rejected;
  assert.equal(source.IsPrepared("lipstick_01"), false);
  assert.deepEqual(source.GetLayers(value, "head", "DiffuseMap"), []);
  assert.deepEqual(source.Describe(), []);
});
