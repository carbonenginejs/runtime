// Source: trinity/trinity/Lights/Tr2FactionLight.h
import { exposure as be } from "#be";
import { IsMatch, IInitialize, INotify } from "#blue";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { IEveInheritPropertiesOwner } from "../IEveInheritPropertiesOwner.js";
import { color } from "#math/color";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { Tr2Light } from "./Tr2Light.js";
import { hasFactionColor, resolveFactionColor } from "../resolveFactionColor.js";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { MatrixCopyFrom3x4 } from "./lightConversion.js";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_BASE_COLOR = color.create();
const DEBUG_SELECTED_COLOR = color.create();
const DEBUG_OUTER_COLOR = color.create();
const DEBUG_INNER_COLOR = color.create();
const DEBUG_INNER_ZFAIL_COLOR = color.create();
const DEBUG_BONE_MATRIX = mat4.create();
const DEBUG_LIGHT_MATRIX = mat4.create();

/** Carbon's spot-branch `Color( 0.0f, 0.0f, 0.0f, 0.025f )` (Tr2FactionLight.cpp:70). */
const DEBUG_COLOR_MOD = color.fromValues(0, 0, 0, 0.025);

/** Carbon's point-branch `Color( 0.0, 0.0, 0.0, 0.2 )` (Tr2FactionLight.cpp:90). */
const DEBUG_SELECTED_OFFSET = color.fromValues(0, 0, 0, 0.2);

/** Carbon's TRI_2PI float constant (Include/TriMath.h:245). */
const TRI_2PI = Math.fround(6.283185307);

/** A light whose colour is derived from a faction palette entry blended by a saturation factor, in addition to its own authored light attributes. */
@be.define({
  name: "Tr2FactionLight",
  // Tr2FactionLight.h:10-12: the C++ base list, in Carbon's order.
  inherit: [ Tr2Light, IEveInheritPropertiesOwner ],
  interfaces: [ IEveInheritPropertiesOwner, Tr2Light, IInitialize, INotify ],
  // Tr2FactionLight_Blue.cpp:10-55, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "flags", be.READWRITE | be.PERSIST, "trinity.Tr2LightFlags" ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "saturation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "factionColor", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.PROP_RO, "selectedColor" ],
    [ be.ATTR, "isSpotlight", be.READWRITE | be.PERSIST | be.NOTIFY ],
    // Quirk (Tr2FactionLight_Blue.cpp:20, :32; Carbon known defect CE-317): "rotation" is mapped twice on the one
    // member, both READWRITE | PERSIST, so a writer writes it twice and a reader takes the first.
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerAngle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "outerAngle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseOctaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "lightingQuality", be.READWRITE | be.PERSIST | be.NOTIFY, "trinity.LightingQualityFilter" ],
    [ be.ATTR_CHOOSER, "castsShadows", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.PerLightShadowSetting" ],
    [ be.ATTR_CHOOSER, "reflectionMode", be.READWRITE | be.PERSIST | be.NOTIFY, "trinity.ReflectionQualityFilter" ],
    [ be.ATTR, "isVolumetric", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "scaleBrightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightProfilePath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lightProfile", be.READ ],
    [ meta.ATTR, "color", meta.NOTIFY | meta.PERSIST ]
  ],
  ui: {
    lightProfilePath: {
      widget: "filepath",
      fileFilter: "ies"
    }
  }
})
// Tr2Light's members, mapped by the subclass as Carbon does (Tr2FactionLight_Blue.cpp:17, :45, :47-54).
export class Tr2FactionLight extends Tr2Light
{

  /** @carbon */
  _parentColorSet = null;

  /** Caller-owned faction-colour result; never aliases the SOF model. */
  _selectedFactionColor = color.createLinear();

  // Carbon maps these rows into the embedded LightData m_lightData
  // (Tr2Light.h:100). Each is an attribute over that path, as Tr2SkinnedObject's
  // m_lod rows are: the accessors only read and write the record, and maths
  // values are copied into the record's own storage.

