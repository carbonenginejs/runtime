// Source: resources/include/ResourceGroup.h
import { CallbackSettings } from "./CallbackSettings.js";
import { meta } from "#schema";

/** CarbonResources::ResourceGroupDiffAgainstGroupParams native parameter aggregate. */
export class ResourceGroupDiffAgainstGroupParams
{
    resourceGroupToDiffAgainst = null;
    additions = null;
    subtractions = null;
    callbackSettings = new CallbackSettings();
}

meta.carbon("ResourceGroupDiffAgainstGroupParams")(ResourceGroupDiffAgainstGroupParams);
