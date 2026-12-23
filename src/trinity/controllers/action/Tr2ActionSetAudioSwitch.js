// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetAudioSwitch.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetAudioSwitch.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetAudioSwitch_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { BlueClasses } from "#blue";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { ITr2SoundEmitterOwner } from "../../eve/ITr2SoundEmitterOwner.js";


/**
 * Controller action that sets a Wwise switch group to a given state on a named
 * audio emitter when it starts.
 */
@be.define({
  name: "Tr2ActionSetAudioSwitch",
  // Tr2ActionSetAudioSwitch.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction ],
  interfaces: [ ITr2ControllerAction ],
  members: [
    [ be.ATTR, "emitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "switchGroup", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "switchState", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "StartWithController", be.WRAP ]
  ]
})
export class Tr2ActionSetAudioSwitch extends ITr2ControllerAction
{
  /**
   * Name of the sound emitter resolved on the controller owner.
   * @type {string}
   */
  @type.string
  emitter = "";

  /**
   * Wwise switch group receiving the selected state; native std::wstring.
   * @type {string}
   */
  @type.wstring
  switchGroup = "";

  /**
   * Wwise state applied to switchGroup on the emitter; native std::wstring.
   * @type {string}
   */
  @type.wstring
  switchState = "";

  /**
   * Sets the switch on the named emitter of the controller's owner cast to ITr2SoundEmitterOwner (cpp:14-23).
   *
   * @implemented
   * @param {object} controller The driving action controller; its owner holds the emitter.
   * @carbon
   */
  Start(controller)
  {
    const controllerOwner = controller.GetOwner();
    const emitters = controllerOwner === null ? null : controllerOwner.QueryInterface(ITr2SoundEmitterOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (emitters === null) return;
    const emitter = emitters.FindSoundEmitter(this.emitter);
    if (emitter) emitter.SetSwitch(this.switchGroup, this.switchState);
  }

  /**
   * Starts manually with an explicit controller.
   *
   * @adapted TypeError represents the native null-controller Python error.
   * @param {object} controller The driving action controller; a missing one throws a TypeError.
   */
  StartWithController(controller)
  {
    this.Start(ITr2ControllerAction.requireController(controller, "StartWithController"));
  }
}

// Native exposure ends at this concrete table (Tr2ActionSetAudioSwitch_Blue.cpp:14-15,25).
