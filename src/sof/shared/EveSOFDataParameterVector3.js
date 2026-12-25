// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
//   SOF_PARAM_DECLARE( EveSOFDataParameterVector3, ... ) - Carbon declares the six typed
//   parameters through one macro beside their base.
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:20-38
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.cpp:85-102
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { EveSOFDataParameter } from "./EveSOFDataParameter.js";

/** Three-component shader parameter: zero-pads w (0, not 1). */
@be.define({
  name: "EveSOFDataParameterVector3",
  // EveSOFData.h:59, SOF_PARAM_DECLARE (EveSOFData.h:41-43): the C++ base list, in Carbon's order.
  inherit: [ EveSOFDataParameter ],
  // EveSOFData_Blue2.cpp:37-37, in Carbon's order.
  interfaces: [ EveSOFDataParameter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataParameterVector3 extends EveSOFDataParameter
{
  /**
   * Owned three-component shader value; GetValue zero-pads w.
   * Native m_value (Vector3) replaces the base vector in authored values.
   * @type {Float32Array}
   */
  @type.vec3
  @meta.ui({
    widget: "float3"
  })
  value = vec3.create();

  /**
   * Returns a new four-component vector with a zero-filled w component.
   *
   * @implemented
   * @returns {vec4} A new vector holding the value's x, y and z, with w zero.
   */
  GetValue()
  {
    return vec4.fromValues(this.value[0], this.value[1], this.value[2], 0);
  }
}

