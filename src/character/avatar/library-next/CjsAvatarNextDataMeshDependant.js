import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextPartDataAreaRule } from "./CjsAvatarNextPartDataAreaRule.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsAvatarNextPartDataEffectSwap } from "./CjsAvatarNextPartDataEffectSwap.js";

/** A mesh dependant its Set's part draws with a diffuse: its folder, the version it draws and its meshes' effect rules. */
@meta.define({
    name: "CjsAvatarNextDataMeshDependant",
    members: [
        [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "diffuseOwner", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "state", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "diffuseWidth", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "diffuseHeight", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "effects", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "areaRules", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "outputBindings", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextDataMeshDependant
{
    /**
     * The owner's member a mesh dependant's version is read from. Used by `state`.
     * - `TUCK` ("tuck"): the owner's tuck state.
     */
    static DependantState = Object.freeze({ TUCK: "tuck" });

    /** The dependant's folder below the sex's paper doll root (`dependants/drape/standard`). */
    @type.string
    path = "";

    /** The part type whose diffuse it draws with where not its own Set's (`Part.TOP_MIDDLE`); 0 for its own. */
    @type.enum("CjsAvatarNextPartData.Part")
    @type.int32
    diffuseOwner = 0;

    /** The part's member holding the version to draw; "" draws version 0. */
    @type.enum("CjsAvatarNextDataMeshDependant.DependantState")
    @type.string
    state = "";

    /** The width, in pixels, of the diffuse it draws with. */
    @type.uint32
    diffuseWidth = 0;

    /** The height, in pixels, of the diffuse it draws with. */
    @type.uint32
    diffuseHeight = 0;

    /** The effect swaps its meshes' areas take: each authored effect and the one it is swapped for. */
    @type.list("CjsAvatarNextPartDataEffectSwap")
    effects = new BlueList();

    /** The parameters its meshes' areas take, by shader, batch and atlas region. */
    @type.list("CjsAvatarNextPartDataAreaRule")
    areaRules = new BlueList();

    /** The outputs its meshes' effect parameters are bound to. */
    @type.list("CjsAvatarNextDataBinding")
    outputBindings = new BlueList();
}
