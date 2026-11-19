// Source: resources/include/ResourceGroup.h
import { CallbackSettings } from "./CallbackSettings.js";
import { meta } from "#schema";

/**
 * CarbonResources::ResourceGroupMergeParams native parameter aggregate.
 *
 * @carbon
 */
export class ResourceGroupMergeParams
{
    resourceGroupToMerge = null;
    mergedResourceGroup = null;
    callbackSettings = new CallbackSettings();
}

meta.define("ResourceGroupMergeParams")(ResourceGroupMergeParams);
