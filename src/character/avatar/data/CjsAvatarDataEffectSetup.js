import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsDataPath } from "../../../global/data/CjsDataPath.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/**
 * The setup an area takes when a build class swaps its effect for another (`CjsAvatarBuildLayer.swapEffects`): the
 * textures and Vector4 parameters, by name, set on the effect over what its area authors, keyed by the effect path it
 * now draws. The generic holds these in `swapEffectSetups`.
 *
 * Ours (the baked-effect swap): the client's baked characters (each
 * `unique/characterselect/<name>/unique.black`) bind lookups and set values on the areas they build on another
 * effect, which the areas' authored `.black` files, made for the effect they author, do not hold. Carbon ships no
 * paper doll; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataEffectSetup",
    members: [
        [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textures", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "parameters", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataEffectSetup extends ICjsGraphRoot
{

    /** The effect path a swapped area draws, normalised as Carbon normalises a res path (`normalizeResPath`). */
    @type.string
    effect = "";

    /** The textures set on the effect by path, each replacing a binding of its name. */
    @type.list("CjsDataPath")
    textures = new BlueList();

    /** The Vector4 parameters set on the effect, each replacing the authored value of its name. */
    @type.list("CjsDataVector4")
    parameters = new BlueList();

}
