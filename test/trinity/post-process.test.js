import { composeStubResMan } from "../support/stubResMan.js";

// Texture parameters ask blue.resMan for their texture as Carbon asks BeResMan,
// which always answers with the typed resource; the stub does the same. Import
// declarations are hoisted, so this runs after every import in the file.
composeStubResMan();

import test from "node:test";
import nodeAssert from "node:assert/strict";
import {
  Tr2PPBloomEffect,
  Tr2PPDepthOfFieldEffect,
  Tr2PPGenericEffect,
  Tr2PPLutEffect,
  Tr2PPTaaEffect,
  Tr2PPTonemappingEffect,
  Tr2PostProcess,
  Tr2PostProcess2,
  Tr2PostProcessAttributes,
  Tr2PostProcessRenderer,
  Tr2SSAO
} from "../../npm/dist/trinity/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { MarkerTag } from "../support/markerTags.js";
const { fieldRow } = classRows(ClassInfo);


function assert(condition, message = "assertion failed")
{
  if (!condition) throw new Error(message);
}
function assertEquals(actual, expected, message)
{
  if (actual !== expected) throw new Error(message || `expected ${String(expected)}, got ${String(actual)}`);
}
function assertAlmostEquals(actual, expected, epsilon = 1e-6)
{
  if (Math.abs(actual - expected) > epsilon) throw new Error(`expected ${expected}, got ${actual}`);
}
function assertVector(actual, expected, epsilon = 1e-6)
{
  assertEquals(actual.length, expected.length);
  for (let index = 0; index < expected.length; index++) assertAlmostEquals(actual[index], expected[index], epsilon);
}

test("Tr2PostProcess owns Carbon's legacy stage graph", () =>
{
  const postProcess = new Tr2PostProcess();
  assertEquals(postProcess.stages.length, 0);
  postProcess.stages.push({ name: "stage" });
  assertEquals(postProcess.Initialize(), true);
  assertEquals(postProcess.stages.length, 1);
  assertEquals(getRegisteredConstructor("Tr2PostProcess"), Tr2PostProcess);
  assertEquals(MarkerTag("Tr2PostProcess", "Initialize"), "implemented");
});

test("post-process attributes expand Carbon's 114 attribute rows (of 115 with genericEffects)", () =>
{
  const attributes = new Tr2PostProcessAttributes();
  const expected = ["priority", "intensity"];
  for (const name of Tr2PostProcessAttributes.AttributeNames) expected.push(`${name}Enabled`, name);
  assertEquals(expected.length, 114);
  for (const name of expected)
  {
    assert(fieldRow(Tr2PostProcessAttributes, name), `missing schema field ${name}`);
  }
  assertEquals(fieldRow(Tr2PostProcessAttributes, "#NAME"), null);
  assertEquals(fieldRow(Tr2PostProcessAttributes, "Enabled"), null);
  assertEquals(attributes.priority, Tr2PostProcessAttributes.MEDIUM_PRIORITY);
  assert(attributes.prioritizedLuts instanceof Set);
  assertEquals(attributes.bloomSizeScale, 4);
  assertVector(attributes.bloomStepTint1, [0.3465, 0.3465, 0.3465, 0.3465]);
  assertVector(attributes.colorGain, [1, 1, 1]);
  assert(Tr2PostProcessAttributes.AttributeNames.every(name => attributes[`${name}Enabled`] === false));
});

test("Reset preserves Carbon's distinct color-correction enable policy", () =>
{
  const attributes = new Tr2PostProcessAttributes();
  attributes.signalLossIntensity = 0.8;
  attributes.signalLossIntensityEnabled = true;
  attributes.depthOfFieldForegroundBlurNeeded = true;
  attributes.Reset();
  assertEquals(attributes.signalLossIntensity, 0);
  assertEquals(attributes.signalLossIntensityEnabled, false);
  for (const name of ["whiteTemperature", "whiteTint", "colorSaturation", "colorContrast", "colorGamma", "colorGain", "colorOffset"])
  {
    assertEquals(attributes[`${name}Enabled`], true, `${name} should be enabled after Reset`);
  }
  // Native Reset does not touch this non-Blue attribute.
  assertEquals(attributes.depthOfFieldForegroundBlurNeeded, true);
});

