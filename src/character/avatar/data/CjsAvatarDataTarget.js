import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsAvatarDataOutput } from "./CjsAvatarDataOutput.js";

/**
 * @typedef {import("./CjsAvatarDataOutput.js").CjsAvatarDataOutput} CjsAvatarDataOutput
 */


/**
 * One composed target's rules, as data: the binding that builds it, whether it builds only while one of its part
 * types has a selection, which targets' rebuilt output it draws over, the effect channels its outputs feed, and its
 * outputs (`CjsAvatarDataOutput`). The
 * generic holds them in binding order (`CjsAvatarDataGeneric.targetOrder`). The foundation is not a target: the
 * archetype part type resolves it.
 *
 * Ours: the target rows and their channel lists are data. Carbon ships no paper doll; the
 * client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataTarget",
    members: [
        [ meta.ATTR, "target", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "binding", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "whenSelected", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "reads", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "channels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "outputs", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataTarget extends ICjsGraphRoot
{

    /** The target's name (`SKIN`, `SURFACE`, `EYES`, `HEAD`, `BODY`), as part types name it in their `targets`. */
    @type.string
    target = "";

    /** The name of the host binding that builds this target (`skin`, `head`). */
    @type.string
    binding = "";

    /** Whether the target is skipped while none of its part types has a selection, before or after the edit. */
    @type.boolean
    whenSelected = false;

    /** The targets whose rebuilt output this one draws over, so a rebuild of one of them rebuilds this one. */
    @type.string.array()
    reads = [];

    /** The effect properties this target's outputs feed (`NormalMap`, `SpecularMap`); empty for none named. */
    @type.string.array()
    channels = [];

    /**
     * The target's outputs, each one composed map: its name, region and channel, size, mips, clear and base. A layer of
     * one of its part types draws into the target that has an output for its region and channel.
     * @type {CjsAvatarDataOutput[]}
     */
    @type.list("CjsAvatarDataOutput")
    outputs = new BlueList();

}
