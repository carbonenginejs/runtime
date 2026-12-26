import { prepareResourceFixture, resourceIdentityFixture } from "../support/resourceFixtures.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2LightManager, TriFrustum } from "../../npm/dist/trinity/index.js";
import { CreateLightRecord } from "../../npm/dist/trinity/eve/lights/lightConversion.js";
import { Tr2LightProfileRes } from "../../npm/dist/trinity/resources/index.js";
import { CjsIESFormat } from "../../npm/dist/resource/formats/ies/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { ReflectionQuality } from "../../npm/dist/trinity/core/lighting/enums.js";
import { ShadowQuality } from "../../npm/dist/trinity/generated/trinityCore/enums.js";

/** A loaded light profile, as Carbon's m_lightProfile is a Tr2LightProfileRes. */
function profileResource()
{
  const numbers = [ 1, 100, 1, 2, 1, 1, 1, 0.2, 0.3, 0.4, 1, 0, 60, 0, 180, 0, 500, 0 ];
  const bytes = new TextEncoder().encode(`IESNA:LM-63-1995\nTILT=NONE\n${numbers.join(" ")}\n`);
  const payload = CjsIESFormat.read(bytes, { emit: "lightProfile" });
  const resource = resourceIdentityFixture(new Tr2LightProfileRes(), "res:/lights/profile-a.ies");
    resource.bitmap = Tr2LightProfileRes.bitmapFromBake(payload);
    resource._DoPrepare();
    return prepareResourceFixture(resource);
}

/** Decodes one IEEE binary16 half from its bits, for pack assertions. */
function fromHalf(bits)
{
  const sign = (bits & 0x8000) ? -1 : 1;
  const exponent = (bits >> 10) & 0x1F;
  const mantissa = bits & 0x3FF;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 0x1F) return mantissa ? NaN : sign * Infinity;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

/** A frustum double extending the real class, per the fixture rule. */
function makeFrustum({ visible = true, pixelSize = 100 } = {})
{
  return new (class extends TriFrustum
  {
    IsSphereVisible__CenterRadius()
    {
      return visible;
    }
    GetPixelSizeAccross__CenterRadius()
    {
      return pixelSize;
    }
    GetPixelSizeAccrossEst__CenterRadius()
    {
      return pixelSize;
    }
  })();
}

test("AddLight applies Carbon's gates, premultiply, and the shadow strip on its copy", () =>
{
  const manager = new Tr2LightManager();
  manager.SetViews([ makeFrustum() ], null);

  // Invalid flags (neither surfaces nor particles) are rejected first.
  const invalid = CreateLightRecord();
  invalid.flags = 0;
  invalid.color.set([ 1, 1, 1 ]);
  invalid.radius = 10;
  manager.AddLight(invalid);
  assert.equal(manager.GetLightData().length, 0);

  // Zero brightness and zero radius are rejected.
  const dark = CreateLightRecord();
  dark.flags = Tr2LightManager.FLAG_DEFAULT;
  dark.radius = 10;
  manager.AddLight(dark);
  const flat = CreateLightRecord();
  flat.flags = Tr2LightManager.FLAG_DEFAULT;
  flat.color.set([ 1, 0, 0 ]);
  manager.AddLight(flat);
  assert.equal(manager.GetLightData().length, 0);

  // A light far above the cutoff has dimming 1: colour is premultiplied by
  // exactly the radius (contract: a producer omitting the premultiply is dim by
  // a factor of its own radius).
  const record = CreateLightRecord();
  record.flags = Tr2LightManager.FLAG_DEFAULT | Tr2LightManager.FLAG_CASTS_SHADOWS;
  record.color.set([ 0.5, 0.25, 1 ]);
  record.radius = 4;
  record.position.set([ 1, 2, 3 ]);
  manager.AddLight(record);

  // Carbon strips the shadow flag from the view's copy and leaves the caller's record alone
  // (Tr2LightManager.cpp:440-458; g_useDynamicLightsShadows ships false).
  assert.equal(record.flags & Tr2LightManager.FLAG_CASTS_SHADOWS, Tr2LightManager.FLAG_CASTS_SHADOWS);

  const stored = manager.GetLightData()[0];
  assert.equal(stored.flags & Tr2LightManager.FLAG_CASTS_SHADOWS, 0);
  assert.notEqual(stored, record, "the manager copies; producers reuse scratch records");
  assert.deepEqual(Array.from(stored.color), [ 2, 1, 4 ]);
  record.position.set([ 9, 9, 9 ]);
  assert.deepEqual(Array.from(stored.position), [ 1, 2, 3 ], "deep copy, not aliased");
});

