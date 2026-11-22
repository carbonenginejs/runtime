// Source: trinity/trinity/Lights/Tr2Light.h
// Source: trinity/trinity/Lights/Tr2Light.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { color } from "#math/color";
import { type } from "#schema";
import { IsMatch, blue, IInitialize, INotify } from "#blue";
import { PerLightShadowSetting } from "../../generated/eve/lights/enums.js";
import { Tr2LightFlags } from "#consts/graphics";
import { LightData } from "./LightData.js";
import { Tr2LightManager } from "../../core/lighting/Tr2LightManager.js";
import { CreateLightRecord, MatrixCopyFrom3x4, ReleaseLightRecord } from "./lightConversion.js";
import { LightFeatures } from "./LightFeatures.js";


/**
 * Base scene light: holds the authored light attributes, resolves its bone
 * transform, and submits a converted point or spot record to the light manager
 * each frame.
 *
 * @abstract
 */
@be.define({
  name: "Tr2Light",
  abstract: true,
  // Tr2Light.h:64-66: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify ],
  // Tr2Light_Blue.cpp:25-26, in Carbon's order.
  members: []
})
export class Tr2Light
{
  static LightType = {
    UNDEFINED_LIGHT: 0,
    POINT_LIGHT: 1,
    SPOT_LIGHT: 2,
    COUNT: 3
  };

  static UNDEFINED_LIGHT = 0;
  static POINT_LIGHT = 1;
  static SPOT_LIGHT = 2;
  static COUNT = 3;

  /** @carbon */
  @type.string
  name = "";

  /** @carbon */
  @type.float64
  startTime = 0;

  /** @carbon */
  @type.boolean
  isDynamic = false;

  /** @carbon */
  @type.float32
  brightnessMultiplier = 1;

  /** @carbon */
  @type.mat4
  boneTransform = mat4.create();

  // Every subclass exposes it Be::READ (Tr2PointLight_Blue.cpp:44 and siblings).
  /** @carbon */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  /** @carbon */
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /** @carbon */
  @type.int32
  @type.enum("trinity.Tr2Light.LIGHT_TYPE")
  type = Tr2Light.UNDEFINED_LIGHT;

  /**
   * m_lightData (LightData), held by value (Tr2Light.h:102) and reset by the
   * constructor (Tr2Light.cpp:90). The concrete lights map their Blue
   * attributes into it as accessors (Tr2PointLight_Blue.cpp:18-34 and
   * siblings).
   *
   * @carbon
   */
  _lightData = new LightData();

  /**
   * Captures the construction frame in Blue ticks.
   * Source: trinity/trinity/Lights/Tr2Light.cpp:89.
   */
  constructor()
  {
    this.startTime = blue.os.GetCurrentFrameTime();
  }

  /**
   * Carbon's SetLightData (Tr2Light.cpp:93-96): `m_lightData = baseData`, a
   * copy of the whole record.
   *
   * @implemented
   * @param {LightData} lightData The light data to copy.
   * @carbon
   */

  SetLightData(lightData)
  {
    this._lightData.Copy(lightData);
  }

  /**
   * Sets the parent brightness factor, which scales the authored brightness only
   * when the light record is built for submission.
   *
   * @implemented
   * @carbon
   */

  SetBrightnessMultiplier(multiplier)
  {
    this.brightnessMultiplier = Number(multiplier);
  }

  /**
   * Carbon's ChangeLightColor (Tr2Light.cpp:114-117): assigns the LightData colour.
   *
   * @implemented
   * @param {Float32Array|number[]} value The new colour.
   * @carbon
   */

  ChangeLightColor(value)
  {
    color.copy(this._lightData.color, value);
  }

  /**
   * Carbon's GetLightData (Tr2Light.h:98): the stored `m_lightData`, by
   * reference.
   *
   * @implemented
   * @returns {LightData}
   * @carbon
   */

  GetLightData()
  {
    return this._lightData;
  }

  /**
   * Returns the parent brightness factor applied at submission time, not the
   * authored brightness.
   *
   * @implemented
   * @carbon
   */

