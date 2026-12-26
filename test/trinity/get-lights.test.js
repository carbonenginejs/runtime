// The GetLights family: the LightData->PerLightData conversion core
// (Tr2Light.cpp:37-80), Tr2Light::AddLight/SetBoneMatrix (cpp:98-149), the
// blink/fade/saturate helpers (EveSpaceObjectAttachmentUtils.cpp:9-75,
// Color_inline.h:161-172), the packed-set UpdateLights/GetLights pairs
// (EveSpriteSet.cpp:142-161/454-469, EveHazeSet.cpp:219-239/403-418,
// EveSpotlightSet.cpp:150-170/536-552, EvePlaneSet.cpp:248-267/544-568,
// EveBannerSet.cpp:164-183/466-491), EveBoosterSet2::GetLights
// (cpp:1287-1319), and the owner loops (EveSpaceObject2.cpp:3536-3555,
// EveChildMesh.cpp:1638-1652).
import { TriTextureRes } from "../../npm/dist/trinity/resources/index.js";
import test from "node:test";
import assert from "node:assert/strict";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { noise } from "../../npm/dist/global/math/noise.js";
import { CcpTime } from "../../npm/dist/blue/CcpTime.js";
import { blue } from "../../npm/dist/blue/index.js";
import { InitializeTrinityStub } from "../support/trinityStub.js";

// The renderer clock reads trinity.device.
InitializeTrinityStub();
import {
  LightData,
  EveSpaceObjectAttachmentUtils,
  CreateLightRecord,
  EveBannerSet,
  EveBoosterSet2,
  EveHazeSet,
  EvePlaneSet,
  EveSpaceObject2,
  EveSpotlightSet,
  Tr2LightManager,
  EveSpriteSet,
  EveSpriteLight,
  EveSpriteLineSet,
  FadeType,
  MatrixCopyFrom3x4,
  ShadowQuality,
  Tr2PointLight,
  Tr2LightProfileRes,
  trinity
} from "../../npm/dist/trinity/index.js";


const EPSILON = 1e-5;

function AverageTexture(r, g, b, a)
{
  const texture = new TriTextureRes();
  texture.SetAverageColor(r, g, b, a);
  return texture;
}

function assertClose(actual, expected, message, epsilon = EPSILON)
{
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `${message}: expected ${expected}, got ${actual}`
  );
}

function assertVecClose(actual, expected, message, epsilon = EPSILON)
{
  for (let index = 0; index < expected.length; index++)
  {
    assertClose(actual[index], expected[index], `${message}[${index}]`, epsilon);
  }
}

// A recording double extending the real class: these tests exercise the
// PRODUCERS' GetLights output, so the overrides capture the raw records
// before the real AddLight would premultiply and cull them.
function MakeLightManager({ shadowQuality = 0, animationTime = 0 } = {})
{
  const manager = new (class extends Tr2LightManager
  {
    GetCurrentSpaceSceneShadowQuality()
    {
      return shadowQuality;
    }
    GetAnimationTime()
    {
      return animationTime;
    }
    AddLight(record, scaleBrightness = true, tags = 0)
    {
      this.added.push({
        scaleBrightness,
        tags,
        position: Array.from(record.position),
        direction: Array.from(record.direction),
        color: Array.from(record.color),
        radius: record.radius,
        innerRadius: record.innerRadius,
        flags: record.flags,
        outerAngle: record.outerAngle,
        innerAngle: record.innerAngle,
        lightProfile: record.lightProfile,
        lightType: record.lightType,
        owner: record.owner
      });
    }
    AddPointLight(position, radius, color)
    {
      this.points.push({ position: Array.from(position), radius, color: Array.from(color) });
    }
  })();
  manager.added = [];
  manager.points = [];
  return manager;
}

