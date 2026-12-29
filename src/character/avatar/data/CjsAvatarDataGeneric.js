import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { CjsCharacterDataSex } from "./CjsCharacterDataSex.js";
import { CjsCharacterDataShader } from "./CjsCharacterDataShader.js";
import { CjsCharacterDataMorphCorrection } from "./CjsCharacterDataMorphCorrection.js";
import { CjsCharacterDataWeightCorrection } from "./CjsCharacterDataWeightCorrection.js";
import { CjsAvatarDataBuildStep } from "./CjsAvatarDataBuildStep.js";
import "./CjsAvatarDataOutput.js";
import { CjsCharacterDataPartGroup } from "./CjsCharacterDataPartGroup.js";
import { CjsCharacterDataMeshDependant } from "./CjsCharacterDataMeshDependant.js";
import { CjsCharacterDataBodyCarrier } from "./CjsCharacterDataBodyCarrier.js";
import { CjsCharacterDataString } from "./CjsCharacterDataString.js";
import { CjsCharacterDataTextureRole } from "./CjsCharacterDataTextureRole.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataVector2 } from "../../../global/data/CjsDataVector2.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsAvatarDataTarget } from "./CjsAvatarDataTarget.js";
import { CjsAvatarDataOperation } from "./CjsAvatarDataOperation.js";
import { CjsAvatarDataBinding } from "./CjsAvatarDataBinding.js";
import { CjsAvatarDataAnimationLayer } from "./CjsAvatarDataAnimationLayer.js";
import { CjsAvatarDataMovementClip } from "./CjsAvatarDataMovementClip.js";
import { CjsAvatarDataMovementSequence } from "./CjsAvatarDataMovementSequence.js";
import { CjsAvatarDataMovementEmote } from "./CjsAvatarDataMovementEmote.js";
import { CjsAvatarDataSculptZone } from "./CjsAvatarDataSculptZone.js";
import { CjsAvatarDataSculptZoneMap } from "./CjsAvatarDataSculptZoneMap.js";
import { CjsAvatarDataSculptControl } from "./CjsAvatarDataSculptControl.js";
import { CjsAvatarDataSculptGroup } from "./CjsAvatarDataSculptGroup.js";
import { CjsAvatarDataSculptDragAxis } from "./CjsAvatarDataSculptDragAxis.js";
import { CjsAvatarDataValueRange } from "./CjsAvatarDataValueRange.js";
import { CjsAvatarDataSection } from "./CjsAvatarDataSection.js";
import { CjsAvatarDataSectionNode } from "./CjsAvatarDataSectionNode.js";
import { CjsAvatarDataSectionField } from "./CjsAvatarDataSectionField.js";
import { CjsAvatarDataEffectSetup } from "./CjsAvatarDataEffectSetup.js";

/**
 * @typedef {import("./CjsCharacterDataSex.js").CjsCharacterDataSex} CjsCharacterDataSex
 * @typedef {import("./CjsAvatarDataTarget.js").CjsAvatarDataTarget} CjsAvatarDataTarget
 * @typedef {import("./CjsAvatarDataOperation.js").CjsAvatarDataOperation} CjsAvatarDataOperation
 * @typedef {import("./CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 * @typedef {import("./CjsAvatarDataOutput.js").CjsAvatarDataOutput} CjsAvatarDataOutput
 * @typedef {import("./CjsAvatarDataBinding.js").CjsAvatarDataBinding} CjsAvatarDataBinding
 * @typedef {import("./CjsAvatarDataAnimationLayer.js").CjsAvatarDataAnimationLayer} CjsAvatarDataAnimationLayer
 * @typedef {import("./CjsAvatarDataSculptZone.js").CjsAvatarDataSculptZone} CjsAvatarDataSculptZone
 * @typedef {import("./CjsAvatarDataSculptZoneMap.js").CjsAvatarDataSculptZoneMap} CjsAvatarDataSculptZoneMap
 * @typedef {import("./CjsCharacterDataShader.js").CjsCharacterDataShader} CjsCharacterDataShader
 * @typedef {import("./CjsCharacterDataMorphCorrection.js").CjsCharacterDataMorphCorrection} CjsCharacterDataMorphCorrection
 * @typedef {import("./CjsCharacterDataWeightCorrection.js").CjsCharacterDataWeightCorrection} CjsCharacterDataWeightCorrection
 * @typedef {import("./CjsCharacterDataPartGroup.js").CjsCharacterDataPartGroup} CjsCharacterDataPartGroup
 * @typedef {import("./CjsCharacterDataMeshDependant.js").CjsCharacterDataMeshDependant} CjsCharacterDataMeshDependant
 * @typedef {import("./CjsCharacterDataBodyCarrier.js").CjsCharacterDataBodyCarrier} CjsCharacterDataBodyCarrier
 * @typedef {import("./CjsCharacterDataString.js").CjsCharacterDataString} CjsCharacterDataString
 * @typedef {import("./CjsCharacterDataTextureRole.js").CjsCharacterDataTextureRole} CjsCharacterDataTextureRole
 * @typedef {import("../../../global/data/CjsDataString.js").CjsDataString} CjsDataString
 * @typedef {import("./CjsAvatarDataSculptControl.js").CjsAvatarDataSculptControl} CjsAvatarDataSculptControl
 * @typedef {import("./CjsAvatarDataSculptGroup.js").CjsAvatarDataSculptGroup} CjsAvatarDataSculptGroup
 * @typedef {import("./CjsAvatarDataSculptDragAxis.js").CjsAvatarDataSculptDragAxis} CjsAvatarDataSculptDragAxis
 * @typedef {import("./CjsAvatarDataValueRange.js").CjsAvatarDataValueRange} CjsAvatarDataValueRange
 * @typedef {import("./CjsAvatarDataSection.js").CjsAvatarDataSection} CjsAvatarDataSection
 * @typedef {import("./CjsAvatarDataSectionNode.js").CjsAvatarDataSectionNode} CjsAvatarDataSectionNode
 * @typedef {import("../../../global/data/CjsDataVector4.js").CjsDataVector4} CjsDataVector4
 * @typedef {import("../../../global/data/CjsDataFloat.js").CjsDataFloat} CjsDataFloat
 */

/**
 * A character DNA: a sex's default paper doll, in today's form (`avatar/data/defaults/default*PaperDoll.json`). Each part
 * named starts in the values given; every other part starts switched off.
 * @typedef {{ sex: string, description?: string, parts: Object<string, object> }} CjsAvatarDataDNA
 */


/**
 * Catalogue facts that span part types. The engine reads these and trusts them; changing an order means editing
 * this data.
 *
 * Modelled on: EveSOFDataGeneric (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2337-2394)
 */
