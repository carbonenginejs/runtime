import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One clip a sex's character plays for a movement state, as data: the state it plays in (`state`, a static state of
 * the movement states file, `CjsAvatarDataGeneric.movementStatesFile`), and for a transition into that state, the
 * state it comes from (`fromState`) and the turn the file's transition executes (`executeRotation`). A row with no
 * `fromState` is the state's loop. The clip is one of the base layer's clip choices (`CjsAvatarDataAnimationLayer`),
 * by name, which the state plays with `Tr2ActionPlayMeshAnimation`. The generic holds the rows (`CjsAvatarDataGeneric.movementClips`); a transition with no row of its own
 * blends into the state's loop.
 *
 * Ours (movement on Carbon's controllers): the movement states file names states and transitions, not
 * clips; the client's movement code that chose the clips is Python and not in the Carbon checkout.
 */
@meta.define({
    name: "CjsAvatarDataMovementClip",
    members: [
        [ meta.ATTR, "sex", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "state", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "fromState", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "executeRotation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "clip", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataMovementClip extends ICjsGraphRoot
{

    /** The sex whose character plays the clip (a `CjsCharacterDataSex` name). */
    @type.string
    sex = "";

    /** The movement state the clip plays in, or the state a transition goes into (`FORWARD`). */
    @type.string
    state = "";

    /** For a transition clip, the state the transition comes from (`IDLE`); "" for the state's loop. */
    @type.string
    fromState = "";

    /** For a transition clip, the file's `executeRotation` of the transition it plays, in degrees; 0 for none. */
    @type.float32
    executeRotation = 0;

    /** The base layer's clip choice played, by name; "" for the base layer's default clip. */
    @type.string
    clip = "";

}