test("the frustum cull, cutoff, and fade band follow the contract", () =>
{
  const manager = new Tr2LightManager();
  manager.AdjustLightCutoff(1); // adjustedCutoff = 7

  manager.SetViews([ makeFrustum({ visible: false }) ], null);
  manager.AddPointLight([ 0, 0, 0 ], 5, [ 1, 1, 1 ]);
  assert.equal(manager.GetLightData().length, 0, "invisible sphere rejected");

  manager.SetViews([ makeFrustum({ pixelSize: 7 }) ], null);
  manager.AddPointLight([ 0, 0, 0 ], 5, [ 1, 1, 1 ]);
  assert.equal(manager.GetLightData().length, 0, "absent AT the cutoff (7px)");

  // The band sits ABOVE the cutoff: 7 + 2.5 = half brightness.
  manager.SetViews([ makeFrustum({ pixelSize: 9.5 }) ], null);
  manager.AddPointLight([ 0, 0, 0 ], 2, [ 1, 0.5, 0 ]);
  const dimmed = manager.GetLightData()[0];
  assert.ok(Math.abs(dimmed.color[0] - 1) < 1e-6, "1 * radius 2 * dimming 0.5");
  assert.deepEqual(Array.from(dimmed.direction), [ 1, 0, 0 ], "point default direction is (1,0,0), never zero");
});

test("scaleBrightness=false leaves the radius out of the fade (Tr2LightManager.cpp:396-399, 443-446)", () =>
{
  const manager = new Tr2LightManager();
  manager.AdjustLightCutoff(1); // adjustedCutoff = 7
  manager.SetViews([ makeFrustum({ pixelSize: 9.5 }) ], null); // dimming 0.5

  manager.AddPointLight([ 0, 0, 0 ], 2, [ 1, 0.5, 0 ], 0, Tr2LightManager.FLAG_DEFAULT, false);
  assert.ok(Math.abs(manager.GetLightData()[0].color[0] - 0.5) < 1e-6, "AddPointLight: 1 * dimming 0.5, no radius");

  const record = CreateLightRecord();
  record.position.set([ 0, 0, 0 ]);
  record.color.set([ 1, 1, 1 ]);
  record.radius = 4;
  record.flags = Tr2LightManager.FLAG_DEFAULT;
  manager.AddLight(record, false);
  assert.ok(Math.abs(manager.GetLightData()[1].color[0] - 0.5) < 1e-6, "AddLight: 1 * dimming 0.5, no radius");
  manager.AddLight(record);
  assert.ok(Math.abs(manager.GetLightData()[2].color[0] - 2) < 1e-6, "the default scales: 1 * radius 4 * dimming 0.5");
});

test("the lighting quality defaults to HIGH, and PackFlags puts the profile index above FLAG_BITS (h:163,266; cpp:227-230,358-366)", () =>
{
  const manager = new Tr2LightManager();
  assert.equal(manager.GetLightingQuality(), 2, "LightingQuality::HIGH");
  manager.SetLightingQuality(0);
  assert.equal(manager.GetLightingQuality(), 0);

  assert.equal(Tr2LightManager.FLAG_BITS, 4);
  assert.equal(Tr2LightManager.ANY_LIGHT_QUALITY, 0xff);
  assert.equal(Tr2LightManager.packFlags(0x1f, 3), 0x3f, "flags masked to four bits, profile index 3 << 4");
  assert.equal(Tr2LightManager.packFlags(1, 0x1000), 1, "the word is a uint16_t");
});

test("ResolveLightData keeps the sixteen largest volumetric lights and clears the losers' flag", () =>
{
  const manager = new Tr2LightManager();
  manager.SetViews([ makeFrustum({ pixelSize: 100 }) ], null);
  manager.AdjustLightCutoff(0);

  const records = [];
  for (let i = 0; i < 17; i++)
  {
    const record = CreateLightRecord();
    record.flags = Tr2LightManager.FLAG_DEFAULT | Tr2LightManager.FLAG_IS_VOLUMETRIC;
    record.color.set([ 1, 1, 1 ]);
    record.radius = 1 + i;
    manager.AddLight(record);
    records.push(record);
  }
  // Screen size ties (fixed pixelSize), so the sort is stable by insertion:
  // the seventeenth entry loses.
  const before = manager._views[0].GetDataRevision();
  manager.ResolveLightData();
  assert.equal(manager._views[0].GetDataRevision(), before + 1);
  assert.equal(manager.GetVolumetricLights().length, 16);
  const stored = manager.GetLightData();
  assert.equal(stored[16].flags & Tr2LightManager.FLAG_IS_VOLUMETRIC, 0, "loser flag cleared so shader and CPU agree");
  assert.equal(stored[0].flags & Tr2LightManager.FLAG_IS_VOLUMETRIC, Tr2LightManager.FLAG_IS_VOLUMETRIC);
});