test("post-process graph applies Carbon activity, quality, LUT, and mip-bias rules", () =>
{
  const graph = new Tr2PostProcess2();
  assertEquals(fieldRow(Tr2PostProcess2, "exposureAdjustment"), null);
  const bloom = new Tr2PPBloomEffect();
  graph.SetBloom(bloom);
  assertEquals(graph.GetBloomIfAvailable(Tr2PostProcess2.LOW), null);
  assertEquals(graph.GetBloomIfAvailable(Tr2PostProcess2.MEDIUM), bloom);
  bloom.display = false;
  assertEquals(graph.GetBloomIfAvailable(Tr2PostProcess2.HIGH), null);

  const generic = new Tr2PPGenericEffect();
  graph.SetGenericEffect(generic);
  // Tr2PPGenericEffect.h:32: m_quality = PostProcess::LOW, so every quality setting runs it.
  assertEquals(generic.quality, Tr2PostProcess2.LOW);
  assertEquals(graph.GetGenericEffectIfAvailable(Tr2PostProcess2.LOW), generic);
  generic.quality = Tr2PostProcess2.MEDIUM;
  assertEquals(graph.GetGenericEffectIfAvailable(Tr2PostProcess2.LOW), null);
  assertEquals(graph.GetGenericEffectIfAvailable(Tr2PostProcess2.MEDIUM), generic);

  const taa = new Tr2PPTaaEffect();
  graph.SetTaa(taa);
  assertEquals(graph.GetMipLodBias(), -1);
  taa.display = false;
  assertEquals(graph.GetMipLodBias(), 0);

  graph.lut = Object.assign(new Tr2PPLutEffect(), { influence: 0.7, path: "legacy" });
  graph.AddLut(Object.assign(new Tr2PPLutEffect(), { influence: 0.5, path: "b" }));
  graph.AddLut(Object.assign(new Tr2PPLutEffect(), { influence: 0.2, path: "a" }));
  assertEquals(graph.GetAvilableSortedLuts([]).map(item => item.path).join(","), "a,b,legacy");
  graph.ClearLuts();
  assertEquals(graph.luts.length, 0);
  assertEquals(graph.lut.path, "legacy");
});

test("priority blending rebuilds a device-free post-process graph", () =>
{
  const high = new Tr2PostProcessAttributes();
  high.Reset();
  high.priority = Tr2PostProcessAttributes.HIGH_PRIORITY;
  high.intensity = 0.25;
  high.bloomBrightnessEnabled = true;
  high.bloomBrightness = 4;
  high.grimePathEnabled = true;
  high.grimePath = "high";
  high.lutIntensityEnabled = true;
  high.lutIntensity = 1;
  high.lutPathEnabled = true;
  high.lutPath = "lut-high";

  const medium = new Tr2PostProcessAttributes();
  medium.Reset();
  medium.priority = Tr2PostProcessAttributes.MEDIUM_PRIORITY;
  medium.intensity = 1;
  medium.bloomBrightnessEnabled = true;
  medium.bloomBrightness = 2;
  medium.grimePathEnabled = true;
  medium.grimePath = "medium";
  medium.lutIntensityEnabled = true;
  medium.lutIntensity = 1;
  medium.lutPathEnabled = true;
  medium.lutPath = "lut-medium";

  const sources = [high, medium];
  assertAlmostEquals(Tr2PostProcessAttributes.Accumulate("bloomBrightness", sources), 2.5);
  assertEquals(Tr2PostProcessAttributes.Accumulate("grimePath", sources), "medium");

  const graph = new Tr2PostProcess2();
  Tr2PostProcessAttributes.MergeInto(graph, sources);
  assertAlmostEquals(graph.bloom.brightness, 2.5);
  assertEquals(graph.luts.length, 2);
  assertAlmostEquals(graph.luts.reduce((sum, lut) => sum + lut.influence, 0), 1);
  assert(graph.colorCorrection, "Reset defaults should always rebuild color correction");

  const observer = Tr2PostProcessAttributes.CreateDebugObserver();
  Tr2PostProcessAttributes.MergeInto(new Tr2PostProcess2(), sources, observer);
  const debug = observer.GetDict();
  assertEquals(Object.keys(debug).length, 57);
  assertAlmostEquals(debug.bloomBrightness.value, 2.5);
  assertEquals(debug.bloomBrightness.influencers.length, 2);
  assertAlmostEquals(debug.bloomBrightness.influencers[0].weight, 0.25);
  assertAlmostEquals(debug.bloomBrightness.influencers[1].weight, 0.75);
  assertEquals(debug.lutPath.value.length, 2);
});

