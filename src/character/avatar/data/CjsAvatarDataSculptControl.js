import { meta, type } from "#schema";

/**
 * One whole-body sculpt control, as data: its name, its title and the morphs it drives, each named as the morph bake keys it (lower
 * case, `CjsAvatarBuildMorph.namedWeights`). A control with a negative morph splits its value: above 0 it is the
 * morph's weight and the negative morph's is 0; below 0 the negative morph takes its size and the morph's is 0. A control
 * with none is the morph's weight. The generic holds them in order (`CjsAvatarDataGeneric.sculptControls`).
 *
 * Ours (extensions register): Graphene's Shape controls (`TrinityCharacter.js:2531-2545`, set at :2594-2603, their
 * morphs found by `ShapeMorphs` at :2609-2616): the creator names the Weight and Muscularity controls, and how the
 * weight bar splits into thin and fat is Graphene's, moved into data. The client's creator is Python.
 */
@meta.define({
    name: "CjsAvatarDataSculptControl",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "title", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "morph", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "negativeMorph", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSculptControl
{

    /** The control's name (`weight`, `muscularity`). */
    @type.string
    name = "";

    /** The control's title, as the panel shows it (`Weight`; Graphene's Shape fields, `TrinityCharacter.js:2988-2991`). */
    @type.string
    title = "";

    /** The morph its value drives, or drives above 0 (`fatshape`). */
    @type.string
    morph = "";

    /** The morph its value drives below 0 (`thinshape`); "" for none. */
    @type.string
    negativeMorph = "";

}
