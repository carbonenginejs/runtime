import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarLibDataPartType } from "./CjsAvatarLibDataPartType.js";
import { CjsAvatarLibDataPart } from "./CjsAvatarLibDataPart.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { Tr2Effect } from "../../../trinity/shader/Tr2Effect.js";

/**
 * One sex's library: the skeleton it is skinned to, its part types and its parts. The library holds one per sex
 * (`CjsAvatarLibData.female`, `.male`); the split is the plan's, so each sex owns its part types and items while the
 * colour sets are shared at the root.
 *
 * Modelled on: EveSOFDataRace (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:1864-1884)
 * A named record the factory resolves a build against. Carbon's races share every hull; a sex's parts are its own.
 */
@meta.define({
  name: "CjsAvatarLibDataSex",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "skeletonResFilePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "skeletonName", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "skinScale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "soleBones", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "genericHead", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headSkinMeshes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headEyeMeshes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headLashMeshes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyeWetMesh", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyeWetEffect", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultMorphs", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "partTypes", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "parts", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataSex extends IRoot
{

    /** The sex's name (`female`, `male`). */
    @type.string
    name = "";

    /** The res path of the master skeleton its parts are skinned to. */
    @type.string
    skeletonResFilePath = "";

    /** The skeleton's name its body model authors (`Tr2SkinnedModel.skeletonName`). */
    @type.string
    skeletonName = "";

    /** The skin scale its body model authors (`Tr2SkinnedModel.skinScale`). */
    @type.vec3
    skinScale = vec3.fromValues(1, 1, 1);

    /**
     * The bones a sole moves (`CjsAvatar._ApplySole`), each its name and [x, y, z, role]: role 0, the bone the lift
     * offsets, along the axis in its parent's space; role 1, a bone the pitch turns about the axis in its own space;
     * role -1, a bone the pitch turns back by as much, so the toes stay flat.
     */
    @type.list("CjsDataVector4")
    soleBones = new BlueList();

    /**
     * The generic head's folder below the sex root, in lower case (`head/head_generic`): the archetype draws its head
     * meshes, which a worn part covering this folder hides.
     */
    @type.string
    genericHead = "";

    /** The generic head's face-skin meshes, by name, which carry the composed head maps and the sculpt-zone UVs. */
    @type.string.array()
    headSkinMeshes = [];

    /** The generic head's meshes that take the composed iris material, by name. */
    @type.string.array()
    headEyeMeshes = [];

    /** The generic head's meshes that take the composed lash material, by name. */
    @type.string.array()
    headLashMeshes = [];

    /** The generic head's eye-wet mesh, by name (`EyeWet_GeoShape`): its area draws `eyeWetEffect`. */
    @type.string
    eyeWetMesh = "";

    /**
     * The effect the eye-wet mesh's area draws, as authored and not initialized: the area's own effect file draws no
     * wet eye, so the library builder takes this one from a character-select model's matching area. The factory copies
     * it; this one stays inert. Null where none was taken: the area keeps its own.
     */
    @type.object.ref("Tr2Effect")
    eyeWetEffect = null;

    /** The morph weights (`value`) every character of the sex starts from, by morph target (`name`), under any fitting. */
    @type.list("CjsDataFloat")
    defaultMorphs = new BlueList();

    /** Its part types, keyed by name. */
    @type.list("CjsAvatarLibDataPartType")
    partTypes = new BlueList();

    /** Its parts, keyed by name. */
    @type.list("CjsAvatarLibDataPart")
    parts = new BlueList();

}
