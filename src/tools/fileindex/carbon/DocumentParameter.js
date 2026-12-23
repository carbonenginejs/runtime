// Source: resources/src/ResourceInfo/ResourceInfo.h:52-84
//
// Carbon's document fields: VersionedParameter knows a field's tag and the
// construct it belongs to, and asks ParameterInfo whether a document version
// carries it; DocumentParameter adds the optional value.
//
// Adapted: Carbon assigns with `operator=`, which JavaScript cannot overload,
// so a value is assigned to `_value` (Carbon's protected `m_value`). An unset `std::optional` is `undefined`.
import { meta } from "#schema";
import { VersionedParameter } from "./VersionedParameter.js";

/**
 * `DocumentParameter<T>` - a versioned field holding an optional value.
 *
 * @carbon
 */
export class DocumentParameter extends VersionedParameter
{
    _value = undefined;

    /**
     * `GetValue` - the value, as `std::optional::value()` returns it.
     *
     * @implemented
     * @throws {Error} "bad optional access" when unset, as `std::bad_optional_access`.
     * @carbon
     * @returns {*} The value.
     */
    GetValue()
    {
        if (!this.HasValue()) throw new Error("bad optional access: " + this._tag);
        return this._value;
    }

    /**
     * `HasValue` - whether the value is set.
     *
     * @implemented
     * @carbon
     * @returns {boolean} False while the value is undefined.
     */
    HasValue()
    {
        return this._value !== undefined;
    }

    /**
     * `Reset` - unsets the value.
     *
     * @implemented
     * @carbon
     */
    Reset()
    {
        this._value = undefined;
    }
}

meta.define({
    name: "DocumentParameter",
    chainTo: VersionedParameter
})(DocumentParameter);
// Carbon gives DocumentParameter no ClassInfo, so this chain is ours.
