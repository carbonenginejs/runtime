import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinityaudioapi/include/ITr2Audio.h

/** Positions an asset's audio and locates its named emitters. */
@be.interface({
  name: "ITr2Audio",
  inherit: [ IRoot ]
})
export class ITr2Audio extends IRoot
{
  /**
   * Updates the source and destination world positions.
   *
   * @abstract
   * @carbon
   * @param {ArrayLike<number>} sourcePosition The source's world position.
   * @param {ArrayLike<number>} destPosition The destination's world position.
   */
  @be.abstract
  Update(sourcePosition, destPosition) {}

  /**
   * Returns the named emitter, or null when no emitter matches.
   *
   * @abstract
   * @carbon
   * @param {string} name The emitter's name.
   */
  @be.abstract
  FindEmitterByName(name) {}
}