  GetBrightnessMultiplier()
  {
    return this.brightnessMultiplier;
  }

  /**
   * Carbon Tr2Light::SetBoneMatrix (Tr2Light.cpp:98-106): only when
   * 0 <= boneIndex < boneCount (note >= 0, unlike the packed sets' > 0 -
   * bone 0 CAN drive a Tr2Light) - the Float4x3 bone is unpacked over an
   * identity (column-stride, MatrixUtils.cpp:81-96). QUIRK: on a non-match
   * the previous boneTransform STAYS (sticky, identity initially) - it is
   * not reset per call. `bones` is a flat Float32Array, stride 12.
   *
   * @implemented
   * @carbon
   */

  SetBoneMatrix(bones, boneCount)
  {
    const boneIndex = this._lightData.boneIndex;
    if (bones && boneIndex >= 0 && boneIndex < boneCount)
    {
      mat4.identity(this.boneTransform);
      MatrixCopyFrom3x4(this.boneTransform, bones, boneIndex);
    }
  }

  /** Carbon Tr2Light::AddLight (Tr2Light.cpp:119-149): dynamic update hook,
   * the ONLY entity-side flag validity check in the light family
   * (AreLightFlagsValid, cpp:126-129), the bone refresh, then
   * lightTransform = boneTransform * transform - Carbon row-vector, bone
   * first, so the gl-matrix operands SWAP (cpp:132) - and the point/spot
   * conversion submitted to the light manager. QUIRKS: UNDEFINED_LIGHT
   * submits NOTHING (a deserialized base light is silently inert); Carbon's
   * profileIndex here is GetTextureIndex() + 1 while the packed sets use no
   * +1 - moot in JS (the profile rides the record by reference) but
   * recorded. The record is scratch; the manager must copy. */
  /**
   * Refreshes whatever this light derives from its own state each frame.
   *
   * EMPTY IN CARBON (`Tr2Light.cpp:201-203`), and ported anyway. It was
   * missing entirely, so `AddLight` below called `this.Update?.()` - hedging a
   * call to its own class's method. Behaviour is identical either way, since
   * both do nothing; what the declaration buys is a subclass having something
   * to override, which is the whole point of the virtual.
   *
   * ONE SUBCLASS OVERRIDE IS STILL MISSING, and it is not empty:
   * `Tr2TexturedPointLight::Update` (`cpp:51-58`) sets the light colour to the
   * projected texture's average colour, saturated. Our Tr2TexturedPointLight
   * has no Update at all, and its own comment records the symptom - the
   * saturation it stores "is not read anywhere else in the port yet". It
   * cannot be ported until `TriTextureRes.GetAverageColor` is, which Carbon
   * declares and we do not. Registered rather than guessed at.
   *
   * @adapted
   * @carbon
   */

  Update()
  {
  }

  /**
   * Updates dynamic light data and submits a transformed point or spot light
   * when its flags are valid.
   *
   * @adapted The profile-index flag packing and half-float narrowing are renderer-backend
   *   concerns (record carries the profile by reference); the Perlin brightness flicker awaits
   *   the frame-clock seam (see lightConversion.js).
   * @carbon
   */

  AddLight(lightManager, transform, scale, bones = null, boneCount = 0)
  {
    if (this.isDynamic)
    {
      this.Update();
    }
    if (!Tr2LightManager.areLightFlagsValid(this._lightData.flags))
    {
      return;
    }

    this.SetBoneMatrix(bones, boneCount);
    // Carbon (row-vector): m_boneTransform * transform - bone first.
    mat4.multiply(Tr2Light._lightTransformScratch, transform, this.boneTransform);

    const features = Tr2Light._featuresScratch;
    features.parentBrightness = this.brightnessMultiplier;
    features.parentScale = scale;

    const record = Tr2Light._lightRecord;
    if (this.type === Tr2Light.POINT_LIGHT)
    {
      this._lightData.AsPerPointLightData(Tr2Light._lightTransformScratch, features,
        lightManager.GetCurrentSpaceSceneShadowQuality(), record);
    }
    else if (this.type === Tr2Light.SPOT_LIGHT)
    {
      this._lightData.AsPerSpotLightData(Tr2Light._lightTransformScratch, features,
        lightManager.GetCurrentSpaceSceneShadowQuality(), record);
    }
    else
    {
      return;
    }
    record.lightType = this.type;
    record.lightData = this._lightData;
    record.lightProfile = this.lightProfile;
    record.owner = this;
    lightManager?.AddLight(record);
    ReleaseLightRecord(record);
  }

