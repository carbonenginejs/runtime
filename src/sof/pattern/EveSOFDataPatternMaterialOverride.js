import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";

/** Defines a four-slot target mask for overriding pattern materials. */
@be.define({
  name: "EveSOFDataPatternMaterialOverride",
  // EveSOFData.h:410-411: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:228-234, in Carbon's order.
  members: [
    [ be.ATTR, "isTargetMtl1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl4", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataPatternMaterialOverride extends IRoot
{

  /** m_isTargetMtl1 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl1 = true;

  /** m_isTargetMtl2 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl2 = true;

  /** m_isTargetMtl3 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl3 = true;

  /** m_isTargetMtl4 (bool) [READWRITE, PERSIST] */
  @type.boolean
  isTargetMtl4 = true;

  /**
   * Writes the four material-target flags into the caller's array and returns
   * that array.
   *
   * @param {Array<boolean>} out The array to fill.
   * @returns {Array<boolean>} `out`, holding `isTargetMtl1` to `isTargetMtl4` in order.
   */
  GetTargets(out)
  {
    out[0] = this.isTargetMtl1;
    out[1] = this.isTargetMtl2;
    out[2] = this.isTargetMtl3;
    out[3] = this.isTargetMtl4;
    return out;
  }

}
