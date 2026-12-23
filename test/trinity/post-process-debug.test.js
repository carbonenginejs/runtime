// Tr2PostProcessRenderer's debug views: ApplyBloom's debug arm (cpp:330-341), RenderBloom's debug passes and
// RenderBloomDebug (cpp:1049-1190), and RenderDynamicExposureDebug (cpp:1289-1330), each driven through fakes.
import assert from "node:assert/strict";
import test from "node:test";
import {
  Tr2PostProcessRenderer,
  Tr2PPBloomEffect,
  Tr2RenderUtils,
  Tr2Renderer,
  TriTextureParameter
} from "../../npm/dist/trinity/index.js";
import { TriDebugFont, TriDebugFontStyle } from "../../npm/dist/trinity/core/index.js";
import { ALResult } from "../../npm/dist/trinityal/index.js";

const { BloomDebugMode } = Tr2PostProcessRenderer;

/** An effect recording every call as [name, ...args] into its own `calls`. */
function fakeEffect(name)
{
  const calls = [];
  return new Proxy({ name, calls }, {
    get: (target, key) => key in target ? target[key] : (...args) => { calls.push([ key, ...args ]); }
  });
}

/** A texture of the given size, named for the assertions. */
function texture(name, width, height)
{
  return { name, GetWidth: () => width, GetHeight: () => height, GetFormat: () => "format" };
}

/** A pooled handle holding `value`. */
function handle(value)
{
  return { value, Get: () => value, IsValid: () => true };
}

test("ApplyBloom's debug arm sets BlitOriginal to its own texture parameter's provider", () =>
{
  const bloom = new Tr2PPBloomEffect();
  const parameter = new TriTextureParameter();
  const provider = {};
  parameter.GetResource = () => provider;

  const effect = fakeEffect("tonemapping");
  effect.calls.length = 0;
  const withParameter = new Proxy(effect, { get: (target, key) => key === "GetResourceByName" ? () => parameter : target[key] });
  Tr2PostProcessRenderer.applyBloom(bloom, withParameter, true, BloomDebugMode.BLOOM_DEBUG_ALL);
  assert.deepEqual(effect.calls.at(-1), [ "SetParameter__TextureProvider", "BlitOriginal", provider ]);

  // No mode, or a BlitOriginal that is not a TriTextureParameter, leaves it alone.
  for (const [ resource, mode ] of [ [ parameter, BloomDebugMode.BLOOM_DEBUG_NONE ], [ {}, BloomDebugMode.BLOOM_DEBUG_ALL ], [ null, BloomDebugMode.BLOOM_DEBUG_STEP1 ] ])
  {
    effect.calls.length = 0;
    const other = new Proxy(effect, { get: (target, key) => key === "GetResourceByName" ? () => resource : target[key] });
    Tr2PostProcessRenderer.applyBloom(bloom, other, true, mode);
    assert.equal(effect.calls.some(call => call[0] === "SetParameter__TextureProvider"), false);
  }
});

test("GetBloomDebugShaderOptionValue names each mode's shader option (cpp:73-94)", () =>
{
  const values = Object.values(BloomDebugMode).map(mode => Tr2PostProcessRenderer.getBloomDebugShaderOptionValue(mode));
  assert.deepEqual(values, [ "BLOOM_DEBUG_OFF", "BLOOM_DEBUG_MODE_ALL", "BLOOM_DEBUG_MODE_1", "BLOOM_DEBUG_MODE_2", "BLOOM_DEBUG_MODE_3", "BLOOM_DEBUG_MODE_4", "BLOOM_DEBUG_MODE_5", "BLOOM_DEBUG_MODE_6" ]);
});

