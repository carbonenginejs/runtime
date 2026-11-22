import { exposure as be } from "#be";
import { IRoot } from "../../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraTransition.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCameraTransition.cpp
import { type } from "#schema";
import { EveVirtualCamera } from "../EveVirtualCamera.js";


/**
 * Base for camera hand-overs, owning the source and target cameras plus the
 * temporary camera that is rendered while the hand-over runs.
 *
 * @abstract
 */
@be.define({
  name: "EveVirtualCameraTransitionBase",
  abstract: true,
  // EveVirtualCameraTransition.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveVirtualCameraTransition_Blue.cpp:9-9, in Carbon's order.
  members: []
})
export class EveVirtualCameraTransitionBase extends IRoot
{
  /** @carbon */
  @type.object.ref.weak("EveVirtualCamera")
  sourceCamera = null;

  /** @carbon */
  @type.object.ref.weak("EveVirtualCamera")
  targetCamera = null;

  /** @carbon */
  @type.object.ref("EveVirtualCamera")
  transitionCamera = null;

  /**
   * Returns the camera to render from: the target once the transition has
   * completed, otherwise the temporary transition camera.
   *
   * @implemented
   * @carbon
   */

  GetCamera()
  {
    return this.IsComplete() ? this.targetCamera : this.transitionCamera;
  }

  /**
   * Sets the camera the transition starts from; it is paused when the transition
   * stops.
   *
   * @implemented
   * @carbon
   */

  SetSource(camera)
  {
    this.sourceCamera = camera;
  }

  /**
   * Sets the camera the transition hands control to; its timeline is reset on
   * Play and it is resumed on Stop.
   *
   * @implemented
   * @carbon
   */

  SetTarget(camera)
  {
    this.targetCamera = camera;
  }

  /**
   * Starts the transition: creates the temporary transition camera seeded with
   * the source camera's transform, rewinds the target camera's timeline, and
   * starts the transition camera running.
   *
   * @implemented
   * @carbon
   */

  Play()
  {
    this.transitionCamera = new EveVirtualCamera();
    this.transitionCamera.SetName("transitionCamera");
    if (this.sourceCamera)
    {
      this.transitionCamera.CopyTransform(this.sourceCamera);
    }
    this.targetCamera?.Reset();
    this.transitionCamera.Play();
  }

  /**
   * Ends the transition by resuming the target camera and pausing the source and
   * transition cameras.
   *
   * @implemented
   * @carbon
   */

  Stop()
  {
    this.targetCamera?.Play();
    this.sourceCamera?.Pause();
    this.transitionCamera?.Pause();
  }

  /**
   * Advances the transition camera and stops the transition as soon as the
   * subclass reports it complete.
   *
   * @implemented
   * @carbon
   */

  Update(deltaTime)
  {
    this.transitionCamera?.Update(deltaTime);
    if (this.IsComplete())
    {
      this.Stop();
    }
  }
}
