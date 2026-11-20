// Source: resources/src/StatusSettings.h:23-29
import { type, meta } from "#schema";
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

meta.decorateField(StatusUpdate, "statusProgressType", type.int32, type.enum(StatusProgressType));
meta.decorateField(StatusUpdate, "progress", type.float32);
meta.decorateField(StatusUpdate, "percentageSizeOfJob", type.float32);
meta.decorateField(StatusUpdate, "info", type.string);
meta.define("StatusUpdate")(StatusUpdate);
