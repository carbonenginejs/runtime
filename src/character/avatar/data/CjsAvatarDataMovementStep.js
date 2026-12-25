import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One step of a movement sequence (`CjsAvatarDataMovementSequence`): at `time` seconds into the sequence, the movement
 * state requested and the turn it is requested with, which chooses the transition (the file's `targetRotation` and
 * `tolerance`). A request that comes while a transition clip plays waits for the clip (`Tr2SyncToAnimation`).
 *
 * Ours (movement on Carbon's controllers).
 */
@meta.define({
    name: "CjsAvatarDataMovementStep",
    members: [
        [ meta.ATTR, "time", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "state", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "turn", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataMovementStep extends ICjsGraphRoot
{

    /** Seconds into the sequence at which the state is requested. */
    @type.float32
    time = 0;

    /** The movement state requested (`FORWARD`, `IDLE`). */
    @type.string
    state = "";

    /** The turn requested, in degrees, 0 to 360 (180 turns about). */
    @type.float32
    turn = 0;

}
