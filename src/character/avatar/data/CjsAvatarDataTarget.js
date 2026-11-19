import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataNamedValue.js";

/**
 * @typedef {import("../../model/source/CjsCharacterDataNamedValue.js").CjsCharacterDataNamedValue} CjsCharacterDataNamedValue
 */


/**
 * One composed target's rules, as data: the binding that builds it, whether it builds only while one of its part
 * types has a selection, which targets' rebuilt output it draws over, and the effect channels its outputs feed. The
 * generic holds them in binding order (`CjsAvatarDataGeneric.targetOrder`). The foundation is not a target: the
 * archetype part type resolves it.
 *
 * Ours (extensions register): today's `CjsPaperDollInstance.targetOrder` rows and the composers' `CHANNELS` lists,
 * moved from code into data. Carbon ships no paper doll; the client's is Python.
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
export class CjsAvatarDataTarget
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
     * The target's outputs: each the region (`name`) and the channel (`value`) one of its composed maps holds. A layer
     * of one of its part types draws into the target that has an output for its region and channel.
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    outputs = [];

}