  /**
   * Carbon Tr2Light::GetLight (Tr2Light.cpp:152-163): position and radius
   * straight from the light data, color = authored rgb * brightness. Carbon's
   * three reference out-params become one out record (JS out-params go last
   * and are returned). The color is the rgb triple - the alpha channel is
   * unused by every Carbon consumer of this method (EveChildCloud2's light
   * block takes GetXYZ).
   *
   * @adapted The Perlin noise flicker (cpp:157-161) reads the global frame clock (BeOS
   *   GetCurrentFrameTime) - an engine seam; the base brightness is used until it lands.
   * @carbon
   */

  GetLight(out)
  {
    const lightData = this._lightData;
    vec3.copy(out.position, lightData.position);
    out.radius = lightData.radius;
    const brightness = lightData.brightness;
    out.color[0] = lightData.color[0] * brightness;
    out.color[1] = lightData.color[1] * brightness;
    out.color[2] = lightData.color[2] * brightness;
    return out;
  }

  /**
   * Carbon Initialize (Tr2Light.cpp:165-174): resolve the authored profile path.
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    this._ResolveLightProfile();
    return true;
  }

  /**
   * Carbon OnModified (Tr2Light.cpp:177-189): a lightProfilePath change
   * re-resolves the profile.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
  {
    if (IsMatch(propertyName, "lightProfilePath")) this._ResolveLightProfile();
    return true;
  }

  /**
   * Carbon: Initialize / OnModified (trinity/trinity/Lights/Tr2Light.cpp:165-188).
   * Shared request body: an empty path clears the profile, otherwise the "lp"
   * request suffix selects the light-profile factory for the original file.
   */
  _ResolveLightProfile()
  {
    if (!this.lightProfilePath)
    {
      this.lightProfile = null;
      return;
    }
    this.lightProfile = blue.resMan.GetResource(this.lightProfilePath, {
      ex: "lp"
    });
  }

  /**
   * Carbon Tr2Light::RenderDebugInfo (Tr2Light.cpp:205-207; declared
   * Tr2Light.h:87 with `bones = nullptr, boneCount = 0`): an EMPTY virtual
   * base - Tr2PointLight, Tr2SpotLight and Tr2FactionLight draw their own
   * markers. Ported as the same empty body so the debug traversal can call it
   * unconditionally.
   *
   * @adapted
   * @param {ITr2DebugRenderer2} _renderer The debug renderer.
   * @param {mat4} _worldMatrix The owner's world matrix.
   * @param {Float32Array|null} [_bones] Packed Float4x3 bone matrices.
   * @param {number} [_boneCount] Number of bones in `_bones`.
   * @carbon
   */

  RenderDebugInfo(_renderer, _worldMatrix, _bones = null, _boneCount = 0)
  {
  }

  /** @carbon */
  static LIGHT_TYPE = Tr2Light.LightType;

  static PerLightShadowSetting = PerLightShadowSetting;

  static Tr2LightFlags = Tr2LightFlags;

  static _lightTransformScratch = mat4.create();

  static _featuresScratch = new LightFeatures();

  /**
   * Per-light scratch (Tr2LightManager::PerLightData, Tr2LightManager.h:55-85).
   *
   * @adapted A reused static record stands in for Carbon's per-call local;
   *   ReleaseLightRecord clears its object references after each submission
   *   to keep the local's lifetime.
   */
  static _lightRecord = CreateLightRecord();

}

// Carbon neither registers this nor gives it a chooser.
blue.enums.Create("trinity.Tr2Light.LIGHT_TYPE", Tr2Light.LightType);