for (const method of ["BeginAttribute", "Influence", "EndAttribute"])
{
  test(`post-process accumulation requires observer ${method}`, () =>
  {
    const source = new Tr2PostProcessAttributes();
    source.Reset();
    source.intensity = 1;
    source.bloomBrightnessEnabled = true;
    source.bloomBrightness = 2;
    source.lutPathEnabled = true;
    source.lutPath = "lut-contract";
    const operations = [
      observer => Tr2PostProcessAttributes.Accumulate("bloomBrightness", [source], false, observer),
      observer => Tr2PostProcessAttributes.AccumulateLuts([source], observer),
      observer => Tr2PostProcessAttributes.MergeInto(new Tr2PostProcess2(), [source], observer)
    ];
    for (const operation of operations)
    {
      const observer = Tr2PostProcessAttributes.CreateDebugObserver();
      observer[method] = undefined;
      nodeAssert.throws(() => operation(observer), TypeError,
        "PriorityBlend.h:293-295,330-332,344-346 guards the observer, never its methods");
    }
  });
}

test("post-process accumulation preserves null observers and real observer results", () =>
{
  const source = new Tr2PostProcessAttributes();
  source.Reset();
  source.intensity = 1;
  source.bloomBrightnessEnabled = true;
  source.bloomBrightness = 2;
  source.lutPathEnabled = true;
  source.lutPath = "lut-contract";
  const observer = Tr2PostProcessAttributes.CreateDebugObserver();
  const value = Tr2PostProcessAttributes.Accumulate("bloomBrightness", [source], false, observer);
  const luts = Tr2PostProcessAttributes.AccumulateLuts([source], observer);
  nodeAssert.equal(observer.GetDict().bloomBrightness.value, value);
  nodeAssert.deepEqual(observer.GetDict().lutPath.value, luts);
  for (const absent of [null, undefined])
  {
    nodeAssert.equal(Tr2PostProcessAttributes.Accumulate("bloomBrightness", [source], false, absent), value);
    nodeAssert.deepEqual(Tr2PostProcessAttributes.AccumulateLuts([source], absent), luts);
    nodeAssert.doesNotThrow(() => Tr2PostProcessAttributes.MergeInto(new Tr2PostProcess2(), [source], absent),
      "Tr2PostProcessAttributes.h:26 permits a null debug observer");
  }
});

test("FromPostProcess follows Carbon's sorted-LUT and extraction quirks", () =>
{
  const graph = new Tr2PostProcess2();
  graph.exposureAdjustment = 3;
  graph.AddLut(Object.assign(new Tr2PPLutEffect(), { influence: 0.8, path: "strong" }));
  graph.AddLut(Object.assign(new Tr2PPLutEffect(), { influence: 0.2, path: "weak" }));
  const attributes = new Tr2PostProcessAttributes();
  attributes.FromPostProcess(graph, Tr2PostProcessAttributes.UI_PRIORITY, 0.75);
  assertEquals(attributes.priority, Tr2PostProcessAttributes.UI_PRIORITY);
  assertEquals(attributes.intensity, 0.75);
  assertEquals(attributes.lutPath, "weak");
  assertEquals(attributes.lutIntensity, 0.2);
  assertEquals(attributes.exposureAdjustment, 0);
  assertEquals(attributes.exposureAdjustmentEnabled, false);
});

test("maintained post-process defaults match Carbon constructors", () =>
{
  const bloom = new Tr2PPBloomEffect();
  assertEquals(bloom.steps, 6);
  assertEquals(bloom.step6Size, 64);
  const taa = new Tr2PPTaaEffect();
  assertEquals(taa.quality, Tr2PPTaaEffect.TAA_HIGH);
  assertEquals(taa.IsActive(), true);
  taa.display = false;
  assertEquals(taa.IsActive(), false);
  const tonemapping = new Tr2PPTonemappingEffect();
  assertEquals(tonemapping.method, Tr2PPTonemappingEffect.Aces);
  assertEquals(tonemapping.useSweeteners, true);
  assertAlmostEquals(tonemapping.shoulderStrength, 0.125);
  assertAlmostEquals(tonemapping.whiteScale, 2.5);
  assertEquals(fieldRow(Tr2PPTonemappingEffect, "method")?.enumType, "trinity.TonemappingEffectMethodChooser");
  const depthOfField = new Tr2PPDepthOfFieldEffect();
  assertEquals(depthOfField.bokehShape, Tr2PPDepthOfFieldEffect.Disk);
  assertEquals(depthOfField.GetBokehShapeString(), "BOKEH_SHAPE_DISK");
  assertEquals(
    Tr2PPDepthOfFieldEffect.BokehShapeStrings[Tr2PPDepthOfFieldEffect.Heart],
    "BOKEH_SHAPE_HEART"
  );
  depthOfField.bokehShape = -1;
  assertEquals(depthOfField.GetBokehShapeString(), "BOKEH_SHAPE_DISK");
  depthOfField.scale = 1;
  assertEquals(depthOfField.IsActive(), false);
  Tr2PPDepthOfFieldEffect.postprocessDofEnabled = true;
  assertEquals(depthOfField.IsActive(), true);
  Tr2PPDepthOfFieldEffect.postprocessDofEnabled = false;
});