test("the packed buffer carries the contract layout, including biased profile slots", () =>
{
  const manager = new Tr2LightManager();
  manager.SetViews([ makeFrustum() ], null);

  const profile = profileResource();
  const record = CreateLightRecord();
  record.flags = Tr2LightManager.FLAG_DEFAULT | Tr2LightManager.FLAG_IS_VOLUMETRIC;
  record.color.set([ 1, 1, 1 ]);
  record.radius = 2;
  record.position.set([ 10, 20, 30 ]);
  record.direction.set([ 0, 1, 0 ]);
  record.innerRadius = 0.5;
  record.outerAngle = 0.25;
  record.innerAngle = 0.75;
  record.projectionPlaneDistance = 1.25;
  record.lightProfile = profile;
  manager.AddLight(record);

  const second = CreateLightRecord();
  second.flags = Tr2LightManager.FLAG_DEFAULT;
  second.color.set([ 1, 1, 1 ]);
  second.radius = 1;
  second.lightProfile = profile;
  manager.AddLight(second);

  manager.ResolveLightData();
  assert.equal(manager.GetLightCount(), 2);
  const data = manager._views[0].GetLightBufferData();
  assert.equal(data.length, 24, "three RGBA32 texels per light");

  // Texel 0: position + radius.
  assert.deepEqual(Array.from(data.slice(0, 4)), [ 10, 20, 30, 2 ]);

  // Texel 1.w: innerRadius f16 low, flags u16 high with the profile slot
  // biased by one in bits 4-15 (both records share the profile's slice).
  const bits = new Uint32Array(data.buffer, data.byteOffset, data.length);
  assert.ok(Math.abs(fromHalf(bits[7] & 0xFFFF) - 0.5) < 1e-3, "innerRadius half");
  const flagsWord = bits[7] >>> 16;
  assert.equal(flagsWord & 0xF, Tr2LightManager.FLAG_DEFAULT | Tr2LightManager.FLAG_IS_VOLUMETRIC);
  const slot = profile.GetTextureIndex() + 1;
  assert.ok(slot > 0, "the profile took a slice");
  assert.equal(flagsWord >>> 4, slot, "the profile's slice, stored biased by one");
  assert.equal((bits[19] >>> 16) >>> 4, slot, "second record shares the slot");

  // Texel 2: direction halves, projection plane distance, angles, zeroed union.
  assert.ok(Math.abs(fromHalf(bits[8] >>> 16) - 1) < 1e-3, "direction.y");
  assert.ok(Math.abs(fromHalf(bits[9] >>> 16) - 1.25) < 1e-3, "projectionPlaneDistance");
  assert.ok(Math.abs(fromHalf(bits[10] & 0xFFFF) - 0.25) < 1e-3, "outerAngle");
  assert.ok(Math.abs(fromHalf(bits[10] >>> 16) - 0.75) < 1e-3, "innerAngle");
  assert.equal(bits[11], 0, "shadow union dead under the shipping pin");
});

test("Clear drops the views' records, and the pooled records drop the objects they named", () =>
{
  // This test also covered a frame-clock seam on the manager -
  // GetAnimationTime/SetAnimationTime, marked non-Carbon at its own site. The
  // clock lives on TriDevice, where Carbon keeps it, and the packed sets read
  // it through gTriDev as Tr2Renderer::GetAnimationTime does. Nothing in src
  // ever called the setter, so the five readers had been sampling a constant
  // zero; the seam is gone rather than rehomed.
  const manager = new Tr2LightManager();
  manager.SetViews([ makeFrustum() ], null);

  const light = {}, lightData = {}, profile = {};
  const record = CreateLightRecord();
  record.flags = Tr2LightManager.FLAG_DEFAULT;
  record.color.set([ 1, 1, 1 ]);
  record.radius = 1;
  record.owner = light;
  record.lightData = lightData;
  record.lightProfile = profile;
  manager.AddLight(record);
  const stored = manager.GetLightData()[0];
  assert.equal(stored.owner, light);

  // A light destroyed between frames: the pool reuses its record without keeping it.
  manager.Clear();
  assert.equal(manager.GetLightData().length, 0);
  assert.deepEqual([ stored.owner, stored.lightData, stored.lightProfile ], [ null, null, null ], "the pool holds no light");

  record.owner = null;
  record.lightData = null;
  record.lightProfile = null;
  manager.AddLight(record);
  assert.equal(manager.GetLightData()[0], stored, "the record is reused, not reallocated");
  assert.equal(stored.owner, null);
});

test("a gather before SetViews throws, rather than culling against no frustum", () =>
{
  const manager = new Tr2LightManager();
  const record = CreateLightRecord();
  record.flags = Tr2LightManager.FLAG_DEFAULT;
  record.color.set([ 1, 1, 1 ]);
  record.radius = 1;
  assert.throws(() => manager.AddLight(record), TypeError);
  assert.throws(() => manager.AddPointLight([ 0, 0, 0 ], 1, [ 1, 1, 1 ]), TypeError);
});

