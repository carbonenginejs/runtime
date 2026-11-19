import { meta, type } from "#schema";
import "./CjsCharacterDataParameterDouble.js";

// Discovery: organization docs, research/character-data-map/discovery/animation_animinfo.yaml
// Resource pattern: res:/animation/*

/**
 * One named animation-info record with its authored field casing.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterAnimationInfoEntry",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "Category", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "ControlParameters", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "Request", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "duration", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "startDistance", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "synchronized", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "id", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterAnimationInfoEntry
{

    /** The animation name, its key in the file. */
    @type.string
    name = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    Category = "";

    /** Its control parameters, each named by its key in the file. */
    @type.list("CjsCharacterDataParameterDouble")
    ControlParameters = [];

    /** Authored string, retained without normalization of spelling. */
    @type.string
    Request = "";

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    duration = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    startDistance = 0;

    /** Authored boolean value. */
    @type.boolean
    synchronized = false;

    /** Authored integer value. */
    @type.int32
    id = 0;

}
