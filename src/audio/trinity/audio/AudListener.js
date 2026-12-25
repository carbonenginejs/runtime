// Source: audio/src/AudListener.h + AudListener.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { AudGameObjResource } from "./AudGameObjResource.js";
import { LISTENER_GAME_OBJ_ID } from "./SoundPrioritization.js";

const FLOAT_MAX = 3.4028234663852886e38;

/**
 * Represents the singleton Carbon listener and its effective orientation and position. Its id is fixed at 4 and prioritization never culls it.
 *
 * @abstract
 */
@be.define({
  name: "AudListener",
  abstract: true,
  // AudListener.h:18: the C++ base list, in Carbon's order.
  inherit: [ AudGameObjResource ],
  // AudListener_Blue.cpp:14-24, in Carbon's order; "ID" maps AudGameObjResource's m_ID again.
  members: [
    [ be.ATTR, "ID", be.READ ],
    [ be.METHOD, "SetPosition", be.WRAP, "SetPlacementFromParent" ]
  ],
  chainTo: AudGameObjResource
})
export class AudListener extends AudGameObjResource
{

  /** Ours: the backend the listener's pose was last submitted to, or null. */
  _realizedBackend = null;

  /**
   * Creates Carbon's fixed-id listener with non-cullable priority weight.
   */
  constructor()
  {
    // Carbon: AudGameObjResource(LISTENER_GAME_OBJ_ID) - fixed id must be set
    // before manager registration; name "Listener", FLT_MAX additional weight
    // so the listener always sorts first.
    super(LISTENER_GAME_OBJ_ID);
    this.name = "Listener";
    this.additionalCullingWeight = FLOAT_MAX;
  }

  /**
   * Forwards Carbon's Blue-exposed SetPosition call to SetPlacementFromParent.
   * Source: audio/src/AudListener_Blue.cpp:17-20.
   *
   * @implemented
   * @renamed SetPlacementFromParent
   * @param {ArrayLike<number>} front Forward direction.
   * @param {ArrayLike<number>} top Up direction.
   * @param {ArrayLike<number>} position Listener position.
   * @returns {number} The placement result.
   * @carbon
   */
  SetPosition(front, top, position)
  {
    return this.SetPlacementFromParent(front, top, position);
  }

  /**
   * Orthonormalizes and stores the listener pose, then forwards it when the backend supports listener placement.
   *
   * @adapted Carbon stores position only with an initialized manager and submits
   *   only after listener registration (audio/src/AudListener.cpp:52-73). JavaScript
   *   retains placement without those gates so a headless listener can be realized
   *   later. It passes right-handed vectors to the backend instead of performing
   *   Carbon's RH2LH::convertListener conversion, which negates front X and Y,
   *   position Z and top Z (audio/src/Utilities.h:23-50; convertEmitter negates
   *   the Z of position, front and top).
   * @param {ArrayLike<number>} front Forward direction.
   * @param {ArrayLike<number>} top Up direction.
   * @param {ArrayLike<number>} positionValue Listener position.
   * @returns {number} AK_Success (1).
   */
  SetPlacementFromParent(front, top, positionValue)
  {
    AudGameObjResource.Orthonormalize(
      this._effectiveFront,
      this._effectiveTop,
      front,
      top,
      this._normalizedTop,
      this._cross);
    vec3.copy(this.position, positionValue);
    const backend = AudGameObjResource.backend;
    if (backend)
    {
      backend.SetListenerPosition(
        this.ID,
        this._effectiveFront,
        this._effectiveTop,
        this.position);
      this._realizedBackend = backend;
    }
    return 1;
  }

  /**
   * Submits the retained pose once to each available backend instance.
   *
   * Custom: Browser audio may be created after a headless listener receives
   * placement. This method replays the stored pose once a backend is
   * installed and records which backend received it. With no backend the pose
   * stays eligible for a later retry.
   *
   * @returns {boolean} True when submitted; false with no backend or when already submitted to this one.
   */
  RealizePlacement()
  {
    const backend = AudGameObjResource.backend;
    if (!backend || backend === this._realizedBackend)
    {
      return false;
    }
    backend.SetListenerPosition(
      this.ID,
      this._effectiveFront,
      this._effectiveTop,
      this.position);
    this._realizedBackend = backend;
    return true;
  }

}