function MakeLightData(overrides = {})
{
  // A real LightData: the conversions are its own methods (Tr2Light.h:24-25).
  return Object.assign(new LightData(), {
    position: [1, 2, 3],
    color: [0.5, 0.25, 1, 1],
    brightness: 2,
    radius: 10,
    innerRadius: 4,
    rotation: [0, 0, 0, 1],
    outerAngle: 60,
    innerAngle: 30,
    flags: 1,
    castsShadows: 0,
    isVolumetric: false,
    boneIndex: -1,
    ...overrides
  });
}

test("AsPerPointLightData: swapped rotation composition, scaling, shadow/volumetric flags (Tr2Light.cpp:41-72)", () =>
{
  const record = CreateLightRecord();
  const transform = mat4.create();
  mat4.translate(transform, transform, [10, 20, 30]);
  mat4.rotateY(transform, transform, 0.7);
  const rotation = new Float32Array(4);
  // An arbitrary rotation quat (about X by 0.4).
  rotation[0] = Math.sin(0.2);
  rotation[3] = Math.cos(0.2);

  const lightData = MakeLightData({ rotation });
  const features = { parentBrightness: 3, parentScale: 2 };
  lightData.AsPerPointLightData(transform, features, ShadowQuality.SHADOW_DISABLED, record);

  // color = rgb * brightness * parentBrightness.
  assertVecClose(record.color, [0.5 * 6, 0.25 * 6, 1 * 6], "composed color");
  assertClose(record.radius, 20, "radius * parentScale");
  assertClose(record.innerRadius, 8, "innerRadius * parentScale");
  // position = TransformCoord(position, transform).
  const expectedPosition = vec3.transformMat4(vec3.create(), [1, 2, 3], transform);
  assertVecClose(record.position, expectedPosition, "transformed position");
  // Carbon: RotationMatrix(rotation) * transform (rotation FIRST) - the gl
  // expression is multiply(LR, transform, R); direction = -basis Z of LR.
  const rotationMatrix = mat4.fromQuat(mat4.create(), rotation);
  const lightRotation = mat4.multiply(mat4.create(), transform, rotationMatrix);
  const expectedDirection = vec3.normalize(vec3.create(),
    [-lightRotation[8], -lightRotation[9], -lightRotation[10]]);
  assertVecClose(record.direction, expectedDirection, "swapped-composition direction");
  assertClose(record.projectionPlaneDistance, 1, "1/tan(45deg) = 1");
  assert.equal(record.flags, 1, "no shadow flag at DISABLED");

  // Shadow flag matrix: the shipped PerLightShadowSetting rule, held until a client build ships trinity 7af65da0.
  MakeLightData({ castsShadows: 2 }).AsPerPointLightData(transform, features, ShadowQuality.SHADOW_DISABLED, record);
  assert.equal(record.flags & 4, 4, "ALWAYS_ENABLED casts");
  MakeLightData({ castsShadows: 1 }).AsPerPointLightData(transform, features, ShadowQuality.SHADOW_HIGH, record);
  assert.equal(record.flags & 4, 4, "HIGH-quality-only casts at SHADOW_HIGH");
  MakeLightData({ castsShadows: 1 }).AsPerPointLightData(transform, features, ShadowQuality.SHADOW_RAYTRACED, record);
  assert.equal(record.flags & 4, 4, "HIGH-quality-only casts at SHADOW_RAYTRACED");
  MakeLightData({ castsShadows: 1 }).AsPerPointLightData(transform, features, ShadowQuality.SHADOW_LOW, record);
  assert.equal(record.flags & 4, 0, "HIGH-quality-only does not cast at SHADOW_LOW");
  MakeLightData({ isVolumetric: true }).AsPerPointLightData(transform, features, 0, record);
  assert.equal(record.flags & 8, 8, "volumetric flag");
});

