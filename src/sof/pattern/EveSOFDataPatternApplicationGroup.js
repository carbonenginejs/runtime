import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataPatternPerHull } from "./EveSOFDataPatternPerHull.js";

/** Names per-layer pattern properties and provides searchable per-hull projections. */
@be.define({
  name: "EveSOFDataPatternApplicationGroup",
  // EveSOFData.h:518-519: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:241-247, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer1Properties", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer2Properties", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "projections", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataPatternApplicationGroup extends IRoot
{

  /** m_layer1Properties (EveSOFDataPatternLayerPropertiesPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternLayerProperties")
  layer1Properties = null;

  /** m_layer2Properties (EveSOFDataPatternLayerPropertiesPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternLayerProperties")
  layer2Properties = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_projections (PEveSOFDataPatternPerHullVector) [READ, PERSIST] */
  @type.list("EveSOFDataPatternPerHull")
  projections = new BlueList();

  /**
   * Locates a hull projection by case-insensitive hull name and returns null
   * when absent.
   *
   * @param {string} hullName The hull's name.
   * @returns {EveSOFDataPatternPerHull|null} The first projection with that name, case ignored, or null.
   */
  FindProjection(hullName)
  {
    const name = String(hullName ?? "").toUpperCase();
    return this.projections.find(value => String(value.name ?? "").toUpperCase() === name) ?? null;
  }

}
