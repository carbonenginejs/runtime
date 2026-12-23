// Source: trinity/trinity/Lights/Tr2Light.h
// Source: trinity/trinity/Lights/Tr2Light.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { color } from "#math/color";
import { type, SettingCategory, SettingApplies } from "#schema";
import { IsMatch, blue, EnumRegistrationType, IInitialize, INotify } from "#blue";
import { Tr2LightFlags } from "#consts/graphics";
import { ShadowQuality } from "../../generated/trinityCore/enums.js";
import { PerLightShadowSetting } from "../../generated/eve/lights/enums.js";
import { LightingQuality, ReflectionQuality } from "../../core/lighting/enums.js";
import { EnumFilter } from "../../core/EnumFilter.js";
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
  // Tr2Light_Blue.cpp:41-47, in Carbon's order.
  members: []
})
export class Tr2Light extends IInitialize
{
  /** Carbon's `LIGHT_TYPE` (Tr2Light.h:69-76), the values of `type`. */
  static LightType = {
    UNDEFINED_LIGHT: 0,
    POINT_LIGHT: 1,
    SPOT_LIGHT: 2,
    COUNT: 3
  };

  /** Carbon's `Tr2Light::UNDEFINED_LIGHT` (Tr2Light.h:71). */
  static UNDEFINED_LIGHT = 0;
  /** Carbon's `Tr2Light::POINT_LIGHT` (Tr2Light.h:72). */
  static POINT_LIGHT = 1;
  /** Carbon's `Tr2Light::SPOT_LIGHT` (Tr2Light.h:73). */
  static SPOT_LIGHT = 2;
  /** Carbon's `Tr2Light::COUNT` (Tr2Light.h:75). */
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

