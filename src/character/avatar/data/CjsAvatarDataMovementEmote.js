import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One emote of a sex's character, as data: a movement state the character passes through and does not stay in. It is
 * asked for as any state is (the movement's state variable, `CjsAvatarController.SetMovementState`, a sequence's step),
 * from `fromState` only; its transition plays its clip once, held until the clip ends, and then hands the character
 * back to `returnState` (`CjsAvatarBuildMovement`). The generic holds the rows (`CjsAvatarDataGeneric.movementEmotes`).
 *
 * The clip and the fades are the graph's (`CjsAvatarDataMgr.LoadMovementData`): the emote node's start clip, the
 * `Duration` of the source node's transition into the emote node, and that of the emote node's transition back to the
 * source node (`nodeToken.Transitions`).
 *
 * Ours (movement on Carbon's controllers): the movement states file has no emote, and the
 * client's graphs that play one run in the closed gstate runtime (`Tr2GStateAnimation::RequestChangeToState`).
 */
@meta.define({
    name: "CjsAvatarDataMovementEmote",
    members: [
        [ meta.ATTR, "sex", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "fromState", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "returnState", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "graph", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "source", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "emote", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataMovementEmote extends ICjsGraphRoot
{

    /** The sex whose character plays it (a `CjsCharacterDataSex` name). */
    @type.string
    sex = "";

    /** The emote's name, the state value it is asked for by (`EMOTE`). */
    @type.string
    name = "";

    /** The state the emote is asked for from (`IDLE`), a state of the movement states file with a loop clip. */
    @type.string
    fromState = "";

    /** The state the character is handed back to once the clip ends (`IDLE`). */
    @type.string
    returnState = "";

    /** The gstate graph holding the emote, a `res:` path. */
    @type.path
    graph = "";

    /** The graph's node the emote is reached from, as `Parent/Name` (`Default/Idle`). */
    @type.string
    source = "";

    /** The graph's emote node, as `Parent/Name` (`Default/Emote`): a state machine whose start child is the clip. */
    @type.string
    emote = "";

}