test("face views take only lights tagged for the reflection quality, strip shadows and keep their own limits (cpp:242-272, 412-462)", () =>
{
  const manager = new Tr2LightManager();
  manager.SetReflectionQuality(ReflectionQuality.HIGH);
  const views = manager.SetViews([ makeFrustum(), makeFrustum(), makeFrustum() ], null);
  assert.equal(views.length, 3);
  assert.equal(views[0], manager._views[Tr2LightManager.MAIN_VIEW], "the main view first");
  assert.deepEqual([ views[1]._reflection, views[1]._maxVolumetricLights, views[1]._maxShadowCastingLights, views[1]._indexBufferSize ],
    [ true, 16, 0, 1024 * 1024 ], "a face view's limits (cpp:34, 52, 258)");
  assert.equal(manager.SetViews([ makeFrustum(), makeFrustum(), makeFrustum() ], null), views, "one array, refilled");

  Tr2LightManager.useDynamicLightsShadows = true;
  manager.SetShadowQuality(ShadowQuality.SHADOW_HIGH, 1);
  manager.SetShadowQuality(ShadowQuality.SHADOW_HIGH, 2);
  try
  {
    const record = CreateLightRecord();
    record.flags = Tr2LightManager.FLAG_DEFAULT | Tr2LightManager.FLAG_CASTS_SHADOWS;
    record.color.set([ 1, 1, 1 ]);
    record.radius = 1;

    manager.AddLight(record);
    assert.deepEqual(views.map(view => view._lightData.length), [ 1, 0, 0 ], "untagged: the main view only (EnumFilter.h:59)");

    manager.AddLight(record, true, 1 << ReflectionQuality.LOW);
    assert.deepEqual(views.map(view => view._lightData.length), [ 2, 0, 0 ], "tagged for another quality");

    manager.AddLight(record, true, 1 << ReflectionQuality.HIGH);
    assert.deepEqual(views.map(view => view._lightData.length), [ 3, 1, 1 ], "tagged for this quality");
    assert.equal(views[0]._lightData[2].flags & Tr2LightManager.FLAG_CASTS_SHADOWS, Tr2LightManager.FLAG_CASTS_SHADOWS);
    assert.equal(views[1]._lightData[0].flags & Tr2LightManager.FLAG_CASTS_SHADOWS, 0, "a face view never keeps the shadow flag");
    assert.notEqual(views[1]._lightData[0], views[0]._lightData[2], "every view has its own copy");

    manager.AddPointLight([ 0, 0, 0 ], 1, [ 1, 1, 1 ]);
    assert.deepEqual(views.map(view => view._lightData.length), [ 4, 1, 1 ], "AddPointLight: the main view only (cpp:383)");

    manager.ResolveLightData();
    assert.deepEqual(views.map(view => view.GetLightCount()), [ 4, 1, 1 ], "every view packs its own lights");
  }
  finally
  {
    Tr2LightManager.useDynamicLightsShadows = false;
  }

  const face = views[1];
  manager.SetViews([ makeFrustum() ], null);
  assert.equal(manager._views.length, 1, "the list shrinks with the frustums");
  assert.equal(face._lightBuffer, null, "a dropped view is ended and lets go of its buffers (cpp:250-253)");
  assert.equal(face._indexBuffer, null);
});

test("BindViewBuffers points LightBuffer and LightIndexBuffer at the view's buffers (cpp:274-278)", () =>
{
  const manager = new Tr2LightManager();
  manager._lightBufferVariable = { value: null, SetValue(v) { this.value = v; } };
  manager._indexBufferVariable = { value: null, SetValue(v) { this.value = v; } };
  const views = manager.SetViews([ makeFrustum(), makeFrustum() ], null);
  manager.BindViewBuffers(views[1]);
  assert.equal(manager._lightBufferVariable.value, views[1]._lightBuffer);
  assert.equal(manager._indexBufferVariable.value, views[1]._indexBuffer);
  manager.BindViewBuffers(views[0]);
  assert.equal(manager._lightBufferVariable.value, views[0]._lightBuffer);
});

// The GPU half (Tr2LightManager.cpp:140-212, 370-440, 622-675):
// computelightlists builds the per-tile lists. Against a recording render
// context, with Tr2Renderer.runComputeShader replaced by a recorder. No GPU.

// An invertible projection and inverse view whose transposed inverses are
// exact in float32.
const PROJECTION = [ 2, 0, 0, 0, 0, 4, 0, 0, 0, 0, 1, 0, 3, 5, 7, 1 ];
const PROJECTION_INVERSE_TRANSPOSED = [ 0.5, 0, 0, -1.5, 0, 0.25, 0, -1.25, 0, 0, 1, -7, 0, 0, 0, 1 ];
const VIEW_INVERSE = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1 ];
const VIEW_INVERSE_TRANSPOSED = [ 1, 0, 0, 10, 0, 1, 0, 20, 0, 0, 1, 30, 0, 0, 0, 1 ];

