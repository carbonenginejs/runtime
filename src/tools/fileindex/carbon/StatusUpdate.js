// Source: resources/src/StatusSettings.h:23-29
import { CjsSchema, type, meta } from "#schema";
import { StatusProgressType } from "./enums.js";

/**
 * `CarbonResources::StatusUpdate` - the last update a status scope reported.
 *
 * @carbon
 */
export class StatusUpdate
{
    /** @carbon */
    statusProgressType = StatusProgressType.UNBOUNDED;

    /** @carbon */
    progress = 0;

    /** @carbon */
    percentageSizeOfJob = 0;

    /** @carbon */
    info = "";
}

CjsSchema.decorateField(StatusUpdate, "statusProgressType", type.int32, type.enum(StatusProgressType));
CjsSchema.decorateField(StatusUpdate, "progress", type.float32);
CjsSchema.decorateField(StatusUpdate, "percentageSizeOfJob", type.float32);
CjsSchema.decorateField(StatusUpdate, "info", type.string);
meta.define("StatusUpdate")(StatusUpdate);