test("AsPerSpotLightData: cos-of-degree angles and 1/tan projection distance (Tr2Light.cpp:71-80)", () =>
{
  const record = CreateLightRecord();
  MakeLightData().AsPerSpotLightData(mat4.create(), { parentBrightness: 1, parentScale: 1 }, 0, record);
  assertClose(record.outerAngle, Math.cos(Math.PI / 3), "cos(60deg)");
  assertClose(record.innerAngle, Math.cos(Math.PI / 6), "cos(30deg)");
  assertClose(record.projectionPlaneDistance, 1 / Math.tan(Math.PI / 3), "1/tan(60deg)");

  MakeLightData({ outerAngle: 0 }).AsPerSpotLightData(mat4.create(), { parentBrightness: 1, parentScale: 1 }, 0, record);
  assert.equal(record.projectionPlaneDistance, Infinity, "outerAngle 0 ships Infinity, as Carbon does");
});

test("AsPerPointLightData flickers brightness with Carbon's fixed-seed Perlin noise (Tr2Light.cpp:42-47)", () =>
{
  const steady = MakeLightData();
  const flicker = MakeLightData({ noiseAmplitude: 0.5, noiseFrequency: 3, noiseOctaves: 2 });
  flicker.startTime = blue.os.GetCurrentFrameTime() - 25_000_000;
  const features = { parentBrightness: 1, parentScale: 1 };

  const base = steady.AsPerPointLightData(mat4.create(), features, 0, CreateLightRecord());
  const lit = flicker.AsPerPointLightData(mat4.create(), features, 0, CreateLightRecord());

  // PerlinNoise1D( TimeAsDouble( now - start ) * frequency, 2, 2, octaves ).
  const value = Math.fround(noise.perlin1DCarbon(CcpTime.timeAsDouble(blue.os.GetCurrentFrameTime() - flicker.startTime) * 3, 2, 2, 2));
  const scale = Math.fround(Math.fround((value + 1) / 2) * 0.5);
  assertClose(lit.color[0], base.color[0] * scale, "red follows the flicker");
  assertClose(lit.color[2], base.color[2] * scale, "blue follows the flicker");
});

test("Tr2Light.AddLight: flag validity, UNDEFINED inertness, bone*transform swap, sticky bone (Tr2Light.cpp:98-149)", () =>
{
  const light = new Tr2PointLight();
  light.SetLightData(Object.assign(new LightData(), { position: [1, 0, 0], radius: 5, brightness: 1, color: [1, 1, 1, 1], flags: 1, boneIndex: 0 }));
  const manager = MakeLightManager();

  // Invalid flags (neither surfaces nor particles) submit nothing (cpp:126).
  light.SetValues({ flags: 4 });
  light.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added.length, 0, "invalid flags gate");
  light.SetValues({ flags: 1 });

  // Bone 0 CAN drive a Tr2Light (>= 0, cpp:100 - contrast the packed sets).
  // Packed Float4x3, stride 12: identity basis + translation (7, 8, 9).
  const bones = new Float32Array([1, 0, 0, 7, 0, 1, 0, 8, 0, 0, 1, 9]);
  const parent = mat4.fromTranslation(mat4.create(), [100, 0, 0]);
  light.AddLight(manager, parent, 1, bones, 1);
  assert.equal(manager.added.length, 1, "point light submitted");
  // Carbon: boneTransform * transform (bone FIRST): position (1,0,0) ->
  // bone -> (8, 8, 9) -> parent -> (108, 8, 9).
  assertVecClose(manager.added[0].position, [108, 8, 9], "bone-first composition");

  // Sticky bone (cpp:98-106 quirk): no bones supplied keeps the previous.
  light.AddLight(manager, parent, 1, null, 0);
  assertVecClose(manager.added[1].position, [108, 8, 9], "boneTransform is sticky");

  // UNDEFINED_LIGHT submits nothing (cpp:139-148).
  const inert = new Tr2PointLight();
  inert.SetLightData(Object.assign(new LightData(), { flags: 1 }));
  inert.type = 0;
  inert.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added.length, 2, "UNDEFINED_LIGHT is silently inert");
});

