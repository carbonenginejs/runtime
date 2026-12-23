import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Particle/ITr2GenericEmitter.h
import { meta } from "#schema";
import { ITr2GenericEmitterUpdateArguments } from "./ITr2GenericEmitterUpdateArguments.js";


/** Contract shared by CPU and GPU particle emitters. */
export class ITr2GenericEmitter extends IRoot
{

  /**
   * Carbon's pure virtual `Update( const UpdateArguments& arguments )` (ITr2GenericEmitter.h:59): updates emitter state for one frame.
   *
   * @abstract
   * @param {ITr2GenericEmitterUpdateArguments} _arguments The frame's update arguments.
   * @carbon
   */
  @meta.abstract
  Update(_arguments)
  {
  }

  /**
   * Carbon's pure virtual SpawnParticles( arguments, position, velocity, rateModifier ) (ITr2GenericEmitter.h:75).
   *
   * @abstract
   * @param {ITr2GenericEmitterUpdateArguments} _arguments The update arguments.
   * @param {?vec3} [_position=null] The parent particle's position, or null.
   * @param {?vec3} [_velocity=null] The parent particle's velocity, or null.
   * @param {number} [_rateModifier=1] Modifies the number of particles spawned against the emitter's own value.
   * @carbon
   */
  @meta.abstract
  SpawnParticles(_arguments, _position = null, _velocity = null, _rateModifier = 1)
  {
  }

  /**
   * Carbon's pure virtual SpawnParticles( arguments, positionStart, positionEnd, velocityStart, velocityEnd, deltaTime ) (ITr2GenericEmitter.h:93).
   *
   * @abstract
   * @param {ITr2GenericEmitterUpdateArguments} _arguments The update arguments.
   * @param {?vec3} _positionStart The parent particle's position at the start of the step.
   * @param {?vec3} _positionEnd The parent particle's position at the end of the step.
   * @param {?vec3} _velocityStart The parent particle's velocity at the start of the step.
   * @param {?vec3} _velocityEnd The parent particle's velocity at the end of the step.
   * @param {number} _deltaTime The particle simulation time step.
   * @carbon
   */
  @meta.abstract
  SpawnParticles__StartEnd(_arguments, _positionStart, _positionEnd, _velocityStart, _velocityEnd, _deltaTime)
  {
  }

  /**
   * Carbon's pure virtual `SetThreadSafeFlag()` (ITr2GenericEmitter.h:105): spawn calls may arrive from concurrent simulation.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  SetThreadSafeFlag()
  {
  }

  /**
   * Carbon ITr2GenericEmitter::UpdateArguments (public, ITr2GenericEmitter.h:21-51).
   *
   * @carbon
   */
  static UpdateArguments = ITr2GenericEmitterUpdateArguments;
}

be.interface({
  name: "ITr2GenericEmitter",
  inherit: [ IRoot ]
})(ITr2GenericEmitter);
