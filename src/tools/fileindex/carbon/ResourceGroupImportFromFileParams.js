// Source: resources/include/ResourceGroup.h
import { CallbackSettings } from "./CallbackSettings.js";
import { CjsSchema, type, meta } from "#schema";

/**
 * Native import parameters plus the host-owned reader adaptation.
 *
 * @carbon
 */
export class ResourceGroupImportFromFileParams
{
    /** @carbon */
    filename = "";
    /** @carbon */
    callbackSettings = new CallbackSettings();
    /**
     * Caller-owned file reader; runtime performs no filesystem discovery.
     * @type {((filename: string) => (string|Uint8Array|Promise<string|Uint8Array>))|null}
     */
    read = null;
}

CjsSchema.decorateField(ResourceGroupImportFromFileParams, "filename", type.string);
meta.define("ResourceGroupImportFromFileParams")(ResourceGroupImportFromFileParams);
