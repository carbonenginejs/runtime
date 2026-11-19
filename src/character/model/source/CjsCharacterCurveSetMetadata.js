import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/curvesets_metadata.yaml
// Resource pattern: res:/animation_gstate/scenes/*

/**
 * Authored curve-set metadata, retaining snake_case and the stored type field.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterCurveSetMetadata",
  members: [
    [ meta.ATTR, "cue_level", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "curveset", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "description", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "object_name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "offset", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "original_name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameter_name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameter_path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "type", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterCurveSetMetadata extends CjsCharacterRecord
{

    /** Authored integer value. */
    @type.int32
    cue_level = 0;

    /** Authored curve-set name, retained as written. */
    @type.string
    curveset = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    description = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    name = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    object_name = "";

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    offset = 0;

    /** Authored string, retained without normalization of spelling. */
    @type.string
    original_name = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    parameter_name = "";

    /** Authored member path, not a fetched resource. */
    @type.string
    parameter_path = "";

    /** Authored resource reference; resolution never replaces this string. */
    @type.path
    path = "";

    /** Authored integer value. */
    @type.int32
    type = 0;

}
