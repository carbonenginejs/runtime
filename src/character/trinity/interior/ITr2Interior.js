// Source: trinity/trinity/Include/ITr2Interior.h
import { meta } from "#schema";
import { ITr2InteriorCullable } from "./ITr2InteriorCullable.js";
import { exposure as be } from "#be";

/** Carbon's ITr2Interior nominal interior contract. */
export class ITr2Interior extends ITr2InteriorCullable
{
  /**
   * Provides per-object data with per-instance lighting.
   *
   * @abstract
   * @param {ITriRenderBatchAccumulator} _accumulator The batch accumulator the per-object data is allocated from.
   * @param {Tr2InteriorLightSet|null} _lightSet The lights illuminating the object.
   * @param {mat4} _objectToWorldMatrix The transform that places the object in world space.
   * @returns {Tr2PerObjectData|null} The per-object data, or null.
   * @carbon
   */
  GetPerObjectDataWithPerInstanceLighting(_accumulator, _lightSet, _objectToWorldMatrix) {}

}
meta.decorateMethod(ITr2Interior, "GetPerObjectDataWithPerInstanceLighting", meta.abstract);
be.interface("ITr2Interior")(ITr2Interior);
