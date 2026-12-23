import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

// Resource pattern: res:/animation_gstate/scenes/*

/**
 * One scene character record with source references, not a built character.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterSceneCharacter",
  members: [
    [ meta.ATTR, "animation_lipsync_audio", meta.READWRITE | meta.PERSIST, "animationLipsyncAudio" ],
    [ meta.ATTR, "animation_lipsync_audio_delay", meta.READWRITE | meta.PERSIST, "animationLipsyncAudioDelay" ],
    [ meta.ATTR, "animation_path", meta.READWRITE | meta.PERSIST, "animationPath" ],
    [ meta.ATTR, "curveset", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "gender", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "position_path", meta.READWRITE | meta.PERSIST, "positionPath" ],
    [ meta.ATTR, "prs_name", meta.READWRITE | meta.PERSIST, "prsName" ],
    [ meta.ATTR, "prs_path", meta.READWRITE | meta.PERSIST, "prsPath" ],
    [ meta.ATTR, "custom", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsCharacterSceneCharacter extends ICjsGraphRoot
{

    /** Authored audio event name, not a resource path. */
    @type.string
    animationLipsyncAudio = "";

    /** Authored string or integer; preserve the observed union without coercion. */
    @type.unknown
    animationLipsyncAudioDelay = 0;

    /** Authored resource reference; resolution never replaces this string. */
    @type.path(".gsf")
    animationPath = "";

    /** Authored curve-set paths in source order. */
    @type.array({ kind: "path", accepts: ["TriCurveSet"] })
    curveset = [];

    /** Authored string, retained without normalization of spelling. */
    @type.string
    gender = "";

    /** Authored resource reference; resolution never replaces this string. */
    @type.path("CjsCharacterPosition")
    positionPath = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    prsName = "";

    /** Authored resource reference; resolution never replaces this string. */
    @type.path(".prs")
    prsPath = "";

    /** Optional authored custom flag. */
    @type.boolean
    custom = false;

}
