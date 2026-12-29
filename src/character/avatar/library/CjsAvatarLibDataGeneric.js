import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { vec4 } from "#math/vec4";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsAvatarLibDataTarget } from "./CjsAvatarLibDataTarget.js";
import { CjsAvatarLibDataOperation } from "./CjsAvatarLibDataOperation.js";
import { CjsAvatarLibDataBinding } from "./CjsAvatarLibDataBinding.js";
import { CjsAvatarLibDataAreaShader } from "./CjsAvatarLibDataAreaShader.js";
import { CjsAvatarLibDataSceneEffect } from "./CjsAvatarLibDataSceneEffect.js";
import { CjsAvatarLibDataTextureRole } from "./CjsAvatarLibDataTextureRole.js";
import { CjsAvatarLibDataMorphCorrection } from "./CjsAvatarLibDataMorphCorrection.js";
import { CjsAvatarLibDataWeightCorrection } from "./CjsAvatarLibDataWeightCorrection.js";
import { CjsAvatarLibDataEffectSetup } from "./CjsAvatarLibDataEffectSetup.js";
import { CjsAvatarLibDataMeshDependant } from "./CjsAvatarLibDataMeshDependant.js";

/**
 * The library's generic: the rows both sexes share for composition and for each area's effect. Compose and the doll
 * read the composition rows as plain data (`CjsAvatarCompositor`, `CjsAvatarSources`, `CjsAvatarStepComposeInputs`,
 * `CjsAvatarDoll`, `CjsAvatarDollPublisher`): the targets and their outputs, the bake order, the operations, the
 * output bindings, the neutral and material layers, the texture encodings and the debug rows. The factory's area
 * effect setup reads the area shader rows, the atlas, the V5 entries, the effect swaps and the space reflections; the
 * bake and the areas read the foundation's and the support maps' rows. Inert; our own default document supplies it
 * (`library/defaults/defaultLibrary.json`).
 *
 * Modelled on: EveSOFDataGeneric (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2337-2393)
 * The shared configuration every build reads, its area shaders among it.
 */
