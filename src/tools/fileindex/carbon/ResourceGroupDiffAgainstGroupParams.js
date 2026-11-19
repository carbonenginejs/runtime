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
    /** @carbon */
    resourceGroupToDiffAgainst = null;
    /** @carbon */
    additions = null;
    /** @carbon */
    subtractions = null;
    /** @carbon */
    callbackSettings = new CallbackSettings();
}

meta.define("ResourceGroupDiffAgainstGroupParams")(ResourceGroupDiffAgainstGroupParams);
