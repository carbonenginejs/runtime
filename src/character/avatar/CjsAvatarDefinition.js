import { meta } from "#schema";

/**
 * @typedef {import("./CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPart
 */


/**
 * One character's recipe as objects: its sex, which picks the rule set and is fixed when the character is made, and
 * one part per part type. A controller owns it; the avatar never reads it.
 *
 * Its parts tell it of a change through their back-reference, which sets its bit and nothing more, as a sprite tells
 * its container (`Tr2Sprite2dContainerBase::SetChildDirty`, `Tr2Sprite2dContainer.cpp:35-42`). The controller reads
 * the bit and each part's own flag. Ours (extensions register).
 */
@meta.define("CjsAvatarDefinition")
export class CjsAvatarDefinition
{

    /** @type {string} The sex the character was made with; it picks the rule set. */
    sex = "";

    /** @type {Map<string, CjsAvatarPart>} The parts, by part type name. */
    _parts = new Map();

    /** @type {boolean} Set when any part changes; cleared by the controller once read. */
    _dirty = false;

    /**
     * The part for one part type.
     * Layer 2.
     * @param {string} partType The part type's name.
     * @returns {CjsAvatarPart|null}
     */
    GetPart(partType)
    {
        return null;
    }

    /**
     * Sets the part for one part type and gives it its back-reference.
     * Layer 2.
     * @param {string} partType The part type's name.
     * @param {CjsAvatarPart} part The part.
     * @returns {void}
     */
    SetPart(partType, part)
    {
    }

    /**
     * Called by a part when one of its `NOTIFY` members changes: sets this definition's bit.
     * Layer 3.
     * @param {CjsAvatarPart} part The part that changed.
     * @returns {void}
     */
    SetChildDirty(part)
    {
    }

    /**
     * Whether any part changed since the controller last read the bit.
     * Layer 3.
     * @returns {boolean}
     */
    IsDirty()
    {
        return this._dirty;
    }

    /**
     * Clears the bit once the controller has read the parts' flags.
     * Layer 3.
     * @returns {void}
     */
    ClearDirty()
    {
    }

}
