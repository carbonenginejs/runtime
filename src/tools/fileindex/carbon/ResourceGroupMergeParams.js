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
    /** @carbon */
    resourceGroupToMerge = null;
    /** @carbon */
    mergedResourceGroup = null;
    /** @carbon */
    callbackSettings = new CallbackSettings();
}

meta.define("ResourceGroupMergeParams")(ResourceGroupMergeParams);
