import assert from "node:assert/strict";
import test from "node:test";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { num } from "../../npm/dist/global/math/num.js";
import { EveSpotlightSet, EveSpotlightSetItem } from "../../npm/dist/trinity/index.js";

// EveSpotlightSet.AddToQuadRenderer (EveSpotlightSet.cpp:200-240): the glow and cone instance halves carry
// activation * intensity, which Carbon reads every frame. The buffers keep last frame's pack, so a change to any input
// of the bytes must pack again.

function makeRenderer()
{
  const quads = [];
  return { quads, AddQuads(key, bytes, count) { quads.push({ key, bytes: Uint8Array.from(bytes), count }); } };
}

function activationHalves(bytes)
{
  const view = new DataView(bytes.buffer);
  return view.getUint16(54, true);
}

test("a spotlight set packs again when only its intensity changes", () =>
{
  const set = new EveSpotlightSet();
  set.spotlightItems.push(new EveSpotlightSetItem());
  set.Rebuild();

  const renderer = makeRenderer();
  const world = mat4.create();
  set.AddToQuadRenderer(renderer, world, 1, 1, null, 0);
  assert.equal(activationHalves(renderer.quads[0].bytes), num.toHalfFloat(1), "glow activation at intensity 1");
  assert.equal(activationHalves(renderer.quads[1].bytes), num.toHalfFloat(1), "cone activation at intensity 1");

  set.intensity = 0.5;
  set.AddToQuadRenderer(renderer, world, 1, 1, null, 0);
  assert.equal(activationHalves(renderer.quads[2].bytes), num.toHalfFloat(0.5), "glow activation follows the intensity");
  assert.equal(activationHalves(renderer.quads[3].bytes), num.toHalfFloat(0.5), "cone activation follows the intensity");
});

test("an unchanged spotlight set hands the same bytes again", () =>
{
  const set = new EveSpotlightSet();
  set.spotlightItems.push(new EveSpotlightSetItem());
  set.Rebuild();

  const renderer = makeRenderer();
  const world = mat4.fromTranslation(mat4.create(), [ 1, 2, 3 ]);
  set.AddToQuadRenderer(renderer, world, 0.75, 2, null, 0);
  set.AddToQuadRenderer(renderer, world, 0.75, 2, null, 0);
  assert.deepEqual(renderer.quads[2].bytes, renderer.quads[0].bytes, "glow bytes");
  assert.deepEqual(renderer.quads[3].bytes, renderer.quads[1].bytes, "cone bytes");

  mat4.fromTranslation(world, [ 4, 5, 6 ]);
  set.AddToQuadRenderer(renderer, world, 0.75, 2, null, 0);
  assert.equal(new DataView(renderer.quads[4].bytes.buffer).getFloat32(12, true), 4, "a moved set packs its new translation");
});
