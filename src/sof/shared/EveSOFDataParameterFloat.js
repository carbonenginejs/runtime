// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
//   SOF_PARAM_DECLARE( EveSOFDataParameterFloat, ... ) - Carbon declares the six typed
//   parameters through one macro beside their base.
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:20-38
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.cpp:85-102
import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { EveSOFDataParameter } from "./EveSOFDataParameter.js";

/** Float shader parameter: broadcasts the value to all four components. */
@be.define({
  name: "EveSOFDataParameterFloat",
  // EveSOFData.h:57, SOF_PARAM_DECLARE (EveSOFData.h:41-43): the C++ base list, in Carbon's order.
  inherit: [ EveSOFDataParameter ],
  // EveSOFData_Blue2.cpp:35-35, in Carbon's order.
  interfaces: [ EveSOFDataParameter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataParameterFloat extends EveSOFDataParameter
{
  /**
   * Authored scalar shader value; GetValue broadcasts it to all four components.
   * Native m_value (float) replaces the base vector in authored values.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    widget: "float"
  })
  value = 0;

  /**
   * Returns a new vector containing the numeric value in all four components.
   *
   * @implemented
   * @returns {vec4} A new vector holding the value in all four components.
   */
  GetValue()
  {
    const scalar = Number(this.value);
    return vec4.fromValues(scalar, scalar, scalar, scalar);
  }
}

