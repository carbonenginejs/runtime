import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsCharacterTransition } from "./CjsCharacterTransition.js";

// Resource pattern: res:/animation/*

/**
 * One named static state in a movement-state record.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterStaticState",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "speed", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "heading", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rotSpeed", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "transitions", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "minSpeed", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "camOffset", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterStaticState extends ICjsGraphRoot
{

    /** Authored string, retained without normalization of spelling. */
    @type.string
    name = "";

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    speed = 0;

    /** Authored 3-component numeric tuple. Kept at the authored double precision. */
    @type.vec3d
    heading = new Float64Array(3); // alloc: field default, one per record

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    rotSpeed = 0;

    /** Ordered authored transitions. */
    @type.list("CjsCharacterTransition")
    transitions = new BlueList();

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    minSpeed = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    camOffset = 0;

}
