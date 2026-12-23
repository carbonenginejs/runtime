import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * The entry an area draws in place of a shipped effect when its character is handed scene inputs that effect was not
 * written for (`CjsAvatar.sceneInputs`, `CjsAvatarBuildLayer.pickSceneEntries`): by the shipped effect path, the entry an area
 * draws, and the entry an area in its mesh's transparent list draws. The generic holds the V5 rows in `v5Effects`.
 *
 * Ours (the V5 character entries): Carbon draws characters only in its interior scene, on the shipped effects.
 */
@meta.define({
    name: "CjsAvatarDataSceneEffect",
    members: [
        [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "entry", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "transparentEntry", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarDataSceneEffect extends ICjsGraphRoot
{

    /** The shipped effect path an area draws, normalised as Carbon normalises a res path (`normalizeResPath`). */
    @type.string
    effect = "";

    /** The entry an area draws in its place, outside its mesh's transparent list. */
    @type.string
    entry = "";

    /** The entry an area in its mesh's transparent list draws in its place. */
    @type.string
    transparentEntry = "";

}