test("RenderBloom with a debug mode keeps the downsamples and returns RenderBloomDebug's view", t =>
{
  const renderer = new Tr2PostProcessRenderer();
  renderer.useNewBloom = true;
  renderer.bloomDebugMode = BloomDebugMode.BLOOM_DEBUG_ALL;
  for (const slot of [ "_downSamplerLuminancePreserve", "_downSampler", "_upsamplerHorizontal", "_upsamplerVertical" ]) renderer[slot] = fakeEffect(slot);
  const debugShader = fakeEffect("bloomDebugShader");
  renderer.bloomDebugShader = debugShader;

  const allocated = [], freed = [], draws = [];
  const pool = {
    GetTempTexture__Size: (name, size) => { allocated.push(name); return handle(texture(name, size.width, size.height)); },
    GetTempTexture__WidthHeight: (name, width, height) => { allocated.push(name); return handle(texture(name, width, height)); },
    Free: pooled => freed.push(pooled.value.name)
  };
  t.mock.method(renderer, "GetBlackTexture", () => handle(texture("black", 1, 1)));
  t.mock.method(renderer, "GetExposureBuffer", () => handle({ name: "exposure" }));
  t.mock.method(Tr2RenderUtils, "fillAndSetConstants", () => {});
  t.mock.method(Tr2PostProcessRenderer, "drawInto", (dest, _load, effect) => draws.push([ dest.name, effect.name ]));

  const scene = handle(texture("scene", 8, 8));
  const context = { GetEffectStateManager: () => ({ ApplyStandardStates() {} }), PushGpuMarker() {}, PopGpuMarker() {} };
  const bloom = new Tr2PPBloomEffect();
  bloom.luminanceThreshold = 0.5;
  const result = renderer.RenderBloom(scene, pool, context, bloom, null, { GetPerObjectPSStartRegister: () => 0 });

  // Steps at 4, 2 and 1 pixels; each gets its horizontal upsample texture as well (cpp:1035-1059).
  assert.deepEqual(allocated, [
    "Downsample_0", "Upsample_0", "Upsample_Horizontal_0",
    "Downsample_1", "Upsample_1", "Upsample_Horizontal_1",
    "Downsample_2", "Upsample_2", "Upsample_Horizontal_2",
    "Bloom Debug"
  ]);
  assert.deepEqual(draws, [
    [ "Downsample_0", "_downSamplerLuminancePreserve" ], [ "Downsample_1", "_downSampler" ], [ "Downsample_2", "_downSampler" ],
    [ "Upsample_Horizontal_2", "_upsamplerHorizontal" ], [ "Upsample_Horizontal_1", "_upsamplerHorizontal" ], [ "Upsample_Horizontal_0", "_upsamplerHorizontal" ],
    [ "Upsample_2", "_upsamplerVertical" ], [ "Upsample_1", "_upsamplerVertical" ], [ "Upsample_0", "_upsamplerVertical" ],
    [ "Bloom Debug", "bloomDebugShader" ]
  ]);
  assert.equal(result.value.name, "Bloom Debug");
  assert.deepEqual(freed.filter(name => name !== "exposure").sort(), [
    "Downsample_0", "Downsample_1", "Downsample_2", "Upsample_0", "Upsample_1", "Upsample_2",
    "Upsample_Horizontal_0", "Upsample_Horizontal_1", "Upsample_Horizontal_2", "black"
  ]);

  // The vertical pass reads each horizontal result (cpp:1121-1125).
  const verticalSources = renderer._upsamplerVertical.calls.filter(call => call[1] === "BlitCurrent" && call[2]).map(call => call[2].name);
  assert.deepEqual(verticalSources, [ "Upsample_Horizontal_2", "Upsample_Horizontal_1", "Upsample_Horizontal_0" ]);

  // RenderBloomDebug: the mode's option, the scene, and every step's two textures, empty past the last (cpp:1177-1183).
  const textures = Object.fromEntries(debugShader.calls.filter(call => call[0] === "SetParameter__TextureAL").map(call => [ call[1], call[2] ? call[2].name : null ]));
  assert.deepEqual(debugShader.calls[0], [ "SetOption", "BLOOM_DEBUG_MODE", "BLOOM_DEBUG_MODE_ALL" ]);
  assert.deepEqual(textures, {
    BlitCurrent: "scene",
    Downsample1: "Downsample_0", Upsample1: "Upsample_0",
    Downsample2: "Downsample_1", Upsample2: "Upsample_1",
    Downsample3: "Downsample_2", Upsample3: "Upsample_2",
    Downsample4: null, Upsample4: null, Downsample5: null, Upsample5: null, Downsample6: null, Upsample6: null
  });
});

