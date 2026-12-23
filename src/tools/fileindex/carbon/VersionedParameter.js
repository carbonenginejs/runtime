// Source: resources/src/ResourceInfo/ResourceInfo.h:29-50
//
// A document field's tag and the construct it belongs to; it asks
// ParameterInfo whether a document version carries the field.
import { type, meta } from "#schema";
import { ParameterInfo, Parameter } from "./ParameterInfo.js";

/**
 * `VersionedParameter` - a field's tag and construct, and whether a document version carries it.
 *
 * @carbon
 */
export class VersionedParameter
{
    /** @carbon */
    _tag = "";

    /** @carbon */
    _context = "";

    /** @carbon */
    _parameter = 0;

    /**
     * @param {number} parameter `Parameter`.
     * @param {string} context Construct name: the owning class's `typeId()`.
     */
    constructor(parameter, context)
    {
        this._parameter = parameter;
        this._context = context;
        this._tag = ParameterInfo.getParameterInfo(parameter).tag;
    }

    /**
     * `IsParameterExpectedInDocumentVersion` - whether this field is in a document of that version.
     *
     * @implemented
     * @carbon
     * @param {import('./VersionInternal.js').VersionInternal} documentVersion The document version.
     * @returns {boolean} The answer ParameterInfo gives for this field and construct.
     */
    IsParameterExpectedInDocumentVersion(documentVersion)
    {
        return ParameterInfo.isParameterExpected(this._parameter, this._context, documentVersion);
    }

    /**
     * `GetTag` - the field's wire tag.
     *
     * @implemented
     * @carbon
     * @returns {string} The tag.
     */
    GetTag()
    {
        return this._tag;
    }
}

meta.decorateField(VersionedParameter, "_tag", type.string);
meta.decorateField(VersionedParameter, "_context", type.string);
meta.decorateField(VersionedParameter, "_parameter", type.int32, type.enum(Parameter));
meta.define("VersionedParameter")(VersionedParameter);

