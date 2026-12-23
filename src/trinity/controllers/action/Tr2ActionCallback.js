import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Actions/Tr2ActionCallback.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionCallback.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionCallback_Blue.cpp
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { type } from "#schema";


/**
 * Controller action that fires a named callback on its controller when the
 * action starts, letting host code hook a point in a state machine or timeline.
 */
@be.define({
  name: "Tr2ActionCallback",
  // Tr2ActionCallback.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction ],
  interfaces: [ ITr2ControllerAction ],
  members: [
    [ be.ATTR, "callbackName", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ActionCallback extends ITr2ControllerAction
{
  /**
   * Name of the controller callback invoked when this action starts.
   * @type {string}
   */
  @type.sharedString
  callbackName = "";

  /**
   * Notifies the linked controller callback registry.
   *
   * @implemented
   * @param {object} controller The driving action controller whose Callback is called.
   * @carbon
   */
  Start(controller)
  {
    if (this.callbackName)
    {
      controller.Callback(this.callbackName);
    }
  }
}

// Native exposure ends at this concrete table (Tr2ActionCallback_Blue.cpp:12-13,20).