/** A render context that records what the manager asks of it. */
function recordingContext({ width = 33, height = 17, compute = true } = {})
{
  const log = [];
  const buffers = [];
  const constants = { size: 0, usage: null, bytes: new Uint8Array(0) };
  return {
    log,
    buffers,
    constants,
    GetCaps: () => ({ SUPPORTS_COMPUTE: compute }),
    CreateBuffer(desc)
    {
      let bytes = null;
      const buffer = {
        GetDesc: () => desc,
        GetBytes: () => bytes,
        SetName() {},
        Destroy() {},
        // Mapped only for the light upload; the 32 MB index buffer never is.
        MapForWriting: () => ({ result: 0, data: (bytes ??= new Uint8Array(desc.count * desc.stride)) }),
        UnmapForWriting() {}
      };
      buffers.push(buffer);
      return buffer;
    },
    // The AL factory the by-value Tr2ConstantBufferAL asks for its
    // implementation (Tr2ConstantBufferAL.cpp:28-47).
    CreateConstantBuffer: (size, usage, initialData, implementationOnly) =>
    {
      assert.equal(implementationOnly, true, "the by-value handle asks for its implementation");
      constants.size = size;
      constants.usage = usage;
      constants.bytes = new Uint8Array(size);
      return { result: 0, implementation: {
        IsValid: () => constants.size > 0,
        GetSize: () => constants.size,
        Lock: () => ({ result: 0, data: constants.bytes }),
        Unlock: () => 0,
        GetMemoryClass: () => 1,
        Destroy() {}
      } };
    },
    SetConstants: (buffer, stage, register) => log.push([ "constants", stage, register ]),
    ClearUav: (buffer, values) => { log.push([ "clearUav", buffer.GetDesc().count, Array.from(values) ]); return 0; },
    GetEffectStateManager: () => ({ renderTargetWidth: width, renderTargetHeight: height }),
    GetProjection: () => PROJECTION,
    GetInverseViewTransform: () => VIEW_INVERSE,
    GetViewPosition: () => [ 10, 20, 30 ]
  };
}

/**
 * A manager prepared against `context`: OnPrepareResources reads the
 * main-thread context, which is pointed at the recorder's buffer and
 * constant creation for the call. The effect records its DepthMap binds.
 */
async function preparedManager(context)
{
  const { Tr2RenderContext_GetMainThreadRenderContext } = await import("../../npm/dist/trinity/core/index.js");
  const { Tr2Effect } = await import("../../npm/dist/trinity/index.js");
  const main = Tr2RenderContext_GetMainThreadRenderContext();
  const manager = new Tr2LightManager();
  manager._effect = new (class extends Tr2Effect
  {
    SetParameter__TextureAL(name, texture, uavMipLevel)
    {
      if (name === "DepthMap") context.log.push([ "depthMap", texture ]);
      super.SetParameter__TextureAL(name, texture, uavMipLevel);
    }
  })();
  const own = [ "CreateBuffer", "ClearUav", "GetCaps" ];
  const al = main.GetRenderContextAL();
  const factory = al.CreateConstantBuffer;
  for (const name of own) main[name] = context[name];
  // A handle's Create reaches the AL's factory (RenderContextALOf).
  al.CreateConstantBuffer = context.CreateConstantBuffer;
  try
  {
    assert.equal(manager._OnPrepareResources(), true);
  }
  finally
  {
    for (const name of own) delete main[name];
    al.CreateConstantBuffer = factory;
  }
  return manager;
}

/** Replaces Tr2Renderer.runComputeShader with a recorder for one test. */
async function recordCompute(t, log, answer = () => true)
{
  const { Tr2Renderer } = await import("../../npm/dist/trinity/core/index.js");
  const direct = Tr2Renderer.runComputeShader;
  Tr2Renderer.runComputeShader = (effect, ...args) =>
  {
    const call = typeof args[0] === "string" ? args.slice(0, 4) : args.slice(0, 3);
    log.push([ "dispatch", ...call ]);
    return answer(call);
  };
  t.after(() => { Tr2Renderer.runComputeShader = direct; });
}

/** Two lights packed into the main view, the second also lighting particles. */
function addTwoLights(manager)
{
  manager.SetViews([ makeFrustum() ], null);
  manager.AddPointLight([ 0, 0, 0 ], 10, [ 1, 1, 1 ]);
  manager.AddPointLight([ 5, 0, 0 ], 10, [ 1, 0, 0 ], 0, Tr2LightManager.FLAG_AFFECTS_SURFACES | Tr2LightManager.FLAG_AFFECTS_PARTICLES);
  manager.ResolveLightData();
  assert.equal(manager.GetLightCount(), 2);
}

test("_OnPrepareResources makes the main view's light, index and counter buffers (cpp:232-240, 763-776)", async () =>
{
  const { PixelFormat, Tr2CpuUsage, Tr2GpuUsage } = await import("../../npm/dist/trinityal/consts/index.js");
  const { Tr2ConstantUsageAL } = await import("../../npm/dist/trinityal/index.js");
  const context = recordingContext();
  const manager = await preparedManager(context);
  // ClearLightIndices (cpp:666): the whole index buffer, as a UAV.
  assert.deepEqual(context.log, [ [ "clearUav", 8 * 1024 * 1024, [ 0, 0, 0, 0 ] ], [ "depthMap", null ] ]);

  const [ light, index, counter ] = context.buffers.map(buffer => buffer.GetDesc());
  assert.deepEqual([ light.count, light.stride, light.cpuUsage ], [ 1024, 48, Tr2CpuUsage.WRITE_OFTEN ]);
  assert.equal(light.gpuUsage & Tr2GpuUsage.UNORDERED_ACCESS, 0);
  // INDEX_BUFFER_SIZE (cpp:33): 8M uint indices, written by the kernel.
  assert.deepEqual([ index.count, index.stride, index.cpuUsage ], [ 8 * 1024 * 1024, 4, Tr2CpuUsage.READ ]);
  assert.ok(index.gpuUsage & Tr2GpuUsage.UNORDERED_ACCESS);
  // LightIndexCount: one signed counter (cpp:665).
  assert.deepEqual([ counter.count, counter.format ], [ 1, PixelFormat.PIXEL_FORMAT_R32_SINT ]);
  assert.ok(counter.gpuUsage & Tr2GpuUsage.UNORDERED_ACCESS);
  // PerFrameData (cpp:50-64) is 176 bytes, ONE_SHOT.
  assert.deepEqual([ context.constants.size, context.constants.usage ], [ 176, Tr2ConstantUsageAL.ONE_SHOT ]);

  const view = manager._views[0];
  assert.equal(context.buffers[0], view._lightBuffer.GetGpuBuffer(0), "the buffers are the main view's");
  assert.ok(manager._effect.GetResourceByName("DepthMap"), "the depth map slot exists, empty");
});

