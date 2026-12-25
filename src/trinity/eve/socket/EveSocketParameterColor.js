// Source: trinity/trinity/Eve/SpaceObject/Children/SocketParameters/EveSocketParameter.h
import { exposure as be } from "#be";
// Hand-authored following the eve/socket generated pattern (SOCKET_PARAM_DECLARE macro family).
import { vec4 } from "#math/vec4";
import { IEveSocketParameter } from "./IEveSocketParameter.js";
import { meta, type } from "#schema";
import { EveSocketParameterBindingBase } from "./EveSocketParameterBindingBase.js";

/**
 * Binds a named four-component color socket value to external parameters,
 * preserving defaults by copy for restoration. Carbon's Color is four floats;
 * the JavaScript runtime carries it as a vec4 like its other color values.
 */
@be.define({
  name: "EveSocketParameterColor",
  // EveSocketParameter.h:76, SOCKET_PARAM_DECLARE (EveSocketParameter.h:49-51): the C++ base list, in Carbon's order.
  inherit: [ EveSocketParameterBindingBase ],
  // EveSocketParameter_Blue.cpp:39-39, in Carbon's order.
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
export class EveSocketParameterColor extends EveSocketParameterBindingBase
{

  /** m_value (Color) */
  @type.vec4
  @meta.ui({
    widget: "color"
  })
  value = vec4.create();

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
      vec4.copy(this.value, this._defaults[index]);
      this.bindings[index].CopyValue();
    }
    this.ClearBindings();
  }

  /**
   * Captures a copy of the external parameter's current value as a default,
   * keeping it at zero unless the source is a four-component value; always
   * succeeds, so a bind is never refused on its account.
   *
   * @param {Tr2ExternalParameter} externalParameter The external parameter whose current value is read.
   * @returns {boolean} Always true.
   */
  ExtractDefault(externalParameter)
  {
    const value = vec4.create();
    try
    {
      const source = externalParameter.GetValue();
      if (source && typeof source.length === "number" && source.length >= 4)
      {
        vec4.copy(value, source);
      }
    }
    catch
    {
      vec4.set(value, 0, 0, 0, 0);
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
      vec4.copy(this.value, this._defaults[0]);
    }
    else
    {
      vec4.set(this.value, 0, 0, 0, 0);
    }
  }

}
