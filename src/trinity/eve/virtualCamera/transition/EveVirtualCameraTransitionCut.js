// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraTransition.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraTransition.cpp
import { exposure as be } from "#be";
import { EveVirtualCameraTransitionBase } from "./EveVirtualCameraTransitionBase.js";


/**
 * Transition that hands control to the target camera on the frame it starts,
 * with no blend.
 */
@be.define({
  name: "EveVirtualCameraTransitionCut",
  // EveVirtualCameraTransition.h:31-32: the C++ base list, in Carbon's order.
  inherit: [ EveVirtualCameraTransitionBase ],
  // EveVirtualCameraTransition_Blue.cpp:16-17, in Carbon's order.
  members: [],
  chainTo: EveVirtualCameraTransitionBase
})
export class EveVirtualCameraTransitionCut extends EveVirtualCameraTransitionBase
{
  /**
   * Always reports complete, which is what makes the hand-over a cut.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  IsComplete()
  {
    return true;
  }

  /**
   * Defers to the base update, which immediately stops the transition because a
   * cut is already complete.
   *
   * @implemented
   * @carbon
   * @param {number} deltaTime The frame delta in seconds, passed to the base update.
   */
  Update(deltaTime)
  {
    super.Update(deltaTime);
  }
}
