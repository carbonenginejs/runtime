import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Resource pattern: res:/animation_gstate/scenes/*

/**
 * Authored curve-set metadata, retaining snake_case and the stored type field.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterCurveSetMetadata",
  members: [
    [ meta.ATTR, "cue_level", meta.READWRITE | meta.PERSIST, "cueLevel" ],
    [ meta.ATTR, "curveset", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "description", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "object_name", meta.READWRITE | meta.PERSIST, "objectName" ],
    [ meta.ATTR, "offset", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "original_name", meta.READWRITE | meta.PERSIST, "originalName" ],
    [ meta.ATTR, "parameter_name", meta.READWRITE | meta.PERSIST, "parameterName" ],
    [ meta.ATTR, "parameter_path", meta.READWRITE | meta.PERSIST, "parameterPath" ],
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "type", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterCurveSetMetadata extends CjsCharacterRecord
{

    /** Authored integer value. */
    @type.int32
    cueLevel = 0;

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
    objectName = "";

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    offset = 0;

    /** Authored string, retained without normalization of spelling. */
    @type.string
    originalName = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    parameterName = "";

    /** Authored member path, not a fetched resource. */
    @type.string
    parameterPath = "";

    /** Authored resource reference; resolution never replaces this string. */
    @type.path
    path = "";

    /** Authored integer value. */
    @type.int32
    type = 0;

}
