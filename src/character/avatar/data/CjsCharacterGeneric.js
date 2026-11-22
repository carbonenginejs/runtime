import { meta, type } from "#schema";
import { vec2 } from "#math/vec2";
import "./CjsCharacterDataCategory.js";
import "./CjsCharacterDataShader.js";
import "./CjsCharacterDataSex.js";
import "./CjsCharacterDataTextureRole.js";
import "./CjsCharacterDataString.js";
import "../../model/source/CjsCharacterDataNamedValue.js";
import "./CjsCharacterDataParameter.js";
import "./CjsCharacterDataMorphCorrection.js";
import "./CjsCharacterDataMeshDependant.js";
import "./CjsCharacterDataPartGroup.js";
import "./CjsCharacterDataBodyCarrier.js";
import "./CjsCharacterDataSourceType.js";
import "./CjsCharacterDataSourceRow.js";
import "./CjsCharacterDataListForm.js";
import "./CjsCharacterDataListFormPositional.js";
import "./CjsCharacterDataListFormRecords.js";

// Discovery: organization docs, research/character-data-map/discovery/animationdata.yaml
// Discovery: organization docs, research/character-data-map/discovery/{animation_animinfo,animation_movementstates,animationoffsets,basefemalebindpose,basemalebindpose,basename,blendshapes,face,facetweaksettings,modifiernames,scultpinglimits,trif}.yaml
// Resource patterns: res:/graphics/character/*; res:/animation/*.yaml

