// Source: resources/src/ResourceInfo/ResourceInfo.h:217-234
import { type, meta } from "#schema";

/**
 * CarbonResources::ResourceInfoParams, preserving native aggregate defaults.
 *
 * @carbon
 */
export class ResourceInfoParams
{
    /** @carbon */
    relativePath = "";
    /** @carbon */
    location = "";
    /** @carbon */
    checksum = "";
    /** @carbon */
    compressedSize = 0n;
    /** @carbon */
    uncompressedSize = 0n;
    /** @carbon */
    binaryOperation = 0;
    /** @carbon */
    prefix = "";
}

meta.decorateField(ResourceInfoParams, "relativePath", type.string);
meta.decorateField(ResourceInfoParams, "location", type.string);
meta.decorateField(ResourceInfoParams, "checksum", type.string);
meta.decorateField(ResourceInfoParams, "compressedSize", type.uint64);
meta.decorateField(ResourceInfoParams, "uncompressedSize", type.uint64);
meta.decorateField(ResourceInfoParams, "binaryOperation", type.uint32);
meta.decorateField(ResourceInfoParams, "prefix", type.string);
meta.define("ResourceInfoParams")(ResourceInfoParams);
