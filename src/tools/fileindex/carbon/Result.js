// Source: resources/include/Enums.h
import { ResultType } from "./enums.js";
import { type, meta } from "#schema";

/**
 * CarbonResources::Result: the native status code and optional diagnostic.
 *
 * @carbon
 */
export class Result
{
    /** @carbon */
    type = ResultType.SUCCESS;
    /** @carbon */
    info = "";

    /**
     * Aggregate initialization expressed as constructor arguments.
     *
     * @param {number} [type] ResultType enum value.
     * @param {string} [info] Status or error message.
     */
    constructor(type = ResultType.SUCCESS, info = "")
    {
        this.type = type;
        this.info = info;
    }
}

meta.decorateField(Result, "type", type.int32, type.enum(ResultType));
meta.decorateField(Result, "info", type.string);
meta.define("Result")(Result);