test("Tr2Light.AddLight: the lightingQuality filter gates submission and scaleBrightness reaches the manager (Tr2Light.cpp:124-127, 150)", () =>
{
  const light = new Tr2PointLight();
  light.SetLightData(Object.assign(new LightData(), { radius: 5, brightness: 1, color: [1, 1, 1, 1], flags: 1 }));
  const manager = MakeLightManager();

  // Only the High bit (LightingQuality::HIGH = 2): the manager's default HIGH takes the light, LOW does not.
  light.lightingQuality = 1 << 2;
  manager.SetLightingQuality(0);
  light.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added.length, 0, "filtered out at LightingQuality::LOW");

  manager.SetLightingQuality(2);
  light.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added.length, 1, "taken at LightingQuality::HIGH");
  assert.equal(manager.added[0].scaleBrightness, true, "scaleLightBrightnessByRadiusDefault");

  light.scaleBrightness = false;
  light.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added[1].scaleBrightness, false);
});

test("Tr2Light.AddLight hands the manager the light's reflection tags, none by default (Tr2Light.cpp:150, 155)", () =>
{
  const light = new Tr2PointLight();
  light.SetLightData(Object.assign(new LightData(), { radius: 5, brightness: 1, color: [1, 1, 1, 1], flags: 1 }));
  const manager = MakeLightManager();

  light.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added[0].tags, 0, "EnumFilter's default: no reflection quality");

  // ReflectionQuality::HIGH (3) and ULTRA (4).
  light.reflectionMode = (1 << 3) | (1 << 4);
  light.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added[1].tags, (1 << 3) | (1 << 4));
});

test("Blink/Fade quirks: zero rate, tiny-rate peak, phase asymmetry (EveSpaceObjectAttachmentUtils.cpp:9-75)", t =>
{
  // Each helper reads Tr2Renderer::GetAnimationTime() itself (cpp:17,45,55), which is
  // gTriDev's m_animationTime.
  const device = trinity.device;
  const previous = device.animationTime;
  t.after(() => { device.animationTime = previous; });
  const at = time => { device.animationTime = time; };

  at(123);
  assertClose(EveSpaceObjectAttachmentUtils.blink(0, 0.5, 3, 9), 3, "zero rate returns minScale");
  // rate 1: peak = 0.05; f = 0.025 -> ramp 0.5 -> lerp(2, 10) midpoint = 6.
  at(0.025);
  assertClose(EveSpaceObjectAttachmentUtils.blink(1, 0, 2, 10), 6, "ramp-up midpoint");
  // f past 4*peak: 0 -> minScale.
  at(0.5);
  assertClose(EveSpaceObjectAttachmentUtils.blink(1, 0, 2, 10), 2, "off after the flash window");
  // Tiny rate: peak = 0.05*0.001 < 0.0001 -> peak becomes 1 (one full ramp).
  at(500);
  assertClose(EveSpaceObjectAttachmentUtils.blink(0.001, 0, 0, 1), 0.5, "tiny-rate degenerate full-cycle ramp");

  // FadeIn adds phase BEFORE the rate multiply; Blink adds it after.
  at(1);
  assertClose(EveSpaceObjectAttachmentUtils.fade(FadeType.FT_FADEIN, 0.25, 1), 0.5, "EveSpaceObjectAttachmentUtils.fadeIn((t+phase)*rate)");
  at(0);
  assertClose(EveSpaceObjectAttachmentUtils.fade(FadeType.FT_NONE, 5, 5), 1, "FT_NONE full intensity");
  assertClose(EveSpaceObjectAttachmentUtils.fade(FadeType.FT_FADEOUT, 0.25, 1), 1 - 0.25, "FadeOut complement");
});

