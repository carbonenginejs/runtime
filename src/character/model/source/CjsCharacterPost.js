import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/posts.yaml
// Additional discovery: scenes_post.yaml
// Resource pattern: res:/graphics/character/global/paperdolllibrary/posts/*

/**
 * A post's LUT settings. Files write it in two layouts; the scalar one (`lut: ''`, `lut_influence: 0`) is always the
 * empty post, and the reader reads it into these fields (`CjsCharacterObjectBuilder`, `ReadScalarPost`). Its
 * `_pdpType` keeps the layout it was read from.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterPost",
  members: [
    [ meta.ATTR, "lut", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lut_influence", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lut_path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "transmission_noise", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterPost extends CjsCharacterRecord
{

    /** Authored boolean value. */
    @type.boolean
    lut = false;

    /** Authored 4-component numeric tuple. Kept at the authored double precision. */
    @type.vec4d
    lut_influence = new Float64Array(4); // alloc: field default, one per record

    /** Authored resource reference; resolution never replaces this string. */
    @type.path("TriTextureRes")
    lut_path = "";

    /** Optional authored boolean in scene posts. The reader/writer preserves its absence. */
    @type.boolean
    transmission_noise = false;

}
