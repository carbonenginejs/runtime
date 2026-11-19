// Source: resources/include/ResourceGroup.h
import { CallbackSettings } from "./CallbackSettings.js";
import { S_DOCUMENT_VERSION } from "./enums.js";
import { VersionInternal } from "./VersionInternal.js";
import { CjsSchema, type, meta } from "#schema";

/**
 * Native export parameters plus the host-owned writer adaptation.
 *
 * @carbon
 */
export class ResourceGroupExportToFileParams
{
    /** @carbon */
    filename = "ResourceGroup.yaml";
    /** @carbon */
    outputDocumentVersion = new VersionInternal(S_DOCUMENT_VERSION);
    /** @carbon */
    callbackSettings = new CallbackSettings();
    /**
     * Caller-owned file writer; the caller owns directory creation.
     * @type {((filename: string, text: string) => (void|boolean|Promise<void|boolean>))|null}
     */
    write = null;
}

CjsSchema.decorateField(ResourceGroupExportToFileParams, "filename", type.string);
meta.define("ResourceGroupExportToFileParams")(ResourceGroupExportToFileParams);
