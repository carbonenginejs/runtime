import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinityaudioapi/include/ITr2AudGeometry.h:23-40

/** Transfers Trinity geometry and placement to the audio implementation. */
@be.interface({
  name: "ITr2AudGeometry",
  inherit: [ IRoot ]
})
export class ITr2AudGeometry extends IRoot
{
  /**
   * Registers a mesh instance using its shared geometry and world transform.
   *
   * @abstract
   * @carbon
   * @param {number} geometrySetId The shared geometry set's ID.
   * @param {number} instanceId The instance's ID.
   * @param {{vertices: ArrayLike<ArrayLike<number>>, indices: ArrayLike<number>}} geometryData The mesh's vertex
   *   positions and triangle indices.
   * @param {ArrayLike<number>} worldTransform The instance's 4x4 world matrix.
   */
  @be.abstract
  SetGeometry(geometrySetId, instanceId, geometryData, worldTransform) {}

  /**
   * Updates the world transform of an existing geometry instance.
   *
   * @abstract
   * @carbon
   * @param {number} geometrySetId The shared geometry set's ID.
   * @param {number} instanceId The instance's ID.
   * @param {ArrayLike<number>} worldTransform The instance's 4x4 world matrix.
   */
  @be.abstract
  SetGeometryTransform(geometrySetId, instanceId, worldTransform) {}

  /**
   * Releases a geometry instance and its reference to the shared mesh.
   *
   * @abstract
   * @carbon
   * @param {number} geometrySetId The shared geometry set's ID.
   * @param {number} instanceId The instance's ID.
   */
  @be.abstract
  RemoveGeometry(geometrySetId, instanceId) {}
}
