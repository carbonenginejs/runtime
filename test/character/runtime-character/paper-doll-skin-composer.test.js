import test from "node:test";
import assert from "node:assert/strict";
import { CjsPaperDollComposition, CjsPaperDollDefinition, CjsPaperDollMaterialLayer, CjsPaperDollSkinComposer } from "../../../npm/dist/character/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const ROOT = "res:/graphics/character/female/paperdoll/skintone/basic/";
const FILES = [ "deteis_default.color", "deteis_light.color", "default.color", "colorize_head_l.png", "colorize_head_z.png",
  "colorize_body_l_512.png", "colorize_body_l.png", "colorize_body_z.png", "deteis.base", "nested/other.color", "skin.red" ].map(name => ROOT + name);
const PALETTE = [ [ .1, .2, .3, 1 ], [ .4, .5, .6, 1 ], [ .7, .8, .9, 1 ] ];

/** The parts library over FILES, with one palette's colours. */
function services(t)
{
  const fetched = [];
  const { paths } = installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", FILES.map(path => path.replace(/\.red$/u, ".black")),
    { overrides: { FetchColorAreas: async () => [ 1, 3 ], FetchPalette: async (path, options) => { fetched.push([ path, options ]); return { colors: PALETTE }; } } });
  return { paths, fetched };
}

/**
 * A compositor recording what the skin asks of it. Its effects are real Tr2Effects, returned through promises as
 * CjsPaperDollCompositor returns them (Copy and Colorized), so an effect used before it is awaited fails here too.
 */
class StubCompositor
{
  draws = [];
  made = 0;
  destructed = false;
  async Texture(path)
  {
    // A foundation map covers its whole atlas (2048x1024 head, 2048x2048 body at 4k); a skin detail is a 32x32 cutout
    // of half its atlas, with an alpha of 51/255 at every sampled texel.
    if (/_(head|body)_d\.dds$/.test(path)) return { path, cutoutX: 0, cutoutY: 0, cutoutWidth: 1, cutoutHeight: 1, width: 2048, height: path.includes("_head_") ? 1024 : 2048 };
    const data = new Uint8Array(32 * 32 * 4).fill(51);
    return { path, cutoutX: 0, cutoutY: 0, cutoutWidth: 1, cutoutHeight: .5, width: 32, height: 32, loadedBitmap: { GetMipRawData: () => data, GetPitch: () => 128 } };
  }
  async ColorAreas() { assert.fail("the compositor must not discover colour availability"); }
  async Copy(source) { const effect = new Tr2Effect(); effect.source = source; return effect; }
  async Colorized(detail, region, zone, zoneRegion, colors) { const effect = new Tr2Effect(); effect.detail = detail; CjsPaperDollMaterialLayer.setColors(effect, colors); return effect; }
  TargetTexture(width, height) { const index = this.made++; return { target: { index, width, height }, resource: { index } }; }
  Draw(target, width, height, value, region, clear = false) { this.draws.push({ target: target.index, width, height, value, region: Array.from(region), clear }); }
  Destruct() { this.destructed = true; }
}

function definition()
{
  const skin = { palette: ROOT + "deteis_light.color", enabled: true, configured: null, GetColors: () => PALETTE, Configure(...args) { this.configured = args; } };
  return { skin };
}

const foundation = id => ({ bindings: { head: { DiffuseMap: `res:/${id}_head_d.dds` }, body: { DiffuseMap: `res:/${id}_body_d.dds` } } });

async function prepared(t)
{
  const { fetched } = services(t);
  const build = { content: { root: "res:/graphics/character/female/paperdoll/", sex: "female" }, report: {}, CheckActive() {}, Ready: value => value };
  const composition = new CjsPaperDollComposition(null, new AbortController().signal);
  const compositor = composition.compositor = new StubCompositor();
  const skin = new CjsPaperDollSkinComposer(composition, build);
  const doll = definition(), notes = [], body = [ { SetResource(value) { this.bound = value; } } ];
  const foundations = new Map([ [ "a", foundation("a") ] ]);
  await skin.Prepare(doll, foundation("a"), foundations, body, message => notes.push(message));
  return { skin, composition, compositor, doll, notes, body, build, foundations, fetched };
}

test("listFiles lists a directory from the index, each stored .black under its own name, sorted (Graphene's ListResourceFiles moved)", t =>
{
  const { paths } = services(t);
  const listed = CjsPaperDollDefinition.listFiles(ROOT);
  assert.ok(listed.includes(ROOT + "skin.black") && !listed.includes(ROOT + "skin.red"));
  assert.deepEqual(listed, [ ...listed ].sort());
  assert.deepEqual(CjsPaperDollDefinition.listFiles(ROOT, paths), listed, "an explicit paths service lists the same");
});

