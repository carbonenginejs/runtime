import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/** One effect swap: an authored effect and the one it is swapped for. */
@meta.define({
    name: "CjsAvatarNextPartDataEffectSwap",
    members: [
        [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "replacement", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextPartDataEffectSwap extends ICjsGraphRoot
{
    /** The authored effect. */
    @type.path("Tr2EffectRes")
    effect = "";

    /** The effect it is swapped for. */
    @type.path("Tr2EffectRes")
    replacement = "";
}
