// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetAudioEmitterPrefix.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetAudioEmitterPrefix.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSetAudioEmitterPrefix_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { BlueClasses } from "#blue";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { ITr2SoundEmitterOwner } from "../../eve/ITr2SoundEmitterOwner.js";

/**
 * Controller action that sets the event-name prefix on a named audio emitter
 * when it starts, changing which bank events later sounds resolve to.
 */
@be.define({
  name: "Tr2ActionSetAudioEmitterPrefix",
  // Tr2ActionSetAudioEmitterPrefix.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction ],
  // Tr2ActionSetAudioEmitterPrefix_Blue.cpp:13-18, in Carbon's order.
  interfaces: [ ITr2ControllerAction ],
  members: [
    [ be.ATTR, "emitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "prefix", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "StartWithController", be.WRAP ]
  ]
})
export class Tr2ActionSetAudioEmitterPrefix extends ITr2ControllerAction
{
  /** m_emitterName: narrow emitter lookup name. */
  @type.string
  emitter = "";

  /** m_prefix: wide event prefix. */
  @type.wstring
  prefix = "";

  /**
   * Sets the prefix when the controller owner exposes a named sound emitter.
   *
   * @implemented
   * @param {ITr2ActionController} controller The invoking controller.
   * @carbon
   */
  Start(controller)
  {
    const controllerOwner = controller.GetOwner();
    const emitters = controllerOwner === null ? null : controllerOwner.QueryInterface(ITr2SoundEmitterOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (emitters === null) return;
    const emitter = emitters.FindSoundEmitter(this.emitter);
    if (emitter) emitter.SetPrefix(this.prefix);
  }

  /**
   * Starts manually without changing state-machine state.
   *
   * @adapted JavaScript TypeError represents native PyErr_SetString for null.
   * @param {ITr2ActionController} controller The invoking controller.
   */
  StartWithController(controller)
  {
    this.Start(ITr2ControllerAction.requireController(controller, "StartWithController"));
  }
}

// Native exposure ends here (Tr2ActionSetAudioEmitterPrefix_Blue.cpp:13-23).
