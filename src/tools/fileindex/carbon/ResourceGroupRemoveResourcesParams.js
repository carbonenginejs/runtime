// Source: resources/include/ResourceGroup.h
import { CallbackSettings } from "./CallbackSettings.js";
import { CjsSchema, type, meta } from "#schema";

/** CarbonResources::ResourceGroupRemoveResourcesParams native parameter aggregate. */
export class ResourceGroupRemoveResourcesParams
{
    resourcesToRemove = null;
    errorIfResourceNotFound = true;
    callbackSettings = new CallbackSettings();
}

CjsSchema.decorateField(ResourceGroupRemoveResourcesParams, "errorIfResourceNotFound", type.boolean);
meta.carbon("ResourceGroupRemoveResourcesParams")(ResourceGroupRemoveResourcesParams);
