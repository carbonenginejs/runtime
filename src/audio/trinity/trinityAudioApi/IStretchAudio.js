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
   */
  @be.abstract
  Start() {}

  /**
   * Stops playback for the stretch-audio component.
   *
   * @abstract
   */
  @be.abstract
  Stop() {}

  /**
   * Updates the source and destination positions used by the stretch effect.
   *
   * @abstract
   */
  @be.abstract
  Update(_sourcePosition, _destinationPosition) {}

  /**
   * Finds an owned audio emitter by name.
   *
   * @abstract
   */
  @be.abstract
  FindEmitterByName(_name) {}

}