  /**
   * m_lightData.flags (uint16_t) [READWRITE, PERSIST], with Tr2LightFlagChooser and no ENUM bit (Tr2FactionLight_Blue.cpp:18).
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Lights/Tr2FactionLight_Blue.cpp:18); chooser Tr2LightFlagChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:34).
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
   * m_lightData.position (Vector3) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:19).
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
   * m_lightData.rotation (Quaternion) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:20, again at :32).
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
   * m_lightData.boneIndex (int32_t) [READWRITE, PERSIST, NOTIFY] (Tr2FactionLight_Blue.cpp:21).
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
   * m_lightData.radius (float) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:23).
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
   * m_lightData.innerRadius (float) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:24).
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
   * m_lightData.brightness (float) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:26).
   *
   * @returns {number} The brightness.
   */
  @type.float32
  @meta.ui({
    group: "color"
  })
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
   * m_lightData.innerAngle (float) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:33).
   *
   * @returns {number} The inner cone angle.
   */
  @type.float32
  @meta.ui({
    group: "SpotlightOptions"
  })
  get innerAngle()
  {
    return this._lightData.innerAngle;
  }

  /**
   * Writes m_lightData.innerAngle.
   *
   * @param {number} value The inner cone angle.
   */
  set innerAngle(value)
  {
    this._lightData.innerAngle = value;
  }

  /**
   * m_lightData.outerAngle (float) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:34).
   *
   * @returns {number} The outer cone angle.
   */
  @type.float32
  @meta.ui({
    group: "SpotlightOptions"
  })
  get outerAngle()
  {
    return this._lightData.outerAngle;
  }

  /**
   * Writes m_lightData.outerAngle.
   *
   * @param {number} value The outer cone angle.
   */
  set outerAngle(value)
  {
    this._lightData.outerAngle = value;
  }

  /**
   * m_lightData.noiseAmplitude (float) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:36).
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
   * m_lightData.noiseFrequency (float) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:37).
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
   * m_lightData.noiseOctaves (uint32_t) [READWRITE, PERSIST] (Tr2FactionLight_Blue.cpp:38).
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
   * m_lightData.lightingQuality.m_filter (uint8_t) [READWRITE, PERSIST, NOTIFY], with LightingQualityFilterChooser and no ENUM bit (Tr2FactionLight_Blue.cpp:40): one bit per LightingQuality the light is active under.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Lights/Tr2FactionLight_Blue.cpp:40); chooser LightingQualityFilterChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:16).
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
   * (trinity/trinity/Lights/Tr2FactionLight_Blue.cpp:41; Tr2Light_Blue.cpp:8-14).
   *
   * @adapted EVE/Carbon version conflict: shipped files store the four-byte PerLightShadowSetting; Carbon Tr2FactionLight_Blue.cpp:41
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
   * m_lightData.tags.reflects.m_filter (uint8_t) [READWRITE, PERSIST, NOTIFY], with ReflectionQualityFilterChooser and no ENUM bit (Tr2FactionLight_Blue.cpp:42): one bit per ReflectionQuality a reflection probe face takes the light under.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Lights/Tr2FactionLight_Blue.cpp:42); chooser ReflectionQualityFilterChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:24).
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
   * m_lightData.isVolumetric (bool) [READWRITE, PERSIST, NOTIFY] (Tr2FactionLight_Blue.cpp:43).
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

  /**
   * m_lightData.color (Color), ours: Tr2FactionLight_Blue.cpp:17-54 maps no
   * "color" row (the faction colour drives it, cpp:46), so this carries meta
   * flags, not Carbon's.
   *
   * @returns {vec4} The light data's color itself.
   */
  @type.color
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
   * m_selectedColor (int) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Lights/Tr2FactionLight_Blue.cpp:28); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10).
   */
  @type.int32
  @meta.ui({
    group: "color"
  })
  factionColor = -1;

  /** m_saturation (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "color"
  })
  saturation = 1;

  /** m_isSpotlight (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  @meta.ui({
    group: "SpotlightOptions"
  })
  isSpotlight = false;

  /** m_type (LIGHT_TYPE): the light's kind, fixed by its class (Tr2Light.h:101). @carbon */
  type = Tr2Light.POINT_LIGHT;

  /**
   * Stores an inherited faction colour palette and recomputes the light's colour from it.
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>|null} colorSet The inherited faction colour palette; null leaves the light unchanged.
   */
  SetInheritProperties(colorSet)
  {
    if (colorSet)
    {
      this._parentColorSet = colorSet;
      this.SetLightColorFromFactionColor();
    }
  }

  /**
   * Recolours the light by blending its palette entry's luminance with the full palette colour by the saturation factor, reporting false when no palette entry is available.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the colour was set; false when the palette has no entry for the faction colour.
   */
  SetLightColorFromFactionColor()
  {
    if (!hasFactionColor(this._parentColorSet, this.factionColor))
    {
      return false;
    }
    const color = resolveFactionColor(
      this._selectedFactionColor,
      this._lightData.color,
      true,
      this.factionColor,
      this._parentColorSet
    );
    const intensity = color[0] * 0.299 + color[1] * 0.587 + color[2] * 0.114;
    const saturation = Math.max(0, Number(this.saturation) || 0);
    this._lightData.color[0] = intensity + (color[0] - intensity) * saturation;
    this._lightData.color[1] = intensity + (color[1] - intensity) * saturation;
    this._lightData.color[2] = intensity + (color[2] - intensity) * saturation;
    this._lightData.color[3] = color[3] ?? 1;
    return true;
  }

  /**
   * Light colour helper: Carbon's MAP_PROPERTY_READONLY "selectedColor" over
   * GetSelectedColor (Tr2FactionLight_Blue.cpp:29).
   *
   * @returns {vec4} The light's current colour.
   */
  @type.color
  @meta.ui({
    group: "color"
  })
  get selectedColor()
  {
    return this.GetSelectedColor();
  }

  /**
   * The light's current colour.
   *
   * @implemented
   * @carbon
   * @returns {vec4} The light data's color itself.
   */
  GetSelectedColor()
  {
    return this._lightData.color;
  }

  /**
   * Switches the light between spot and point when the spotlight flag is edited, and recomputes the faction-derived colour when the faction colour or saturation changes.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} The Tr2Light base's answer.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "isSpotlight"))
    {
      this.type = this.isSpotlight ? Tr2Light.SPOT_LIGHT : Tr2Light.POINT_LIGHT;
    }
    if (IsMatch(propertyName, "factionColor") || IsMatch(propertyName, "saturation"))
    {
      this.SetLightColorFromFactionColor();
    }
    return super._OnNotifyMember(propertyName);
  }

  /**
   * Carbon Tr2FactionLight::RenderDebugInfo (Tr2FactionLight.cpp:64-105): the
   * spot branch is Tr2SpotLight's body (two solid cones), the point branch is
   * Tr2PointLight's body (two solid spheres), chosen by `isSpotlight`.
   *
   * In both branches the bone matrix starts from the stored bone transform; a
   * bone in range overwrites its 3x4 part (the stored transform is not
   * updated).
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
    if (this.isSpotlight)
    {
      const baseColor = color.scale(DEBUG_BASE_COLOR, this._lightData.color, this._lightData.brightness);
      baseColor[3] = 0.025;
      const colorMod = DEBUG_COLOR_MOD;

      const boneMatrix = mat4.copy(DEBUG_BONE_MATRIX, this.boneTransform);
      if (this._lightData.boneIndex >= 0 && this._lightData.boneIndex < boneCount)
      {
        MatrixCopyFrom3x4(boneMatrix, bones, this._lightData.boneIndex);
      }

      // Carbon (row-vector): RotationMatrix( rotation ) * TranslationMatrix( position ) * boneMatrix * worldMatrix.
      const lightMatrix = mat4.fromRotationTranslation(DEBUG_LIGHT_MATRIX, this._lightData.rotation, this._lightData.position);
      mat4.multiply(lightMatrix, boneMatrix, lightMatrix);
      mat4.multiply(lightMatrix, worldMatrix, lightMatrix);

      const outerAngle = Math.fround(Math.fround(TRI_2PI * this._lightData.outerAngle) / 360);
      const innerAngle = Math.fround(Math.fround(TRI_2PI * this._lightData.innerAngle) / 360);

      renderer.DrawCone__TransformAngle(
        Tr2DebugObjectReference.create__Object(this),
        lightMatrix,
        this._lightData.radius,
        outerAngle,
        15,
        15,
        ITr2DebugRenderer2.Effect.Solid,
        Tr2DebugColor.create__ColorZFail(vec4.scaleAndAdd(DEBUG_OUTER_COLOR, baseColor, colorMod, 2), baseColor));
      renderer.DrawCone__TransformAngle(
        Tr2DebugObjectReference.create__Object(this),
        lightMatrix,
        this._lightData.innerRadius,
        innerAngle,
        15,
        15,
        ITr2DebugRenderer2.Effect.Solid,
        Tr2DebugColor.create__ColorZFail(
          vec4.scaleAndAdd(DEBUG_INNER_COLOR, baseColor, colorMod, 3),
          vec4.add(DEBUG_INNER_ZFAIL_COLOR, baseColor, colorMod)));
    }
    else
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

}

