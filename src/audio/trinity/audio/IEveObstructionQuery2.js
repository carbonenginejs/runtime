import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: audio/include/IEveObstructionQuery2.h:9-48

/**
 * One emitter in a sightline query.
 *
 * Carbon: EveSightlineTarget (audio/include/IEveObstructionQuery2.h:13-20)
 * @typedef {object} EveSightlineTarget
 * @property {Float32Array} position Emitter position, audio space.
 * @property {?object} parent The ball the emitter is mounted on, or null when it is free.
 */

/**
 * The sightline query the game implements for line-of-sight occlusion, set as AudManager's `obstructionQuery`.
 * Audio sends the listener position and each emitter's position and parent ball, and gets back which are blocked.
 *
 * Carbon: IEveObstructionQuery2 (audio/include/IEveObstructionQuery2.h:33-48)
 */
@be.interface({
  name: "IEveObstructionQuery2",
  inherit: [ IRoot ]
})
export class IEveObstructionQuery2 extends IRoot
{
  /**
   * Reports which sightlines from one source to many targets are blocked.
   *
   * @abstract
   * @carbon
   * @param {Float32Array} source Listener position, audio space.
   * @param {EveSightlineTarget[]} targets The emitters.
   * @param {number} targetCount Number of entries in targets and outBlocked.
   * @param {boolean[]} outBlocked Written for every entry on success: true when a body blocks the sightline.
   * @returns {boolean} False when there is no answer right now; the caller keeps its previous results.
   */
  @be.abstract
  QuerySightlines(source, targets, targetCount, outBlocked) {}
}
