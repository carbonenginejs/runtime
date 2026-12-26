// Source: trinity/trinity/Lights/Tr2Light.h:21-56
// Source: trinity/trinity/Lights/Tr2Light.cpp:13-83
import { blue, EnumRegistrationType } from "#blue";
import { color } from "#math/color";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { noise } from "#math/noise";
import { CcpTime } from "../../../blue/CcpTime.js";
import { Tr2LightManager } from "../../core/lighting/Tr2LightManager.js";
import { CreateLightRecord } from "./lightConversion.js";
import { EnumFilter } from "../../core/EnumFilter.js";
import { ShadowQuality } from "../../generated/trinityCore/enums.js";

// Conversion scratch (lights convert one at a time).
const ROTATION_SCRATCH = mat4.create();
const LIGHT_ROTATION_SCRATCH = mat4.create();
const DIRECTION_SCRATCH = vec3.create();

/** TRI_2PI (TriMath.h:245), a float literal. */
const TRI_2PI = Math.fround(6.283185307);


/**
 * Carbon LightData (Tr2Light.h:21-56): one light's authored values - position,
 * colour, brightness and noise, radii, orientation and cone angles, the
 * lighting qualities it is active under, texture path, bone index, flags, the
 * shadow qualities it casts under, volumetric flag, the reflection qualities
 * it is reflected under and start time.
 *
 * Carbon does not expose it to Blue. Its owners embed it by value
 * (Tr2Light::m_lightData, Tr2Light.h:100; EveSmartLightPointLight::
 * m_lightGroupData, EveSmartLightPointLight.h:42; the attachment sets' light
 * structs, e.g. EveBannerSet.h:34) and map their Blue attributes into its
 * members.
 *
 * The two quality filters are held as the integers those attributes map,
 * Carbon's `lightingQuality.m_filter` and `tags.reflects.m_filter`
 * (Tr2PointLight_Blue.cpp:33,35; EveSmartLightPointLight_Blue.cpp:25).
 *
 * @carbon
 */
@meta.define({
  name: "LightData",
  members: [
    [ meta.ATTR, "position", meta.PERSISTONLY ],
    [ meta.ATTR, "color", meta.PERSISTONLY ],
    [ meta.ATTR, "brightness", meta.PERSISTONLY ],
    [ meta.ATTR, "noiseAmplitude", meta.PERSISTONLY ],
    [ meta.ATTR, "noiseFrequency", meta.PERSISTONLY ],
    [ meta.ATTR, "noiseOctaves", meta.PERSISTONLY ],
    [ meta.ATTR, "radius", meta.PERSISTONLY ],
    [ meta.ATTR, "innerRadius", meta.PERSISTONLY ],
    [ meta.ATTR, "rotation", meta.PERSISTONLY ],
    [ meta.ATTR, "outerAngle", meta.PERSISTONLY ],
    [ meta.ATTR, "innerAngle", meta.PERSISTONLY ],
    [ meta.ATTR, "lightingQuality", meta.PERSISTONLY ],
    [ meta.ATTR, "texturePath", meta.PERSISTONLY ],
    [ meta.ATTR, "boneIndex", meta.PERSISTONLY ],
    [ meta.ATTR, "flags", meta.PERSISTONLY ],
    [ meta.ATTR, "castsShadows", meta.PERSISTONLY ],
    [ meta.ATTR, "isVolumetric", meta.PERSISTONLY ],
    [ meta.ATTR, "reflectionMode", meta.PERSISTONLY ],
    [ meta.ATTR, "startTime", meta.PERSISTONLY ]
  ]
})
export class LightData
{

  /**
   * Carbon's PerLightShadowSetting (trinity/trinity/Lights/Tr2Light.h:20-25 before trinity 7af65da0d), the type of
   * castsShadows in the files EVE ships. Upstream replaced it with EnumFilter<ShadowQuality> (Tr2Light.h:50).
   */
  static PerLightShadowSetting = {
    DISABLED: 0,
    ENABLED_ONLY_ON_HIGH_QUALITY: 1,
    ALWAYS_ENABLED: 2
  };