test("RenderDynamicExposureDebug draws the overlay and prints the read-back exposure, and drops its shader when off", t =>
{
  const renderer = new Tr2PostProcessRenderer();
  const shader = fakeEffect("exposureDebug");
  renderer._dynamicExposureDebugShader = shader;

  const bytes = new Uint8Array(32);
  const floats = new DataView(bytes.buffer);
  floats.setFloat32(0, 0.18, true);
  floats.setFloat32(20, 0.05, true);
  floats.setFloat32(24, 4.5, true);
  let mapResult = ALResult.S_OK;
  const unmaps = [], freed = [], draws = [], prints = [];
  const buffer = { MapForReading: () => ({ result: mapResult, data: mapResult === ALResult.S_OK ? bytes : null }), UnmapForReading: () => unmaps.push(true) };
  const exposure = handle(buffer);
  t.mock.method(renderer, "GetExposureBuffer", () => exposure);
  t.mock.method(Tr2Renderer, "drawTexture__EffectTextureVertexCoords", (...args) => { draws.push(args); return true; });
  t.mock.method(Tr2Renderer, "printfImmediate__Rect", (...args) => prints.push(args));

  const pool = { Free: pooled => freed.push(pooled) };
  const context = { GetEffectStateManager: () => ({ GetViewport: () => ({ x: 10, y: 20, width: 100, height: 50 }) }), PushGpuMarker() {}, PopGpuMarker() {} };
  const histogram = { name: "histogram" };
  const settings = { debug: true, minLuminance: Math.E, maxLuminance: 1 };

  renderer.RenderDynamicExposureDebug(pool, context, settings, histogram);

  assert.deepEqual(shader.calls, [
    [ "SetParameter__BufferAL", "Exposure", buffer ],
    [ "SetParameter__BufferAL", "Histogram", histogram ],
    [ "SetParameter", "MinLuminance", 1 ],
    [ "SetParameter", "MaxLuminance", 0 ],
    [ "SetParameter__Vector2", "RectSize", [ -100, 15 ] ]
  ]);
  assert.deepEqual(draws, [ [ context, shader, null, [ 0, 0 ], [ 1, 1 ], [ 0, 0.7 ], [ 1, 1 ] ] ]);

  const rect = { left: 10, top: 55, right: 110, bottom: 70 };
  const small = TriDebugFont.TRI_DBG_FONT_SMALL;
  assert.deepEqual(prints, [
    [ context, small, rect, TriDebugFontStyle.TRI_DFS_CENTER, 0xff00ff00, "Middle gray: %.2f", Math.fround(0.18) ],
    [ context, small, rect, TriDebugFontStyle.TRI_DFS_LEFT, 0xff00ff00, "Min: %.2f", Math.fround(0.05) ],
    [ context, small, rect, TriDebugFontStyle.TRI_DFS_RIGHT, 0xff00ff00, "Max: %.2f", 4.5 ]
  ]);
  assert.equal(unmaps.length, 1);
  assert.deepEqual(freed, [ exposure ]);

  // A failed map prints nothing; the exposure handle still goes back.
  mapResult = ALResult.E_FAIL;
  renderer.RenderDynamicExposureDebug(pool, context, settings, histogram);
  assert.equal(prints.length, 3);
  assert.equal(unmaps.length, 1);
  assert.deepEqual(freed, [ exposure, exposure ]);

  // Off: the shader is dropped (cpp:1327-1330).
  settings.debug = false;
  renderer.RenderDynamicExposureDebug(pool, context, settings, histogram);
  assert.equal(renderer._dynamicExposureDebugShader, null);
  assert.equal(shader.calls.at(-1)[0], "Destruct");
});
