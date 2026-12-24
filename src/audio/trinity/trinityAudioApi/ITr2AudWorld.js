import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinityaudioapi/include/ITr2AudWorld.h:11-24 (trinityaudioapi 27fa986)

/** Passes the scene origin from Trinity to the audio implementation. */
@be.interface({
  name: "ITr2AudWorld",
  inherit: [ IRoot ]
})
export class ITr2AudWorld extends IRoot
{
  /**
   * Sets the scene origin in absolute world coordinates. Trinity passes positions relative to the scene origin, which
   * moves with the player, and sets the origin once a frame before that frame's positions, so the audio side can keep
   * static geometry at fixed world coordinates.
   *
   * @abstract
   * @carbon
   * @param {number} x The origin's x, in the positions' right-handed axes and game units.
   * @param {number} y The origin's y.
   * @param {number} z The origin's z.
   */
  @be.abstract
  SetSceneOrigin(x, y, z) {}
}