test("Saturate: passthrough, extrapolation above 1, low-side clamp (Color_inline.h:161-172)", () =>
{
  const out = new Float32Array(4);
  EveSpaceObjectAttachmentUtils.saturate(out, [0.2, 0.4, 0.8, 0.5], 1);
  assertVecClose(out, [0.2, 0.4, 0.8, 0.5], "saturation 1 passthrough");

  const gray = 0.2 * 0.299 + 0.4 * 0.587 + 0.8 * 0.114;
  EveSpaceObjectAttachmentUtils.saturate(out, [0.2, 0.4, 0.8, 0.5], 0);
  assertVecClose(out, [gray, gray, gray, 0.5], "saturation 0 is the luma gray");

  EveSpaceObjectAttachmentUtils.saturate(out, [0.2, 0.4, 0.8, 0.5], 2);
  assertClose(out[0], gray + (0.2 - gray) * 2, "saturation above 1 extrapolates");

  EveSpaceObjectAttachmentUtils.saturate(out, [0.2, 0.4, 0.8, 0.5], -5);
  assertVecClose(out, [gray, gray, gray, 0.5], "negative clamps to the gray");
});

test("Packed-set UpdateLights: bone 0 drives its light (CE-27, adapted), bone*parent swap, black-until-updated (EveSpriteSet.cpp:142-161)", () =>
{
  const set = new EveSpriteSet();
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveSpriteLight, { lightData: { boneIndex: 0, brightness: 1, color: [1, 1, 1, 1], radius: 5, flags: 1, position: [0, 0, 0] } }));
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveSpriteLight, { lightData: { boneIndex: 1, brightness: 1, color: [1, 1, 1, 1], radius: 5, flags: 1, position: [0, 0, 0] } }));

  // Two packed bones (stride 12): bone 0 translation (9,9,9), bone 1 (1, 2, 3).
  const bones = new Float32Array([
    1, 0, 0, 9, 0, 1, 0, 9, 0, 0, 1, 9,
    1, 0, 0, 1, 0, 1, 0, 2, 0, 0, 1, 3
  ]);
  const parent = mat4.create();
  mat4.translate(parent, parent, [5, 6, 7]);
  mat4.rotateY(parent, parent, Math.PI / 2);

  set.UpdateLights(parent, bones, 2, 2, 0);

  // Carbon skips bone 0 (CE-27); ours applies it: binding 0 can be animated.
  // Translation (9,9,9) rotated by Y90 -> (9, 9, -9), plus (5,6,7) -> (14, 15, -2).
  const b0 = set.lights[0].boneMatrix;
  assertVecClose([b0[12], b0[13], b0[14]], [14, 15, -2], "a light on binding 0 follows that binding");
  // boneIndex 1: bone applies FIRST (row-vector bone * parent): translation
  // (1,2,3) rotated by Y90 -> (3, 2, -1), plus (5,6,7) -> (8, 8, 6).
  const bm = set.lights[1].boneMatrix;
  assertVecClose([bm[12], bm[13], bm[14]], [8, 8, 6], "bone-first composition");

  // Before UpdateLights the activation strength is 0 (Carbon ctor) - lights
  // submit BLACK; after, parentBrightness = 2.
  const manager = MakeLightManager();
  set.GetLights(manager);
  assertVecClose(manager.added[0].color, [2, 2, 2], "activation strength 2 composed");
});

test("every packed set lets binding 0 drive its lights, and -1 keeps the parent (CE-27, adapted)", () =>
{
  // Binding 0 moved, as the Bowhead's MASTER binding moves in Normal2Warp.
  const bones = new Float32Array([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -45 ]);
  const parent = mat4.fromTranslation(mat4.create(), [ 100, 0, 0 ]);
  for (const Set of [ EveSpriteSet, EveSpriteLineSet, EveSpotlightSet, EvePlaneSet, EveHazeSet, EveBannerSet ])
  {
    const set = new Set();
    set.lights.push(
      { lightData: MakeLightData({ boneIndex: 0 }), boneMatrix: mat4.create(), boosterGainInfluence: false, lightProfile: null, lightProfilePath: "" },
      { lightData: MakeLightData({ boneIndex: -1 }), boneMatrix: mat4.create(), boosterGainInfluence: false, lightProfile: null, lightProfilePath: "" }
    );
    set.UpdateLights(parent, bones, 1, 1, 0);
    const moved = set.lights[0].boneMatrix, fixed = set.lights[1].boneMatrix;
    assertVecClose([ moved[12], moved[13], moved[14] ], [ 100, 0, -45 ], `${Set.name}: bone 0 applies`);
    assert.ok(mat4.equals(fixed, parent), `${Set.name}: -1 is no bone`);
  }
});