test("Prepare configures the skin from the folder's palettes and the library's final colour areas, and draws the initial skin", async t =>
{
  const { compositor, doll, build, fetched } = await prepared(t);
  const [ options, values ] = doll.skin.configured;
  assert.deepEqual(values, { option: "basic" });
  assert.equal(options[0].defaultPalette, undefined, "no code-picked palette: the character factory's defaults set it");
  assert.deepEqual(options[0].colorAreas, [ 1, 3 ], "the library's final supported slots are authoritative");
  assert.deepEqual(build.report.skin.colorAreas, [ 1, 3 ]);
  assert.equal("colorAreas" in build.report.skin.regions.head, false, "no invented per-region availability");
  assert.equal(compositor.draws[1].value.FindParameterByName("Color2"), null, "initial and captured values cannot enable unsupported slot 2");
  assert.deepEqual(options[0].palettes.map(value => value.name), [ "default", "deteis_default", "deteis_light" ], "raw records, nested palettes left out; the panel labels them");
  assert.deepEqual(fetched, [], "no palette is read: the paint starts neutral");
  assert.equal(build.report.skin.regions.body.detail, ROOT + "colorize_body_l.png", "the setting's tier, falling back to the unsuffixed map");
  // Head then body: the base copy cleared into the target, then the colourised layer over the detail's cutout.
  assert.deepEqual(compositor.draws.map(draw => [ draw.width, draw.height, draw.clear ]), [ [ 2048, 1024, true ], [ 2048, 1024, false ], [ 2048, 2048, true ], [ 2048, 2048, false ] ]);
  assert.deepEqual(compositor.draws[1].region, [ 0, 0, 1, .5 ]);
  assert.ok(Math.abs(compositor.draws[0].value.FindParameterByName("AlphaMultiplier").GetValue() - 51 / 255) < 1e-6, "the base takes the detail's median alpha under a skin option");
});

test("Apply draws into the other target each time, binds the body base and reports the definition's skin", async t =>
{
  const { skin, compositor, body, build, notes } = await prepared(t);
  const first = skin.bodyTexture;
  skin.Apply({ order: [ "skin" ], lists: { order: [ "skin" ] }, skin: { option: "basic", colors: PALETTE } });
  assert.notEqual(skin.bodyTexture, first);
  assert.equal(compositor.draws.at(-1).value.FindParameterByName("Color2"), null, "an edit retains its raw value without writing an unsupported slot");
  assert.equal(body[0].bound, skin.bodyTexture);
  assert.deepEqual(Array.from(compositor.draws.at(-1).value.FindParameterByName("Color1").value), PALETTE[0].map(Math.fround));
  skin.Apply({ order: [ "skin" ], lists: { order: [ "skin" ] }, skin: { option: "", colors: PALETTE } });
  assert.equal(skin.bodyTexture, first, "two targets, alternating");
  assert.equal(compositor.draws.at(-1).clear, true, "no option: the base only");
  assert.equal(compositor.draws.at(-1).value.FindParameterByName("AlphaMultiplier").GetValue(), 1);
  assert.equal(build.report.skin.updates, 2);
  assert.equal(build.report.skin.selected, ROOT + "deteis_light.color");
  assert.deepEqual(notes, [ "skin palette applied", "skin palette applied" ]);
});

test("a foundation is copied once, selected for the next apply, and an unprepared one is refused; Destruct releases the compositor", async t =>
{
  const { skin, composition, compositor, build, foundations } = await prepared(t);
  foundations.set("b", foundation("b"));
  await skin.PrepareFoundation("b", foundation("b"));
  await skin.PrepareFoundation("b", foundation("b"));
  skin.SelectFoundation("b");
  assert.equal(build.report.skin.foundation, "b");
  assert.equal(build.report.skin.regions.head.base, "res:/b_head_d.dds");
  skin.Apply({ order: [ "skin" ], lists: { order: [ "skin" ] }, skin: { option: "basic", colors: PALETTE } });
  assert.equal(compositor.draws.at(-2).value.source.path, "res:/b_body_d.dds");
  assert.throws(() => skin.SelectFoundation("c"), /Unprepared skin foundation c/);
  composition.Destruct();
  assert.equal(compositor.destructed, true);
});
