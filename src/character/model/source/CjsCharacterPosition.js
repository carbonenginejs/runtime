import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/positions.yaml
// Additional discovery: scenes_position.yaml
// Resource pattern: res:/graphics/character/global/paperdolllibrary/positions/*

/**
 * Placement with authored translation and four-component rotation.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterPosition",
  members: [
    [ meta.ATTR, "rotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "translation", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterPosition extends CjsCharacterRecord
{

    /** The placement's rotation quaternion, at the authored double precision. */
    @type.vec4d
    rotation = new Float64Array(4); // alloc: field default, one per record

    /** The placement's translation, at the authored double precision. */
    @type.vec3d
    translation = new Float64Array(3); // alloc: field default, one per record

}
