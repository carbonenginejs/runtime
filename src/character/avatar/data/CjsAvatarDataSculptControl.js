import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One whole-body sculpt control, as data: its name, its title and the morphs it drives, each named as the morph bake keys it (lower
 * case, `CjsAvatarBuildMorph.namedWeights`). A control with a negative morph splits its value: above 0 it is the
 * morph's weight and the negative morph's is 0; below 0 the negative morph takes its size and the morph's is 0. A control
 * with none is the morph's weight. The generic holds them in order (`CjsAvatarDataGeneric.sculptControls`).
 *
 * Ours: the creator names the Weight and Muscularity controls; how the weight bar splits into
 * thin and fat is ours, as data. The client's creator is Python.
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
export class CjsAvatarDataSculptControl extends ICjsGraphRoot
{

    /** The control's name (`weight`, `muscularity`). */
    @type.string
    name = "";

    /** The control's title, as the panel shows it (`Weight`). */
    @type.string
    title = "";

    /** The morph its value drives, or drives above 0 (`fatshape`). */
    @type.string
    morph = "";

    /** The morph its value drives below 0 (`thinshape`); "" for none. */
    @type.string
    negativeMorph = "";

}
