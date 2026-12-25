// Source: trinity/trinity/Eve/SpaceObject/Children/SocketParameters/EveSocketParameter.h
import { exposure as be } from "#be";
// Hand-authored following the eve/socket generated pattern (SOCKET_PARAM_DECLARE macro family).
import { vec3 } from "#math/vec3";
import { IEveSocketParameter } from "./IEveSocketParameter.js";
import { meta, type } from "#schema";
import { EveSocketParameterBindingBase } from "./EveSocketParameterBindingBase.js";

/** Binds a named three-component vector socket value to external parameters, preserving defaults by copy for restoration. */
@be.define({
  name: "EveSocketParameterVector3",
  // EveSocketParameter.h:74, SOCKET_PARAM_DECLARE (EveSocketParameter.h:49-51): the C++ base list, in Carbon's order.
  inherit: [ EveSocketParameterBindingBase ],
  // EveSocketParameter_Blue.cpp:37-37, in Carbon's order.
  interfaces: [ IEveSocketParameter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Used", be.WRAP ],
    [ be.METHOD, "SetValueToDefault", be.WRAP ]
  ]
})
@meta.ui({
  icon: "fal-paragraph",
  iconColor: [ 123, 28, 212 ]
})
export class EveSocketParameterVector3 extends EveSocketParameterBindingBase
{

  /** m_value (Vector3) */
  @type.vec3
  @meta.ui({
    widget: "float3"
  })
  value = vec3.create();

  /** m_defaults - one default captured per bound external parameter. */
  _defaults = [];

  /**
   * Discards the captured defaults along with the bindings, so nothing can be
   * restored afterwards.
   *
   * @implemented
   */
  ClearBindings()
  {
    this._defaults.length = 0;
    super.ClearBindings();
  }

  /**
   * Restores every binding's default and copies it out, then clears.
   *
   * @implemented
   */
  Reset()
  {
    for (let index = 0; index < this.bindings.length; index++)
    {
      vec3.copy(this.value, this._defaults[index]);
      this.bindings[index].CopyValue();
    }
    this.ClearBindings();
  }

  /**
   * Captures a copy of the external parameter's current value as a default,
   * keeping it at zero unless the source has at least three components; always
   * succeeds, so a bind is never refused on its account.
   *
   * @param {Tr2ExternalParameter} externalParameter The external parameter whose current value is read.
   * @returns {boolean} Always true.
   */
  ExtractDefault(externalParameter)
  {
    const value = vec3.create();
    try
    {
      const source = externalParameter.GetValue();
      if (source && typeof source.length === "number" && source.length >= 3)
      {
        vec3.copy(value, source);
      }
    }
    catch
    {
      vec3.set(value, 0, 0, 0);
    }
    this._defaults.push(value);
    return true;
  }

  /**
   * Restores the first captured default into the existing value vector, or
   * zeroes it when nothing was captured.
   *
   * @implemented
   */
  @meta.ui({
    placement: ""
  })
  SetValueToDefault()
  {
    if (this._defaults.length)
    {
      vec3.copy(this.value, this._defaults[0]);
    }
    else
    {
      vec3.set(this.value, 0, 0, 0);
    }
  }

}
