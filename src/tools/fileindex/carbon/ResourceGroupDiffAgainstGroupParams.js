// Source: resources/include/ResourceGroup.h
import { CallbackSettings } from "./CallbackSettings.js";
import { meta } from "#schema";

/**
 * CarbonResources::ResourceGroupDiffAgainstGroupParams native parameter aggregate.
 *
 * @carbon
 */
export class ResourceGroupDiffAgainstGroupParams
{
    resourceGroupToDiffAgainst = null;
    additions = null;
    subtractions = null;
    callbackSettings = new CallbackSettings();
}

meta.define("ResourceGroupDiffAgainstGroupParams")(ResourceGroupDiffAgainstGroupParams);
