import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetShaderOption.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetShaderOption.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetShaderOption_Blue.cpp
import { type } from "#schema";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";


/**
 * Controller action that sets a named shader option on its owner when it starts,
 * changing which shader permutation the owner renders with.
 */
@be.define({
  name: "Tr2ActionSetShaderOption",
  // Tr2ActionSetShaderOption.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction ],
  interfaces: [ ITr2ControllerAction ],
  members: [
    [ be.ATTR, "key", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ActionSetShaderOption extends ITr2ControllerAction
{
  /**
   * Shader-option name forwarded to the controller owner.
   * @type {string}
   */
  @type.sharedString
  key = "";

  /**
   * Shader-option value selecting the requested permutation on the owner.
   * @type {string}
   */
  @type.sharedString
  value = "";

  /**
   * Sets a shader option on the controller owner when supported.
   *
   * @adapted preserves the existing owner adapter until the native
   *   IShaderConfigurer contract is ported; this is not a native BlueCast check.
   * @param {object} controller The driving action controller; its owner takes the shader option.
   * @carbon
   */
  Start(controller)
  {
    const owner = ITr2ControllerAction.getOwner(controller);
    if (!ITr2ControllerAction.hasFunction(owner, "SetShaderOption"))
    {
      return;
    }
    owner.SetShaderOption(this.key, this.value);
  }
}

// Native exposure ends at this concrete table (Tr2ActionSetShaderOption_Blue.cpp:14-15,18).