/**
 * Shared character configuration holdings. Each list retains separate source documents; no source maps are merged.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterGeneric",
  members: [
    [ meta.ATTR, "accessoryBodySize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "accessoryHeadSize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "accessoryHairSize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "accessoryAccSize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "hairTargetSize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "hairScalpTargetSize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "beardLengthTargetSize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "garmentRegion", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "garmentDiffuseMap", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "garmentSurfaceMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "garmentSupportMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "animationInfo", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "movementStates", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "animationData", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "animationOffsets", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bindPoses", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "postBaseNames", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "blendShapes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "faceMappings", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "faceTweakSettings", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "modifierNames", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sculptingLimits", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "fieldSets", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "categories", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "areaShaders", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sexes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lightSets", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "foundationMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "foundationRequiredMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "foundationHeadModel", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "browSupportPrefix", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sculptingLimitsPattern", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sculptingLimitsDefault", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bloodlineRule", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bloodlineMorphTargetRule", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureRoles", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureRegions", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureAtlas", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureAtlasTolerance", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureGarmentMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "morphCorrections", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshDependants", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "exclusiveParts", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyCarriers", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyCarrierGarmentDependants", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipResource", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipInfluence", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipAbove", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipParameter", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshCopyShare", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshCopyPositionScale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshReplaceShare", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "shellsDraw", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "backingCutoutParameter", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "backingCutoutAlpha", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceRoots", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceExcludes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceTypes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceRows", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceBlackPatterns", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceTagNames", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceStaticNames", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sourceListForms", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterGeneric
{

    /** Accessory body target dimensions in pixels; [0, 0] uses the shipped size. */
    @type.vec2
    accessoryBodySize = vec2.create();

    /** Accessory head target dimensions in pixels; [0, 0] uses the shipped size. */
    @type.vec2
    accessoryHeadSize = vec2.create();

    /** Accessory hair target dimensions in pixels; [0, 0] uses the shipped size. */
    @type.vec2
    accessoryHairSize = vec2.create();

    /** Accessory atlas-region target dimensions in pixels; [0, 0] uses the shipped size. */
    @type.vec2
    accessoryAccSize = vec2.create();

    /** Hair material target dimensions in pixels; [0, 0] uses the shipped size. */
    @type.vec2
    hairTargetSize = vec2.create();

    /** Scalp-only diffuse target dimensions in pixels; [0, 0] uses the shipped size. */
    @type.vec2
    hairScalpTargetSize = vec2.create();

    /** Beard fur-shell length target dimensions in pixels; [0, 0] uses the shipped size. */
    @type.vec2
    beardLengthTargetSize = vec2.create();

    /** The composed target label used by ordinary garment areas. */
    @type.string
    garmentRegion = "";

    /** The ordinary garment's composed diffuse parameter. */
    @type.string
    garmentDiffuseMap = "";

    /** Parameters required together for the ordinary garment's surface binding. */
    @type.string.array()
    garmentSurfaceMaps = [];

    /** Authored support maps forwarded to ordinary garments. */
    @type.string.array()
    garmentSupportMaps = [];

    /** Distinct animationInfo source documents, indexed by the library. */
    @type.list("CjsCharacterAnimationInfo")
    animationInfo = [];

    /** Distinct movementStates source documents, indexed by the library. */
    @type.list("CjsCharacterMovementStates")
    movementStates = [];

    /** Distinct animationData source documents, indexed by the library. */
    @type.list("CjsCharacterAnimationData")
    animationData = [];

    /** Distinct animationOffsets source documents, indexed by the library. */
    @type.list("CjsCharacterAnimationOffsets")
    animationOffsets = [];

    /** Distinct bindPoses source documents, indexed by the library. */
    @type.list("CjsCharacterBindPose")
    bindPoses = [];

    /** Distinct postBaseNames source documents, indexed by the library. */
    @type.list("CjsCharacterPostBaseNames")
    postBaseNames = [];

    /** Distinct blendShapes source documents, indexed by the library. */
    @type.list("CjsCharacterBlendShapes")
    blendShapes = [];

    /** Distinct faceMappings source documents, indexed by the library. */
    @type.list("CjsCharacterFaceMapping")
    faceMappings = [];

    /** Distinct faceTweakSettings source documents, indexed by the library. */
    @type.list("CjsCharacterFaceTweakSettings")
    faceTweakSettings = [];

    /** Distinct modifierNames source documents, indexed by the library. */
    @type.list("CjsCharacterModifierNames")
    modifierNames = [];

    /** Distinct sculptingLimits source documents, indexed by the library. */
    @type.list("CjsCharacterSculptingLimits")
    sculptingLimits = [];

    /** Distinct fieldSets source documents, indexed by the library. */
    @type.list("CjsCharacterFieldSet")
    fieldSets = [];

    /**
     * Paper doll category rules, one per category path `name`, each overriding the shipped default of that name
     * (`avatar/data/defaults/generic.js`). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataCategory")
    categories = [];

    /**
     * Area shaders' generic data, each overriding the shipped default for the same shader
     * (`avatar/data/defaults/generic.js`). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataShader")
    areaShaders = [];

    /**
     * Each character sex's resource facts, one per sex `name`, each replacing the shipped default of that sex
     * (`avatar/data/defaults/generic.js`). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataSex")
    sexes = [];

    /** Named light-rig folders; an installed entry replaces the shipped set of the same name. */
    @type.list("CjsCharacterDataNamedValue")
    lightSets = [];

    /** Foundation texture roles and filename endings; empty uses the shipped list as a whole. */
    @type.list("CjsCharacterDataNamedValue")
    foundationMaps = [];

    /** Texture roles required to offer a foundation; empty uses the shipped list. */
    @type.list("CjsCharacterDataString")
    foundationRequiredMaps = [];

    /** Model filename inside the configured generic-head folder; empty uses the shipped filename. */
    @type.string
    foundationHeadModel = "";

    /** Qualified foundation dependency prefix identifying its required brow carrier. */
    @type.string
    browSupportPrefix = "";

    /** Sculpt-limit path template with `{head}` and `{sex}` tokens; empty uses the shipped template. */
    @type.string
    sculptingLimitsPattern = "";

    /** Sculpt-limit record used when the resolved head has no limits; empty uses the shipped default. */
    @type.string
    sculptingLimitsDefault = "";

    /**
     * The name rule that gives an archetype's bloodline from the head that depends on it, replacing the shipped
     * default (`avatar/data/defaults/generic.js`, which says what each rule does). Empty: the default is in force.
     */
    @type.string
    bloodlineRule = "";

    /**
     * The name rule that gives the morph target an archetype drives, replacing the shipped default
     * (`avatar/data/defaults/generic.js`). Empty: the default is in force.
     */
    @type.string
    bloodlineMorphTargetRule = "";

    /**
     * The paper doll texture tables (`CjsCharacterTextureRoles`): the five members below are one set. An installed
     * library that holds texture roles (`textureRoles` not empty) replaces the shipped set whole
     * (`avatar/data/defaults/generic.js`, which says what each value means). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataTextureRole")
    textureRoles = [];

    /** The regions a texture file name can carry (`head`, `body`, `hair`, `acc`); one set with `textureRoles`. */
    @type.list("CjsCharacterDataString")
    textureRegions = [];

    /** The character atlas's regions, as an area's `TransformUV0` places them: each region `name` and its [u0, v0, u1, v1]. */
    @type.list("CjsCharacterDataParameter")
    textureAtlas = [];

    /** How far an authored rect may lie outside an atlas region and still be placed in it. */
    @type.float64
    textureAtlasTolerance = 0;

    /** The garment map names: each map they give (`name`: `detail`, `normal`) with one name per entry, searched in order. */
    @type.list("CjsCharacterDataNamedValue")
    textureGarmentMaps = [];

    /**
     * Morph corrections, one per `name`, each replacing the shipped default of that name (`avatar/data/defaults/generic.js`).
     * Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataMorphCorrection")
    morphCorrections = [];

    /**
     * The dependant meshes the paper doll draws, one per `path`, each replacing the shipped default of that path
     * (`avatar/data/defaults/generic.js`). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataMeshDependant")
    meshDependants = [];

    /**
     * The paper doll parts that cannot be worn together, one group each. An installed library that holds groups replaces
     * the shipped set whole (`avatar/data/defaults/generic.js`). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataPartGroup")
    exclusiveParts = [];

    /**
     * The body carrier rules (`CjsAvatarDataMgr.GetBodyCarrierData`): the members from here to
     * `backingCutoutAlpha` are one set. An installed library that holds body carriers (`bodyCarriers` not empty)
     * replaces the shipped set whole (`avatar/data/defaults/generic.js`). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataBodyCarrier")
    bodyCarriers = [];

    /** The dependant categories whose models are body pieces a garment can ask for (sleeves, collar, hood). */
    @type.list("CjsCharacterDataString")
    bodyCarrierGarmentDependants = [];

    /** The resource a nude carrier area the composed cut mask clips holds (`CutMaskMap`). */
    @type.string
    cutMaskClipResource = "";

    /** The parameter whose value says how much the cut mask owns an area's alpha (`CutMaskInfluence`). */
    @type.string
    cutMaskClipInfluence = "";

    /** The influence above which an area is clipped. */
    @type.float32
    cutMaskClipAbove = 0;

    /** The parameter a clipped area has set to 1 (`DecalClip`). */
    @type.string
    cutMaskClipParameter = "";

    /** The share of a garment mesh's bind-pose vertices on a carrier mesh at or above which it is the carrier's copy. */
    @type.float64
    meshCopyShare = 0;

    /** The scale bind-pose positions are compared at (10000: to 0.1 mm). */
    @type.float32
    meshCopyPositionScale = 0;

    /** The share of a body piece's mesh on a nude carrier's at or above which the piece replaces the carrier whole. */
    @type.float64
    meshReplaceShare = 0;

    /** Whether a nude carrier's cut-mask shells draw. */
    @type.boolean
    shellsDraw = false;

    /** The cutout colour parameter of a carrier's opaque and decal areas (`MaterialCutoutColor`). */
    @type.string
    backingCutoutParameter = "";

    /** The cutout weight those areas are set to, when theirs is above it. */
    @type.float32
    backingCutoutAlpha = 0;

    /** The `res:` roots the library indexes (`res:/graphics/character/`). */
    @type.string.array()
    sourceRoots = [];

    /** The `res:` patterns below the roots it never indexes (Python files, pickles, texture mip files). */
    @type.string.array()
    sourceExcludes = [];

    /** The library's source types: each its record class, file shape and layout. */
    @type.object.embed.array("CjsCharacterDataSourceType")
    sourceTypes = [];

    /** The path rules: which files are of which source type. */
    @type.object.embed.array("CjsCharacterDataSourceRow")
    sourceRows = [];

    /** The `res:` patterns (without extension) of the `.black`/`.red` resources it indexes by path. */
    @type.string.array()
    sourceBlackPatterns = [];

    /** Python class tags the content writes for a class registered under another name: name the tag's, value the registered. */
    @type.list("CjsCharacterDataNamedValue")
    sourceTagNames = [];

    /** The `res:/staticdata/<name>.fsdbinary` files it indexes by path. */
    @type.string.array()
    sourceStaticNames = [];

    /** How the reader lays a record class's file keys onto its fields: one record per class and key, by form. */
    @type.object.embed.array("CjsCharacterDataListForm")
    sourceListForms = [];

}
