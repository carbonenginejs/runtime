// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
//   SOF_PARAM_DECLARE( EveSOFDataParameterBool, ... ) - Carbon declares the six typed
//   parameters through one macro beside their base.
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:20-38
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.cpp:85-102
import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { EveSOFDataParameter } from "./EveSOFDataParameter.js";

/** Boolean shader parameter: broadcasts 1/0 to all four components. */
@be.define({
  name: "EveSOFDataParameterBool",
  // EveSOFData.h:55, SOF_PARAM_DECLARE (EveSOFData.h:41-43): the C++ base list, in Carbon's order.
  inherit: [ EveSOFDataParameter ],
  // EveSOFData_Blue2.cpp:33-33, in Carbon's order.
  interfaces: [ EveSOFDataParameter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataParameterBool extends EveSOFDataParameter
{
  /**
   * Authored boolean shader value; GetValue broadcasts zero or one to all components.
   * Native m_value (bool) replaces the base vector in authored values.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    widget: "checkbox"
  })
  value = false;

  /**
   * Returns a new vector containing the boolean value as four identical
   * zero-or-one components.
   *
   * @implemented
   * @returns {vec4} A new vector holding 1 for true or 0 for false in all four components.
   */
  GetValue()
  {
    const scalar = this.value ? 1 : 0;
    return vec4.fromValues(scalar, scalar, scalar, scalar);
  }
}