@meta.define({
  name: "CjsAvatarLibDataGeneric",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "targetOrder", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "bakeOrder", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "operations", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "outputBindings", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "coverageChannel", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "coverageClears", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "coverageClearOperation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colorizedOperation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colorizedPlainOperation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternOperation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "neutralLayers", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "neutralOperation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "materialMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "materialOperation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureEncodings", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "medianAlphaStride", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "debugTextures", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "debugColors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "debugColorScales", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "debugColorMap", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "areaShaders", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "textureAtlasParameter", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureAtlas", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "textureAtlasTolerance", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "v5Effects", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "textureRoles", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "textureRegions", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureGarmentRoles", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "textureGarmentMaps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "archetypeMorphPattern", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "morphNameSuffix", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "morphCorrections", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "weightCorrections", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "foundationMaps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "foundationBindings", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "foundationSupportMaps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "garmentSupportMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headSupportMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyMaps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "eyeMaps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "eyeRegion", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyelashMaps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "lashMaps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "eyelashOutput", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyelashColors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyelashNumColorAreas", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyEffects", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "garmentEffects", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "meshDependantEffects", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "swapEffectSetups", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "spaceReflections", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "meshCopyShare", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshReplaceShare", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyCarrierGarmentDependants", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipResource", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipInfluence", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipAbove", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipParameter", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cutMaskClipValue", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "shellsDraw", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "backingCutoutParameter", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "backingCutoutAlpha", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "browCarrier", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "browMaps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "meshDependants", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "eyeWetBatch", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataGeneric extends IRoot
{

    /** The composed targets, in binding order, each with its outputs. */
    @type.list("CjsAvatarLibDataTarget")
    targetOrder = new BlueList();

    /** Part type names in the order their layers bake, first drawn first. */
    @type.string.array()
    bakeOrder = [];

    /** The compositing operations, keyed by name. */
    @type.list("CjsAvatarLibDataOperation")
    operations = new BlueList();

    /** Which composed output each group of built areas samples, through which texture parameter. */
    @type.list("CjsAvatarLibDataBinding")
    outputBindings = new BlueList();

    /** The effect channel a part's colourised map is drawn into, which its coverage covers (`DiffuseMap`). */
    @type.string
    coverageChannel = "";

    /**
     * The texture (`value`) a part type that clears under its coverage draws first into each channel (`name`) its
     * coverage covers.
     */
    @type.list("CjsDataString")
    coverageClears = new BlueList();

    /** The operation a coverage clear draws with. */
    @type.string
    coverageClearOperation = "";

    /** The operation a colourised map draws with. */
    @type.string
    colorizedOperation = "";

    /** The operation a colourised map draws with where its part has no zone map or no colours. */
    @type.string
    colorizedPlainOperation = "";

    /** The operation a colourised map draws with when its palette has a pattern. */
    @type.string
    patternOperation = "";

    /**
     * The texture (`value`) an output that draws its neutral layer (`CjsAvatarLibDataOutput.neutral`) takes for its
     * channel (`name`) when no layer draws into it.
     */
    @type.list("CjsDataString")
    neutralLayers = new BlueList();

    /** The operation a neutral layer draws with. */
    @type.string
    neutralOperation = "";

    /**
     * The texture parameters a built area samples as full colour: a single- or two-channel texture there (a format of
     * `textureEncodings`) is drawn into a full-colour copy, which the parameter binds instead.
     */
    @type.string.array()
    materialMaps = [];

    /** The operation a full-colour copy's base draws with (`CjsAvatarCompositor.expand`). */
    @type.string
    materialOperation = "";

    /**
     * The encoding flag suffixes (`name`, `_L8`) and the pixel formats (`value`, a `PixelFormat` name) that set them,
     * for an operation's `encodings` (`CjsAvatarStepComposeInputs`).
     */
    @type.list("CjsDataString")
    textureEncodings = new BlueList();

    /** The grid step, in texels, over which an output's base takes the median alpha of a layer's texture. */
    @type.uint32
    medianAlphaStride = 0;

    /** The other texture parameters (`name`) the flat debug mode binds on every drawn area's effect, with paths. */
    @type.list("CjsDataString")
    debugTextures = new BlueList();

    /** The flat debug colours, handed out in turn to each slot the debug draw colours. */
    @type.array("vec4")
    debugColors = [];

    /** The flat debug colour's scale (`value`) for an area drawn with an effect (`name`); 1 for any other. */
    @type.list("CjsDataFloat")
    debugColorScales = new BlueList();

    /** The texture parameter of a drawn area's effect that the flat debug mode binds to its slot's colour. */
    @type.string
    debugColorMap = "";

    /** Each area shader's defaults and rules, keyed by `shader`. */
    @type.list("CjsAvatarLibDataAreaShader")
    areaShaders = new BlueList();

    /** The Vector4 parameter holding an area's texture placement in the atlas (`TransformUV0`). */
    @type.string
    textureAtlasParameter = "";

    /** The atlas regions (`name`) and their rectangles (`value`, x0, y0, x1, y1) a placement is put in. */
    @type.list("CjsDataVector4")
    textureAtlas = new BlueList();

    /** How far an authored rect may lie outside an atlas region and still be placed in it. */
    @type.float64
    textureAtlasTolerance = 0;

    /** The V5 entries an area draws in place of a shipped effect, keyed by the shipped effect's path. */
    @type.list("CjsAvatarLibDataSceneEffect")
    v5Effects = new BlueList();

    /** The texture roles a part's maps are decoded against, keyed by suffix or `<family>_<suffix>`. */
    @type.list("CjsAvatarLibDataTextureRole")
    textureRoles = new BlueList();

    /** The regions a map's file name can carry (`head`, `body`, `hair`, `acc`). */
    @type.string.array()
    textureRegions = [];

    /**
     * Each garment map kind (`name`: `detail`, `zone`, `normal`, ...) and a role suffix it is read as (`value`), the
     * first of its kind standing in where no suffix ends the file's name.
     */
    @type.list("CjsDataString")
    textureGarmentRoles = new BlueList();

    /**
     * Each garment map kind (`name`) and a file name it is found under (`value`), in search order; `<part>` is the part's
     * folder name and a leading `*` matches any name ending in the rest.
     */
    @type.list("CjsDataString")
    textureGarmentMaps = new BlueList();

    /**
     * The pattern, case-insensitive, a geometry's morph target name matches to be an archetype's target, `{name}`
     * standing for the archetype's morph target (`CDShape`, `CDShape1`).
     */
    @type.string
    archetypeMorphPattern = "";

    /** The pattern a morph target's name loses to give the name it is weighted by (`fatShape2` is `fatShape`). */
    @type.string
    morphNameSuffix = "";

    /** The morph corrections the morph Setup applies over shipped morph data, keyed by name. */
    @type.list("CjsAvatarLibDataMorphCorrection")
    morphCorrections = new BlueList();

    /** The skin weight corrections the morph Setup applies over shipped skin weights, keyed by name. */
    @type.list("CjsAvatarLibDataWeightCorrection")
    weightCorrections = new BlueList();

    /**
     * The foundation's maps the bake draws its bases from: each region and channel (`name`, `head.DiffuseMap`) and the
     * archetype part's map that fills it (`value`, `head_d`).
     */
    @type.list("CjsDataString")
    foundationMaps = new BlueList();

    /** The foundation maps the bake and the body take: each a region (`name`) and channel (`value`). */
    @type.list("CjsDataString")
    foundationBindings = new BlueList();

    /**
     * The generic head's maps the foundation hands on as support maps, each a channel (`name`) and the archetype part's
     * map that holds it (`value`, `support_head_d`).
     */
    @type.list("CjsDataString")
    foundationSupportMaps = new BlueList();

    /** The support maps a part fitted to the head takes from the foundation (`foundationSupportMaps` channels). */
    @type.string.array()
    garmentSupportMaps = [];

    /** The support maps a head mesh other than its skin takes (`foundationSupportMaps` channels). */
    @type.string.array()
    headSupportMaps = [];

    /** Textures the body's areas take by parameter name (`name`), over the foundation's body maps. */
    @type.list("CjsDataString")
    bodyMaps = new BlueList();

    /** Textures the head's eye meshes take by parameter name (`name`), over the support maps other head meshes take. */
    @type.list("CjsDataString")
    eyeMaps = new BlueList();

    /** The output region whose base is the eye meshes' own maps: the base of the composed eyes. */
    @type.string
    eyeRegion = "";

    /**
     * The eyelash maps by use (`name`: `detail`, `zones`, `specular`), each the archetype part's map that holds it
     * (`value`, `lash_detail`).
     */
    @type.list("CjsDataString")
    eyelashMaps = new BlueList();

    /** The textures the head's lash meshes take over the support maps, by parameter (`name`): an `eyelashMaps` use. */
    @type.list("CjsDataString")
    lashMaps = new BlueList();

    /** The output the eyelash maps compose into, drawn with that output's `baseOperation`. */
    @type.string
    eyelashOutput = "";

    /** The eyelashes' colours for areas 1 to 3, for the areas they paint (`eyelashNumColorAreas`). */
    @type.array("vec4")
    eyelashColors = [];

    /** The colour areas the eyelashes paint: areas 1 to this count, 0 for none. */
    @type.int32
    eyelashNumColorAreas = 0;

    /**
     * The effect path a body area (a carrier's, the generic head's) draws (`value`) in place of the one it authors
     * (`name`), both normalised as a res path: the effects the client's baked characters draw those areas with.
     */
    @type.list("CjsDataString")
    bodyEffects = new BlueList();

    /** The effect path a meshed part's area draws (`value`) in place of the one it authors (`name`), as `bodyEffects`. */
    @type.list("CjsDataString")
    garmentEffects = new BlueList();

    /** The effect path a mesh dependant's area draws (`value`) in place of the one it authors (`name`), as `bodyEffects`. */
    @type.list("CjsDataString")
    meshDependantEffects = new BlueList();

    /**
     * The textures and values an area takes for the effect it draws in place of its own, keyed by that effect's path:
     * the lookups and values the effect samples that the area's own file, authored for another effect, does not hold.
     */
    @type.list("CjsAvatarLibDataEffectSetup")
    swapEffectSetups = new BlueList();

    /**
     * Under V5 scene inputs, each consumer group's environment reflection response (`name`, the group): its effects'
     * `MaterialSpaceReflection`, the garment weight, the roughness at full and at zero gloss, and the reflectance at
     * normal incidence. A group no row keys takes none.
     */
    @type.list("CjsDataVector4")
    spaceReflections = new BlueList();

    /**
     * The share of a body carrier's mesh a worn part's mesh of the same name must cover (`CjsAvatarLibDataMeshCopy`)
     * for the carrier's mesh to hide, as the worn part draws its own copy.
     */
    @type.float64
    meshCopyShare = 0;

    /** The share at and above which a worn part's mesh copy replaces the body carrier whole. */
    @type.float64
    meshReplaceShare = 0;

    /**
     * The part types whose parts are garment body pieces (sleeves, collar, hood), each named by its folder below the
     * sex root: a piece is drawn only while a worn part lists it (`CjsAvatarLibDataPart.modifierDependants`).
     */
    @type.string.array()
    bodyCarrierGarmentDependants = [];

    /** The resource a nude carrier's area holds when the composed cut mask clips it (`CutMaskMap`). */
    @type.string
    cutMaskClipResource = "";

    /** The parameter whose value says how much the cut mask owns an area's alpha (`CutMaskInfluence`). */
    @type.string
    cutMaskClipInfluence = "";

    /** The influence above which a nude carrier's area is clipped. */
    @type.float32
    cutMaskClipAbove = 0;

    /** The parameter a clipped area takes (`DecalClip`), set to `cutMaskClipValue`. */
    @type.string
    cutMaskClipParameter = "";

    /** The value a clipped area's `cutMaskClipParameter` takes. */
    @type.vec4
    cutMaskClipValue = vec4.create();

    /** Whether a nude carrier's cut-mask shells draw. */
    @type.boolean
    shellsDraw = false;

    /** The cutout colour parameter of a carrier's opaque and decal areas (`MaterialCutoutColor`). */
    @type.string
    backingCutoutParameter = "";

    /** The cutout weight (its alpha) those areas take, where theirs is above it. */
    @type.float32
    backingCutoutAlpha = 0;

    /**
     * The brow carrier's part type, named by its folder (`accessories/browbase`): an archetype dependant of this type is
     * the brow carrier, drawn while a worn part type that dresses it (`CjsAvatarLibDataPartType.carrier`) is drawn.
     */
    @type.string
    browCarrier = "";

    /** The channels the brow carrier takes from the worn part that dresses it (`NormalMap`, `SpecularMap`). */
    @type.string.array()
    browMaps = [];

    /** The meshes worn parts bring that are not parts of their own (a top's drape, a waist tuck), in drawing order. */
    @type.list("CjsAvatarLibDataMeshDependant")
    meshDependants = new BlueList();

    /** The batch type, a `TriBatchType` name, of the eye-wet mesh's area that draws the sex's `eyeWetEffect`. */
    @type.string
    eyeWetBatch = "";

}
