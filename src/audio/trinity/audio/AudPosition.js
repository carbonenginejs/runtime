// Source: audio/src/AudPosition.h + AudPosition.cpp
import { exposure as be } from "#be";
// Hand-owned behavior port. Verify against audio/AudPosition.json.
import { IBluePlacementObserver } from "#blue/interfaces/IBluePlacementObserver";
import { vec3 } from "#math/vec3";

/**
 * Stores browser-safe front, top, and position vectors for Carbon
 * placement-observer updates.
 */
@be.define({
  name: "AudPosition",
  // AudPosition.h:13: the C++ base list, in Carbon's order.
  inherit: [ IBluePlacementObserver ],
  // AudPosition_Blue.cpp:10-12, in Carbon's order.
  interfaces: [ IBluePlacementObserver ],
  members: []
})
export class AudPosition extends IBluePlacementObserver
{

  /**
   * Native AkSoundPosition replacement; not part of Blue serialization.
   *
   * @carbon
   */
  value = {
    front: vec3.fromValues(0, 0, 1),
    top: vec3.fromValues(0, 1, 0),
    position: vec3.create()
  };

  /**
   * Copies the placement vectors into the retained position record.
   *
   * @adapted JavaScript vectors represent the native AkSoundPosition fields
   *   assigned by AudPosition::UpdatePlacement (audio/src/AudPosition.cpp:16-18).
   *   Components are copied unchanged; this method does not convert handedness.
   * @param {ArrayLike<number>} front Forward direction.
   * @param {ArrayLike<number>} top Up direction.
   * @param {ArrayLike<number>} position Position.
   * @returns {void}
   * @carbon
   */
  UpdatePlacement(front, top, position)
  {
    vec3.copy(this.value.front, front);
    vec3.copy(this.value.top, top);
    vec3.copy(this.value.position, position);
  }

  /**
   * Accepts a modification notification without further work.
   *
   * Matches AudPosition::OnModified (audio/src/AudPosition.cpp:21-24).
   *
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember()
  {
    return true;
  }

}

// Exact native exposure identities; no inherited lifecycle policy.
