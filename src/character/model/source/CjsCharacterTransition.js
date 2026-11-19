import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/animation_movementstates.yaml
// Resource pattern: res:/animation/*

/**
 * One transition in a movement static state.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterTransition",
  members: [
    [ meta.ATTR, "blendTime", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maxInterruptPercent", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "fromState", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "targetRotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "tolerance", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "executeRotation", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterTransition
{

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    blendTime = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    maxInterruptPercent = 0;

    /** Authored state name; resolved separately. */
    @type.string
    fromState = "";

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    targetRotation = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    tolerance = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    executeRotation = 0;

}
