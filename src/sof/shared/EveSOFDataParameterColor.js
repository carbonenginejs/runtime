// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
//   SOF_PARAM_DECLARE( EveSOFDataParameterColor, ... ) - Carbon declares the six typed
//   parameters through one macro beside their base.
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:20-38
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.cpp:85-102
import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { EveSOFDataParameter } from "./EveSOFDataParameter.js";

/** Color shader parameter: passes the four components through unchanged. */
@be.define({
  name: "EveSOFDataParameterColor",
  // EveSOFData.h:60, SOF_PARAM_DECLARE (EveSOFData.h:41-43): the C++ base list, in Carbon's order.
  inherit: [ EveSOFDataParameter ],
  // EveSOFData_Blue2.cpp:38-38, in Carbon's order.
  interfaces: [ EveSOFDataParameter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataParameterColor extends EveSOFDataParameter
{
  /**
   * Owned RGBA shader value; GetValue returns an independent four-component copy.
   * Native m_value (Color) replaces the base vector in authored values.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    widget: "color"
  })
  value = vec4.create();

  /**
   * Returns a copy of the four-component color value.
   *
   * @implemented
   * @returns {vec4} A copy of the colour.
   */
  GetValue()
  {
    return vec4.clone(this.value);
  }
}

