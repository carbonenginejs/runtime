import { meta, type } from "#schema";
import { INotify } from "#blue";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 */


/**
 * One part of a character's recipe: which item of its part type is chosen, and its settings. Its part type, and
 * everything that type means, comes from the part-type rules as data; this class holds no rule.
 *
 * Blue tells it of each `NOTIFY` member set through the attribute set (`OnModified`; `BluePyWrap.cpp:938-952`). It
 * then sets its own flag and its definition's bit. A direct write fires nothing. Carbon's INotify; the part is ours.
 *
 * Which settings each part type carries (colours, sculpt values, tuck) is settled in layer 2 from the part-type
 * rules, not by a class per part type.
 */
@meta.define({
    name: "CjsAvatarPart",
    interfaces: [ INotify ],
    members: [
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
    ]
})
export class CjsAvatarPart
{

    /** @type {CjsAvatarDefinition|null} The definition this part belongs to, set by `CjsAvatarDefinition.SetPart`. */
    _definition = null;

    /** @type {boolean} Set when a `NOTIFY` member changes; cleared by the controller once it has asked for a rebuild. */
    _dirty = true;

    @type.string
    @meta.ui.description("Item")
    option = "";

    /**
     * Blue's notify: a `NOTIFY` member changed. Sets this part's flag and its definition's bit.
     * Layer 3.
     * @param {*} value The member that changed.
     * @returns {boolean} True when the change is this part's.
     */
    OnModified(value)
    {
        return false;
    }

    /**
     * Whether this part changed since the controller last read it.
     * Layer 3.
     * @returns {boolean}
     */
    IsDirty()
    {
        return this._dirty;
    }

    /**
     * Clears the flag once the controller has asked for the rebuild.
     * Layer 3.
     * @returns {void}
     */
    ClearDirty()
    {
    }

}
