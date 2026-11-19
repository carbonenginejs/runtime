import { meta } from "#schema";


/**
 * One part type's rules, as data: which build class makes it, which targets it bakes into, and what it excludes,
 * suppresses or tucks. Replaces `CjsCharacterDataCategory`. The full field list is settled in layer 1 from what
 * today's categories carry.
 *
 * Modelled on: `EveSOFDataGenericHullCategory` (category rules held as data in the generic).
 */
@meta.define("CjsAvatarDataPartType")
export class CjsAvatarDataPartType
{

    /** @type {string} The part type's name, as part records name it. */
    name = "";

    /** @type {string} The registered name of the build class that makes this part type. */
    buildClass = "";

    /** @type {string[]} The composed targets this part type's layers bake into. */
    targets = [];

    /** @type {string[]} Part types this one leaves out of the build when present. */
    suppresses = [];

}
