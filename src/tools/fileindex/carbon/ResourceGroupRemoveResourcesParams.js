// Source: resources/include/ResourceGroup.h
import { CallbackSettings } from "./CallbackSettings.js";
import { CjsSchema, type, meta } from "#schema";

/**
 * CarbonResources::ResourceGroupRemoveResourcesParams native parameter aggregate.
 *
 * @carbon
 */
export class ResourceGroupRemoveResourcesParams
{
    /** @carbon */
    resourcesToRemove = null;
    /** @carbon */
    errorIfResourceNotFound = true;
    /** @carbon */
    callbackSettings = new CallbackSettings();
}

CjsSchema.decorateField(ResourceGroupRemoveResourcesParams, "errorIfResourceNotFound", type.boolean);
meta.define("ResourceGroupRemoveResourcesParams")(ResourceGroupRemoveResourcesParams);
