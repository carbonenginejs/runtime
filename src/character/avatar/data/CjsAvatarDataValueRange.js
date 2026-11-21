import { meta, type } from "#schema";

/**
 * One part value's range, as data: the value's name (a `CjsAvatarPart` member, `weight`, `strength`, or `layerWeight`,
 * an animation layer's weight) and the least and greatest value an editor offers for it, with its step. The generic holds one per value
 * (`CjsAvatarDataGeneric.partValueRanges`); the controller hands them on (`CjsAvatarController.GetValueRangeData`).
 *
 * Ours (extensions register): Graphene's `RANGES` (`TrinityCharacter.js:244`, read by `DescribeField` at :1985),
 * moved into data. The paper doll is ours; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataValueRange",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "min", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "max", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "step", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataValueRange
{

    /** The part value's name (`weight`, `strength`). */
    @type.string
    name = "";

    /** The least value offered. */
    @type.float32
    min = 0;

    /** The greatest value offered. */
    @type.float32
    max = 1;

    /** The step between values offered. */
    @type.float32
    step = 0.01;

}