test("maintained SSAO owns Carbon quality state and leaves filtering explicit", () =>
{
  const ssao = new Tr2SSAO();
  assertEquals(ssao.enabled, true);
  assertEquals(ssao.quality, Tr2SSAO.SSAOQuality.HIGHEST);
  assertEquals(ssao.downsampled, false);
  assertEquals(ssao.zoomLevel, 5);
  assertEquals(ssao.radius, 6);
  assertEquals(ssao.shadowPower, 2.6);
  assertEquals(ssao.cortaoMipBias, -4);
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2SSAO, "shadowClamp")), "float32");

  ssao.Enable(false);
  assertEquals(ssao.enabled, false);
  ssao.SetQuality(Tr2SSAO.SSAOQuality.LOW, true);
  assertEquals(ssao.quality, Tr2SSAO.SSAOQuality.LOW);
  assertEquals(ssao.downsampled, true);
  assertEquals(MarkerTag("Tr2SSAO", "Enable"), "implemented");
  assertEquals(MarkerTag("Tr2SSAO", "SetQuality"), "implemented");
  assertEquals(MarkerTag("Tr2SSAO", "Filter"), "adapted");

  // Disabled: Carbon's empty texture (Tr2SSAO.cpp:87-90).
  assertEquals(ssao.Filter(null, null, null, null, false).IsValid(), false);

  // CORTAO off is the CACAO path, not ported: the disabled layer's empty texture, every frame, inside the "SSAO"
  // GPU region Carbon opens first (Tr2SSAO.cpp:92), which pushes and pops a marker on the context.
  ssao.Enable(true);
  ssao.cortaoEnabled = false;
  const markers = { PushGpuMarker() {}, PopGpuMarker() {} };
  assertEquals(ssao.Filter(null, null, null, markers, false).IsValid(), false);
  assertEquals(ssao.Filter(null, null, null, markers, false).IsValid(), false);
});

test("CORTAO's constants follow Carbon's lock block (Tr2SSAO.cpp:569-636)", () =>
{
  const ssao = new Tr2SSAO();
  const near = 1;
  const far = 1000;
  // A right-handed [0, 1] projection, Carbon's PerspectiveFovMatrix, in the
  // shared byte layout: _33 at 10 and _43 at 14.
  const yScale = 1 / Math.tan(Math.PI / 8);
  const projection = new Float32Array([
    yScale / 2, 0, 0, 0,
    0, yScale, 0, 0,
    0, 0, far / (near - far), -1,
    0, 0, (near * far) / (near - far), 0
  ]);
  // A view turning x into y, Carbon row-vector bytes, with a translation the
  // normal matrix must drop.
  const view = new Float32Array([
    0, 1, 0, 0,
    -1, 0, 0, 0,
    0, 0, 1, 0,
    5, 6, 7, 1
  ]);
  const bytes = new Uint8Array(176);
  const data = new DataView(bytes.buffer);

  Tr2Renderer.SetViewTransform(view);
  Tr2Renderer.SetProjectionTransform(projection);
  ssao._FillCortaoPerObjectData(data, 1920, 1080, 6, false, null);

  const float = offset => data.getFloat32(offset, true);

  assertVector([ float(0), float(4), float(8), float(12) ], [ 1920, 1080, 1 / 1920, 1 / 1080 ]);
  // Near and far are read from the back and front clip, so a reversed depth
  // linearises as 1/z = d * (1/near - 1/far) + 1/far.
  assertAlmostEquals(float(48), 1 / near - 1 / far, 1e-6);
  assertAlmostEquals(float(52), 1 / far, 1e-9);
  assertEquals(float(56), ssao.cortaoRadius);
  assertAlmostEquals(float(68), ssao.cortaoMipBias + Math.log2(projection[0] * 1920 * 0.5), 1e-5);

  // The shader decodes a [0, 1] normal with dot( float4( n, 1 ), row ) over
  // rows 6..8 (bytes 96..143): the encoded +x normal must come out as +y.
  const encoded = [ 1, 0.5, 0.5, 1 ];
  const row = offset => encoded.reduce((sum, value, index) => sum + value * float(offset + index * 4), 0);

  assertVector([ row(96), row(112), row(128) ], [ 0, 1, 0 ], 1e-6);
  assertEquals(data.getUint32(160, true), 6);
});