  /**
   * position (Vector3) = (0, 0, 0) (Tr2Light.cpp:14).
   *
   * @carbon
   */
  @type.vec3
  position = vec3.create();

  /**
   * color (Color) = (0, 0, 0, 1) (Tr2Light.cpp:15).
   *
   * @carbon
   */
  @type.color
  color = color.fromValues(0, 0, 0, 1);

  /**
   * brightness (float) = 1 (Tr2Light.cpp:16).
   *
   * @carbon
   */
  @type.float32
  brightness = 1;

  /**
   * noiseAmplitude (float) = 0 (Tr2Light.cpp:17).
   *
   * @carbon
   */
  @type.float32
  noiseAmplitude = 0;

  /**
   * noiseFrequency (float) = 1 (Tr2Light.cpp:18).
   *
   * @carbon
   */
  @type.float32
  noiseFrequency = 1;

  /**
   * noiseOctaves (uint32_t) = 1 (Tr2Light.cpp:19).
   *
   * @carbon
   */
  @type.uint32
  noiseOctaves = 1;

  /**
   * radius (float) = 0 (Tr2Light.cpp:20).
   *
   * @carbon
   */
  @type.float32
  radius = 0;

  /**
   * innerRadius (float) = 0 (Tr2Light.cpp:21).
   *
   * @carbon
   */
  @type.float32
  innerRadius = 0;

  /**
   * rotation (Quaternion) = (0, 0, 0, 1) (Tr2Light.cpp:22).
   *
   * @carbon
   */
  @type.quat
  rotation = quat.create();

  /**
   * outerAngle (float) = 0 (Tr2Light.cpp:24).
   *
   * @carbon
   */
  @type.float32
  outerAngle = 0;

  /**
   * innerAngle (float) = 0 (Tr2Light.cpp:23).
   *
   * @carbon
   */
  @type.float32
  innerAngle = 0;

  /**
   * lightingQuality (EnumFilter<LightingQuality>, Tr2Light.h:42), held as its
   * uint8_t m_filter (EnumFilter.h:59): one bit per LightingQuality the light is
   * active under. AllBits() = 0xff, active under every lighting quality
   * (Tr2Light.cpp:25; EnumFilter.h:51-56).
   *
   * @carbon
   */
  @type.uint8
  lightingQuality = EnumFilter.allBits();

  /**
   * texturePath (std::wstring) = L"" (Tr2Light.cpp:26).
   *
   * @carbon
   */
  @type.wpath("TriTextureRes")
  texturePath = "";

  /**
   * boneIndex (int32_t) = -1 (Tr2Light.cpp:27).
   *
   * @carbon
   */
  @type.int32
  boneIndex = -1;

  /**
   * flags (uint16_t) = Tr2LightManager::FLAG_DEFAULT (Tr2Light.cpp:28).
   *
   * @carbon
   */
  @type.uint16
  flags = Tr2LightManager.FLAG_DEFAULT;

  /**
   * castsShadows (PerLightShadowSetting) = DISABLED. Carbon now declares an
   * EnumFilter<ShadowQuality> here, default-constructed to no bits (Tr2Light.h:50).
   *
   * @adapted EVE/Carbon version conflict: shipped files store the four-byte PerLightShadowSetting; Carbon Tr2Light.h:50
   * @carbon
   */
  @type.int32
  @type.enum("trinity.PerLightShadowSetting")
  castsShadows = LightData.PerLightShadowSetting.DISABLED;

  /**
   * isVolumetric (bool) = false (Tr2Light.cpp:30).
   *
   * @carbon
   */
  @type.boolean
  isVolumetric = false;

  /**
   * Carbon's tags (Tr2LightTags, Tr2Light.h:53), held as tags.reflects.m_filter
   * (uint8_t; Tr2LightManager.h:51-54; EnumFilter.h:59) under the name every owner
   * maps it to, "reflectionMode" (e.g. Tr2PointLight_Blue.cpp:35): one bit per
   * ReflectionQuality a reflection probe face takes the light under.
   * Default-constructed: no bits, reflected under no reflection quality.
   *
   * @carbon
   */
  @type.uint8
  reflectionMode = 0;