test("EveHazeSet/EveSpotlightSet: boosterGainInfluence multiply and the spot conversion (cpp:403-418, 536-552)", () =>
{
  const haze = new EveHazeSet();
  haze.lights.push(
    { lightData: MakeLightData({ brightness: 1, color: [1, 1, 1, 1] }), boneMatrix: mat4.create(), boosterGainInfluence: false, lightProfile: null, lightProfilePath: "" },
    { lightData: MakeLightData({ brightness: 1, color: [1, 1, 1, 1] }), boneMatrix: mat4.create(), boosterGainInfluence: true, lightProfile: null, lightProfilePath: "" }
  );
  haze.UpdateLights(mat4.create(), null, 0, 2, 0.5);
  const hazeManager = MakeLightManager();
  haze.GetLights(hazeManager);
  assertVecClose(hazeManager.added[0].color, [2, 2, 2], "no booster influence: activation only");
  assertVecClose(hazeManager.added[1].color, [1, 1, 1], "booster influence: activation * gain");

  const spots = new EveSpotlightSet();
  spots.lights.push({ lightData: MakeLightData({ brightness: 1 }), boneMatrix: mat4.create(), boosterGainInfluence: false, lightProfile: null, lightProfilePath: "" });
  spots.UpdateLights(mat4.create(), null, 0, 1, 0);
  const spotManager = MakeLightManager();
  spots.GetLights(spotManager);
  assertClose(spotManager.added[0].outerAngle, Math.cos(Math.PI / 3), "spot cos(60deg)");
  assert.equal(spotManager.added[0].lightType, 2, "SPOT_LIGHT record");
});

test("EvePlaneSet: average-color multiply, saturate, fade - stored items unmutated (cpp:544-568)", () =>
{
  const planes = new EvePlaneSet();
  planes.imageMapParameter = { GetResource: () => AverageTexture(0.5, 0.5, 0.5, 1) };
  // The other three maps default to white (missing resource).
  const authored = MakeLightData({ brightness: 2, color: [1, 0.5, 0.25, 1], fadeType: 0 });
  planes.lights.push({
    lightData: authored,
    boneMatrix: mat4.create(),
    saturation: 1,
    fadeType: FadeType.FT_NONE,
    blinkRate: 0,
    blinkPhase: 0,
    lightProfile: null,
    lightProfilePath: ""
  });
  planes.UpdateLights(mat4.create(), null, 0, 1, 0);
  const manager = MakeLightManager();
  planes.GetLights(manager);
  // color = authored * average (0.5) * brightness 2 * activation 1.
  assertVecClose(manager.added[0].color, [1, 0.5, 0.25], "average-color multiply");
  assertVecClose(authored.color, [1, 0.5, 0.25, 1], "stored light data NOT mutated");
});

test("EveBannerSet: color REPLACED by the saturated average, zero-alpha and display gates (cpp:466-491)", () =>
{
  const banners = new EveBannerSet();
  banners.lights.push({
    lightData: MakeLightData({ brightness: 1, color: [9, 9, 9, 9] }),
    boneMatrix: mat4.create(),
    saturation: 1,
    lightProfile: null,
    lightProfilePath: ""
  });
  banners.UpdateLights(mat4.create(), null, 0, 1, 0);

  const gated = MakeLightManager();
  banners.display = false;
  banners.GetLights(gated);
  assert.equal(gated.added.length, 0, "display gate (the only packed set with one)");

  banners.display = true;
  banners.GetLights(gated);
  assert.equal(gated.added.length, 0, "missing texture -> zero alpha -> nothing");

  banners.primaryTextureParameter = { GetResource: () => AverageTexture(0.25, 0.5, 0.75, 1) };
  const manager = MakeLightManager();
  banners.GetLights(manager);
  // The authored (9,9,9) is REPLACED by the average, not multiplied.
  assertVecClose(manager.added[0].color, [0.25, 0.5, 0.75], "authored color replaced");
});

