import { meta, type } from "#schema";


/**
 * One part type's rules, as data: which build class makes it, which targets it bakes into, and what it excludes,
 * suppresses or tucks. Replaces `CjsCharacterDataCategory`. The full field list is settled in layer 1 from what
 * today's categories carry.
 *
 * Modelled on: `EveSOFDataGenericHullCategory` (category rules held as data in the generic).
 */
@meta.define({
    name: "CjsAvatarDataPartType",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "buildClass", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "targets", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "suppresses", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataPartType
{

    /** The part type's name, as part records name it. */
    @type.string
    name = "";

    /** The registered name of the build class that makes this part type. */
    @type.string
    buildClass = "";

    /** The composed targets this part type's layers bake into. */
    @type.string.array()
    targets = [];

    /** Part types this one leaves out of the build when present. */
    @type.string.array()
    suppresses = [];

}