  /**
   * startTime (Be::Time) = BeOS->GetCurrentFrameTime(), set by the constructor (Tr2Light.cpp:29).
   *
   * @carbon
   */
  @type.float64
  startTime = 0;

  /**
   * Captures the construction frame in Blue ticks.
   * Source: trinity/trinity/Lights/Tr2Light.cpp:29.
   */
  constructor()
  {
    this.startTime = blue.os.GetCurrentFrameTime();
  }

  /**
   * Carbon's implicit LightData copy assignment, which JavaScript cannot
   * overload: every member copied, vectors into this record's own storage
   * (Tr2Light.h:21-56).
   *
   * @renamed operator=
   * @param {LightData} other
   * @returns {LightData} this
   */
  Copy(other)
  {
    vec3.copy(this.position, other.position);
    color.copy(this.color, other.color);
    this.brightness = other.brightness;
    this.noiseAmplitude = other.noiseAmplitude;
    this.noiseFrequency = other.noiseFrequency;
    this.noiseOctaves = other.noiseOctaves;
    this.radius = other.radius;
    this.innerRadius = other.innerRadius;
    quat.copy(this.rotation, other.rotation);
    this.outerAngle = other.outerAngle;
    this.innerAngle = other.innerAngle;
    this.lightingQuality = other.lightingQuality;
    this.texturePath = other.texturePath;
    this.boneIndex = other.boneIndex;
    this.flags = other.flags;
    this.castsShadows = other.castsShadows;
    this.isVolumetric = other.isVolumetric;
    this.reflectionMode = other.reflectionMode;
    this.startTime = other.startTime;
    return this;
  }

  /**
   * Carbon LightData::AsPerPointLightData (Tr2Light.cpp:41-72): the light in
   * the light manager's per-light form under a transform.
   *
   * - Brightness is scaled by the parent's, and flickers with Perlin noise over
   *   the time since the light started when noiseAmplitude is set
   *   (cpp:46-51).
   * - The colour is the RGB scaled by that brightness; the radii by the
   *   parent scale.
   * - The position is transformed; the direction is -Z under the light's
   *   rotation then the transform.
   * - A point light has zero cone angles and the 45-degree projection
   *   distance; the shadow flag follows the castsShadows setting and
   *   shadowQuality, the volumetric flag isVolumetric.
   *
   * @adapted - Carbon returns the record by value. Every caller converts lights in a
   *   per-frame loop and hands the record straight to the light manager, which
   *   copies it, so writing into the caller's `out` avoids a per-light allocation.
   *   - Carbon narrows innerRadius, the direction and the angles to Float_16 and
   *   packs the flags with the profile index through PackFlags (cpp:54-55).
   *   Here they stay float and the profile stays on the record; the light
   *   manager packs both when it builds the light buffer (Tr2LightManager._Pack).
   * @adapted EVE/Carbon version conflict: shipped files store the four-byte PerLightShadowSetting; Carbon Tr2Light.cpp:65-68
   *   So the shadow flag keeps that setting's rule: ALWAYS_ENABLED, or
   *   ENABLED_ONLY_ON_HIGH_QUALITY at High or Raytraced, where Carbon tests
   *   castsShadows.HasBit( shadowQuality ).
   * @param {mat4} transform
   * @param {LightFeatures} features
   * @param {number} shadowQuality A ShadowQuality value.
   * @param {object} out A light record (CreateLightRecord) to write.
   * @returns {object} out
   * @carbon
   */
  AsPerPointLightData(transform, features, shadowQuality, out)
  {
    // cpp:46-51.
    let composedBrightness = Math.fround(this.brightness * features.parentBrightness);
    if (this.noiseAmplitude !== 0)
    {
      const elapsed = CcpTime.timeAsDouble(blue.os.GetCurrentFrameTime() - this.startTime);
      const flicker = Math.fround(noise.perlin1DCarbon(elapsed * this.noiseFrequency, 2, 2, this.noiseOctaves));
      composedBrightness = Math.fround(composedBrightness * Math.fround(Math.fround((flicker + 1) / 2) * this.noiseAmplitude));
    }

    // cpp:52-55.
    out.color[0] = this.color[0] * composedBrightness;
    out.color[1] = this.color[1] * composedBrightness;
    out.color[2] = this.color[2] * composedBrightness;
    out.radius = Math.fround(this.radius * features.parentScale);
    out.innerRadius = Math.fround(this.innerRadius * features.parentScale);
    out.flags = this.flags;

    // cpp:56 - TransformCoord.
    vec3.transformMat4(out.position, this.position, transform);

    // cpp:58 - Carbon (row-vector): RotationMatrix( rotation ) * transform.
    mat4.fromQuat(ROTATION_SCRATCH, this.rotation);
    mat4.multiply(LIGHT_ROTATION_SCRATCH, transform, ROTATION_SCRATCH);
    // cpp:59 - Transform( (0, 0, -1, 0), lightRotation ): w = 0, so the basis only.
    const m = LIGHT_ROTATION_SCRATCH;
    vec3.set(DIRECTION_SCRATCH, -m[8], -m[9], -m[10]);
    vec3.normalize(out.direction, DIRECTION_SCRATCH);

    // cpp:61-63.
    out.outerAngle = 0;
    out.innerAngle = 0;
    out.projectionPlaneDistance = Math.fround(1 / Math.tan(Math.fround(Math.fround(TRI_2PI * 45) / 360)));

    // cpp:65-69.
    const setting = LightData.PerLightShadowSetting;
    if (this.castsShadows === setting.ALWAYS_ENABLED
      || (this.castsShadows === setting.ENABLED_ONLY_ON_HIGH_QUALITY && shadowQuality === ShadowQuality.SHADOW_HIGH)
      || (this.castsShadows === setting.ENABLED_ONLY_ON_HIGH_QUALITY && shadowQuality === ShadowQuality.SHADOW_RAYTRACED))
    {
      out.flags |= Tr2LightManager.FLAG_CASTS_SHADOWS;
    }
    out.flags |= this.isVolumetric ? Tr2LightManager.FLAG_IS_VOLUMETRIC : 0;

    return out;
  }