test("EveBoosterSet2.GetLights: radius/intensity gates, warp blend, flicker, transformed positions (cpp:1287-1319)", () =>
{
  const boosters = new EveBoosterSet2();
  const manager = MakeLightManager({ animationTime: 0 });

  boosters.GetLights(manager);
  assert.equal(manager.points.length, 0, "zero radii gate");

  boosters.lightRadius = 2;
  boosters.lightColor.set([1, 0.5, 0.25, 1]);
  boosters.lightFlickerAmplitude = 0; // flicker collapses to exactly 1
  // Duck the renderable surface the method reads.
  const parentTransform = mat4.fromTranslation(mat4.create(), [100, 0, 0]);
  boosters.instances.length = 0;
  boosters.instances.push({ overallIntensity: 0.5, GetParentTransform: () => parentTransform });
  // One single booster: unit basis (scale 1), local light at (1, 2, 3)
  // (lightOffset 0), lightScale 1 -> booster lightRadius 1.
  boosters.Add(mat4.fromTranslation(mat4.create(), [1, 2, 3]), null, false, 0, 0, 1);

  boosters.GetLights(manager);
  assert.equal(manager.points.length, 1, "one point light per renderable x booster");
  const point = manager.points[0];
  // radiusFactor = lightRadius(2) * intensity(0.5) = 1; radius = 1 * 1.
  assertClose(point.radius, 1, "booster radius times the warp/intensity factor", 1e-3);
  // The color blend is NOT intensity-scaled (only the radius factor is).
  assertVecClose(point.color, [1, 0.5, 0.25, 1], "color blend with flicker 1");
  assertVecClose(point.position, [101, 2, 3], "light position under the renderable parent transform", 1e-3);
});

test("EveSpaceObject2.GetLights: one-frame activation-strength lag (cpp:3549-3553)", () =>
{
  const object = new EveSpaceObject2();
  object.display = true;
  object.activationStrength = 0.5;
  const light = new Tr2PointLight();
  light.SetLightData(Object.assign(new LightData(), { position: [0, 0, 0], radius: 5, brightness: 1, color: [1, 1, 1, 1], flags: 1 }));
  object.lights.push(light);

  const manager = MakeLightManager();
  object.GetLights(manager);
  // First pass: the submission used the Tr2Light default multiplier 1 -
  // SetBrightnessMultiplier runs AFTER AddLight.
  assertVecClose(manager.added[0].color, [1, 1, 1], "first pass uses the default multiplier");
  object.GetLights(manager);
  assertVecClose(manager.added[1].color, [0.5, 0.5, 0.5], "second pass uses the stamped strength");
});

test("a submitted light's static scratch record keeps no object afterwards (PerLightData is a per-call local)", () =>
{
  const assertReleased = (record, name) =>
  {
    assert.equal(record.owner, null, `${name}: owner released`);
    assert.equal(record.lightData, null, `${name}: lightData released`);
    assert.equal(record.lightProfile, null, `${name}: lightProfile released`);
  };

  const light = new Tr2PointLight();
  light.SetLightData(Object.assign(new LightData(), { position: [1, 0, 0], radius: 5, brightness: 1, color: [1, 1, 1, 1], flags: 1 }));
  const manager = MakeLightManager();
  light.AddLight(manager, mat4.create(), 1);
  assert.equal(manager.added.length, 1);
  assert.equal(manager.added[0].owner, light, "the manager saw the owner during the call");
  assertReleased(Tr2PointLight._lightRecord, "Tr2Light");

  const parent = mat4.create();
  for (const Set of [ EveSpriteSet, EveSpriteLineSet, EveSpotlightSet, EvePlaneSet, EveHazeSet, EveBannerSet ])
  {
    const set = new Set();
    set.lights.push({ lightData: MakeLightData(), boneMatrix: mat4.create(), boosterGainInfluence: false, lightProfile: null, lightProfilePath: "" });
    // A banner's light colour is its texture's average, so it needs one to submit (cpp:466-491).
    if (Set === EveBannerSet) set.primaryTextureParameter = { GetResource: () => AverageTexture(0.25, 0.5, 0.75, 1) };
    set.UpdateLights(parent, null, 0, 1, 0);
    const setManager = MakeLightManager();
    set.GetLights(setManager);
    assert.ok(setManager.added.length > 0, `${Set.name}: a light was submitted`);
    assert.equal(setManager.added[0].owner, set, `${Set.name}: the manager saw the owner`);
    assertReleased(Set._lightRecord, Set.name);
  }
});

