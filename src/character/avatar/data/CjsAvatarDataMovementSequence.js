import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { vec2 } from "#math/vec2";
import { CjsAvatarDataMovementStep } from "./CjsAvatarDataMovementStep.js";

/**
 * A named movement sequence of a sex's character, as data: the movement states it requests, each at its time
 * (`CjsAvatarDataMovementStep`), played on a `Tr2TimelineController` (`CjsAvatarBuildMovement`), and where the
 * character stands when it starts: where it stands, or at its home (`startsAtHome`, where it stood at its first movement
 * request) moved by `offset` along its own axes and turned by `offsetYaw`. A sequence that walks in starts off-stage
 * that way and ends at the home. The generic holds the rows
 * (`CjsAvatarDataGeneric.movementSequences`; `CjsAvatarController.PlayMovementSequence`).
 *
 * Ours (movement on Carbon's controllers): a demo's exit and entrance; Carbon's timeline is
 * driven by its client, whose sequences are not in the checkout.
 */
@meta.define({
    name: "CjsAvatarDataMovementSequence",
    members: [
        [ meta.ATTR, "sex", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "startsAtHome", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "offset", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "offsetYaw", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "steps", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataMovementSequence extends ICjsGraphRoot
{

    /** The sex whose character plays it (a `CjsCharacterDataSex` name). */
    @type.string
    sex = "";

    /** The sequence's name (`exit`, `enter`), its timeline's name. */
    @type.string
    name = "";

    /** Whether the sequence starts at the character's home, moved by the offset; else where the character stands. */
    @type.boolean
    startsAtHome = false;

    /** Metres from the home along the character's own x and z where a sequence that starts at home starts; none by default. */
    @type.vec2
    offset = vec2.create();

    /** Degrees from the home's heading a sequence that starts at home starts at; none by default. */
    @type.float32
    offsetYaw = 0;

    /**
     * The steps, in the order they come.
     * @type {import("./CjsAvatarDataMovementStep.js").CjsAvatarDataMovementStep[]}
     */
    @type.list("CjsAvatarDataMovementStep")
    steps = new BlueList();

}
