import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsCharacterStaticState } from "./CjsCharacterStaticState.js";
import { CjsCharacterKeymap } from "./CjsCharacterKeymap.js";

// Resource pattern: res:/animation/*

/**
 * One movement-state record containing static states and input mappings.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterMovementState",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "startsEnabled", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "baseSpeed", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "runningMod", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "staticStates", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "keymaplist", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterMovementState extends ICjsGraphRoot
{

    /** Authored string, retained without normalization of spelling. */
    @type.string
    name = "";

    /** Authored boolean value. */
    @type.boolean
    startsEnabled = false;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    baseSpeed = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    runningMod = 0;

    /** Ordered authored static states. */
    @type.list("CjsCharacterStaticState")
    staticStates = new BlueList();

    /** Ordered authored input mappings. */
    @type.list("CjsCharacterKeymap")
    keymaplist = new BlueList();

}
