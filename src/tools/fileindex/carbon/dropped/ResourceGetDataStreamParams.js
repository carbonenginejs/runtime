// Source: resources/src/ResourceInfo/ResourceInfo.h:234
//
// NOT YET PORTED: a parameter of resource data transfer (ResourceInfo GetData, GetDataStream, PutData and PutDataStream), which needs Carbon's streams, CDN access and compression.
// That operation throws "is not implemented" until it is ported, so its
// parameters have nothing to carry. Port this with it.
import { meta } from "#schema";

/** Carbon's `ResourceGetDataStreamParams`; recorded, not live. */
export class ResourceGetDataStreamParams
{

}

meta.define(ResourceGetDataStreamParams, { className: "ResourceGetDataStreamParams", carbon: "ResourceGetDataStreamParams", fields: {} });
