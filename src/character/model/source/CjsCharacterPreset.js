import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/characters.yaml
// Resource pattern: res:/graphics/character/global/paperdolllibrary/characters/*

/**
 * A character preset, distinct from the records held by scene.characters.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterPreset",
  members: [
    [ meta.ATTR, "animation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "gender", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "translation", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterPreset extends CjsCharacterRecord
{

    /** Authored animation string; observed presets contain the literal placeholder PATH. */
    @type.string
    animation = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    gender = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    name = "";

    /** Authored resource reference; resolution never replaces this string. */
    @type.path(".prs")
    path = "";

    /** The preset's rotation quaternion, at the authored double precision. */
    @type.vec4d
    rotation = new Float64Array(4); // alloc: field default, one per record

    /** The preset's translation, at the authored double precision. */
    @type.vec3d
    translation = new Float64Array(3); // alloc: field default, one per record

}
