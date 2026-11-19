// Source: resources/src/ResourceInfo/ResourceInfo.h:217-234
import { CjsSchema, type, meta } from "#schema";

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

CjsSchema.decorateField(ResourceInfoParams, "relativePath", type.string);
CjsSchema.decorateField(ResourceInfoParams, "location", type.string);
CjsSchema.decorateField(ResourceInfoParams, "checksum", type.string);
CjsSchema.decorateField(ResourceInfoParams, "compressedSize", type.uint64);
CjsSchema.decorateField(ResourceInfoParams, "uncompressedSize", type.uint64);
CjsSchema.decorateField(ResourceInfoParams, "binaryOperation", type.uint32);
CjsSchema.decorateField(ResourceInfoParams, "prefix", type.string);
meta.define("ResourceInfoParams")(ResourceInfoParams);
