import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BlueList } from "#blue";
import { EveSOFDataDecalIndexBuffer } from "../shared/EveSOFDataDecalIndexBuffer.js";

/** Combines a geometry resource path with the decal index buffers used by a multi-hull decal. */
@be.define({
  name: "EveSOFDataMultiHullDecalIndexBuffers",
  // EveSOFData.h:1325-1326: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:1018-1021, in Carbon's order.
  members: [
    [ be.ATTR, "combinedGeometryResPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "indexBuffers", be.READ | be.PERSIST ]
  ]
})
export class EveSOFDataMultiHullDecalIndexBuffers extends IRoot
{

  /** m_indexBuffers (PEveSOFDataDecalIndexBufferVector) [READ, PERSIST] */

  @type.list("EveSOFDataDecalIndexBuffer")
  indexBuffers = new BlueList(EveSOFDataDecalIndexBuffer, { className: "EveSOFDataDecalIndexBuffer" });

  /** m_combinedGeometryResPath (std::string) [READWRITE, PERSIST] */

  @type.path("TriGeometryRes")
  combinedGeometryResPath = "";

}
