// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataHullLightSetItem } from "./EveSOFDataHullLightSetItem.js";

/** Extends a hull light item with a texture resource while hiding the inherited light-color schema field used by other light types. */
// Carbon derives this from EveSOFDataHullLightSetItem (EveSOFData.h:
// 1410-1417) and re-maps the base surface WITHOUT lightColor, adding
// texturePath (EveSOFData_Blue.cpp:1076-1094): a textured point light takes
// its color from the texture, not the faction color set.
@be.define({
  name: "EveSOFDataHullLightSetTexturedPointLight",
  // EveSOFData.h:1444-1445: the C++ base list, in Carbon's order.
  inherit: [ EveSOFDataHullLightSetItem ],
  interfaces: [ EveSOFDataHullLightSetItem ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "flags", be.READWRITE | be.PERSIST, "trinity.Tr2LightFlags" ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseOctaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "texturePath", be.READWRITE | be.PERSIST ]
  ],
  ui: {
    boneIndex: {
      widget: "boneindex"
    }
  }
})
export class EveSOFDataHullLightSetTexturedPointLight extends EveSOFDataHullLightSetItem
{

  /** m_data.texturePath (std::wstring) [READWRITE, PERSIST] */
  @type.wpath("TriTextureRes")
  texturePath = "";

  /**
   * The item's light data (EveSOFDataHullLightSetItem.getData) with its texture, and the type its constructor sets
   * (EveSOFData.cpp:1014-1018).
   *
   * Ours: Carbon keeps m_data on the item; ours exposes its fields on the item.
   * @param {EveSOFDataHullLightSetTexturedPointLight} item The textured point light item.
   * @returns {import("./EveSOFDataHullLightSetItem.js").HullLightSetItemData} Its light data.
   */
  static getData(item)
  {
    const data = super.getData(item);
    data.texturePath = item.texturePath;
    data.type = EveSOFDataHullLightSetItem.LightType.TEXTURED_POINT_LIGHT;
    return data;
  }

}
