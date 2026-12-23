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
   * @param {vec3} min Receives the box's minimum corner.
   * @param {vec3} max Receives the box's maximum corner.
   * @returns {boolean} Whether the box was written.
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
   * @param {number} time Blue time in ticks.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  PrePhysicsUpdate(time) {}

  /**
   * Updates the dynamic after physics.
   *
   * @abstract
   * @param {number} time Blue time in ticks.
   * @param {CjsCharacterClothScene|null} clothScene The interior scene's cloth scene, or null.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  PostPhysicsUpdate(time, clothScene) {}

  /**
   * Adds the dynamic to the scene, its garments to the cloth scene, reporting readiness.
   *
   * @abstract
   * @param {CjsCharacterClothScene|null} clothScene The interior scene's cloth scene, or null.
   * @returns {boolean} Whether the dynamic was ready and was added.
   * @carbon
   */
  @be.abstract
  AddToScene(clothScene) {}

  /**
   * Removes the dynamic from its scene.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  RemoveFromScene() {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorDynamic::TestCellIntersectionAndAdd (Include/ITr2Interior.h:61).
   * Current Carbon dropped this obligation. Existing Tr2IntSkinnedObject implementation is unchanged.
   *
   * @abstract
   * @param {Tr2InteriorCell} cell The cell to test.
   * @returns {boolean} Whether the dynamic intersects the cell.
   * @carbon
   */
  @be.abstract
  TestCellIntersectionAndAdd(cell) {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorDynamic::IsDirty (Include/ITr2Interior.h:62).
   * Current Carbon dropped this obligation. Nothing calls this declaration now.
   *
   * @abstract
   * @returns {boolean} Whether cell membership needs updating.
   * @carbon
   */
  @be.abstract
  IsDirty() {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorDynamic::SetDirtyFlag (Include/ITr2Interior.h:64).
   * Current Carbon dropped this obligation. Nothing calls this declaration now.
   *
   * @abstract
   * @param {boolean} isDirty Whether cell membership needs updating.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  SetDirtyFlag(isDirty) {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorDynamic::IsShadowCaster (Include/ITr2Interior.h:65).
   * Current Carbon dropped this obligation. Existing Tr2IntSkinnedObject implementation is unchanged.
   *
   * @abstract
   * @returns {boolean} Whether the dynamic casts shadows.
   * @carbon
   */
  @be.abstract
  IsShadowCaster() {}

  /**
   * Carbon (Incarna, trinity 40395591~1): ITr2InteriorDynamic::GetShProbePosition (Include/ITr2Interior.h:70).
   * Current Carbon dropped this obligation. Existing Tr2IntSkinnedObject implementation is unchanged.
   *
   * @abstract
   * @param {vec3} position Receives the probe position.
   * @returns {boolean} Whether a probe position is available.
   * @carbon
   */
  @be.abstract
  GetShProbePosition(position) {}

  /**
   * Carbon (Incarna, trinity 40395591~1): ITr2InteriorDynamic::GetRedLightProbeMatrix (Include/ITr2Interior.h:75).
   * Current Carbon dropped this obligation. Nothing calls this declaration now.
   *
   * @abstract
   * @returns {mat4} The mutable red light-probe matrix.
   * @carbon
   */
  @be.abstract
  GetRedLightProbeMatrix() {}

  /**
   * Carbon (Incarna, trinity 40395591~1): ITr2InteriorDynamic::GetGreenLightProbeMatrix (Include/ITr2Interior.h:76).
   * Current Carbon dropped this obligation. Nothing calls this declaration now.
   *
   * @abstract
   * @returns {mat4} The mutable green light-probe matrix.
   * @carbon
   */
  @be.abstract
  GetGreenLightProbeMatrix() {}

  /**
   * Carbon (Incarna, trinity 40395591~1): ITr2InteriorDynamic::GetBlueLightProbeMatrix (Include/ITr2Interior.h:77).
   * Current Carbon dropped this obligation. Nothing calls this declaration now.
   *
   * @abstract
   * @returns {mat4} The mutable blue light-probe matrix.
   * @carbon
   */
  @be.abstract
  GetBlueLightProbeMatrix() {}

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ITr2InteriorDynamic::IsStatic (Include/ITr2Interior.h:67-69).
   * Default for dynamics not placed as statics. Current Carbon dropped it; nothing calls it now.
   * Concrete secondary-base methods are declared explicitly; interface registration installs no methods.
   *
   * @implemented
   * @returns {boolean} False.
   * @carbon
   */
  IsStatic()
  {
    return false;
  }

  /**
   * Selects the dynamic level of detail.
   *
   * @abstract
   * @param {TriFrustum|null} frustum The view frustum the level of detail is chosen for.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  SetLOD(frustum) {}
}
