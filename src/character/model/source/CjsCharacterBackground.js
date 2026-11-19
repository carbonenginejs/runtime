import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/backgrounds.yaml
// Additional discovery: scenes_background.yaml
// Resource pattern: res:/graphics/character/global/paperdolllibrary/backgrounds/*

/**
 * Portrait background configuration with the original resource spelling.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterBackground",
  members: [
    [ meta.ATTR, "aspect_ratio", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "offset", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "scale", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterBackground extends CjsCharacterRecord
{

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    aspect_ratio = 0;

    /** Authored two-component offset tuple. Kept at the authored double precision. */
    @type.vec2d
    offset = new Float64Array(2); // alloc: field default, one per record

    /** Authored resource reference; resolution never replaces this string. */
    @type.path("TriTextureRes")
    path = "";

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    scale = 0;

}