@meta.define({
    name: "CjsAvatarDataGeneric",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "buildOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "targetOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sexes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultVariation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "exclusiveParts", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "coverExcept", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "meshDependants", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "feetSoles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "soleBones", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyCarriers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyCarrierGarmentDependants", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureRoles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureRegions", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureAtlas", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureAtlasTolerance", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureGarmentMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureGarmentRoles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteAreas", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultPalettes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sharedPaletteFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "coverageClears", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "coverageClearOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "neutralLayers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "neutralOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "coverageChannel", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colorizedOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colorizedPlainOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "operations", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureEncodings", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "medianAlphaStride", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternSuffix", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "areaShaders", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureAtlasParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "foundationMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "foundationRequiredMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "foundationHeadModel", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "foundationBindings", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "foundationSupportMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "browSupportPrefix", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bloodlineHeadFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bloodlinePattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "morphTargetPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "morphTargetUpperCase", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "morphTargetSuffix", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "archetypeMorphPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "morphNameSuffix", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "morphCorrections", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "weightCorrections", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "meshDependantVersionPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "headSupportMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyeMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyeWetBatch", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyelashMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "lashMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "beardEffectFile", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "beardEffectShader", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "beardEffectBatch", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "hairPrimaryArea", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "garmentRegion", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "garmentDiffuseMap", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "garmentSurfaceMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "garmentSupportMaps", meta.READWRITE | meta.PERSIST ],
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
        [ meta.ATTR, "cutMaskClipValue", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "meshDependantEffects", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyEffects", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "garmentEffects", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "swapEffectSetups", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "v5Effects", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "spaceReflections", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyeRegion", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "beardSourceBatches", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "beardAreaName", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "outputBindings", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyelashOutput", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyelashColors", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyelashNumColorAreas", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "browMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "materialMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "materialOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "utilityShapeFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "additiveBlendMode", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "animationLayers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultTuckStates", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptingLimitsPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptingLimitsDefault", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptZoneMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptZones", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptOverlayEffect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptZoneMapParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptPatternParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptZoneParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptPositionParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptOverlayParameters", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptMorphPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptMorphDirections", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptRange", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptDragScale", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptDragAxes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptControls", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptGroups", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptFittingGroup", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptFittingGroupTitle", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptMorphLabelPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptMorphLabelSeparator", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sculptMorphLabelJoin", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partValueRanges", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultScale", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sections", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sectionMap", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sectionFields", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultSectionFields", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sexLabels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "recipeLabelPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteLabelSeparator", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "neutralPaletteLabel", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteShadeLabels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteNameLabels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "optionLabelSeparator", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "optionLabelJoin", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "lightSets", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropThumbnailSuffix", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultLightSet", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultLightRig", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "lightLabelPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageAmbientColor", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageSunDirection", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageSunDiffuseColor", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageSunSpecularColor", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageClearColor", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageShadowSizes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageReflectionMap", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageReflectionVariables", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageReflectionMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageReflectionMapFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageReflectionMapPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stagePlaces", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "stageCharacterNames", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropNumberedLabel", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropNumberPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropLabelSeparator", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropLabelJoin", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropLabelCapitalized", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "animationClipLabelPattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "animationClipLabelSeparator", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "animationClipLabelJoin", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementStatesFile", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementGroup", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementMaxAliasCount", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementStartState", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementBone", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementPoseOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementUpdateThrottle", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementStateVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementTurnVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementRequestVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementRotationVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementHandOverVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementBlendVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementClipEvent", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementClipVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementSequenceVariable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementSequenceCallback", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementClipCallback", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementClipBlendTime", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementSaveSequence", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementLoadSequence", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementClips", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementSequences", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "movementEmotes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropEffect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropParameters", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropMapParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropPlacementParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropSettingsParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropColorParameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropFits", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropWraps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropFitLabels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropWrapLabels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropFit", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropWrap", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropOffset", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropScale", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "backdropColor", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "debugModes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "debugModeLabels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "debugColors", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "debugColorMap", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "debugColorScales", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "debugTextures", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataGeneric extends IRoot
{

    /**
     * The build steps in the order the avatar factory runs them: each its build class, the part types it builds and the
     * generic members it reads besides them.
     * @type {CjsAvatarDataBuildStep[]}
     */
    @type.list("CjsAvatarDataBuildStep")
    buildOrder = new BlueList();

    /** Part type names in the order their layers bake, first drawn first. */
    @type.string.array()
    bakeOrder = [];

    /**
     * The composed targets after the foundation, in binding order, each with its rules.
     * @type {CjsAvatarDataTarget[]}
     */
    @type.list("CjsAvatarDataTarget")
    targetOrder = new BlueList();

    /**
     * Each sex's resource facts, keyed by `name`: its paper doll root, below which every part type's category sits,
     * and the rest of today's generic sex record (`CjsCharacterDataSex`).
     * @type {CjsCharacterDataSex[]}
     */
    @type.list("CjsCharacterDataSex")
    sexes = new BlueList();

    /**
     * Each sex's default DNA, keyed by sex: the sexes a recipe may name are its keys. No record class holds a DNA, so
     * each is the plain object today's files state. A plain field with no row, which values and readers leave out:
     * `shippedData` sets it.
     * @type {Object<string, CjsAvatarDataDNA>}
     */
    defaults = {};

    /**
     * The variation a recipe entry or a `.type` means when it names none: the two match when their variations, this
     * one standing for an empty one, are equal without case.
     */
    @type.string
    defaultVariation = "";

    /**
     * The part types that cannot be worn together: each group's members are part type names, of which the paper doll
     * rules let one be worn (`CjsAvatarRules.exclusiveParts`). Today's generic's (`CjsCharacterGeneric.exclusiveParts`).
     * @type {CjsCharacterDataPartGroup[]}
     */
    @type.list("CjsCharacterDataPartGroup")
    exclusiveParts = new BlueList();

    /**
     * The categories whose items' cover data applies nothing, as category paths (a part type's `partCategory`): an
     * item of a part type in one of them covers nothing and is not exempt from another's cover
     * (`CjsAvatarRules.coveredParts`). Empty, every item's covers apply. The shipped list names the body
     * augmentations: they were seen to cover `outer`, but neither their metadata nor a jacket's occludes the other,
     * and a shipped NPC recipe wears both.
     */
    @type.string.array()
    coverExcept = [];

    /**
     * The dependant meshes drawn with an owner's diffuse, each its owner and the owner's state member by part type
     * (`CjsAvatarRules.meshDependantStates`). Today's generic's (`CjsCharacterGeneric.meshDependants`).
     * @type {CjsCharacterDataMeshDependant[]}
     */
    @type.list("CjsCharacterDataMeshDependant")
    meshDependants = new BlueList();

    /**
     * Each shoe item's sole, by `<part type>/<item folder>` (its variations alike): [lift, pitch], the metres its soles lift the body (the hips'
     * rise that stands it on them) and the degrees its heel tips the foot toe down (`CjsAvatarBuildSole`). An item with
     * no row, or no worn shoes, stands flat.
     *
     * Ours: Carbon ships no sole data, and shipped feet metadata holds none.
     * @type {CjsDataVector2[]}
     */
    @type.list("CjsDataVector2")
    feetSoles = new BlueList();

    /**
     * The bones a sole moves (`CjsAvatar._ApplySole`), each its name and [x, y, z, role]: role 0, the bone the lift
     * offsets, along the axis in its parent's space; role 1, a bone the pitch turns about the axis in its own space;
     * role -1, a bone the pitch turns back by as much, so the toes stay flat.
     *
     * Ours: the rig's names and axes, data so no code names a bone.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    soleBones = new BlueList();

    /**
     * The nude body carriers, each its folder below the sex's root and the dependant categories its metadata names as
     * its own carriers (`CjsAvatarDataMgr.GetBodyCarrierData`). Today's generic's (`CjsCharacterGeneric.bodyCarriers`).
     * @type {CjsCharacterDataBodyCarrier[]}
     */
    @type.list("CjsCharacterDataBodyCarrier")
    bodyCarriers = new BlueList();

    /**
     * The dependant categories whose model folders are body pieces a garment can ask for (sleeves, collar, hood).
     * Today's generic's (`CjsCharacterGeneric.bodyCarrierGarmentDependants`).
     * @type {CjsCharacterDataString[]}
     */
    @type.list("CjsCharacterDataString")
    bodyCarrierGarmentDependants = new BlueList();

    /**
     * The paper doll texture roles: what a map whose name ends in a suffix is (its property, operation, the role it is
     * an input of, replace or add, whether it draws through its option's diffuse coverage). Today's generic's
     * (`CjsCharacterGeneric.textureRoles`), read in place from the shipped generic; with the four members below it is
     * the set the catalogue reads every map name by (`CjsAvatarDataMgr.GetTextureRoleSet`).
     * @type {CjsCharacterDataTextureRole[]}
     */
    @type.list("CjsCharacterDataTextureRole")
    textureRoles = new BlueList();

    /**
     * The regions a texture file name can carry (`head`, `body`, `hair`, `acc`). Today's generic's.
     * @type {CjsCharacterDataString[]}
     */
    @type.list("CjsCharacterDataString")
    textureRegions = new BlueList();

    /**
     * Where each region sits in the character atlas, as an area's `TransformUV0` places it: [u0, v0, u1, v1] by region.
     * Today's generic's.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    textureAtlas = new BlueList();

    /** How far an authored rect may lie outside an atlas region and still be placed in it. Today's generic's. */
    @type.float64
    textureAtlasTolerance = 0;

    /**
     * The garment map names, by the map they give (`detail`, `zone`, `normal`, `twist`, `specular`, `cutMask`), one name
     * per entry, searched in order. Today's generic's.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    textureGarmentMaps = new BlueList();

    /**
     * The texture role each garment map draws as, by the map it gives (`name`): a role's suffix (`value`). A map draws
     * as the entry for its map whose suffix ends its name (`comp_body_mn`, a masked normal), else as that map's first
     * (`detail` is `l`, colourised through `zone`, `z`; `normal`, `specular` and `cutMask` are `n`, `s` and `m`;
     * `twist` is `tn`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    textureGarmentRoles = new BlueList();

    /**
     * The colour areas a palette file sets, by the ending of its name: the first entry whose `name` ends the file's
     * name, its `value` a mask of areas 1 to 3 in x, y and z. An entry named "" is the rest.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    paletteAreas = new BlueList();

    /** The palette names an option takes, in order, when none is chosen and its colour variants name none. */
    @type.string.array()
    defaultPalettes = [];

    /** The folder of a part type's category that holds its shared palettes (the `shared` and `variant` rules). */
    @type.string
    sharedPaletteFolder = "";

    /**
     * What a part type that clears under its coverage (`CjsAvatarDataPartType.coverageClear`) draws first into each
     * channel: the texture by channel name.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    coverageClears = new BlueList();

    /** The operation a coverage clear (`coverageClears`) draws with. */
    @type.string
    coverageClearOperation = "";

    /**
     * What an output marked `neutral` draws, over the whole output, when no layer draws into it: the texture by channel
     * name.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    neutralLayers = new BlueList();

    /** The operation a neutral layer (`neutralLayers`) draws with. */
    @type.string
    neutralOperation = "";

    /**
     * The channel (a map role's property) whose map, in each region of an item, is its coverage: the map whose alpha a
     * covered map, a coverage clear and a palette's specular draw through (`CjsAvatarSources.getMapLayers`). Of the
     * region's maps in it, the one drawn with `colorizedOperation` is taken first, else the one drawn with any.
     */
    @type.string
    coverageChannel = "";

    /**
     * The map role operation that colourises: a map drawn with it is colourised through its region's zone map in the
     * part's colours (`CjsAvatarSources.getMapLayers`).
     */
    @type.string
    colorizedOperation = "";

    /** The operation a `colorizedOperation` map draws with when its region has no zone map or its part no colours. */
    @type.string
    colorizedPlainOperation = "";

    /** The operation a `colorizedOperation` map draws with when its part's palette is patterned. */
    @type.string
    patternOperation = "";

    /**
     * The compositing operations a layer names, each its effect and how a layer binds to it, keyed by `name`
     * (`CjsAvatarCompositor`).
     * @type {CjsAvatarDataOperation[]}
     */
    @type.list("CjsAvatarDataOperation")
    operations = new BlueList();

    /**
     * The encoding flag suffixes a compositing effect reads (`name`, as `_L8`) and the pixel formats, by
     * `PixelFormat` name (`value`), that set each: a flag is 1 for a texture of a listed format, else 0. A suffix
     * repeats for each of its formats.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    textureEncodings = new BlueList();

    /** The grid step, in texels, over which an output's base takes the median alpha of a layer's texture. */
    @type.uint32
    medianAlphaStride = 0;

    /** The folder a palette's named pattern texture lies in. */
    @type.string
    patternFolder = "";

    /** What follows a pattern's name, lower-cased, in its texture's file name. */
    @type.string
    patternSuffix = "";

    /**
     * Each character area shader's generic data, keyed by `shader` (its file name, lowercase): its default textures and
     * parameters and the rules that set more on some of its areas (`CjsAvatarDataMgr.GetEffectSetup`). Today's
     * generic's (`CjsCharacterGeneric.areaShaders`), read in place.
     * @type {CjsCharacterDataShader[]}
     */
    @type.list("CjsCharacterDataShader")
    areaShaders = new BlueList();

    /** The parameter whose rect places an area in the character atlas (`textureAtlas`), which area setup rewrites. */
    @type.string
    textureAtlasParameter = "";

    /**
     * The foundation's maps: each role (`region.Channel`, `name`) and the file name ending that holds it (`value`).
     * Today's generic's (`CjsCharacterGeneric.foundationMaps`), read in place.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    foundationMaps = new BlueList();

    /**
     * The foundation roles an archetype must ship one map of at the character texture quality to be offered. Today's
     * generic's, read in place.
     * @type {CjsCharacterDataString[]}
     */
    @type.list("CjsCharacterDataString")
    foundationRequiredMaps = new BlueList();

    /** The model file name in the sex's generic head folder. Today's generic's, read in place. */
    @type.string
    foundationHeadModel = "";

    /**
     * The foundation maps a character binds, each a region (`name`) and channel (`value`), its role `region.Channel`:
     * the archetype's own, else its sex's fallback part's (`CjsCharacterDataSex.bodyFallbacks`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    foundationBindings = new BlueList();

    /**
     * The generic head's maps the foundation hands on as support maps, each a channel (`name`) and the generic head's
     * foundation role that holds it (`value`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    foundationSupportMaps = new BlueList();

    /** The folder prefix, below the sex's root, of the foundation's one brow carrier. Today's generic's, read in place. */
    @type.string
    browSupportPrefix = "";

    /** The folder, below the sex's root, whose part folders are the heads an archetype's bloodline is found among. */
    @type.string
    bloodlineHeadFolder = "";

    /** The pattern whose match in a head folder's name is its bloodline (`caldari_deteis` is `deteis`). */
    @type.string
    bloodlinePattern = "";

    /** The pattern whose first group in an archetype folder's name is its code (`cdshape` is `cd`). */
    @type.string
    morphTargetPattern = "";

    /** Whether an archetype's code is written in capitals in its morph target's name. */
    @type.boolean
    morphTargetUpperCase = false;

    /** What follows an archetype's code in its morph target's name (`CDShape`). */
    @type.string
    morphTargetSuffix = "";

    /**
     * The pattern, case-insensitive, a geometry's morph target name matches to be an archetype's target, `{name}` standing
     * for the archetype's morph target (`CDShape`, `CDShape1`).
     */
    @type.string
    archetypeMorphPattern = "";

    /** The pattern a morph target's name loses to give the name it is weighted by (`fatShape2` is `fatShape`). */
    @type.string
    morphNameSuffix = "";

    /**
     * The morph corrections, keyed by `name`: the model and morph each corrects and how. Today's generic's
     * (`CjsCharacterGeneric.morphCorrections`), read in place.
     * @type {CjsCharacterDataMorphCorrection[]}
     */
    @type.list("CjsCharacterDataMorphCorrection")
    morphCorrections = new BlueList();

    /**
     * The skin weight corrections, keyed by `name`: the model and mesh each corrects and its vertices. Today's
     * generic's (`CjsCharacterGeneric.weightCorrections`), read in place.
     * @type {CjsCharacterDataWeightCorrection[]}
     */
    @type.list("CjsCharacterDataWeightCorrection")
    weightCorrections = new BlueList();

    /**
     * The pattern whose first group in a dependant model's path, below its folder, is its version (`v1/tuck.black` is 1);
     * a model that does not match is version 0.
     */
    @type.string
    meshDependantVersionPattern = "";

    /** The generic head's support maps a head mesh other than its skin takes (`foundationSupportMaps` channels). */
    @type.string.array()
    headSupportMaps = [];

    /**
     * Textures the body's areas take by parameter name, over the foundation's body maps.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    bodyMaps = new BlueList();

    /**
     * Textures the head's eye meshes take by parameter name, in place of the support maps other head meshes take.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    eyeMaps = new BlueList();

    /** The batch type (a `TriBatchType` name) of the eye-wet area the generic head borrows. */
    @type.string
    eyeWetBatch = "";

    /**
     * The eyelash option's maps by use (`detail`, `zones`, `specular`, the `name`): each the composed map whose family,
     * region and suffix, joined by `_`, are the `value`.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    eyelashMaps = new BlueList();

    /**
     * The textures the head's lash meshes take over the support maps, by parameter (`name`): each the sex's eyelash map
     * of a use (`value`, an `eyelashMaps` name).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    lashMaps = new BlueList();

    /** The file name of a beard style's fur effect in its folders. */
    @type.string
    beardEffectFile = "";

    /** The shader path a beard fur effect authors, normalised as Carbon normalises a res path (`normalizeResPath`). */
    @type.string
    beardEffectShader = "";

    /** The batch type (a `TriBatchType` name) a beard fur effect is set up as. */
    @type.string
    beardEffectBatch = "";

    /** The colour area a hair palette sets to be offered as a primary palette (the others are secondary). */
    @type.uint32
    hairPrimaryArea = 0;

    /** The composed target region ordinary garment areas bind. Today's generic's, read in place. */
    @type.string
    garmentRegion = "";

    /** The ordinary garment's composed diffuse parameter. Today's generic's, read in place. */
    @type.string
    garmentDiffuseMap = "";

    /** The parameters an ordinary garment's surface binds together. Today's generic's, read in place. */
    @type.string.array()
    garmentSurfaceMaps = [];

    /** The support maps a part fitted to the head takes from the foundation. Today's generic's, read in place. */
    @type.string.array()
    garmentSupportMaps = [];

    /** The resource a nude carrier area the composed cut mask clips holds. Today's generic's, read in place. */
    @type.string
    cutMaskClipResource = "";

    /** The parameter whose value says how much the cut mask owns an area's alpha. Today's generic's. */
    @type.string
    cutMaskClipInfluence = "";

    /** The influence above which an area is clipped. Today's generic's. */
    @type.float32
    cutMaskClipAbove = 0;

    /** The parameter a clipped area has set (to `cutMaskClipValue`). Today's generic's. */
    @type.string
    cutMaskClipParameter = "";

    /** The share of a garment mesh's bind-pose vertices on a carrier mesh at which it is the carrier's copy. */
    @type.float64
    meshCopyShare = 0;

    /** The scale bind-pose positions are compared at. Today's generic's. */
    @type.float32
    meshCopyPositionScale = 0;

    /** The share of a garment body piece's mesh on a nude carrier's at which the piece replaces the carrier whole. */
    @type.float64
    meshReplaceShare = 0;

    /** Whether a nude carrier's cut-mask shells draw. Today's generic's. */
    @type.boolean
    shellsDraw = false;

    /** The cutout colour parameter of a carrier's opaque and decal areas. Today's generic's. */
    @type.string
    backingCutoutParameter = "";

    /** The cutout weight those areas are set to, when theirs is above it. Today's generic's. */
    @type.float32
    backingCutoutAlpha = 0;

    /** The value the `cutMaskClipParameter` of a nude carrier area the composed cut mask clips is set to. */
    @type.vec4
    cutMaskClipValue = vec4.create();

    /**
     * The effect path a mesh dependant's area draws with (`value`) in place of the one it authors (`name`), compared
     * exactly, both normalised as Carbon normalises a res path (`normalizeResPath`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    meshDependantEffects = new BlueList();

    /**
     * The effect path a body area (a body carrier's, the generic head's and the brow carrier's) draws with (`value`) in
     * place of the one it authors (`name`), compared exactly, both normalised as Carbon normalises a res path
     * (`normalizeResPath`). Ours: the effects the client's baked characters build those areas on (each `unique.black`
     * below `unique/characterselect/`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    bodyEffects = new BlueList();

    /**
     * The effect path a meshed part's area (`CjsAvatarBuildGarment`) draws with (`value`) in place of the one it authors
     * (`name`), compared as `bodyEffects` is. Ours: the bakes swap a garment's DoubleLinear areas as the body's, and
     * keep its Linear ones.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    garmentEffects = new BlueList();

    /**
     * The setup an area whose effect a row of `meshDependantEffects`, `bodyEffects` or `garmentEffects` replaces takes
     * for the effect it then draws, keyed by that path (`effect`): the lookups and values the effect samples that the
     * area's own file, authored for another effect, does not hold (`CjsAvatarBuildLayer.swapEffects`). An effect no row
     * keys takes none.
     * @type {import("./CjsAvatarDataEffectSetup.js").CjsAvatarDataEffectSetup[]}
     */
    @type.list("CjsAvatarDataEffectSetup")
    swapEffectSetups = new BlueList();

    /**
     * The V5 entry each shipped effect an area draws takes while the character is handed V5 scene inputs
     * (`CjsAvatar.SceneInputs`, `CjsAvatarBuildLayer.pickSceneEntries`), keyed by the shipped path after any swap above
     * (`effect`); an area in its mesh's transparent list takes the row's `transparentEntry`. An effect no row keys keeps
     * its file.
     * @type {import("./CjsAvatarDataSceneEffect.js").CjsAvatarDataSceneEffect[]}
     */
    @type.list("CjsAvatarDataSceneEffect")
    v5Effects = new BlueList();

    /**
     * The environment reflection response each consumer group's effects take on the V5 entries
     * (`CjsAvatarBuildLayer.addConsumers`), keyed by group (`name`): the skin entries' `MaterialSpaceReflection`, the
     * garment weight, the roughness at full and at zero gloss, and the reflectance at normal incidence. A group no row
     * keys takes none, and adds no reflection.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    spaceReflections = new BlueList();

    /** The output region whose foundation maps are the eye meshes' own: the base of the composed eyes. */
    @type.string
    eyeRegion = "";

    /** The face mesh area lists (`TriBatchType` names) a beard's fur shells copy their index ranges from. */
    @type.string.array()
    beardSourceBatches = [];

    /** The name each of a beard's fur shell areas takes. */
    @type.string
    beardAreaName = "";

    /**
     * The consumer binding table: each composed output and the parameter of a group of built areas that samples it.
     * @type {CjsAvatarDataBinding[]}
     */
    @type.list("CjsAvatarDataBinding")
    outputBindings = new BlueList();

    /** The output the sex's eyelash maps compose into, drawn with that output's `baseOperation`. */
    @type.string
    eyelashOutput = "";

    /**
     * The eyelashes' colours for areas 1 to 3, for the areas they paint (`eyelashNumColorAreas`), where their folder
     * takes no palette.
     */
    @type.array("vec4")
    eyelashColors = [];

    /**
     * The colour areas the eyelashes paint: areas 1 to this count, 0 for none (`CjsAvatarDataMgr.GetEyelashColorData`),
     * as a part type's `numColorAreas` gives an option's.
     */
    @type.int32
    eyelashNumColorAreas = 3;

    /** The channels of the carrier part type's maps (the eyebrows') that its carrier mesh takes, over its support maps. */
    @type.string.array()
    browMaps = [];

    /**
     * The texture parameters a built area samples as full colour: a single- or two-channel texture there (a format of
     * `textureEncodings`) is drawn into a full-colour copy, which the parameter binds instead.
     */
    @type.string.array()
    materialMaps = [];

    /** The operation a `materialMaps` texture's full-colour copy is drawn with. */
    @type.string
    materialOperation = "";

    /**
     * The folder, below the sex's root, a metadata modifier entry names to be a utility shape (a fitting morph) rather
     * than a part (`utilityshapes/tucktopshape`). The catalogue decodes each entry by it (`CjsAvatarDataMgr.decodeModifier`).
     */
    @type.string
    utilityShapeFolder = "";

    /**
     * Whether a character's named animation layers blend additively over the base layer (`SetAdditiveBlendMode`):
     * one value, as Carbon has one `m_additiveMode` per `Tr2GrannyAnimation` (`Tr2GrannyAnimation.h:235`).
     */
    @type.boolean
    additiveBlendMode = false;

    /**
     * Each sex's animation layers, the base layer's included: the graph each is read from and the values it is played
     * with (`CjsAvatarDataMgr.GetAnimationData`).
     * @type {CjsAvatarDataAnimationLayer[]}
     */
    @type.list("CjsAvatarDataAnimationLayer")
    animationLayers = new BlueList();

    /**
     * The tuck state names of a garment that owns no mesh dependant: its one untucked state
     * (`CjsAvatarDataMgr.ListTuckStateNames`).
     */
    @type.string.array()
    defaultTuckStates = [];

    /**
     * A bloodline's sculpt limits file, with `{head}` standing for its head folder's name and `{sex}` for the sex.
     * Today's generic's.
     */
    @type.string
    sculptingLimitsPattern = "";

    /** The sculpt limits file of a bloodline that ships none. Today's generic's. */
    @type.string
    sculptingLimitsDefault = "";

    /**
     * Each sculpt region, in order (`head`, `body`): its zone map, whose texels name the zone under the pointer
     * (`CjsAvatarDataMgr.GetSculptZoneData`), and the consumer group whose areas the region is (`CjsAvatarSculptOverlay`,
     * `CjsAvatarSculptPick`).
     * @type {CjsAvatarDataSculptZoneMap[]}
     */
    @type.list("CjsAvatarDataSculptZoneMap")
    sculptZoneMaps = new BlueList();

    /**
     * Every sculpt zone of every region: its value in its region's zone map, the colour its texels are written in and
     * the sculpt location it selects.
     * @type {CjsAvatarDataSculptZone[]}
     */
    @type.list("CjsAvatarDataSculptZone")
    sculptZones = new BlueList();

    /**
     * The pattern the sculpt zone highlight draws over the zone under the pointer, per sex and region: a `res:` path
     * with `{sex}` standing for the sex's name and `{region}` for the region's (`sculptZoneMaps`), resolved by
     * `CjsAvatarDataMgr.GetSculptData`. It is the vein atlas `facesetup/<sex>_<region>_fx.png`, mapped once across the
     * region's texture coordinates (`sculptOverlayParameters` gives `SculptingTexture` tiling 1, shift 0). The effect's
     * `HexGridMap` (`sculptPatternParameter`) takes it despite that parameter's name: the shipped hex tile
     * `facesetup/sculptgrid.png` is a separate texture.
     */
    @type.string
    sculptPattern = "";

    /** The effect the sculpt zone highlight draws each region with (`CjsAvatarSculptOverlay`): a `res:` path. */
    @type.path
    sculptOverlayEffect = "";

    /** The highlight effect's texture parameter that takes the region's zone map. */
    @type.string
    sculptZoneMapParameter = "";

    /** The highlight effect's texture parameter that takes the pattern (`sculptPattern`). */
    @type.string
    sculptPatternParameter = "";

    /**
     * The highlight effect's Vector4 parameter whose w is the shown zone's value / 255: the effect lights where its zone
     * map's red equals it. Its x, y and z keep their value (`sculptOverlayParameters`, else the effect's authored one).
     */
    @type.string
    sculptZoneParameter = "";

    /**
     * The highlight effect's Vector4 parameter whose x, y and z are the pressed point in world space. Its w (the
     * pointer's radius) keeps its value (`sculptOverlayParameters`, else the effect's authored one).
     */
    @type.string
    sculptPositionParameter = "";

    /**
     * Values the highlight effects take over the effect's authored ones, each a Vector4 parameter by name. Empty: the
     * shipped effect draws with its authored values.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    sculptOverlayParameters = new BlueList();

    /**
     * The name of a sculpt location's morph for one drag direction, with `{location}` standing for the location
     * (`NoseTip`) and `{direction}` for the direction (`up`): `NoseTip_upShape`. Meshes spell the names in their own
     * case, so a name is matched without case (`CjsAvatarDataMgr.GetSculptMorphData`).
     */
    @type.string
    sculptMorphPattern = "";

    /** The drag directions a sculpt location's morphs are named for (`sculptMorphPattern`), in order. */
    @type.string.array()
    sculptMorphDirections = [];

    /**
     * How far a sculpt weight may go either way while the sculpt is not held to the sculpt limits
     * (`CjsAvatarController.characterSculptRestricted`): every morph's weight lies in -range to range. The shipped data
     * says 1; it is configured by changing the data.
     */
    @type.float32
    sculptRange = 0;

    /**
     * The morph weight one canvas pixel of sculpt drag moves a drag axis's value by (`sculptDragAxes`;
     * `CjsAvatarController.GetSculptDragWeightData`). Ours: the creator's rate is not known.
     */
    @type.float64
    sculptDragScale = 0;

    /**
     * The axes a sculpt drag moves a location's morphs along, each its two drag directions (`sculptMorphDirections`)
     * and how the pointer moves it (`CjsAvatarController.GetSculptDragWeightData`).
     * @type {CjsAvatarDataSculptDragAxis[]}
     */
    @type.list("CjsAvatarDataSculptDragAxis")
    sculptDragAxes = new BlueList();

    /**
     * The whole-body sculpt controls (the creator's Shape step: Weight, Muscularity), each the morphs it drives
     * (`CjsAvatarController.SetSculptControl`).
     * @type {CjsAvatarDataSculptControl[]}
     */
    @type.list("CjsAvatarDataSculptControl")
    sculptControls = new BlueList();

    /**
     * The groups the body's other sculpt morphs are listed in, in order (`CjsAvatarFactory.ListMorphNames`).
     * @type {CjsAvatarDataSculptGroup[]}
     */
    @type.list("CjsAvatarDataSculptGroup")
    sculptGroups = new BlueList();

    /** The name of the group of the morphs only fitted meshes carry (garments, hair), which the worn items weight. */
    @type.string
    sculptFittingGroup = "";

    /** The fitting group's title (`CjsAvatarFactory.GetSculptGroupData`). */
    @type.string
    sculptFittingGroupTitle = "";

    /**
     * The pattern a morph's name, as the meshes spell it with `morphNameSuffix` cut, matches; its first group, its words
     * split at `sculptMorphLabelSeparator` and joined by `sculptMorphLabelJoin`, is the morph's label; a name the
     * pattern does not match is its own label (`CjsAvatarFactory.GetMorphListData`).
     */
    @type.string
    sculptMorphLabelPattern = "";

    /** What separates the words of a morph's label (`sculptMorphLabelPattern`). */
    @type.string
    sculptMorphLabelSeparator = "";

    /** What joins the words of a morph's label (`sculptMorphLabelPattern`). */
    @type.string
    sculptMorphLabelJoin = "";

    /**
     * The range an editor offers each part value in (`weight`, `strength`), and the definition's `scale`.
     * @type {CjsAvatarDataValueRange[]}
     */
    @type.list("CjsAvatarDataValueRange")
    partValueRanges = new BlueList();

    /**
     * The uniform scale a definition the avatar factory makes takes (`CjsAvatarDefinition.scale`), and a saved
     * character's values that hold none (`CjsAvatarController.LoadValues`). Its range is the `scale` row of
     * `partValueRanges`.
     */
    @type.float32
    defaultScale = 1;

    /**
     * The editor's sections, one per part type, each its title and fields; where and in what order the editor lists
     * them is `sectionMap`.
     * @type {CjsAvatarDataSection[]}
     */
    @type.list("CjsAvatarDataSection")
    sections = new BlueList();

    /**
     * Where the editor lists the sections, in the creator's order: its top-level headings and rows, each heading holding
     * further rows and headings (`CjsAvatarDataSectionNode`). Every section is placed exactly once
     * (`CjsAvatarDataMgr.checkVocabulary`). Ours: the creator's headings,
     * with a placement of ours for each part type its screenshots do not show, which the shipped
     * data's description names.
     * @type {CjsAvatarDataSectionNode[]}
     */
    @type.list("CjsAvatarDataSectionNode")
    sectionMap = new BlueList();

    /**
     * Every field an editor's section can show, each its name, label and choices (`CjsAvatarDataSectionField`). A part
     * type lists the ones its section shows (`CjsAvatarDataPartType.sectionFields`), each a name of these
     * (`CjsAvatarDataMgr.checkVocabulary`).
     * @type {CjsAvatarDataSectionField[]}
     */
    @type.list("CjsAvatarDataSectionField")
    sectionFields = new BlueList();

    /**
     * The fields, in order, the section of a part type that lists none shows (`sectionFields` names): its switch and its
     * option.
     */
    @type.string.array()
    defaultSectionFields = [];

    /**
     * Each sex's label (`CjsAvatarDataMgr.GetSexListData`); a sex they do not label is its own.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    sexLabels = new BlueList();

    /**
     * The pattern a recipe's `res:` path matches; its first group is the recipe's label, and a path it does not match is
     * its own label (`CjsAvatarFactory.GetRecipeListData`).
     */
    @type.string
    recipeLabelPattern = "";

    /** What joins the two halves of a palette's label where its rule labels it by two names (`folder`, `shade`). */
    @type.string
    paletteLabelSeparator = "";

    /**
     * The label of the neutral choice a section's palette menu offers where the section says so
     * (`CjsAvatarDataSection.neutral`, `CjsAvatarDataMgr.GetPaletteListData`).
     */
    @type.string
    neutralPaletteLabel = "";

    /**
     * The label of each skin shade a palette's name ends in (`<bloodline>_<shade>`), by the shade (`CjsAvatarDataPartType`
     * `paletteLabel` `shade`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    paletteShadeLabels = new BlueList();

    /**
     * The label of a skin palette by its whole name, which wins over its shade's (`default` is "Neutral").
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    paletteNameLabels = new BlueList();

    /**
     * What separates the words of the name an option's label is made from, where its part type's rule makes it of words
     * (`CjsAvatarDataPartType` `optionLabel` `bloodline`; `CjsAvatarDataMgr.GetOptionListData`).
     */
    @type.string
    optionLabelSeparator = "";

    /** What joins the words of an option's label (`optionLabelSeparator`). */
    @type.string
    optionLabelJoin = "";

    /**
     * The light sets, each a name (`name`) and the folder, with its trailing slash, whose rigs it lists (`value`)
     * (`CjsAvatarDataMgr.ListLightNames`). Today's generic's, read in place.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    lightSets = new BlueList();

    /** The folder, with its trailing slash, the character creator's backdrops are listed from (`CjsAvatarDataMgr.ListBackdropNames`). */
    @type.string
    backdropFolder = "";

    /** The pattern a backdrop's file name matches in `backdropFolder`; its first group is the backdrop's name. */
    @type.string
    backdropPattern = "";

    /** What ends a thumbnail's name: the thumbnail of the backdrop named without it, never listed as a backdrop. */
    @type.string
    backdropThumbnailSuffix = "";

    /**
     * The light set a stage lists its rigs from (`lightSets`; `CjsAvatarDataMgr.GetLightListData`).
     */
    @type.string
    defaultLightSet = "";

    /**
     * The rig a stage starts with and its reset puts back, by `res:` path (`CjsAvatarDataMgr.GetLightData`).
     */
    @type.path
    defaultLightRig = "";

    /**
     * The pattern a light rig's `res:` path matches; its first group is the rig's label
     * (`CjsAvatarDataMgr.GetLightListData`).
     */
    @type.string
    lightLabelPattern = "";

    /**
     * The stage's ambient colour, RGBA, which the host gives its `Tr2InteriorScene` (`ambientColor`) and its environment
     * reset puts back (`CjsAvatarFactory.GetDefaultLightData`).
     */
    @type.color
    stageAmbientColor = vec4.create();

    /** The direction the stage's sun shines (`Tr2InteriorScene` `sunDirection`, which the scene normalises). */
    @type.vec3
    stageSunDirection = vec3.create();

    /** The stage's sun colour, RGBA (`Tr2InteriorScene` `sunDiffuseColor`). */
    @type.color
    stageSunDiffuseColor = vec4.create();

    /** The stage's sun specular colour, RGBA (`Tr2InteriorScene` `sunSpecularColor`). */
    @type.color
    stageSunSpecularColor = vec4.create();

    /** The colour, RGBA, the host clears the stage's frame to before it draws the scene. */
    @type.color
    stageClearColor = vec4.create();

    /**
     * The shadow map size, in pixels, the stage's `Tr2InteriorScene` takes (`shadowSize`) for each value of the
     * `characterShadowQuality` setting, by its `CjsAvatarShadowQuality` member name (`CjsAvatarFactory.GetShadowSizeData`,
     * `CjsAvatarController.ApplyShadowQuality`); a size of 0 casts no shadows. Ours: Carbon's scene takes one size
     * (`m_shadowSize`, 1024 by default, `Tr2InteriorScene.cpp:119`) and has no quality ladder.
     * @type {CjsDataFloat[]}
     */
    @type.list("CjsDataFloat")
    stageShadowSizes = new BlueList();

    /**
     * The cube map the stage reflects, a `res:` path, which the host gives its `Tr2InteriorScene` and its environment
     * reset puts back (`CjsAvatarFactory.GetDefaultLightData`, `CjsAvatarController.SetReflection`). Ours: the cube the
     * client's own baked characters bind to every BRDF area's `ClothingReflectionCube`
     * (each `unique.black` below `unique/characterselect/`).
     */
    @type.path
    stageReflectionMap = "";

    /**
     * The variable-store names the stage's interior scene publishes its reflection map under besides Carbon's own
     * `EnvMap1`, for every effect that leaves one of these inputs unbound
     * (`Tr2InteriorScene.backgroundCubemapVariableNames`). Ours: the reflection inputs the avatar shaders sample.
     */
    @type.string.array()
    stageReflectionVariables = [];

    /**
     * The reflection maps the stage offers first, each its `res:` path (`name`) and label (`value`), before those
     * listed from `stageReflectionMapFolder` (`CjsAvatarDataMgr.GetReflectionListData`), the default first.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    stageReflectionMaps = new BlueList();

    /** The folder, with its trailing slash, the stage's further reflection maps are listed from through `blue.paths`. */
    @type.string
    stageReflectionMapFolder = "";

    /**
     * The pattern a reflection map's file name matches in `stageReflectionMapFolder`; its first group is the map's label.
     */
    @type.string
    stageReflectionMapPattern = "";

    /**
     * Where each character on the stage stands, in the order a host fills them: x and z in metres and the heading about
     * +Y in degrees, as a movement home holds a place (`CjsAvatar.movementHome`, `CjsAvatarActionCarry.readPlace`). The
     * first is where a stage of one character stands; their count is the most characters a stage holds
     * (`CjsAvatarFactory.GetStageCharacterData`). Ours (panel and stage doors).
     */
    @type.vec3.array()
    stagePlaces = [];

    /** The display names a host gives the characters on its stage, one each (`CjsAvatarFactory.GetStageCharacterData`). */
    @type.string.array()
    stageCharacterNames = [];

    /**
     * The pattern a backdrop's name matches when it is a number: such names list first, in number order, and take
     * `backdropNumberedLabel` (`CjsAvatarDataMgr.ListBackdropNames`, `GetBackdropListData`).
     */
    @type.string
    backdropNumberPattern = "";

    /**
     * The label of a backdrop whose name is a number (`backdropNumberPattern`), `{name}` standing for the name
     * (`CjsAvatarDataMgr.GetBackdropListData`).
     */
    @type.string
    backdropNumberedLabel = "";

    /**
     * What separates the words of any other backdrop's name; its label is the words joined by `backdropLabelJoin`
     * (`CjsAvatarDataMgr.GetBackdropListData`).
     */
    @type.string
    backdropLabelSeparator = "";

    /** What joins the words of a backdrop's label (`backdropLabelSeparator`). */
    @type.string
    backdropLabelJoin = "";

    /** Whether a backdrop's label from its words starts with a capital letter. */
    @type.boolean
    backdropLabelCapitalized = false;

    /**
     * The pattern an animation clip's name matches; its first group, its words split at `animationClipLabelSeparator`
     * and joined by `animationClipLabelJoin`, is the clip's label; a name the pattern does not match is its own label
     * (`CjsAvatarDataMgr.GetAnimationListData`). It cuts the sex and the additive, face and viseme prefixes, so a
     * mouth layer is labelled by its clip (`_Viseme_I` is "I"), not its parameter (`l`).
     */
    @type.string
    animationClipLabelPattern = "";

    /** What separates the words of an animation clip's label (`animationClipLabelPattern`). */
    @type.string
    animationClipLabelSeparator = "";

    /** What joins the words of an animation clip's label (`animationClipLabelPattern`). */
    @type.string
    animationClipLabelJoin = "";

    /**
     * The movement states file: its groups' static states, each with its speed, heading and transitions
     * (`CjsAvatarDataMgr.LoadMovementData`), read through resMan.
     */
    @type.path
    movementStatesFile = "";

    /** The group of the movement states file the character's states are read from (`MOVING`). */
    @type.string
    movementGroup = "";

    /** The most YAML aliases the movement states file may use (its transitions share values through them). */
    @type.uint32
    movementMaxAliasCount = 0;

    /**
     * The movement state the character starts in, its state machine's start state (`Tr2StateMachine::m_startState`,
     * `Tr2StateMachine.h:46`): a static state of the file with a loop clip (`IDLE`).
     */
    @type.string
    movementStartState = "";

    /**
     * The bone a movement clip's root motion is read from (`CjsAvatarActionCarry`): the pelvis, which a turning start
     * moves and a stop clip moves with its root.
     */
    @type.string
    movementBone = "";

    /** The pose order of the movement's cross-fade among the avatar's pose producers (`CjsAvatarActionCrossFade`). */
    @type.int32
    movementPoseOrder = 0;

    /**
     * Whether the movement's controllers update at their throttled rate (`EveThrottleable::m_updateThrottle`); off, they
     * update every frame, so a transition hands over on the frame its clip ends.
     */
    @type.boolean
    movementUpdateThrottle = false;

    /**
     * The movement controller's variable that names the state requested: an enum variable whose values are the states'
     * places in the movement data (`Tr2ControllerFloatVariable::m_enumValues`).
     */
    @type.string
    movementStateVariable = "";

    /** The movement controller's variable that holds the turn requested, in degrees. */
    @type.string
    movementTurnVariable = "";

    /** The movement controller's trigger variable: 1 for a request not yet taken, set back to 0 by the transition taking it. */
    @type.string
    movementRequestVariable = "";

    /** The movement controller's variable a transition sets to its `executeRotation`, which the next state's carry turns by. */
    @type.string
    movementRotationVariable = "";

    /**
     * The movement controller's variable a transition sets to 1 as it starts and a state sets back to 0, which the
     * transition hands over on. A transition held to its clip stays active once it hands over, and starts again only
     * when its hand-over condition fails (`Tr2StateMachineState.cpp:190-203`), so the condition must fail on its way in.
     */
    @type.string
    movementHandOverVariable = "";

    /**
     * The movement controller's variable a transition sets to the seconds the fade into its destination's loop takes
     * as it hands over (`CjsAvatarActionCrossFade.blendVariable`): its blend time when it plays a clip, whose last frame
     * the loop's first does not meet, 0 when it plays none, as its own fade covers the switch.
     */
    @type.string
    movementBlendVariable = "";

    /**
     * The controller event a pick of another base-layer clip fires on the avatar's controllers
     * (`CjsAvatar.HandleControllerEvent`), whose handler on the movement controller fades the pose into the clip picked.
     */
    @type.string
    movementClipEvent = "";

    /**
     * The movement controller's variable holding a base-layer clip picked while a transition clip held: its place
     * among the base layer's clip choices plus one, 0 for none (`CjsAvatarController.SetAnimationLayerClip`). Read and
     * set back to 0 when the next loop starts (`movementClipCallback`).
     */
    @type.string
    movementClipVariable = "";

    /**
     * The movement controller's variable holding a sequence asked for while a transition clip held: its place among
     * the sex's sequences plus one, 0 for none (`CjsAvatarController.PlayMovementSequence`). Read and set back to 0
     * when the next loop starts (`movementSequenceCallback`).
     */
    @type.string
    movementSequenceVariable = "";

    /**
     * The controller callback every movement loop fires first as it starts (`Tr2ActionCallback`), which the avatar
     * controller registers (`Tr2Controller::RegisterCallback`) to start a sequence that waited for a held transition
     * clip (`movementSequenceVariable`). It comes before the loop's fade keeps the avatar's place, so a sequence that
     * starts at home cuts there rather than fading across.
     */
    @type.string
    movementSequenceCallback = "";

    /**
     * The controller callback every movement loop fires last as it starts, after it plays its clip (`Tr2ActionCallback`),
     * which the avatar controller registers to play a base-layer clip that waited for a held transition clip
     * (`movementClipVariable`) in place of the loop's.
     */
    @type.string
    movementClipCallback = "";

    /**
     * Seconds the fade into a base-layer clip picked takes (`movementClipEvent`). Ours, a setting: no Carbon door
     * and no content blend a pick. The creator graphs' machines hold `AnyTransitionDuration` 0.25, but none sets
     * `AllowAnyTransition`, so that value is likely the editor's default rather than authored.
     */
    @type.float32
    movementClipBlendTime = 0.25;

    /** The movement sequence a host plays when it saves a character (`exit`); "" for none. */
    @type.string
    movementSaveSequence = "";

    /** The movement sequence a host plays when it loads a character (`enter`); "" for none. */
    @type.string
    movementLoadSequence = "";

    /**
     * Each sex's movement clips: each state's loop and each transition's clip (`CjsAvatarDataMgr.GetMovementData`).
     * @type {import("./CjsAvatarDataMovementClip.js").CjsAvatarDataMovementClip[]}
     */
    @type.list("CjsAvatarDataMovementClip")
    movementClips = new BlueList();

    /**
     * Each sex's named movement sequences (`CjsAvatarController.PlayMovementSequence`).
     * @type {import("./CjsAvatarDataMovementSequence.js").CjsAvatarDataMovementSequence[]}
     */
    @type.list("CjsAvatarDataMovementSequence")
    movementSequences = new BlueList();

    /**
     * Each sex's emotes: states the character passes through and is handed back from (`CjsAvatarBuildMovement`).
     * @type {import("./CjsAvatarDataMovementEmote.js").CjsAvatarDataMovementEmote[]}
     */
    @type.list("CjsAvatarDataMovementEmote")
    movementEmotes = new BlueList();

    /**
     * The effect a backdrop draws with, as the interior scene's `backgroundEffect` (`CjsAvatarBackdrop`): a `res:` path.
     */
    @type.path
    backdropEffect = "";

    /**
     * The Vector4 parameters a backdrop's effect is given as it is made, in order (`BackgroundTint`, white).
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    backdropParameters = new BlueList();

    /** The backdrop effect's texture parameter that takes the backdrop's texture. */
    @type.string
    backdropMapParameter = "";

    /** The backdrop effect's Vector4 parameter that takes the placement's offset in x and y and its scale in z and w. */
    @type.string
    backdropPlacementParameter = "";

    /** The backdrop effect's Vector4 parameter that takes the fit's value in x and the wrap's in y. */
    @type.string
    backdropSettingsParameter = "";

    /** The backdrop effect's Vector4 parameter that takes the colour shown outside the image. */
    @type.string
    backdropColorParameter = "";

    /**
     * The fit modes a backdrop's placement names, each with the value the effect takes for it.
     * @type {CjsDataFloat[]}
     */
    @type.list("CjsDataFloat")
    backdropFits = new BlueList();

    /**
     * The wrap modes outside the image a backdrop's placement names, each with the value the effect takes for it.
     * @type {CjsDataFloat[]}
     */
    @type.list("CjsDataFloat")
    backdropWraps = new BlueList();

    /**
     * Each fit mode's label, by its name (`backdropFits`; `CjsAvatarFactory.GetBackdropPlacementData`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    backdropFitLabels = new BlueList();

    /**
     * Each wrap mode's label, by its name (`backdropWraps`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    backdropWrapLabels = new BlueList();

    /**
     * The fit a placement that names none takes (`backdropFits`).
     */
    @type.string
    backdropFit = "";

    /** The wrap a placement that names none takes (`backdropWraps`). */
    @type.string
    backdropWrap = "";

    /** The image centre's offset, in screen widths and heights, of a placement that names none. */
    @type.vec2
    backdropOffset = vec2.create();

    /** The image's scale after fitting, of a placement that names none. */
    @type.vec2
    backdropScale = vec2.create();

    /** The colour, RGBA, shown outside the image in border mode, of a placement that names none. */
    @type.vec4
    backdropColor = vec4.create();

    /**
     * The avatar's debug modes, each its name and its value of `CjsAvatar.DebugMode`
     * (`CjsAvatarFactory.GetDebugModeListData`, `CjsAvatarController.SetDebugMode`). Ours (the
     * avatar's debug draw), named as Carbon's chooser rows name `bloomDebugMode`'s (`Tr2PostProcessRenderer_Blue.cpp:9-19`).
     * Each value must be one of `CjsAvatar.DebugMode`'s: the doll draws every value but `DEBUG_NONE` as `DEBUG_FLAT`.
     * @type {CjsDataFloat[]}
     */
    @type.list("CjsDataFloat")
    debugModes = new BlueList();

    /**
     * Each debug mode's label, by its name (`debugModes`); a name they do not label is its own label.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    debugModeLabels = new BlueList();

    /**
     * The colours, RGBA, a doll's slots draw in the flat debug mode: each slot takes the next, in the doll's slot order,
     * as it is first drawn in the mode, and keeps it while the mode lasts (`CjsAvatarDoll.SetDebugMode`).
     */
    @type.array("vec4")
    debugColors = [];

    /** The texture parameter of a drawn area's effect that the flat debug mode binds to its slot's colour. */
    @type.string
    debugColorMap = "";

    /**
     * What a slot's colour is scaled by, RGB only, on an area whose effect is a file these rows name, each the effect's
     * `res:` path in the catalogue's form (`normalizeResPath`) and the scale; an area no row names takes the colour
     * whole.
     * @type {CjsDataFloat[]}
     */
    @type.list("CjsDataFloat")
    debugColorScales = new BlueList();

    /**
     * The other texture parameters the flat debug mode binds on every drawn area's effect that has them, each the
     * parameter's name and the `res:` path it binds.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    debugTextures = new BlueList();

}
