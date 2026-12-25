import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsCharacterDataMorphCorrectionMesh } from "./CjsCharacterDataMorphCorrectionMesh.js";

/**
 * One morph correction: a rule the avatar applies on top of a model's shipped morph data in memory, the shipped
 * files never changed (`CjsAvatarBuildMorph`). The generic holds these in a list keyed by `name`
 * (`CjsCharacterGeneric.morphCorrections`); the shipped defaults are `avatar/data/defaults/generic.js`.
 *
 * Ours (no Carbon counterpart): Carbon applies shipped morph data as it is.
 */
@meta.define({
  name: "CjsCharacterDataMorphCorrection",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "model", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "morph", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mirrorTolerance", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "seamPrecision", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cell", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "carrySmoothing", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataMorphCorrection extends ICjsGraphRoot
{

    /** The correction's id (`male-head-weight-face`). */
    @type.string
    name = "";

    /** The model's resource path, compared without case. */
    @type.string
    model = "";

    /** The morph target, a name pattern (`^fatShape`). */
    @type.string
    morph = "";

    /** The meshes it covers, each by `name`. */
    @type.list("CjsCharacterDataMorphCorrectionMesh")
    meshes = new BlueList();

    /** How far, in metres, a mirror partner may sit from the mirrored position. */
    @type.float32
    mirrorTolerance = 0;

    /** The position key that joins a vertex's UV-seam copies. */
    @type.float32
    seamPrecision = 0;

    /** The mirror search grid's cell, in metres. */
    @type.float32
    cell = 0;

    /** How much skin, in metres, a carried mesh averages its change over. */
    @type.float32
    carrySmoothing = 0;

}
