// Source: trinity/trinity/Tr2ImpostorManager.h
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";

/** Contract for an object that can be captured into an impostor atlas. */
@be.interface("ITr2ImpostorSource")
export class ITr2ImpostorSource
{

  /**
   * Writes the source's current local-to-world transform into `out`.
   *
   * @param {mat4} transform Receives the local-to-world transform.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetLocalToWorldTransform(transform)
  {
  }

  /**
   * Collects the batches used to capture this source into an impostor.
   *
   * @param {TriFrustum} frustum The capture frustum.
   * @param {*} TriBatchType Carbon has no such argument; the one caller passes Carbon's batch map in this position.
   * @param {*} batches Carbon's map from batch type to accumulator; the one caller does not pass it here.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetImpostorBatches(frustum, TriBatchType, batches)
  {
  }

  /**
   * Scores how urgently a changed view hash should be recaptured.
   *
   * @param {object} oldHash The `ImpostorHash` of the last capture: view and up directions.
   * @param {object} newHash The current `ImpostorHash`.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetRenderPriority(oldHash, newHash)
  {
  }

  /**
   * Writes the source's current impostor bounding sphere into `out`.
   *
   * @param {vec4} sphere Receives the bounding sphere.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetImpostorBoundingSphere(sphere)
  {
  }

  /**
   * Writes the bounding sphere used for the previous impostor capture.
   *
   * @param {vec4} sphere Receives the bounding sphere.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetLastImpostorBoundingSphere(sphere)
  {
  }
}
