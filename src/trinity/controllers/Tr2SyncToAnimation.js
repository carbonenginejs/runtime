import { IRoot } from "../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Controllers/Finalizers/Tr2SyncToAnimation.h
// Source: trinity/trinity/Controllers/Finalizers/Tr2SyncToAnimation.cpp
// Source: trinity/trinity/Controllers/Finalizers/Tr2SyncToAnimation_Blue.cpp
import { type } from "#schema";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { ITr2GrannyAnimationOwner } from "../core/animation/ITr2GrannyAnimationOwner.js";
import { ITr2StateMachineStateFinalizer } from "./state/ITr2StateMachineStateFinalizer.js";


/**
 * State finalizer that holds a state machine in its current state until the
 * animation layer named by `mask` has finished playing.
 */
@be.define({
  name: "Tr2SyncToAnimation",
  // Tr2SyncToAnimation.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ ITr2StateMachineStateFinalizer ],
  // Tr2SyncToAnimation_Blue.cpp:12-16, in Carbon's order.
  interfaces: [ ITr2StateMachineStateFinalizer ],
  members: [
    [ be.ATTR, "mask", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2SyncToAnimation extends IRoot
{
  /**
   * Animation mask/layer whose completion permits leaving the state.
   * An empty string selects the animation controller's base layer.
   * @type {string}
   */

  @type.string
  mask = "";

  /**
   * Allows transition when the matching animation layer has no remaining time.
   * NaN and positive infinity do not satisfy Carbon's completion comparison.
   *
   * @adapted casts the owner to ITr2GrannyAnimationOwner, the interface that declares GetAnimationController (Tr2GrannyAnimation.h:31-35), where Carbon casts to EveSpaceObject2 (Tr2SyncToAnimation.cpp:12), so an avatar's controller holds a state to its clip as a space object's does; any other owner allows the transition, as Carbon's does
   * @param {Tr2Controller} controller Controller owning the animated object.
   * @returns {boolean} Whether the layer is absent or complete.
   * @carbon
   */

  CanTransition(controller)
  {
    const owner = CjsGraph.cast(controller.GetOwner(), ITr2GrannyAnimationOwner);
    if (!owner)
    {
      return true;
    }
    const animationController = owner.GetAnimationController();
    if (!animationController)
    {
      return true;
    }
    const layer = animationController.GetAnimationLayer(this.mask || null);
    if (!layer)
    {
      return true;
    }
    const remaining = layer.GetAnimationRemainingTime();
    return remaining <= 0;
  }
}

// Native exposure ends at this concrete table (Tr2SyncToAnimation_Blue.cpp).
