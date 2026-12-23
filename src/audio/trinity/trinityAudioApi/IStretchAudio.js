import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinityaudioapi/include/IStretchAudio.h


/** Required stretch-audio component contract. */
@be.interface({
  name: "IStretchAudio",
  inherit: [ IRoot ]
})
export class IStretchAudio extends IRoot
{

  /**
   * Starts playback for the stretch-audio component.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  Start() {}

  /**
   * Stops playback for the stretch-audio component.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  Stop() {}

  /**
   * Updates the source and destination positions used by the stretch effect.
   *
   * @abstract
   * @carbon
   * @param {ArrayLike<number>} _sourcePosition The source's world position.
   * @param {ArrayLike<number>} _destinationPosition The destination's world position.
   */
  @be.abstract
  Update(_sourcePosition, _destinationPosition) {}

  /**
   * Finds an owned audio emitter by name.
   *
   * @abstract
   * @carbon
   * @param {string} _name The emitter's name.
   */
  @be.abstract
  FindEmitterByName(_name) {}

}
