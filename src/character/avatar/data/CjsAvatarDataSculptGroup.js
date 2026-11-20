import { meta, type } from "#schema";

/**
 * One group of the sculpt morphs the body carries, as data: its name, its title, and which morphs it takes, by a
 * pattern their names match and one they must not, each a regular expression over the name as the mesh spells it with
 * the generic's `morphNameSuffix` cut. A morph is in the first group, in the generic's order
 * (`CjsAvatarDataGeneric.sculptGroups`), that takes it; an empty pattern takes every name, an empty exclusion none. The
 * morphs only fitted meshes carry are the fitting group (`sculptFittingGroup`), and the sculpt controls' morphs
 * (`sculptControls`) are in no group.
 *
 * Ours (extensions register): Graphene's `SCULPT_GROUPS` (`TrinityCharacter.js:203-208`, read by `DescribeSculpt` at
 * :2547-2557), moved into data. The client's creator is Python.
 */
@meta.define({
    name: "CjsAvatarDataSculptGroup",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "title", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "pattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "exclude", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSculptGroup
{

    /** The group's name (`face`, `body`). */
    @type.string
    name = "";

    /** The group's title (`Face`). */
    @type.string
    title = "";

    /** The regular expression a morph's name matches to be in the group; "" for any. */
    @type.string
    pattern = "";

    /** The regular expression a morph's name must not match; "" for none. */
    @type.string
    exclude = "";

}
