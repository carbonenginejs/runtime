import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Include/ITr2Interior.h
import { CjsSchema, meta } from "#schema";

/** Tests interior visibility and provides the object's world transform. */
export class ITr2InteriorCullable extends IRoot
{
  /**
   * Tests the frustum and writes the object-to-world matrix.
   *
   * @abstract
   * @carbon
   */
  IsInFrustum(_frustum, _objectToWorld) {}
}
CjsSchema.decorateMethod(ITr2InteriorCullable, "IsInFrustum", meta.abstract);
be.interface({
  name: "ITr2InteriorCullable",
  inherit: [ IRoot ]
})(ITr2InteriorCullable);

