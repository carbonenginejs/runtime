// Source: trinity/trinity/Include/ITr2Interior.h
import { CjsSchema, meta } from "#schema";
import { ITr2InteriorCullable } from "./ITr2InteriorCullable.js";
import { exposure as be } from "#be";

/** Carbon's ITr2Interior nominal interior contract. */
export class ITr2Interior extends ITr2InteriorCullable
{
  /**
   * Provides per-object data with per-instance lighting.
   *
   * @abstract
   * @carbon
   */
  GetPerObjectDataWithPerInstanceLighting(_accumulator, _lightSet, _objectToWorldMatrix) {}

}
CjsSchema.decorateMethod(ITr2Interior, "GetPerObjectDataWithPerInstanceLighting", meta.abstract);
be.interface("ITr2Interior")(ITr2Interior);
