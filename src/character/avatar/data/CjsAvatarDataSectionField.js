import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One field an editor's section can show, as data: its name (a `CjsAvatarPart` member, or `sex`, the definition's), its
 * label, for a field with choices which choices they are and how many a part must be offered for the field to show,
 * and, for a palette or colour field, that it is one and the colour area it sets. A part type lists the fields its
 * section shows (`CjsAvatarDataPartType.sectionFields`, else the generic's `defaultSectionFields`); the generic holds one
 * row per field (`CjsAvatarDataGeneric.sectionFields`), and `CjsAvatarFactory.GetSectionData` reads both.
 *
 * Ours: the paper doll is ours; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataSectionField",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "label", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "choices", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "minimumChoices", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colors", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colorArea", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSectionField extends ICjsGraphRoot
{

    /**
     * The choices a field offers (`choices`): `options`, the options its part type offers the definition's sex
     * (`CjsAvatarDataMgr.ListOptionNames`), so a part type with one option shows only its switch, which wears it
     * (`CjsAvatarController.SetEnabled`); `tuckStates`, the tuck states of the part's option
     * (`CjsAvatarDataMgr.ListTuckStateNames`), none where the part has no option.
     */
    static Choices = { options: "options", tuckStates: "tuckStates" };

    /** The field's name: a `CjsAvatarPart` member (`weight`), or `sex`. */
    @type.string
    name = "";

    /** The field's label, as the panel shows it (`Opacity`). */
    @type.string
    label = "";

    /** The choices the field offers (`Choices`); "" for a field the panel offers no list of choices for. */
    @type.enum("Choices")
    @type.string
    choices = "";

    /** How many choices the part must be offered for the field to show (`choices`); 0 shows it always. */
    @type.uint32
    minimumChoices = 0;

    /**
     * Whether the field is a palette or colour control (`palette`, `secondaryPalette`, `color1`-`color3`), which shows
     * only in a section that shows colour controls (`CjsAvatarDataSection.colors`).
     */
    @type.boolean
    colors = false;

    /**
     * The colour area the field sets, 1 to 3 (`color1`-`color3`), or 0 for none: such a field shows only while the
     * part's option paints that area (`CjsAvatarDataMgr.GetOptionColorAreaData`).
     */
    @type.uint32
    colorArea = 0;

}
