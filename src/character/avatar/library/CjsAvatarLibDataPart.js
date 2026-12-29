import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarLibDataMap } from "./CjsAvatarLibDataMap.js";
import { CjsProjectedDecal } from "../../model/catalog/CjsProjectedDecal.js";
import { CjsAvatarLibDataUtilityShape } from "./CjsAvatarLibDataUtilityShape.js";
import { CjsAvatarLibDataMeshCopy } from "./CjsAvatarLibDataMeshCopy.js";
import { Tr2SkinnedModel } from "../../trinity/trinityCore/Tr2SkinnedModel.js";

/**
 * One part a sex offers, of the part type its `category` names: the geometry it draws, the maps it offers and the
 * colour sets it takes. A sex holds these in a list keyed by `name` (`CjsAvatarLibDataSex.parts`). Inert: the
 * library builder writes it from source files, the data manager generates its derived record once
 * (`CjsAvatarLibDataMgr.generatePartData`), and nothing reads raw geometry at run time.
 *
 * Modelled on: EveSOFDataHull (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:1531-1632)
 * `m_name`, `m_category` and `m_geometryResFilePath` keep Carbon's names; the rest are the paper doll's.
 */
@meta.define({
  name: "CjsAvatarLibDataPart",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "category", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "geometryResFilePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "model", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "partPath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "variation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colorVariant", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "colorSets", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "numColorAreas", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "dependants", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "morphTarget", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "projectedDecal", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "utilityRequests", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "utilityOcclusions", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "dependantUtilityRequests", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "dependantUtilityOcclusions", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "soleLift", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "solePitch", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "occludes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "modifierDependants", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshCopies", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "meshOccludes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "version", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataPart extends IRoot
{

    /** The part's name, unique within its sex. */
    @type.string
    name = "";

    /** The part type it belongs to (`CjsAvatarLibDataPartType.name`). */
    @type.string
    category = "";

    /** The res path of the geometry it draws; empty for a part that draws none. */
    @type.string
    geometryResFilePath = "";

    /**
     * The model at `geometryResFilePath`, as authored and not initialized: its meshes, areas and effects. The factory
     * copies its meshes, which initializes them; this one stays inert. Null for a part that draws none.
     */
    @type.object.ref("Tr2SkinnedModel")
    model = null;

    /** Its source folder below the sex root, as a recipe names it (`feet/bootsaf01`). */
    @type.string
    partPath = "";

    /** The variation of its source part it was built from; empty for the base. */
    @type.string
    variation = "";

    /** The colour variant it was built with, as a recipe names it; empty for none. */
    @type.string
    colorVariant = "";

    /** The maps it offers, by role. */
    @type.list("CjsAvatarLibDataMap")
    maps = new BlueList();

    /** The colour sets it takes, by name (`CjsAvatarLibData.colorSets`); empty for a part that takes none. */
    @type.string.array()
    colorSets = [];

    /** How many colour areas its maps carry. */
    @type.uint32
    numColorAreas = 0;

    /** The parts it brings with it, by name in the same sex (an archetype's nude body carriers). */
    @type.string.array()
    dependants = [];

    /** The blend shape of its geometry it shows at full weight (an archetype's head shape); empty for none. */
    @type.string
    morphTarget = "";

    /** Its projection (its `.proj` record, `CjsProjectedDecal`), which a projected part type bakes; null for none. */
    @type.object.ref("paperDoll.ProjectedDecal")
    projectedDecal = null;

    /** The utility shapes it requests (its metadata's utility-shape `dependantModifiers`), in order. */
    @type.list("CjsAvatarLibDataUtilityShape")
    utilityRequests = new BlueList();

    /** The utility shapes it occludes (its metadata's utility-shape `occludesModifiers`). */
    @type.list("CjsAvatarLibDataUtilityShape")
    utilityOcclusions = new BlueList();

    /** The utility shapes its dependants request, by the tuck rule (every `dependantModifiers` entry of each). */
    @type.list("CjsAvatarLibDataUtilityShape")
    dependantUtilityRequests = new BlueList();

    /** The utility shapes its dependants occlude. */
    @type.list("CjsAvatarLibDataUtilityShape")
    dependantUtilityOcclusions = new BlueList();

    /** How far a sole lifts the foot, in metres; zero for a flat part. */
    @type.float32
    soleLift = 0;

    /** How far a sole pitches the foot, in degrees, as the avatar applies it; zero for a flat part. */
    @type.float32
    solePitch = 0;

    /**
     * The folders it covers, below the sex root and in lower case: its own non-utility `occludesModifiers` (or its base
     * folder's, where its part type takes them from the base), then each dependant's, once each. The plan's carrier
     * rules hide what it covers.
     */
    @type.string.array()
    occludes = [];

    /**
     * The garment body pieces it brings (its non-utility `dependantModifiers`), by folder below the sex root in lower
     * case (`dependants/sleevesupper/standard`): a piece is drawn only while a worn part lists it.
     */
    @type.string.array()
    modifierDependants = [];

    /** How much of each body carrier its meshes of the same name cover, as the builder measured it. */
    @type.list("CjsAvatarLibDataMeshCopy")
    meshCopies = new BlueList();

    /**
     * The mesh dependants it hides, by folder below the sex root in lower case: its own non-utility `occludesModifiers`,
     * then each dependant's own folder's, once each (never a version folder's). Not `occludes`: a part can hide a
     * mesh dependant it lists itself (trousers' waist tuck hides the tuck mesh they list).
     */
    @type.string.array()
    meshOccludes = [];

    /** For a mesh dependant's version part, the version its owner's state picks (0 for the folder's own model). */
    @type.uint32
    version = 0;

}