test("UpdateLightBuffer counts the lights it uploads (cpp:490)", async () =>
{
  const { blue } = await import("../../npm/dist/blue/index.js");
  const { CcpStatistics } = await import("../../npm/dist/global/statistics/CcpStatistics.js");
  const entry = blue.statistics.Find("Trinity/Tr2LightManager/lightsGathered");
  const context = recordingContext();
  const manager = await preparedManager(context);
  addTwoLights(manager);
  CcpStatistics.Update();

  assert.equal(manager.UpdateLightBuffer(manager._views[0], context), true);
  CcpStatistics.Update();
  assert.equal(entry.GetValue(), 2);

  CcpStatistics.Update();
  assert.equal(entry.GetValue(), 0, "per frame");
});

test("UpdateLists fills PerFrameData, then runs Clear and one group per 16x16 tile with the depth map bound", async t =>
{
  const { ShaderType } = await import("../../npm/dist/trinityal/consts/index.js");
  const { PER_FRAME_PS } = await import("../../npm/dist/trinity/core/index.js");
  const context = recordingContext({ width: 33, height: 17 });
  const manager = await preparedManager(context);
  await recordCompute(t, context.log);
  addTwoLights(manager);
  context.log.length = 0;

  // The renderer's camera (Tr2LightManager.cpp:410-412).
  Tr2Renderer.SetProjectionTransform(PROJECTION);
  Tr2Renderer.SetViewTransform([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -10, -20, -30, 1 ]);
  const depthMap = { name: "depth" };
  const view = manager._views[0];
  assert.equal(manager.UpdateLists(view, depthMap, context), true);
  // The shared effect points at the view's buffers (cpp:504-507).
  assert.equal(manager._effect.GetResourceByName("LightBuffer").GetGpuBuffer(), view._lightBuffer);
  assert.equal(manager._effect.GetResourceByName("LightIndices").GetGpuBuffer(), view._indexBuffer);
  assert.equal(manager._effect.GetResourceByName("LightIndexCount").GetGpuBuffer(), view._indexBufferCounter);
  // 33x17 pixels round up to 3x2 tiles (cpp:513-514).
  assert.deepEqual(context.log, [
    [ "depthMap", depthMap ],
    [ "constants", ShaderType.COMPUTE_SHADER, PER_FRAME_PS ],
    [ "dispatch", "Clear", 1, 1, 1 ],
    [ "dispatch", 3, 2, 1 ],
    [ "depthMap", null ]
  ]);

  const bytes = context.constants.bytes;
  const floats = new Float32Array(bytes.buffer, 0, 44);
  const words = new Uint32Array(bytes.buffer, 0, 44);
  // + 0 folds the -0 Carbon's cofactor inverse produces into 0.
  assert.deepEqual(Array.from(floats.subarray(0, 16), v => v + 0), VIEW_INVERSE_TRANSPOSED);
  assert.deepEqual(Array.from(floats.subarray(16, 32), v => v + 0), PROJECTION_INVERSE_TRANSPOSED);
  assert.deepEqual(Array.from(floats.subarray(32, 35)), [ 10, 20, 30 ]);
  // width, height, tilesX, tilesY, lightCount, indexBufferSize.
  assert.deepEqual(Array.from(words.subarray(36, 42)), [ 33, 17, 3, 2, 2, 8 * 1024 * 1024 ]);
});

test("a failed dispatch clears the lists and unbinds the depth map; no lights clears without dispatching", async t =>
{
  const context = recordingContext();
  const manager = await preparedManager(context);
  await recordCompute(t, context.log, call => call[0] !== "Clear");
  addTwoLights(manager);
  context.log.length = 0;

  const depthMap = { name: "depth" };
  const view = manager._views[0];
  assert.equal(manager.UpdateLists(view, depthMap, context), false);
  assert.deepEqual(context.log.slice(-3), [
    [ "dispatch", "Clear", 1, 1, 1 ],
    [ "depthMap", null ],
    [ "clearUav", 8 * 1024 * 1024, [ 0, 0, 0, 0 ] ]
  ]);

  context.log.length = 0;
  manager.Clear(context);
  manager.ResolveLightData();
  assert.equal(manager.UpdateLists(view, depthMap, context), true);
  assert.deepEqual(context.log, [
    [ "clearUav", 8 * 1024 * 1024, [ 0, 0, 0, 0 ] ],
    [ "clearUav", 8 * 1024 * 1024, [ 0, 0, 0, 0 ] ]
  ], "Clear's clear, then UpdateLists' - no dispatch");
});

