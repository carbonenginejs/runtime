import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/scenes_scene.yaml
// Resource pattern: res:/animation_gstate/scenes/*

/**
 * One scene character record with source references, not a built character.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterSceneCharacter",
  members: [
    [ meta.ATTR, "animation_lipsync_audio", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "animation_lipsync_audio_delay", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "animation_path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "curveset", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "gender", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "position_path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "prs_name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "prs_path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "custom", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterSceneCharacter
{

    /** Authored audio event name, not a resource path. */
    @type.string
    animation_lipsync_audio = "";

    /** Authored string or integer; preserve the observed union without coercion. */
    @type.unknown
    animation_lipsync_audio_delay = 0;

    /** Authored resource reference; resolution never replaces this string. */
    @type.path(".gsf")
    animation_path = "";

    /** Authored curve-set paths in source order. */
    @type.list({ kind: "path", accepts: ["TriCurveSet"] })
    curveset = [];

    /** Authored string, retained without normalization of spelling. */
    @type.string
    gender = "";

    /** Authored resource reference; resolution never replaces this string. */
    @type.path("CjsCharacterPosition")
    position_path = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    prs_name = "";

    /** Authored resource reference; resolution never replaces this string. */
    @type.path(".prs")
    prs_path = "";

    /** Optional authored custom flag. */
    @type.boolean
    custom = false;

}
