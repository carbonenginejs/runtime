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
   */
  @be.abstract
  Update(_sourcePosition, _destinationPosition) {}

  /**
   * Finds an owned audio emitter by name.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  FindEmitterByName(_name) {}

}