test("the process-wide manager publishes its buffers; on the stub device the GPU-writable buffers are refused, so no list is built", async () =>
{
  const { Tr2RenderContext_GetMainThreadRenderContext } = await import("../../npm/dist/trinity/core/index.js");
  const { Tr2VariableStore } = await import("../../npm/dist/trinity/core/index.js");
  const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
  renderContext.GetRenderContextAL().CreateDevice({ mode: { width: 64, height: 64 } });

  const manager = Tr2LightManager.getOrCreateInstance("res:/graphics/effect/managed/space/system/computelightlists.fx");
  assert.equal(Tr2LightManager.getInstance(), manager);
  assert.equal(Tr2LightManager.getOrCreateInstance("other"), manager, "one manager per process");
  assert.equal(manager._effect.GetEffectPathName(), "res:/graphics/effect/managed/space/system/computelightlists.fx");

  const store = Tr2VariableStore.globalStore();
  const view = manager._views[0];
  assert.equal(store.FindVariable("LightBuffer").GetValue(), view._lightBuffer, "the main view's buffers (cpp:169-170)");
  assert.equal(store.FindVariable("LightIndexBuffer").GetValue(), view._indexBuffer);
  // Tr2LightManager.cpp:171: the ITr2TextureProvider overload, so a texture variable naming the shared array.
  const { TriVariableContentType } = await import("../../npm/dist/trinity/generated/trinityCore/enums.js");
  const profiles = store.FindVariable("LightProfileArray");
  assert.equal(profiles.GetType(), TriVariableContentType.TRIVARIABLE_TEXTURE_RES);
  assert.equal(profiles.GetValue(), Tr2LightManager.getLightProfileArray());

  // Carbon's stub refuses a buffer nothing can write (Tr2BufferALStub.Create).
  assert.equal(view._lightBuffer.IsValid(), true);
  assert.equal(view._indexBuffer.IsValid(), false);
  assert.equal(view._indexBufferCounter.IsValid(), false);
  manager.Clear(renderContext);
  addTwoLights(manager);
  assert.equal(manager.UpdateLists(view, {}, renderContext), false);

  Tr2LightManager.deleteInstance();
  assert.equal(Tr2LightManager.getInstance(), null);
  assert.notEqual(store.FindVariable("LightBuffer").GetValue(), view._lightBuffer, "the globals stop naming the deleted manager's buffers");
  // ResetVariableStore (cpp:199) names the same live array again: it outlives every manager.
  assert.equal(store.FindVariable("LightProfileArray").GetValue(), Tr2LightManager.getLightProfileArray());
});

/** Read the native two-word linked list, rejecting cycles/out-of-range pointers. */
function chain(words, cursor)
{
  const result = [], seen = new Set();
  while (cursor)
  {
    assert.ok(cursor + 1 < words.length && !seen.has(cursor));
    seen.add(cursor);
    result.push(words[cursor]);
    cursor = words[cursor + 1];
  }
  return result;
}

/** Sets Tr2Renderer's view and projection for one test, restoring them after. */
function withCamera(t, view, projection)
{
  const oldView = Float32Array.from(Tr2Renderer.GetViewTransform()), oldProjection = Float32Array.from(Tr2Renderer.GetProjectionTransform());
  Tr2Renderer.SetViewTransform(view);
  Tr2Renderer.SetProjectionTransform(projection);
  t.after(() => { Tr2Renderer.SetViewTransform(oldView); Tr2Renderer.SetProjectionTransform(oldProjection); });
}

const IDENTITY = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ];

