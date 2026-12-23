import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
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
  notOwned: [
    "sourceCamera",
    "targetCamera"
  ],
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
  @type.object.ref("EveVirtualCamera")
  sourceCamera = null;

  /** @carbon */
  @type.object.ref("EveVirtualCamera")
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
   * @returns {EveVirtualCamera|null} The target camera once complete, otherwise the transition camera.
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
   * @param {EveVirtualCamera|null} camera The camera the transition starts from.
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
   * @param {EveVirtualCamera|null} camera The camera the transition hands control to.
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
    if (this.targetCamera) this.targetCamera.Reset();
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
    if (this.targetCamera) this.targetCamera.Play();
    if (this.sourceCamera) this.sourceCamera.Pause();
    if (this.transitionCamera) this.transitionCamera.Pause();
  }

  /**
   * Advances the transition camera and stops the transition as soon as the
   * subclass reports it complete.
   *
   * @implemented
   * @carbon
   * @param {number} deltaTime The frame delta in seconds, passed to the transition camera.
   */
  Update(deltaTime)
  {
    if (this.transitionCamera) this.transitionCamera.Update(deltaTime);
    if (this.IsComplete())
    {
      this.Stop();
    }
  }
}
