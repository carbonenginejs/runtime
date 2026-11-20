// Source: resources/include/ResourceGroup.h
import { type, meta } from "#schema";

/**
 * `CarbonResources::CallbackSettings` - the status callback and how deeply nested scopes report.
 *
 * @carbon
 */
export class CallbackSettings
{
    /**
     * @type {((type: number, progress: number, overall: number, size: number, level: number, info: string) => void)|null}
     * @carbon
     */
    statusCallback = null;

    /**
     * Deepest nesting level that reports; -1 reports every level.
     *
     * @carbon
     */
    verbosityLevel = -1;
}

meta.decorateField(CallbackSettings, "verbosityLevel", type.int32);
meta.define("CallbackSettings")(CallbackSettings);
