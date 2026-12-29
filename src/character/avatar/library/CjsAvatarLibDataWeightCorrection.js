import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One skin weight correction: listed vertices of one mesh of a model take their mirror partners' skin influences,
 * each bone mirrored Left to Right, applied in memory at the bake, the shipped files never changed. The generic holds
 * these keyed by `name` (`CjsAvatarLibDataGeneric.weightCorrections`).
 *
 * Ours (no Carbon counterpart): Carbon skins with shipped weights as they are.
 */
@meta.define({
  name: "CjsAvatarLibDataWeightCorrection",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "model", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mesh", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "vertices", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mirrorTolerance", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cell", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataWeightCorrection extends IRoot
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