  /**
   * m_scaleBrightness (bool) = g_scaleLightBrightnessByRadiusDefault
   * (Tr2Light.h:106; Tr2Light.cpp:88): whether the light manager scales the
   * light's brightness by its radius. The subclasses map it Be::READWRITE |
   * Be::PERSIST (Tr2PointLight_Blue.cpp:38 and siblings).
   *
   * @carbon
   */
  @type.boolean
  scaleBrightness = Tr2Light.scaleLightBrightnessByRadiusDefault;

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
   * m_lightData (LightData), held by value (Tr2Light.h:100) and reset by the
   * constructor (Tr2Light.cpp:93). The concrete lights map their Blue
   * attributes into it as accessors (Tr2PointLight_Blue.cpp:18-39 and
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
    super();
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
   * @param {number} multiplier The parent brightness factor.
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
   * @returns {number} The parent brightness factor.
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
   * @param {Float32Array|null} bones The flat bone array, twelve floats per bone; null leaves the bone transform as it was.
   * @param {number} boneCount The number of bones in the array.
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
   * @implemented
   * @carbon
   */
  Update()
  {
  }

  /**
   * Carbon Tr2Light::AddLight (Tr2Light.cpp:122-157): submits the light to the
   * light manager as a point or spot record.
   *
   * - A light whose lightingQuality filter lacks the manager's lighting
   *   quality is not submitted (cpp:124-127).
   * - A dynamic light updates first; a light whose flags affect neither
   *   surfaces nor particles is not submitted (cpp:129-137), the only
   *   entity-side flag check in the light family.
   * - lightTransform = boneTransform * transform: Carbon row-vector, bone
   *   first, so the gl-matrix operands swap (cpp:139-140).
   * - The record goes to the manager with scaleBrightness (cpp:147-156).
   *
   * QUIRKS: UNDEFINED_LIGHT submits nothing (a deserialized base light is
   * silently inert); Carbon's profileIndex here is GetTextureIndex() + 1 while
   * the packed sets use no +1 - moot in JS (the profile rides the record by
   * reference) but recorded. The record is scratch; the manager must copy.
   *
   * @adapted The profile-index flag packing and half-float narrowing are renderer-backend
   *   concerns (record carries the profile by reference); the Perlin brightness flicker awaits
   *   the frame-clock seam (see lightConversion.js).
   * @notImplemented The tags argument (cpp:150,155) needs the per-view reflection of trinity 8122108a.
   * @carbon
   * @param {Tr2LightManager} lightManager Supplies the lighting and shadow quality and receives the record.
   * @param {mat4} transform The parent transform, composed after the bone transform.
   * @param {number} scale The parent scale written into the record features.
   * @param {Float32Array|null} [bones=null] The flat bone array handed to SetBoneMatrix.
   * @param {number} [boneCount=0] The number of bones in the array.
   */
  AddLight(lightManager, transform, scale, bones = null, boneCount = 0)
  {
    if (!EnumFilter.hasBit(this._lightData.lightingQuality, lightManager.GetLightingQuality()))
    {
      return;
    }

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
    lightManager.AddLight(record, this.scaleBrightness);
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
   * @param {object} out Receives position, radius and color; its position and color vectors are written in place.
   * @returns {object} `out`.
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
   * @returns {boolean} Always true.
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
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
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
   * @implemented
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

  /** Carbon's `PerLightShadowSettingChooser` (Tr2Light.h:116), registered as `trinity.PerLightShadowSetting`. */
  static PerLightShadowSetting = PerLightShadowSetting;

  /** Carbon's `Tr2LightFlagChooser`, the BlueEnum `Tr2LightFlags` (Tr2Light_Blue.cpp:34-39). */
  static Tr2LightFlags = Tr2LightFlags;

  /**
   * Carbon's `PerLightShadowSettingChooser`, registered as `ShadowQualityFilter`
   * (Tr2Light_Blue.cpp:8-14; declared Tr2Light.h:116): one bit per ShadowQuality
   * a light casts shadows under. The members are the chooser's keys. No row
   * names it while castsShadows is held as PerLightShadowSetting.
   */
  static ShadowQualityFilter = {
    Low: 1 << ShadowQuality.SHADOW_LOW,
    High: 1 << ShadowQuality.SHADOW_HIGH,
    Raytraced: 1 << ShadowQuality.SHADOW_RAYTRACED
  };

  /**
   * Carbon's `LightingQualityFilterChooser`, registered as `LightingQualityFilter`
   * (Tr2Light_Blue.cpp:16-22; declared Tr2Light.h:118): one bit per
   * LightingQuality a light is active under. The members are the chooser's keys.
   */
  static LightingQualityFilter = {
    Low: 1 << LightingQuality.LOW,
    Medium: 1 << LightingQuality.MEDIUM,
    High: 1 << LightingQuality.HIGH
  };

  /**
   * Carbon's `ReflectionQualityFilterChooser`, registered as
   * `ReflectionQualityFilter` (Tr2Light_Blue.cpp:24-31; declared Tr2Light.h:119):
   * one bit per ReflectionQuality a light is reflected under; OFF has no key.
   * The members are the chooser's keys.
   */
  static ReflectionQualityFilter = {
    Low: 1 << ReflectionQuality.LOW,
    Medium: 1 << ReflectionQuality.MEDIUM,
    High: 1 << ReflectionQuality.HIGH,
    Ultra: 1 << ReflectionQuality.ULTRA
  };

  /**
   * g_scaleLightBrightnessByRadiusDefault (Tr2Light.cpp:9-10, TRI_REGISTER_SETTING
   * "scaleLightBrightnessByRadiusDefault"): the scaleBrightness a new light
   * starts with.
   */
  @be.setting({
    name: "scaleLightBrightnessByRadiusDefault",
    category: SettingCategory.LIGHTING,
    applies: SettingApplies.CREATE
  })
  static scaleLightBrightnessByRadiusDefault = true;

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

// BLUE_REGISTER_ENUM_EX( "ShadowQualityFilter", uint8_t, PerLightShadowSettingChooser, ENUM_REG_ENUM_OBJECT_ON_MODULE ) (Tr2Light_Blue.cpp:14).
blue.enums.Create("trinity.ShadowQualityFilter", Tr2Light.ShadowQualityFilter, {
  exposedName: "ShadowQualityFilter",
  exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Low", value: Tr2Light.ShadowQualityFilter.Low, description: "Light casts shadow when shadow quality is Low." },
    { name: "High", value: Tr2Light.ShadowQualityFilter.High, description: "Light casts shadow when shadow quality is High." },
    { name: "Raytraced", value: Tr2Light.ShadowQualityFilter.Raytraced, description: "Light casts shadow when shadow quality is Raytraced." }
  ]
});

// BLUE_REGISTER_ENUM_EX( "LightingQualityFilter", uint8_t, LightingQualityFilterChooser, ENUM_REG_ENUM_OBJECT_ON_MODULE ) (Tr2Light_Blue.cpp:22).
blue.enums.Create("trinity.LightingQualityFilter", Tr2Light.LightingQualityFilter, {
  exposedName: "LightingQualityFilter",
  exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Low", value: Tr2Light.LightingQualityFilter.Low, description: "Active when lighting quality is Low." },
    { name: "Medium", value: Tr2Light.LightingQualityFilter.Medium, description: "Active when lighting quality is Medium." },
    { name: "High", value: Tr2Light.LightingQualityFilter.High, description: "Active when lighting quality is High." }
  ]
});

// BLUE_REGISTER_ENUM_EX( "ReflectionQualityFilter", uint8_t, ReflectionQualityFilterChooser, ENUM_REG_ENUM_OBJECT_ON_MODULE ) (Tr2Light_Blue.cpp:31).
blue.enums.Create("trinity.ReflectionQualityFilter", Tr2Light.ReflectionQualityFilter, {
  exposedName: "ReflectionQualityFilter",
  exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Low", value: Tr2Light.ReflectionQualityFilter.Low, description: "Active when reflection quality is Low." },
    { name: "Medium", value: Tr2Light.ReflectionQualityFilter.Medium, description: "Active when reflection quality is Medium." },
    { name: "High", value: Tr2Light.ReflectionQualityFilter.High, description: "Active when reflection quality is High." },
    { name: "Ultra", value: Tr2Light.ReflectionQualityFilter.Ultra, description: "Active when reflection quality is Ultra." }
  ]
});


