import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataNamedValue.js";

/**
 * @typedef {import("../../model/source/CjsCharacterDataNamedValue.js").CjsCharacterDataNamedValue} CjsCharacterDataNamedValue
 */

/**
 * One node of the editor's section map (`CjsAvatarDataGeneric.sectionMap`), as data: either a row that places one part
 * type's section (`partType`; the section's own row, `CjsAvatarDataGeneric.sections`, keeps its title and fields), or a
 * titled heading whose contents are further nodes, in order. The same shape nests at every level: the creator's
 * Body Modifications holds Piercings, which holds the piercing rows.
 *
 * Ours (extensions register): the game's character creator lists its sections under headings (Eyes, Hair & Headwear,
 * Makeup, Clothes, Body Modifications; the character creator reference § Sections, entries and controls). The paper
 * doll is ours; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataSectionNode",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "title", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sexTitles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "contents", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSectionNode
{

    /** A heading's name, unique in the map (`clothes`, `piercings`); "" for a row. */
    @type.string
    name = "";

    /** A heading's title, as the creator names it (`Clothes`); "" for a row, whose section titles it. */
    @type.string
    title = "";

    /**
     * A heading's title for a sex whose creator names it otherwise, each the sex's name and its title (the male
     * `Skin Details` for `Makeup`); a sex not listed takes `title`.
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    sexTitles = [];

    /** The part type whose section the row places (`eyeshadow`); "" for a heading. */
    @type.string
    partType = "";

    /**
     * A heading's contents, in the creator's order: rows and further headings.
     * @type {CjsAvatarDataSectionNode[]}
     */
    @type.list("CjsAvatarDataSectionNode")
    contents = [];

}
