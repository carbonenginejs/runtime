// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { quat } from "#math/quat";
import { EveSOFDataHullLightSetItem } from "./EveSOFDataHullLightSetItem.js";

/** Extends a hull light item with rotation and inner and outer cone angles for spot-light emission. */
// Carbon derives this from EveSOFDataHullLightSetItem (EveSOFData.h:
// 1422-1429) and maps the full base surface (including lightColor) plus
// rotation, innerAngle, and outerAngle (EveSOFData_Blue.cpp:1096-1114).
@be.define({
  name: "EveSOFDataHullLightSetSpotLight",
  // EveSOFData.h:1456-1457: the C++ base list, in Carbon's order.
  inherit: [ EveSOFDataHullLightSetItem ],
  interfaces: [ EveSOFDataHullLightSetItem ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "flags", be.READWRITE | be.PERSIST, "trinity.Tr2LightFlags" ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "lightColor", be.READWRITE | be.PERSIST | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerAngle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "outerAngle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseOctaves", be.READWRITE | be.PERSIST ]
  ],
  ui: {
    boneIndex: {
      widget: "boneindex"
    }
  }
})
export class EveSOFDataHullLightSetSpotLight extends EveSOFDataHullLightSetItem
{

  /** m_data.rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_data.innerAngle (float) [READWRITE, PERSIST] */
  @type.float32
  innerAngle = 0;

  /** m_data.outerAngle (float) [READWRITE, PERSIST] */
  @type.float32
  outerAngle = 0;

  /**
   * The item's light data (EveSOFDataHullLightSetItem.getData) with the spot light's rotation and angles, and the type
   * its constructor sets (EveSOFData.cpp:1021-1025).
   *
   * Ours: Carbon keeps m_data on the item; ours exposes its fields on the item.
   * @param {EveSOFDataHullLightSetSpotLight} item The spot light item.
   * @returns {import("./EveSOFDataHullLightSetItem.js").HullLightSetItemData} Its light data.
   */
  static getData(item)
  {
    const data = super.getData(item);
    data.rotation = Array.from(item.rotation);
    data.innerAngle = item.innerAngle;
    data.outerAngle = item.outerAngle;
    data.type = EveSOFDataHullLightSetItem.LightType.SPOT_LIGHT;
    return data;
  }

}
