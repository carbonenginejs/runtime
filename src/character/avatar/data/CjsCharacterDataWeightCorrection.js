import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One skin weight correction: listed vertices of one mesh of a model take their mirror partners' skin influences,
 * each bone mirrored Left to Right, applied in memory at the bake and the shipped files never changed
 * (`CjsAvatarBuildMorph.skinWeightsFor`). The generic holds these in a list keyed by `name`
 * (`CjsCharacterGeneric.weightCorrections`); the shipped defaults are `avatar/data/defaults/generic.js`.
 *
 * Ours (no Carbon counterpart): Carbon skins with shipped weights as they are.
 */
@meta.define({
  name: "CjsCharacterDataWeightCorrection",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "model", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mesh", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "vertices", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mirrorTolerance", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cell", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataWeightCorrection extends ICjsGraphRoot
{

    /** The correction's id (`female-body-weight-hip`). */
    @type.string
    name = "";

    /** The model's resource path, compared without case. */
    @type.string
    model = "";

    /** The mesh's name in the model (`BasenudeShape`). */
    @type.string
    mesh = "";

    /** The vertices, by index in the mesh, that take their mirror partners' influences. */
    @type.uint32.array()
    vertices = [];

    /** How far, in metres, a mirror partner may sit from the mirrored position. */
    @type.float32
    mirrorTolerance = 0;

    /** The mirror search grid's cell, in metres. */
    @type.float32
    cell = 0;

}
