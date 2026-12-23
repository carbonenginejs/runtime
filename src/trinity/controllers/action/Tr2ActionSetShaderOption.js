import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetShaderOption.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetShaderOption.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetShaderOption_Blue.cpp
import { type } from "#schema";
import { BlueClasses } from "#blue";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";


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
   * Sets the shader option on the controller's owner when it casts to IShaderConfigurer (cpp:8-16).
   *
   * @implemented
   * @param {object} controller The driving action controller; its owner takes the shader option.
   * @carbon
   */
  Start(controller)
  {
    const controllerOwner = controller.GetOwner();
    const owner = controllerOwner === null ? null : controllerOwner.QueryInterface(IShaderConfigurer, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (owner === null)
    {
      return;
    }
    owner.SetShaderOption(this.key, this.value);
  }
}

// Native exposure ends at this concrete table (Tr2ActionSetShaderOption_Blue.cpp:14-15,18).
