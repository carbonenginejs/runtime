import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Tr2ShLightingManager.h:117-122
//
// A receiver of SH lighting from Tr2ShLightingManager. EveSpaceObject2
// implements it; the scene clears a receiver's lighting as it leaves the
// scene's objects (EveSpaceScene::OnListModified, cpp:3474-3488).

/** Contract for an object that receives SH lighting from Tr2ShLightingManager. */
@be.interface({
  name: "ITr2ShLightingReceiver",
  inherit: [ IRoot ]
})
export class ITr2ShLightingReceiver extends IRoot
{
  /**
   * Refreshes this object's SH lighting from the manager.
   *
   * @abstract
   * @param {Tr2ShLightingManager} manager The scene's manager.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @carbon
   */
  @be.abstract
  UpdateShLighting(manager, updateContext)
  {
  }

  /**
   * Drops this object's SH lighting.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  ClearShLighting()
  {
  }
}
