import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsDataString } from "../../../global/data/CjsDataString.js";

/**
 * @typedef {import("../../../global/data/CjsDataString.js").CjsDataString} CjsDataString
 */

/**
 * One node of the editor's section map (`CjsAvatarDataGeneric.sectionMap`), as data: either a row that places one part
 * type's section (`partType`; the section's own row, `CjsAvatarDataGeneric.sections`, keeps its title and fields), or a
 * titled heading whose contents are further nodes, in order. The same shape nests at every level: the creator's
 * Body Modifications holds Piercings, which holds the piercing rows.
 *
 * Ours: the game's character creator lists its sections under headings (Eyes, Hair & Headwear,
 * Makeup, Clothes, Body Modifications). The paper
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
export class CjsAvatarDataSectionNode extends ICjsGraphRoot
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
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    sexTitles = new BlueList();

    /** The part type whose section the row places (`eyeshadow`); "" for a heading. */
    @type.string
    partType = "";

    /**
     * A heading's contents, in the creator's order: rows and further headings.
     * @type {CjsAvatarDataSectionNode[]}
     */
    @type.list("CjsAvatarDataSectionNode")
    contents = new BlueList();

}
