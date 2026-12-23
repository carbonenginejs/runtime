import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Actions/Tr2ActionPlaySound.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionPlaySound.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionPlaySound_Blue.cpp
import { type } from "#schema";
import { BlueClasses } from "#blue";
import * as CcpLog from "#logging";
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { ITr2SoundEmitterOwner } from "../../eve/ITr2SoundEmitterOwner.js";
import { IEveEffectChildrenOwner } from "../../eve/child/IEveEffectChildrenOwner.js";
import { EveMultiEffect } from "../../eve/effect/multiEffect/EveMultiEffect.js";


/**
 * Controller action that fires a one-shot audio event on a named emitter when
 * the action starts; it has no stop behaviour.
 */
@be.define({
  name: "Tr2ActionPlaySound",
  // Tr2ActionPlaySound.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction ],
  interfaces: [ ITr2ControllerAction ],
  members: [
    [ be.ATTR, "emitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "event", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "target", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bypassPrefix", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "StartWithController", be.WRAP ]
  ]
})
export class Tr2ActionPlaySound extends ITr2ControllerAction
{
  /** m_emitterName: narrow BlueSharedString emitter lookup name. */
  @type.sharedString
  emitter = "";

  /** m_soundEvent: narrow BlueSharedString, converted to wide text by native SendEvent. */
  @type.sharedString
  event = "";

  /** m_target: optional parameter or effect-child name. */
  @type.sharedString
  target = "";

  /** m_bypassPrefix: whether SendEvent bypasses the emitter prefix. */
  @type.boolean
  bypassPrefix = false;

  /**
   * Sends the event on the named emitter of the controller's owner cast to ITr2SoundEmitterOwner; with a target, on that
   * of the multi-effect parameter's object, or of the named effect child, that the target names (cpp:19-50).
   *
   * @implemented
   * @param {object} controller The driving action controller; its owner holds the emitter.
   * @carbon
   */
  Start(controller)
  {
    const silent = BlueClasses.BLUEQIOPT.BEQI_SILENT;
    const controllerOwner = controller.GetOwner();
    let owner = controllerOwner === null ? null : controllerOwner.QueryInterface(ITr2SoundEmitterOwner, silent);

    if (this.target)
    {
      const multiEffect = controllerOwner === null ? null : controllerOwner.QueryInterface(EveMultiEffect, silent);
      if (multiEffect !== null)
      {
        const mep = multiEffect.GetParameterByName(this.target);
        if (mep !== null)
        {
          const object = mep.GetParameterObject();
          owner = object === null ? null : object.QueryInterface(ITr2SoundEmitterOwner, silent);
        }
      }
      else
      {
        const childEffectOwner = controllerOwner === null ? null : controllerOwner.QueryInterface(IEveEffectChildrenOwner, silent);
        if (childEffectOwner !== null)
        {
          const child = childEffectOwner.GetEffectChildByName(this.target);
          owner = child === null ? null : child.QueryInterface(ITr2SoundEmitterOwner, silent);
        }
      }
    }

    if (owner !== null)
    {
      const emitter = owner.FindSoundEmitter(this.emitter);
      if (emitter)
      {
        emitter.SendEvent(this.event, this.bypassPrefix);
      }
    }
    else
    {
      CcpLog.CCP_LOGERR("Tr2ActionPlaySound failed to find an owner! The target must be derived from ITr2SoundEmitterOwner.");
    }
  }

  /**
   * Starts manually with an explicit controller.
   *
   * @adapted preserves the existing non-null action-controller adapter, including
   *   timeline controllers. Native BluePythonCast accepts Tr2Controller specifically
   *   (Tr2ActionPlaySound.cpp:52-61); narrowing this entry point is deferred.
   * @param {object} controller The driving action controller; a missing one throws a TypeError.
   */
  StartWithController(controller)
  {
    this.Start(ITr2ControllerAction.requireController(controller, "StartWithController"));
  }
}

// Native exposure ends at this concrete table (Tr2ActionPlaySound_Blue.cpp:13-14,25).