test("an attachment light loads its profile from its path when collected, linked to its set, and lets go with the link (EveSpriteSet.cpp:46-57)", t =>
{
  const profile = new Tr2LightProfileRes();
  const requests = [];
  t.mock.method(blue.resMan, "GetResource", (path, options) => { requests.push([ path, options.ex ]); return profile; });
  const set = new EveSpriteSet();
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveSpriteLight, { lightData: { brightness: 1, color: [1, 1, 1, 1], radius: 5, flags: 1 }, lightProfilePath: "res:/lights/profile.lp" }));
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveSpriteLight, { lightData: { brightness: 1, color: [1, 1, 1, 1], radius: 5, flags: 1 } }));
  set.UpdateLights(mat4.create(), null, 0, 1, 0);

  const manager = MakeLightManager();
  set.GetLights(manager);
  set.GetLights(manager);
  assert.deepEqual(requests, [ [ "res:/lights/profile.lp", "lp" ] ], "loaded once, through resMan, with Carbon's lp suffix");
  assert.deepEqual(manager.added.map(light => light.lightProfile), [ profile, null, profile, null ], "a light with no path has no profile");
  assert.deepEqual(blue.resMan.notify.GetByOwner(set).map(link => link.resource), [ profile ], "the set holds the link");

  set.RemoveCachedData(profile);
  assert.equal(set.lights[0].lightProfile, null);
  assert.deepEqual(blue.resMan.notify.GetByOwner(set), [], "an expired link takes the profile with it");
  set.GetLights(manager);
  assert.equal(requests.length, 2, "the next collection loads it again");

  set.Destruct();
  assert.deepEqual(blue.resMan.notify.GetByOwner(set), [], "ending the set lets go of the link");
});

test("every attachment set lets go of its lights' profiles on expiry and when it ends, and leaves a peer's links", () =>
{
  for (const Set of [ EveBannerSet, EveHazeSet, EvePlaneSet, EveSpotlightSet, EveSpriteSet, EveSpriteLineSet ])
  {
    const notify = blue.resMan.notify, profile = new Tr2LightProfileRes(), other = new Tr2LightProfileRes();
    const set = new Set(), peer = new Set();
    set.lights.push({ lightProfile: profile }, { lightProfile: other }, { lightProfile: profile }, { lightProfile: null });
    peer.lights.push({ lightProfile: profile });
    notify.Add(set, profile);
    notify.Add(set, other);
    notify.Add(peer, profile);

    set.RemoveCachedData(profile);
    assert.deepEqual(set.lights.map(light => light.lightProfile), [ null, other, null, null ], `${Set.name}: every light that held it lets go`);
    assert.deepEqual(notify.GetByOwner(set).map(link => link.resource), [ other ], `${Set.name}: and only its link goes`);

    set.Destruct();
    assert.deepEqual(notify.GetByOwner(set), [], `${Set.name}: ending the set lets go of the rest`);
    assert.deepEqual(notify.GetByOwner(peer).map(link => link.resource), [ profile ], `${Set.name}: a peer's link stays`);
    peer.Destruct();
  }
});
