// Source: trinity/trinity/Lights/Tr2PointLight.cpp
// Source: trinity/trinity/Lights/Tr2PointLight_Blue.cpp
import { exposure as be } from "#be";
import { IInitialize, INotify } from "#blue";
import { meta, type } from "#schema";
import { color } from "#math/color";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { mat4 } from "#math/mat4";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2Light } from "./Tr2Light.js";
import { MatrixCopyFrom3x4 } from "./lightConversion.js";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_BASE_COLOR = color.create();
const DEBUG_SELECTED_COLOR = color.create();
const DEBUG_LIGHT_MATRIX = mat4.create();

/** Carbon's `Color( 0.0, 0.0, 0.0, 0.2 )` (Tr2PointLight.cpp:18). */
const DEBUG_SELECTED_OFFSET = color.fromValues(0, 0, 0, 0.2);


/**
 * Omnidirectional light. Its LightData attributes are accessors over the
 * embedded record Tr2Light holds (Tr2PointLight_Blue.cpp:18-39).
 */
@be.define({
  name: "Tr2PointLight",
  // Tr2PointLight.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ Tr2Light ],
  // Tr2PointLight_Blue.cpp:11-50, in Carbon's order.
  interfaces: [ Tr2Light, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "flags", be.READWRITE | be.PERSIST, "trinity.Tr2LightFlags" ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "noiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseOctaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "lightingQuality", be.READWRITE | be.PERSIST | be.NOTIFY, "trinity.LightingQualityFilter" ],
    [ be.ATTR_CHOOSER, "castsShadows", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.PerLightShadowSetting" ],
    [ be.ATTR_CHOOSER, "reflectionMode", be.READWRITE | be.PERSIST | be.NOTIFY, "trinity.ReflectionQualityFilter" ],
    [ be.ATTR, "isVolumetric", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "scaleBrightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightProfilePath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lightProfile", be.READ ]
  ]
})
export class Tr2PointLight extends Tr2Light
{
  /** m_name (std::string) [READWRITE, PERSIST]: a name for artists (Tr2Light.h:103). */
  @type.string
  name = "";

  /** m_lightProfilePath (std::wstring) [READWRITE, PERSIST, NOTIFY]: the IES profile's path (Tr2Light.h:111). */
  @type.wpath("Tr2LightProfileRes")
  @meta.ui({
    widget: "filepath",
    fileFilter: "ies"
  })
  lightProfilePath = "";

  /** m_lightProfile (Tr2LightProfileResPtr) [READ]: the IES profile, loaded from its path (Tr2Light.h:110). */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  // Carbon maps these rows into the embedded LightData m_lightData
  // (Tr2Light.h:100). Each is an attribute over that path, as Tr2SkinnedObject's
  // m_lod rows are: the accessors only read and write the record, and maths
  // values are copied into the record's own storage.

  /**
   * m_lightData.flags (uint16_t) [READWRITE, PERSIST], with Tr2LightFlagChooser and no ENUM bit (Tr2PointLight_Blue.cpp:18).
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Lights/Tr2PointLight_Blue.cpp:18); chooser Tr2LightFlagChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:34).
   *
   * @returns {number} The light flag bits.
   */
  @type.uint16
  get flags()
  {
    return this._lightData.flags;
  }

  /**
   * Writes m_lightData.flags.
   *
   * @param {number} value The light flag bits.
   */
  set flags(value)
  {
    this._lightData.flags = value;
  }

  /**
   * m_lightData.position (Vector3) [READWRITE, PERSIST] (Tr2PointLight_Blue.cpp:19).
   *
   * @returns {vec3} The light data's position vector itself.
   */
  @type.vec3
  get position()
  {
    return this._lightData.position;
  }

  /**
   * Writes m_lightData.position in place.
   *
   * @param {vec3} value The position, copied into the light data.
   */
  set position(value)
  {
    vec3.copy(this._lightData.position, value);
  }

  /**
   * m_lightData.rotation (Quaternion) [READWRITE, PERSIST] (Tr2PointLight_Blue.cpp:20).
   *
   * @returns {quat} The light data's rotation quaternion itself.
   */
  @type.quat
  get rotation()
  {
    return this._lightData.rotation;
  }

  /**
   * Writes m_lightData.rotation in place.
   *
   * @param {quat} value The rotation, copied into the light data.
   */
  set rotation(value)
  {
    quat.copy(this._lightData.rotation, value);
  }

  /**
   * m_lightData.boneIndex (int32_t) [READWRITE, PERSIST, NOTIFY] (Tr2PointLight_Blue.cpp:21).
   *
   * @returns {number} The bone index.
   */


  @type.int32
  @meta.ui({
    widget: "boneindex"
  })
  get boneIndex()
  {
    return this._lightData.boneIndex;
  }

  /**
   * Writes m_lightData.boneIndex.
   *
   * @param {number} value The bone index.
   */
  set boneIndex(value)
  {
    this._lightData.boneIndex = value;
  }

  /**
   * m_lightData.radius (float) [READWRITE, PERSIST] (Tr2PointLight_Blue.cpp:23).
   *
   * @returns {number} The radius.
   */
  @type.float32
  get radius()
  {
    return this._lightData.radius;
  }

  /**
   * Writes m_lightData.radius.
   *
   * @param {number} value The radius.
   */
  set radius(value)
  {
    this._lightData.radius = value;
  }

  /**
   * m_lightData.innerRadius (float) [READWRITE, PERSIST] (Tr2PointLight_Blue.cpp:24).
   *
   * @returns {number} The inner radius.
   */
  @type.float32
  get innerRadius()
  {
    return this._lightData.innerRadius;
  }

  /**
   * Writes m_lightData.innerRadius.
   *
   * @param {number} value The inner radius.
   */
  set innerRadius(value)
  {
    this._lightData.innerRadius = value;
  }

  /**
   * m_lightData.color (Color) [READWRITE, PERSIST, NOTIFY] (Tr2PointLight_Blue.cpp:26).
   *
   * @returns {vec4} The light data's color itself.
   */


  @type.color
  @meta.ui({
    srgb: false
  })
  get color()
  {
    return this._lightData.color;
  }

  /**
   * Writes m_lightData.color in place.
   *
   * @param {vec4} value The color, copied into the light data.
   */
  set color(value)
  {
    color.copy(this._lightData.color, value);
  }

  /**
   * m_lightData.brightness (float) [READWRITE, PERSIST, NOTIFY] (Tr2PointLight_Blue.cpp:27).
   *
   * @returns {number} The brightness.
   */


  @type.float32
  get brightness()
  {
    return this._lightData.brightness;
  }

  /**
   * Writes m_lightData.brightness.
   *
   * @param {number} value The brightness.
   */
  set brightness(value)
  {
    this._lightData.brightness = value;
  }

  /**
   * m_lightData.noiseAmplitude (float) [READWRITE, PERSIST] (Tr2PointLight_Blue.cpp:29).
   *
   * @returns {number} The noise amplitude.
   */
  @type.float32
  @meta.ui({
    group: "Noise"
  })
  get noiseAmplitude()
  {
    return this._lightData.noiseAmplitude;
  }

  /**
   * Writes m_lightData.noiseAmplitude.
   *
   * @param {number} value The noise amplitude.
   */
  set noiseAmplitude(value)
  {
    this._lightData.noiseAmplitude = value;
  }

  /**
   * m_lightData.noiseFrequency (float) [READWRITE, PERSIST] (Tr2PointLight_Blue.cpp:30).
   *
   * @returns {number} The noise frequency.
   */
  @type.float32
  @meta.ui({
    group: "Noise"
  })
  get noiseFrequency()
  {
    return this._lightData.noiseFrequency;
  }

  /**
   * Writes m_lightData.noiseFrequency.
   *
   * @param {number} value The noise frequency.
   */
  set noiseFrequency(value)
  {
    this._lightData.noiseFrequency = value;
  }

  /**
   * m_lightData.noiseOctaves (uint32_t) [READWRITE, PERSIST] (Tr2PointLight_Blue.cpp:31).
   *
   * @returns {number} The noise octave count.
   */
  @type.uint32
  @meta.ui({
    group: "Noise"
  })
  get noiseOctaves()
  {
    return this._lightData.noiseOctaves;
  }

  /**
   * Writes m_lightData.noiseOctaves.
   *
   * @param {number} value The noise octave count.
   */
  set noiseOctaves(value)
  {
    this._lightData.noiseOctaves = value;
  }

  /**
   * m_lightData.lightingQuality.m_filter (uint8_t) [READWRITE, PERSIST, NOTIFY], with LightingQualityFilterChooser and no ENUM bit (Tr2PointLight_Blue.cpp:33): one bit per LightingQuality the light is active under.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Lights/Tr2PointLight_Blue.cpp:33); chooser LightingQualityFilterChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:16).
   *
   * @returns {number} The lighting quality filter bits.
   */
  @type.uint8
  get lightingQuality()
  {
    return this._lightData.lightingQuality;
  }

  /**
   * Writes m_lightData.lightingQuality.m_filter.
   *
   * @param {number} value The lighting quality filter bits.
   */
  set lightingQuality(value)
  {
    this._lightData.lightingQuality = value;
  }

  /**
   * m_lightData.castsShadows (int32 PerLightShadowSetting) [READWRITE, PERSIST, NOTIFY, ENUM], with the
   * PerLightShadowSettingChooser registered as `trinity.PerLightShadowSetting` (Disabled / Enabled Only On
   * High/Raytraced / Enabled, trinity 7af65da0^ Tr2Light_Blue.cpp:8-14).
   * Carbon at a0d47196: MAP_ATTRIBUTE_WITH_CHOOSER of m_lightData.castsShadows.m_filter (uint8_t) [READWRITE,
   * PERSIST, NOTIFY], no ENUM, with the bit chooser registered as ShadowQualityFilter
   * (trinity/trinity/Lights/Tr2PointLight_Blue.cpp:34; Tr2Light_Blue.cpp:8-14).
   *
   * @adapted EVE/Carbon version conflict: shipped files store the four-byte PerLightShadowSetting; Carbon Tr2PointLight_Blue.cpp:34
   * @returns {number} The PerLightShadowSetting value.
   */
  @type.int32
  @type.enum("trinity.PerLightShadowSetting")
  get castsShadows()
  {
    return this._lightData.castsShadows;
  }

  /**
   * Writes m_lightData.castsShadows.
   *
   * @param {number} value The PerLightShadowSetting value.
   */
  set castsShadows(value)
  {
    this._lightData.castsShadows = value;
  }

  /**
   * m_lightData.tags.reflects.m_filter (uint8_t) [READWRITE, PERSIST, NOTIFY], with ReflectionQualityFilterChooser and no ENUM bit (Tr2PointLight_Blue.cpp:35): one bit per ReflectionQuality a reflection probe face takes the light under.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Lights/Tr2PointLight_Blue.cpp:35); chooser ReflectionQualityFilterChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:24).
   *
   * @returns {number} The reflection quality filter bits.
   */
  @type.uint8
  get reflectionMode()
  {
    return this._lightData.reflectionMode;
  }

  /**
   * Writes m_lightData.tags.reflects.m_filter.
   *
   * @param {number} value The reflection quality filter bits.
   */
  set reflectionMode(value)
  {
    this._lightData.reflectionMode = value;
  }

  /**
   * m_lightData.isVolumetric (bool) [READWRITE, PERSIST, NOTIFY] (Tr2PointLight_Blue.cpp:36).
   *
   * @returns {boolean} True when the light is volumetric.
   */


  @type.boolean
  get isVolumetric()
  {
    return this._lightData.isVolumetric;
  }

  /**
   * Writes m_lightData.isVolumetric.
   *
   * @param {boolean} value True to make the light volumetric.
   */
  set isVolumetric(value)
  {
    this._lightData.isVolumetric = value;
  }

  /** m_type (LIGHT_TYPE): the light's kind, fixed by its class (Tr2Light.h:101). @carbon */
  @type.int32
  @type.enum("trinity.Tr2Light.LIGHT_TYPE")
  type = Tr2Light.POINT_LIGHT;

  /**
   * Carbon Tr2PointLight::RenderDebugInfo (Tr2PointLight.cpp:14-29): two solid
   * spheres at the light position, outer radius then inner radius, coloured
   * by colour * brightness at alpha 0.1, zero-fail-selected alpha + 0.2.
   *
   * The light matrix starts from the stored bone transform; a bone in range
   * overwrites its 3x4 part (the stored transform is not updated), and the
   * result is followed by the world matrix.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {mat4} worldMatrix The owner's world matrix.
   * @param {Float32Array|null} [bones] Packed Float4x3 bone matrices.
   * @param {number} [boneCount] Number of bones in `bones`.
   * @carbon
   */
  RenderDebugInfo(renderer, worldMatrix, bones = null, boneCount = 0)
  {
    const baseColor = color.scale(DEBUG_BASE_COLOR, this._lightData.color, this._lightData.brightness);
    baseColor[3] = 0.1;
    const selectedColor = color.add(DEBUG_SELECTED_COLOR, baseColor, DEBUG_SELECTED_OFFSET);

    const lightMatrix = mat4.copy(DEBUG_LIGHT_MATRIX, this.boneTransform);
    if (this._lightData.boneIndex >= 0 && this._lightData.boneIndex < boneCount)
    {
      MatrixCopyFrom3x4(lightMatrix, bones, this._lightData.boneIndex);
    }
    // Carbon (row-vector): lightMatrix *= worldMatrix - bone first.
    mat4.multiply(lightMatrix, worldMatrix, lightMatrix);

    renderer.DrawSphere__TransformCenterRadius(
      Tr2DebugObjectReference.create__Object(this),
      lightMatrix,
      this._lightData.position,
      this._lightData.radius,
      10,
      ITr2DebugRenderer2.Effect.Solid,
      Tr2DebugColor.create__ColorZFail(selectedColor, baseColor));
    renderer.DrawSphere__TransformCenterRadius(
      Tr2DebugObjectReference.create__Object(this),
      lightMatrix,
      this._lightData.position,
      this._lightData.innerRadius,
      10,
      ITr2DebugRenderer2.Effect.Solid,
      Tr2DebugColor.create__ColorZFail(selectedColor, baseColor));
  }

}

