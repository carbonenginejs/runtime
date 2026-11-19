import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/ITr2SoundEmitterOwner.h:9-14
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for a scene object that finds named sound emitters. */
export class ITr2SoundEmitterOwner extends IRoot
{
  /**
   * Finds a named audio emitter.
   *
   * @abstract
   * @param {string} _name The emitter name.
   * @returns {object|null} The named ITr2AudEmitter, or null when absent.
   * @carbon
   */

  FindSoundEmitter(_name)
  {
  }

  /**
   * Leaves observer attachment to owners that override this native default.
   *
   * @adapted
   * @param {object} _observer The TriObserverLocal supplied by the caller.
   * @returns {void}
   * @carbon
   */

  AddObserver(_observer)
  {
  }
}

CjsSchema.decorateMethod(ITr2SoundEmitterOwner, "FindSoundEmitter", meta.abstract);
be.interface({
  name: "ITr2SoundEmitterOwner",
  inherit: [ IRoot ]
})(ITr2SoundEmitterOwner);