  /**
   * Carbon LightData::AsPerSpotLightData (Tr2Light.cpp:74-83): the point
   * conversion, then the cosines of the cone angles and 1/tan of the outer
   * angle - Infinity at outerAngle 0, as Carbon ships it.
   *
   * @adapted the out-form and float storage of AsPerPointLightData.
   * @param {mat4} transform
   * @param {LightFeatures} features
   * @param {number} shadowQuality A ShadowQuality value.
   * @param {object} out A light record (CreateLightRecord) to write.
   * @returns {object} out
   * @carbon
   */
  AsPerSpotLightData(transform, features, shadowQuality, out)
  {
    this.AsPerPointLightData(transform, features, shadowQuality, out);

    out.outerAngle = Math.fround(Math.cos(Math.fround(Math.fround(TRI_2PI * this.outerAngle) / 360)));
    out.innerAngle = Math.fround(Math.cos(Math.fround(Math.fround(TRI_2PI * this.innerAngle) / 360)));
    out.projectionPlaneDistance = Math.fround(1 / Math.tan(Math.fround(Math.fround(TRI_2PI * this.outerAngle) / 360)));

    return out;
  }

}

// BLUE_REGISTER_ENUM_EX( "PerLightShadowSetting", PerLightShadowSetting, PerLightShadowSettingChooser,
// ENUM_REG_ENUM_OBJECT_ON_MODULE ) (trinity/trinity/Lights/Tr2Light_Blue.cpp:8-14 before trinity 7af65da0d).
blue.enums.Create("trinity.PerLightShadowSetting", LightData.PerLightShadowSetting, {
  exposedName: "PerLightShadowSetting",
  exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Disabled", value: LightData.PerLightShadowSetting.DISABLED, description: "Light does not cast shadow." },
    { name: "Enabled Only On High/Raytraced Shadow Quality Settings", value: LightData.PerLightShadowSetting.ENABLED_ONLY_ON_HIGH_QUALITY,
      description: "Light only casts shadow when Shadow Quality is set to High or Raytraced." },
    { name: "Enabled", value: LightData.PerLightShadowSetting.ALWAYS_ENABLED, description: "Light casts shadow regardless of Shadow Quality Setting" }
  ]
});
