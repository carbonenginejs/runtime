import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Include/ITr2BoundingBox.h
import { CjsSchema, meta } from "../../blue/schema/index.js";
import { exposure as be } from "#be";


/**
 * Dependency-free contract for objects that publish a ready world-space axis-aligned bounding box.
 */
export class ITr2BoundingBox extends IRoot
{

    /**
     * Writes the current world-space minimum and maximum bounds.
     *
     * @abstract
     */
    GetWorldBoundingBox(_minBounds, _maxBounds) {}

    /**
     * Reports whether the provider can currently answer a bounds query.
     *
     * @abstract
     * @carbon
     */
    IsBoundingBoxReady() {}
}

CjsSchema.decorateMethod(ITr2BoundingBox, "GetWorldBoundingBox", meta.abstract);
CjsSchema.decorateMethod(ITr2BoundingBox, "IsBoundingBoxReady", meta.abstract);
be.interface("ITr2BoundingBox")(ITr2BoundingBox);
