import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsDataString } from "../../../global/data/CjsDataString.js";

/**
 * @typedef {import("../../../global/data/CjsDataString.js").CjsDataString} CjsDataString
 */

/**
 * One editor section, as data: the part type it edits, its title (and a sex's own title, where the creator names it
 * otherwise for that sex), and how its palette menu and listing behave: whether the menu offers a neutral, unpainted
 * choice; whether the section is listed only while its part type offers an option for the sex; and whether it shows
 * colour controls. The generic holds one per part type (`CjsAvatarDataGeneric.sections`); where the editor lists it is
 * the generic's `sectionMap`, and the bake order is separate (`bakeOrder`).
 *
 * Ours: the paper doll is ours; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataSection",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "title", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sexTitles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "neutral", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "availableOnly", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colors", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSection extends ICjsGraphRoot
{

    /** The part type the section edits (`skin`, `topMiddle`). */
    @type.string
    name = "";

    /** The section's title, as the creator names it (`Skin`, `Top`). */
    @type.string
    title = "";

    /**
     * The section's title for a sex whose creator names it otherwise, each the sex's name and its title (the male
     * `Eye Details` for `Eye Shadow`); a sex not listed takes `title`.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    sexTitles = new BlueList();

    /** Whether its palette menu offers a neutral, unpainted choice. */
    @type.boolean
    neutral = false;

    /** Whether the section is listed only while its part type offers the sex an option (the beard). */
    @type.boolean
    availableOnly = false;

    /** Whether the section shows its palette and colour controls. */
    @type.boolean
    colors = true;

}
