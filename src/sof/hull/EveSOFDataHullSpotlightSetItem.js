import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { EveSOFDataFactionColorSet } from "../faction/EveSOFDataFactionColorSet.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";

/** Defines a faction-aware spotlight placement with group and booster policy, cone, flare, sprite, saturation, scale, and typed spotlight-light data. */
@be.define({
  name: "EveSOFDataHullSpotlightSetItem",
  // EveSOFData.h:622-623: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:309-322, in Carbon's order.
  members: [
    [ be.ATTR, "transform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "colorType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR, "boosterGainInfluence", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "groupIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spriteScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "coneIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "flareIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spriteIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "saturation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "light", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataHullSpotlightSetItem extends IRoot
{
  /** ColorType (EveSOFData.h:177). */
  static ColorType = EveSOFDataFactionColorSet.ColorType;


  /**
   * m_colorType (SOFDataFactionColorChooser::ColorType - enum ColorType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:314); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.SOFDataFactionColorChooser.ColorType")
  colorType = 12;

  /** m_boneIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    widget: "boneindex"
  })
  boneIndex = 0;

  /** m_transform (Matrix) [READWRITE, PERSIST] */
  @type.mat4
  transform = mat4.create();

  /** m_boosterGainInfluence (bool) [READWRITE, PERSIST] */
  @type.boolean
  boosterGainInfluence = false;

  /** m_groupIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  groupIndex = -1;

  /** m_spriteScale (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  spriteScale = vec3.fromValues(1, 1, 1);

  /** m_coneIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  coneIntensity = 0;

  /** m_flareIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  flareIntensity = 0;

  /** m_spriteIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  spriteIntensity = 0;

  /** m_saturation (float) [READWRITE, PERSIST] */
  @type.float32
  saturation = 1;

  /** m_light (EveSOFDataSpotLightAttachmentPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataSpotLightAttachment")
  light = null;

}
