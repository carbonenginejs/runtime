import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataFactionColorSet } from "../faction/EveSOFDataFactionColorSet.js";
import { vec3 } from "#math/vec3";

/** Provides the common faction, flag, bone, position, radius, brightness, and noise fields shared by point, textured-point, and spot lights. */
@be.define({
  name: "EveSOFDataHullLightSetItem",
  // EveSOFData.h:1402-1403: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:1062-1074, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "flags", be.READWRITE | be.PERSIST, "trinity.Tr2LightFlags" ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "lightColor", be.READWRITE | be.PERSIST | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseOctaves", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataHullLightSetItem extends IRoot
{
  /** ColorType (EveSOFData.h:177). */
  static ColorType = EveSOFDataFactionColorSet.ColorType;


  /**
   * m_data.lightColor (SOFDataFactionColorChooser::ColorType - enum ColorType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1068); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.SOFDataFactionColorChooser.ColorType")
  lightColor = 0;

  /**
   * m_data.flags (uint16_t) [READWRITE, PERSIST]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1065); chooser Tr2LightFlagChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:16).
   */
  @type.uint16
  flags = 1;

  /** m_data.boneIndex (int) [READWRITE, PERSIST] */
  @type.int32
  boneIndex = -1;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_data.position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_data.radius (float) [READWRITE, PERSIST] */
  @type.float32
  radius = 0;

  /** m_data.innerRadius (float) [READWRITE, PERSIST] */
  @type.float32
  innerRadius = 0;

  /** m_data.brightness (float) [READWRITE, PERSIST] */
  @type.float32
  brightness = 0;

  /** m_data.noiseAmplitude (float) [READWRITE, PERSIST] */
  @type.float32
  noiseAmplitude = 0;

  /** m_data.noiseFrequency (float) [READWRITE, PERSIST] */
  @type.float32
  noiseFrequency = 1;

  /** m_data.noiseOctaves (int) [READWRITE, PERSIST] */
  @type.int32
  noiseOctaves = 1;

  /** LIGHT_TYPE (EveSOFData.h:1412). */
  static LightType = Object.freeze({
    POINT_LIGHT: 0,
    TEXTURED_POINT_LIGHT: 1,
    SPOT_LIGHT: 2
  });

  /**
   * The item's light data, Carbon's m_data, which the data manager copies for each item (EveSOFDataMgr.cpp:1003-1006).
   * The fields a subclass does not expose keep the base constructor's values (EveSOFData.cpp:992-1012), and the type
   * is the one its class's constructor sets (EveSOFData.cpp:1014-1025).
   *
   * Ours: Carbon keeps m_data on the item; ours exposes its fields on the item and its subclasses.
   * @param {EveSOFDataHullLightSetItem} item A point, textured point or spot light item.
   * @returns {HullLightSetItemData} Its light data.
   */
  static getData(item)
  {
    const spot = BeClasses.DynamicCast(item, getRegisteredConstructor("EveSOFDataHullLightSetSpotLight"));
    const textured = BeClasses.DynamicCast(item, getRegisteredConstructor("EveSOFDataHullLightSetTexturedPointLight"));
    const LightType = EveSOFDataHullLightSetItem.LightType;
    return {
      position: Array.from(item.position),
      rotation: spot !== null ? Array.from(spot.rotation) : [ 0, 0, 0, 1 ],
      radius: item.radius,
      innerRadius: item.innerRadius,
      brightness: item.brightness,
      noiseAmplitude: item.noiseAmplitude,
      noiseFrequency: item.noiseFrequency,
      noiseOctaves: item.noiseOctaves,
      lightColor: item.lightColor,
      texturePath: textured !== null ? textured.texturePath : "",
      innerAngle: spot !== null ? spot.innerAngle : 0,
      outerAngle: spot !== null ? spot.outerAngle : 0,
      boneIndex: item.boneIndex,
      flags: item.flags,
      type: spot !== null ? LightType.SPOT_LIGHT
        : textured !== null ? LightType.TEXTURED_POINT_LIGHT : LightType.POINT_LIGHT
    };
  }

}

/**
 * A hull light item's data as Carbon keeps it (EveSOFDataHullLightSetItem::HullLightSetItemData,
 * EveSOFData.h:1419-1436).
 *
 * @typedef {object} HullLightSetItemData
 * @property {number[]} position The light's position.
 * @property {number[]} rotation Its rotation quaternion; a spot light's own, otherwise identity.
 * @property {number} radius Its radius.
 * @property {number} innerRadius Its inner radius.
 * @property {number} brightness Its brightness.
 * @property {number} noiseAmplitude Its noise amplitude.
 * @property {number} noiseFrequency Its noise frequency.
 * @property {number} noiseOctaves Its noise octaves.
 * @property {number} lightColor The faction color it takes.
 * @property {string} texturePath A textured point light's texture, otherwise empty.
 * @property {number} innerAngle A spot light's inner angle, otherwise 0.
 * @property {number} outerAngle A spot light's outer angle, otherwise 0.
 * @property {number} boneIndex The bone it follows, or -1.
 * @property {number} flags Its Tr2LightManager flags.
 * @property {number} type Its LIGHT_TYPE.
 */
