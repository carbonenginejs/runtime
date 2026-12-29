import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarLibDataMirrorRegion } from "./CjsAvatarLibDataMirrorRegion.js";

/**
 * One mesh a morph correction covers: either mirrored in its regions, or carried, taking the smoothed change of the
 * mirrored mesh it rides.
 *
 * Ours (no Carbon counterpart): Carbon applies shipped morph data as it is.
 */
@meta.define({
  name: "CjsAvatarLibDataMorphCorrectionMesh",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "carry", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mirror", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataMorphCorrectionMesh extends IRoot
{

    /** The mesh's name in the model (`meshShape`). */
    @type.string
    name = "";

    /** The mirrored mesh of the same correction this one rides; empty: this mesh is mirrored in `mirror`. */
    @type.string
    carry = "";

    /** The regions in which the mesh is mirrored; empty for a carried mesh. */
    @type.list("CjsAvatarLibDataMirrorRegion")
    mirror = new BlueList();

}