test("non-compute lists preserve native zero IDs, three heads and particle filtering", async t =>
{
  // An identity camera: both lights' spheres cover the whole NDC square.
  withCamera(t, IDENTITY, IDENTITY);
  const context = recordingContext({ compute: false });
  const manager = await preparedManager(context);
  await recordCompute(t, context.log, () => { throw new Error("CPU list must not dispatch"); });
  assert.equal(context.buffers.length, 2, "no UAV counter allocated");
  assert.equal(context.log.some(entry => entry[0] === "clearUav"), false);
  addTwoLights(manager);
  const view = manager._views[0];
  assert.equal(manager.UpdateLists(view, null, context), true);
  let buffer = context.buffers.at(-1);
  let words = new Uint32Array(buffer.GetBytes().buffer);
  assert.equal(words.length, 18 + 4 + 2, "six tiles, two main nodes, one particle node");
  for (let tile = 0; tile < 6; tile++)
  {
    assert.deepEqual(chain(words, words[tile * 3]), [0, 1]);
    assert.deepEqual(chain(words, words[tile * 3 + 1]), [0, 1]);
    assert.deepEqual(chain(words, words[tile * 3 + 2]), [1]);
  }
  const bytes = buffer.GetBytes();
  assert.equal(manager.UpdateLists(view, null, context), true);
  assert.equal(buffer.GetBytes(), bytes, "same topology reuses storage");
  context.GetEffectStateManager = () => ({ renderTargetWidth: 65, renderTargetHeight: 33 });
  assert.equal(manager.UpdateLists(view, null, context), true);
  words = new Uint32Array(context.buffers.at(-1).GetBytes().buffer);
  assert.equal(words[0], 45, "resize moves the chain after all fifteen headers");
  assert.deepEqual(chain(words, words[0]), [0, 1]);
  view._packedCount = 0;
  assert.equal(manager.UpdateLists(view, null, context), true);
  assert.ok(new Uint32Array(context.buffers.at(-1).GetBytes().buffer).every(value => value === 0));
  view._packedCount = 2;
  assert.equal(manager.UpdateLists(view, null, context), true);
  assert.deepEqual(chain(new Uint32Array(context.buffers.at(-1).GetBytes().buffer), 45), [0, 1]);
  context.GetEffectStateManager = () => ({ renderTargetWidth: 1000000, renderTargetHeight: 1000000 });
  assert.equal(manager.UpdateLists(view, null, context), false, "oversized headers fail and clear stale lights");
  assert.ok(new Uint32Array(context.buffers.at(-1).GetBytes().buffer).every(value => value === 0));
});

test("non-compute lists cull each tile against its side planes, drop lights behind the camera, and share equal sets", async t =>
{
  // Carbon DoUpdateLists' job (Tr2LightManager.cpp:401-435) without the depth range.
  Tr2Renderer.SetViewTransform(IDENTITY);
  Tr2Renderer.SetPerspectiveProjection__FovAspect(Math.PI / 2, 1, 1000, 2);
  const projection = Float32Array.from(Tr2Renderer.GetProjectionTransform());
  withCamera(t, IDENTITY, projection);
  // Ahead is whichever view-space z gives a positive clip w.
  const ahead = projection[11] ? 50 * Math.sign(projection[11]) : 50, w = projection[11] * ahead + projection[15];
  const xAt = ndc => (ndc * w - projection[8] * ahead - projection[12]) / projection[0];
  const context = recordingContext({ compute: false, width: 64, height: 32 });
  const manager = await preparedManager(context);
  await recordCompute(t, context.log, () => { throw new Error("CPU list must not dispatch"); });
  const view = manager.SetViews([ makeFrustum() ], null)[0];
  manager.AddPointLight([ xAt(-0.75), 0, ahead ], 1, [ 1, 1, 1 ]);
  manager.AddPointLight([ xAt(-0.75), 0, -ahead ], 1, [ 1, 1, 1 ]);
  manager.AddPointLight([ 0, 0, 0 ], 5000, [ 1, 1, 1 ], 0, Tr2LightManager.FLAG_AFFECTS_SURFACES | Tr2LightManager.FLAG_AFFECTS_PARTICLES);
  manager.ResolveLightData();
  assert.equal(manager.GetLightCount(), 3);
  const index = z => [ 0, 1, 2 ].find(i => view._packed[i * 12 + 2] === Math.fround(z) && view._packed[i * 12 + 3] === 1);
  const left = index(ahead), behind = index(-ahead), all = [ 0, 1, 2 ].find(i => view._packed[i * 12 + 3] === 5000);
  assert.equal(manager.UpdateLists(view, null, context), true);
  const words = new Uint32Array(context.buffers.at(-1).GetBytes().buffer);
  for (let tile = 0; tile < 8; tile++)
  {
    const column = tile % 4, expected = column === 0 ? [ left, all ].sort() : [ all ];
    assert.deepEqual(chain(words, words[tile * 3]).sort(), expected, `tile ${tile} opaque`);
    assert.deepEqual(chain(words, words[tile * 3 + 1]).sort(), expected, "depth-expanded is the same list without a depth range");
    assert.deepEqual(chain(words, words[tile * 3 + 2]), [ all ], "particles: only the particle light");
    assert.equal(chain(words, words[tile * 3]).includes(behind), false, "a sphere behind the camera meets no tile");
  }
  assert.equal(words[3 * 3 + 2], words[3 * 3], "equal sets share one chain");
  assert.equal(words.length, 24 + 2 * 3, "two distinct sets: three nodes after eight tiles' headers");
  const bytes = context.buffers.at(-1).GetBytes().slice();
  assert.equal(manager.UpdateLists(view, null, context), true);
  assert.deepEqual(context.buffers.at(-1).GetBytes(), bytes, "unchanged inputs do not rebuild");
  view._packed[left * 12] = xAt(0.75);
  assert.equal(manager.UpdateLists(view, null, context), true);
  const moved = new Uint32Array(context.buffers.at(-1).GetBytes().buffer);
  assert.deepEqual(chain(moved, moved[3 * 3]).sort(), [ left, all ].sort(), "a moved light rebuilds into its new column");
  assert.deepEqual(chain(moved, moved[0]), [ all ]);
});
