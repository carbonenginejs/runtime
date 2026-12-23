import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSpawnParticles.h
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSpawnParticles.cpp
// Source: trinity/trinity/Controllers/Actions/Tr2ActionSpawnParticles_Blue.cpp
import { ITr2ControllerAction } from "./ITr2ControllerAction.js";
import { type } from "#schema";
import { ITr2GenericEmitterUpdateArguments } from "../../particle/ITr2GenericEmitter/index.js";


/**
 * Controller action that emits a one-shot burst of particles from a dynamic
 * emitter when it starts.
 */
@be.define({
  name: "Tr2ActionSpawnParticles",
  // Tr2ActionSpawnParticles.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ ITr2ControllerAction ],
  interfaces: [ ITr2ControllerAction ],
  members: [
    [ be.ATTR, "emitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rate", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ActionSpawnParticles extends ITr2ControllerAction
{
  /**
   * Dynamic emitter receiving the one-shot SpawnParticles request.
   * @type {Tr2DynamicEmitter|null}
   */
  @type.object.ref("Tr2DynamicEmitter")
  emitter = null;

  /**
   * Float multiplier applied to the emitter's rate for this Start, with emitCountFactor set to one.
   * @type {number}
   */
  @type.float32
  rate = 1;

  /**
   * Spawns particles on the configured emitter.
   *
   * @adapted a fresh JavaScript update-arguments object represents the native
   *   temporary value; the emitter owns all particle allocation and algorithms.
   * @param {object} _controller The driving action controller; unused.
   * @carbon
   */
  Start(_controller)
  {
    if (!this.emitter)
    {
      return;
    }
    this.emitter.SpawnParticles(Tr2ActionSpawnParticles._createEmitterUpdateArguments(), null, null, this.rate);
  }

  /**
   * Builds the emitter update arguments used for a manual spawn, with an emit
   * count factor of 1 so the authored rate is applied unscaled.
   * Custom: names the JavaScript construction of the native temporary.
   *
   * @returns {ITr2GenericEmitterUpdateArguments} The update arguments.
   */
  static _createEmitterUpdateArguments()
  {
    const args = new ITr2GenericEmitterUpdateArguments();
    args.emitCountFactor = 1;
    return args;
  }
}

// Native exposure ends at this concrete table (Tr2ActionSpawnParticles_Blue.cpp:12-13,17).
