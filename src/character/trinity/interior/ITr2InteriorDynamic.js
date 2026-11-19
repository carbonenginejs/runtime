// Source: trinity/trinity/Include/ITr2Interior.h
import { exposure as be } from "#be";
import { ITr2Interior } from "./ITr2Interior.js";

/** Carbon's ITr2InteriorDynamic nominal interior contract. */
@be.interface("ITr2InteriorDynamic")
export class ITr2InteriorDynamic extends ITr2Interior
{
  /**
   * Writes the world bounding box.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetWorldBoundingBox(min, max) {}

  /**
   * Reports whether the bounding box is available.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  IsBoundingBoxReady() {}

  /**
   * Updates the dynamic before physics.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  PrePhysicsUpdate(time) {}

  /**
   * Updates the dynamic after physics.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  PostPhysicsUpdate(time, apexScene) {}

  /**
   * Adds the dynamic to the physics scene, reporting readiness.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  AddToScene(apexScene) {}

  /**
   * Removes the dynamic from its scene.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  RemoveFromScene() {}

  /**
   * Selects the dynamic level of detail.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  SetLOD(frustum) {}
}