test("maintained post-process renderer owns quality and a ported Execute", () =>
{
  const renderer = new Tr2PostProcessRenderer();
  assertEquals(renderer.quality, Tr2PostProcessRenderer.Quality.HIGH);
  assertEquals(renderer.bloomDebugMode, Tr2PostProcessRenderer.BloomDebugMode.BLOOM_DEBUG_NONE);
  assertEquals(renderer.GetPostProcessingQuality(), Tr2PostProcessRenderer.Quality.HIGH);
  renderer.SetPostProcessingQuality(Tr2PostProcessRenderer.Quality.LOW);
  assertEquals(renderer.GetPostProcessingQuality(), Tr2PostProcessRenderer.Quality.LOW);
  assertEquals(MarkerTag("Tr2PostProcessRenderer", "GetPostProcessingQuality"), "implemented");
  assertEquals(MarkerTag("Tr2PostProcessRenderer", "SetPostProcessingQuality"), "implemented");
  assertEquals(MarkerTag("Tr2PostProcessRenderer", "Execute"), "adapted");
  // The passes still to port stay explicit; each runs only when the scene's
  // post process enables it (post-process-renderer.test.js runs the chain).
  assertEquals(MarkerTag("Tr2PostProcessRenderer", "RenderUpscaling"), "notImplemented");
});

test("CE-230: postprocessDofCarryForegroundBlur carries the authored foreground blur through the merge", () =>
{
  const post = new Tr2PostProcess2();
  const depthOfField = new Tr2PPDepthOfFieldEffect();
  depthOfField.scale = 2;
  depthOfField.foregroundBlurNeeded = true;
  post.SetDepthOfField(depthOfField);
  const merged = () =>
  {
    const source = new Tr2PostProcessAttributes();
    source.FromPostProcess(post, Tr2PostProcessAttributes.MEDIUM_PRIORITY, 1);
    const target = new Tr2PostProcess2();
    Tr2PostProcessAttributes.MergeInto(target, [ source ]);
    return target.depthOfField;
  };
  Tr2PPDepthOfFieldEffect.postprocessDofEnabled = true;
  try
  {
    // Carbon's: Set never copies m_foregroundBlurNeeded (Tr2PostProcessAttributes.cpp:438-444).
    assertEquals(merged().foregroundBlurNeeded, false);
    Tr2PPDepthOfFieldEffect.postprocessDofCarryForegroundBlur = true;
    assertEquals(merged().foregroundBlurNeeded, true);
    depthOfField.foregroundBlurNeeded = false;
    assertEquals(merged().foregroundBlurNeeded, false);
  }
  finally
  {
    Tr2PPDepthOfFieldEffect.postprocessDofEnabled = false;
    Tr2PPDepthOfFieldEffect.postprocessDofCarryForegroundBlur = false;
  }
});

test("the depth-of-field layers member reaches the merged effect only where a source turns it on", () =>
{
  const post = new Tr2PostProcess2();
  const depthOfField = new Tr2PPDepthOfFieldEffect();
  depthOfField.scale = 2;
  post.SetDepthOfField(depthOfField);
  const merge = observer =>
  {
    const source = new Tr2PostProcessAttributes();
    source.FromPostProcess(post, Tr2PostProcessAttributes.MEDIUM_PRIORITY, 1);
    const target = new Tr2PostProcess2();
    Tr2PostProcessAttributes.MergeInto(target, [ source ], observer);
    return target.depthOfField;
  };
  Tr2PPDepthOfFieldEffect.postprocessDofEnabled = true;
  try
  {
    const off = Tr2PostProcessAttributes.CreateDebugObserver();
    assertEquals(merge(off).transparentDepth, false);
    assertEquals("depthOfFieldTransparentDepth" in off.GetDict(), false, "off leaves the merge, debug included, Carbon's");
    depthOfField.transparentDepth = true;
    assertEquals(merge().transparentDepth, true);
  }
  finally
  {
    Tr2PPDepthOfFieldEffect.postprocessDofEnabled = false;
  }
});
