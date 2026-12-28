import { CjsAvatarNextPartDataFoundation } from "./CjsAvatarNextPartDataFoundation.js";
import { BeClasses } from "#exposure/registry";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import "../data/CjsCharacterDataSex.js";
import { CjsCharacterDataShader } from "../data/CjsCharacterDataShader.js";
import { CjsCharacterDataMorphCorrection } from "../data/CjsCharacterDataMorphCorrection.js";
import "../data/CjsAvatarDataOutput.js";
import "../data/CjsCharacterDataPartGroup.js";
import "../data/CjsCharacterDataMeshDependant.js";
import "../data/CjsCharacterDataBodyCarrier.js";
import { CjsCharacterDataString } from "../data/CjsCharacterDataString.js";
import { CjsCharacterDataTextureRole } from "../data/CjsCharacterDataTextureRole.js";
import "../../../global/data/CjsDataString.js";
import { CjsDataVector2 } from "../../../global/data/CjsDataVector2.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import "../../../global/data/CjsDataFloat.js";
import { CjsAvatarDataTarget } from "../data/CjsAvatarDataTarget.js";
import { CjsAvatarDataOperation } from "../data/CjsAvatarDataOperation.js";
import "../data/CjsAvatarDataBinding.js";
import { CjsAvatarNextDataAnimationLayer } from "./CjsAvatarNextDataAnimationLayer.js";
import { CjsAvatarDataMovementClip } from "../data/CjsAvatarDataMovementClip.js";
import { CjsAvatarDataMovementSequence } from "../data/CjsAvatarDataMovementSequence.js";
import { CjsAvatarDataMovementEmote } from "../data/CjsAvatarDataMovementEmote.js";
import { CjsAvatarDataSculptZone } from "../data/CjsAvatarDataSculptZone.js";
import { CjsAvatarDataSculptZoneMap } from "../data/CjsAvatarDataSculptZoneMap.js";
import { CjsAvatarNextDataSculptControl } from "./CjsAvatarNextDataSculptControl.js";
import { CjsAvatarNextDataSculptGroup } from "./CjsAvatarNextDataSculptGroup.js";
import { CjsAvatarDataSculptDragAxis } from "../data/CjsAvatarDataSculptDragAxis.js";
import "../data/CjsAvatarDataValueRange.js";
import "../data/CjsAvatarDataSection.js";
import "../data/CjsAvatarDataSectionNode.js";
import "../data/CjsAvatarDataSectionField.js";
import { CjsAvatarDataEffectSetup } from "../data/CjsAvatarDataEffectSetup.js";
import { CjsAvatarDataSceneEffect } from "../data/CjsAvatarDataSceneEffect.js";
import { CjsCharacterDataCategory } from "../data/CjsCharacterDataCategory.js";
import { CjsCharacterDataSourceType } from "../data/CjsCharacterDataSourceType.js";
import { CjsCharacterDataSourceRow } from "../data/CjsCharacterDataSourceRow.js";
import "../data/CjsCharacterDataListForm.js";
import "../data/CjsCharacterDataListFormPositional.js";
import "../data/CjsCharacterDataListFormRecords.js";
import { meta, type } from "#schema";
import { blue, IRoot } from "#blue";
import { CjsAvatarNextDataBuildStep } from "./CjsAvatarNextDataBuildStep.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";

/** Rules shared across part types; type-specific rules live on their sets. */
@meta.define({
    name: "CjsAvatarNextLibraryGeneric",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "foundation", meta.READ ],
        [ meta.ATTR, "defaultVariation", meta.READ ],
        [ meta.ATTR, "textureGarmentRoles", meta.READ ],
        [ meta.ATTR, "paletteAreas", meta.READ ],
        [ meta.ATTR, "defaultPalettes", meta.READ ],
        [ meta.ATTR, "sharedPaletteFolder", meta.READ ],
        [ meta.ATTR, "utilityShapeFolder", meta.READ ],
        [ meta.ATTR, "meshDependantVersionPattern", meta.READ ],
        [ meta.ATTR, "defaultTuckStates", meta.READ ],
        [ meta.ATTR, "patternFolder", meta.READ ],
        [ meta.ATTR, "patternSuffix", meta.READ ],
        [ meta.ATTR, "targetOrder", meta.READ ],
        [ meta.ATTR, "coverageClears", meta.READ ],
        [ meta.ATTR, "coverageClearOperation", meta.READ ],
        [ meta.ATTR, "neutralLayers", meta.READ ],
        [ meta.ATTR, "neutralOperation", meta.READ ],
        [ meta.ATTR, "coverageChannel", meta.READ ],
        [ meta.ATTR, "colorizedOperation", meta.READ ],
        [ meta.ATTR, "colorizedPlainOperation", meta.READ ],
        [ meta.ATTR, "patternOperation", meta.READ ],
        [ meta.ATTR, "operations", meta.READ ],
        [ meta.ATTR, "textureEncodings", meta.READ ],
        [ meta.ATTR, "medianAlphaStride", meta.READ ],
        [ meta.ATTR, "textureAtlasParameter", meta.READ ],
        [ meta.ATTR, "materialMaps", meta.READ ],
        [ meta.ATTR, "materialOperation", meta.READ ],
        [ meta.ATTR, "swapEffectSetups", meta.READ ],
        [ meta.ATTR, "v5Effects", meta.READ ],
        [ meta.ATTR, "spaceReflections", meta.READ ],
        [ meta.ATTR, "feetSoles", meta.READ ],
        [ meta.ATTR, "soleBones", meta.READ ],
        [ meta.ATTR, "morphNameSuffix", meta.READ ],
        [ meta.ATTR, "additiveBlendMode", meta.READ ],
        [ meta.ATTR, "animationLayers", meta.READ ],
        [ meta.ATTR, "movementStatesFile", meta.READ ],
        [ meta.ATTR, "movementGroup", meta.READ ],
        [ meta.ATTR, "movementMaxAliasCount", meta.READ ],
        [ meta.ATTR, "movementStartState", meta.READ ],
        [ meta.ATTR, "movementBone", meta.READ ],
        [ meta.ATTR, "movementPoseOrder", meta.READ ],
        [ meta.ATTR, "movementUpdateThrottle", meta.READ ],
        [ meta.ATTR, "movementStateVariable", meta.READ ],
        [ meta.ATTR, "movementTurnVariable", meta.READ ],
        [ meta.ATTR, "movementRequestVariable", meta.READ ],
        [ meta.ATTR, "movementRotationVariable", meta.READ ],
        [ meta.ATTR, "movementHandOverVariable", meta.READ ],
        [ meta.ATTR, "movementBlendVariable", meta.READ ],
        [ meta.ATTR, "movementClipEvent", meta.READ ],
        [ meta.ATTR, "movementClipBlendTime", meta.READ ],
        [ meta.ATTR, "movementClipVariable", meta.READ ],
        [ meta.ATTR, "movementSequenceVariable", meta.READ ],
        [ meta.ATTR, "movementSequenceCallback", meta.READ ],
        [ meta.ATTR, "movementClipCallback", meta.READ ],
        [ meta.ATTR, "movementSaveSequence", meta.READ ],
        [ meta.ATTR, "movementLoadSequence", meta.READ ],
        [ meta.ATTR, "movementClips", meta.READ ],
        [ meta.ATTR, "movementSequences", meta.READ ],
        [ meta.ATTR, "movementEmotes", meta.READ ],
        [ meta.ATTR, "sculptZoneMaps", meta.READ ],
        [ meta.ATTR, "sculptZones", meta.READ ],
        [ meta.ATTR, "sculptPattern", meta.READ ],
        [ meta.ATTR, "sculptOverlayEffect", meta.READ ],
        [ meta.ATTR, "sculptZoneMapParameter", meta.READ ],
        [ meta.ATTR, "sculptPatternParameter", meta.READ ],
        [ meta.ATTR, "sculptZoneParameter", meta.READ ],
        [ meta.ATTR, "sculptPositionParameter", meta.READ ],
        [ meta.ATTR, "sculptOverlayParameters", meta.READ ],
        [ meta.ATTR, "sculptMorphPattern", meta.READ ],
        [ meta.ATTR, "sculptMorphDirections", meta.READ ],
        [ meta.ATTR, "sculptRange", meta.READ ],
        [ meta.ATTR, "sculptDragScale", meta.READ ],
        [ meta.ATTR, "sculptDragAxes", meta.READ ],
        [ meta.ATTR, "sculptControls", meta.READ ],
        [ meta.ATTR, "sculptGroups", meta.READ ],
        [ meta.ATTR, "sculptFittingGroup", meta.READ ],
        [ meta.ATTR, "garmentRegion", meta.READ ],
        [ meta.ATTR, "garmentDiffuseMap", meta.READ ],
        [ meta.ATTR, "garmentSurfaceMaps", meta.READ ],
        [ meta.ATTR, "garmentSupportMaps", meta.READ ],
        [ meta.ATTR, "textureRoles", meta.READ ],
        [ meta.ATTR, "textureRegions", meta.READ ],
        [ meta.ATTR, "textureAtlas", meta.READ ],
        [ meta.ATTR, "textureAtlasTolerance", meta.READ ],
        [ meta.ATTR, "textureGarmentMaps", meta.READ ],
        [ meta.ATTR, "meshCopyShare", meta.READ ],
        [ meta.ATTR, "meshCopyPositionScale", meta.READ ],
        [ meta.ATTR, "meshReplaceShare", meta.READ ],
        [ meta.ATTR, "morphCorrections", meta.READ ],
        [ meta.ATTR, "sourceRoots", meta.READ ],
        [ meta.ATTR, "sourceExcludes", meta.READ ],
        [ meta.ATTR, "sourceTypes", meta.READ ],
        [ meta.ATTR, "sourceRows", meta.READ ],
        [ meta.ATTR, "sourceBlackPatterns", meta.READ ],
        [ meta.ATTR, "sourceTagNames", meta.READ ],
        [ meta.ATTR, "sourceStaticNames", meta.READ ],
        [ meta.ATTR, "sourceListForms", meta.READ ],
        [ meta.ATTR, "categories", meta.READ ],
        [ meta.ATTR, "areaShaders", meta.READ ],
        [ meta.ATTR, "bakeOrder", meta.READ ],
        [ meta.ATTR, "buildOrder", meta.READ ]
    ]
})
export class CjsAvatarNextLibraryGeneric extends IRoot
{
    /** Foundation construction rules shared by both sexes. */
    @type.object.embed("CjsAvatarNextPartDataFoundation")
    foundation = new CjsAvatarNextPartDataFoundation();

    /** The part types in the order their layers composite, by the library's member names. */
    @type.string.array()
    bakeOrder = [
        "eyes",
        "skin",
        "aging",
        "tattoo",
        "eyebrows",
        "scarring",
        "freckles",
        "blush",
        "eyeshadow",
        "eyeliner",
        "lipstick",
        "augmentations",
        "hair",
        "bodyAugmentation",
        "beard",
        "armLeft",
        "armRight",
        "scars",
        "glasses",
        "earsLow",
        "earsHigh",
        "ears",
        "nose",
        "lips",
        "chin",
        "brow",
        "mask",
        "bottomUnderwear",
        "topUnderwear",
        "bottomMiddle",
        "topMiddle",
        "bottomOuter",
        "feet",
        "topOuter",
        "outer"
    ];

    /**
     * The build steps in the order the avatar factory runs them. A step with part types is run by the build class
     * their Sets name; a step with none names its own.
     */
    @type.list("CjsAvatarNextDataBuildStep")
    buildOrder = [
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            partTypes: [ "archetype", "eyelashes" ],
            reads: [
                Object.assign(new CjsDataString(), { name: "carriers", value: "sceneInputs" }),
                Object.assign(new CjsDataString(), { name: "head", value: "sceneInputs" }),
                Object.assign(new CjsDataString(), { name: "brow", value: "sceneInputs" }),
                Object.assign(new CjsDataString(), { name: "head", value: "parts.beard" }),
                Object.assign(new CjsDataString(), { name: "head", value: "foundation.supportBindings" }),
                Object.assign(new CjsDataString(), { name: "brow", value: "parts.eyebrows" }),
                Object.assign(new CjsDataString(), { name: "brow", value: "foundation.supportBindings" })
            ]
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            partTypes: [
                "skin",
                "eyes",
                "eyebrows",
                "blush",
                "freckles",
                "aging",
                "scarring",
                "scars",
                "tattoo",
                "augmentations",
                "bodyAugmentation",
                "armLeft",
                "armRight",
                "eyeshadow",
                "eyeliner",
                "lipstick",
                "bottomUnderwear",
                "topUnderwear",
                "bottomMiddle",
                "topMiddle"
            ]
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            buildClass: "CjsAvatarBuildDrape",
            reads: [
                Object.assign(new CjsDataString(), { name: "dependants", value: "sceneInputs" }),
                Object.assign(new CjsDataString(), {
                    name: "dependants",
                    value: "foundation.supportBindings"
                })
            ]
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            partTypes: [ "bottomOuter", "feet", "topOuter", "outer" ],
            partModels: true,
            partModelRequired: true,
            reads: [
                Object.assign(new CjsDataString(), { name: "", value: "sceneInputs" }),
                Object.assign(new CjsDataString(), { name: "", value: "foundation.supportBindings" })
            ]
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            buildClass: "CjsAvatarBuildSole"
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            partTypes: [ "hair" ],
            partModels: true,
            meshesFirst: true,
            reads: [
                Object.assign(new CjsDataString(), { name: "", value: "sceneInputs" }),
                Object.assign(new CjsDataString(), { name: "", value: "foundation.supportBindings" })
            ]
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            partTypes: [ "glasses", "earsLow", "earsHigh", "ears", "nose", "lips", "chin", "brow", "mask" ],
            partModels: true,
            meshesFirst: true,
            partModelRequired: true,
            reads: [
                Object.assign(new CjsDataString(), { name: "", value: "sceneInputs" }),
                Object.assign(new CjsDataString(), { name: "", value: "foundation.supportBindings" })
            ]
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            partTypes: [ "beard" ],
            partEffects: true,
            reads: [ Object.assign(new CjsDataString(), { name: "", value: "foundation.supportBindings" }) ]
        }),
        Object.assign(new CjsAvatarNextDataBuildStep(), {
            buildClass: "CjsAvatarBuildMorph"
        })
    ];

    /**
     * The variation a recipe entry or a `.type` means when it names none: the two match when their variations, this
     * one standing for an empty one, are equal without case.
     */
    @type.string
    defaultVariation = "v0";

    /**
     * The texture role each garment map draws as, by the map it gives (`name`): a role's suffix (`value`). A map draws
     * as the entry for its map whose suffix ends its name (`comp_body_mn`, a masked normal), else as that map's first
     * (`detail` is `l`, colourised through `zone`, `z`; `normal`, `specular` and `cutMask` are `n`, `s` and `m`;
     * `twist` is `tn`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    textureGarmentRoles = [
        {
            "name": "detail",
            "value": "l"
        },
        {
            "name": "zone",
            "value": "z"
        },
        {
            "name": "normal",
            "value": "n"
        },
        {
            "name": "normal",
            "value": "mn"
        },
        {
            "name": "twist",
            "value": "tn"
        },
        {
            "name": "specular",
            "value": "s"
        },
        {
            "name": "cutMask",
            "value": "m"
        }
    ].map(value => CjsDataString.from(value));

    /**
     * The colour areas a palette file sets, by the ending of its name: the first entry whose `name` ends the file's
     * name, its `value` a mask of areas 1 to 3 in x, y and z. An entry named "" is the rest.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    paletteAreas = [
        {
            "name": "_a",
            "value": [
                1,
                0,
                0,
                0
            ]
        },
        {
            "name": "_bc",
            "value": [
                0,
                1,
                1,
                0
            ]
        },
        {
            "name": "",
            "value": [
                1,
                1,
                1,
                0
            ]
        }
    ].map(value => CjsDataVector4.from(value));

    /** The palette names an option takes, in order, when none is chosen and its colour variants name none. */
    @type.string.array()
    defaultPalettes = [
        "default",
        "default_a"
    ];

    /** The folder of a part type's category that holds its shared palettes (the `shared` and `variant` rules). */
    @type.string
    sharedPaletteFolder = "colors";

    /**
     * The folder, below the sex's root, a metadata modifier entry names to be a utility shape (a fitting morph) rather
     * than a part (`utilityshapes/tucktopshape`). The catalogue decodes each entry by it (`CjsAvatarDataMgr.decodeModifier`).
     */
    @type.string
    utilityShapeFolder = "utilityshapes";

    /**
     * The pattern whose first group in a dependant model's path, below its folder, is its version (`v1/tuck.black` is 1);
     * a model that does not match is version 0.
     */
    @type.string
    meshDependantVersionPattern = "^v(\\d+)/";

    /**
     * The tuck state names of a garment that owns no mesh dependant: its one untucked state
     * (`CjsAvatarDataMgr.ListTuckStateNames`).
     */
    @type.string.array()
    defaultTuckStates = [
        "standard"
    ];

    /** The folder a palette's named pattern texture lies in. */
    @type.string
    patternFolder = "res:/graphics/character/patterns/";

    /** What follows a pattern's name, lower-cased, in its texture's file name. */
    @type.string
    patternSuffix = "_z.dds";

    /**
     * The composed targets after the foundation, in binding order, each with its rules.
     * @type {CjsAvatarDataTarget[]}
     */
    @type.list("CjsAvatarDataTarget")
    targetOrder = [
        {
            "target": "SKIN",
            "binding": "skin",
            "whenSelected": true,
            "reads": [],
            "outputs": [
                {
                    "name": "skinHead",
                    "region": "head",
                    "channel": "DiffuseMap",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": false,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy",
                    "alphaFrom": "texture"
                },
                {
                    "name": "skinBody",
                    "region": "body",
                    "channel": "DiffuseMap",
                    "size": [
                        2048,
                        2048
                    ],
                    "mips": false,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy",
                    "alphaFrom": "texture"
                }
            ]
        },
        {
            "target": "SURFACE",
            "binding": "surface",
            "whenSelected": true,
            "reads": [],
            "channels": [
                "NormalMap",
                "SpecularMap"
            ],
            "outputs": [
                {
                    "name": "surfaceHeadNormal",
                    "region": "head",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy"
                },
                {
                    "name": "surfaceHeadSpecular",
                    "region": "head",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy"
                },
                {
                    "name": "surfaceBodyNormal",
                    "region": "body",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        2048,
                        2048
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy"
                },
                {
                    "name": "surfaceBodySpecular",
                    "region": "body",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        2048,
                        2048
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy"
                }
            ]
        },
        {
            "target": "EYES",
            "binding": "eyes",
            "whenSelected": false,
            "reads": [],
            "channels": [
                "DiffuseMap",
                "NormalMap",
                "SpecularMap"
            ],
            "outputs": [
                {
                    "name": "eyesDiffuse",
                    "region": "eyes",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": false,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy"
                },
                {
                    "name": "eyesNormal",
                    "region": "eyes",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": false,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "CopyNormal"
                },
                {
                    "name": "eyesSpecular",
                    "region": "eyes",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": false,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "foundation",
                    "baseOperation": "Copy"
                }
            ]
        },
        {
            "target": "HEAD",
            "binding": "head",
            "whenSelected": false,
            "reads": [
                "SKIN"
            ],
            "outputs": [
                {
                    "name": "headDiffuse",
                    "region": "head",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "skinHead",
                    "baseType": "output",
                    "baseOperation": "Copy"
                },
                {
                    "name": "browDiffuse",
                    "region": "head",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "eyebrows",
                    "baseType": "partType",
                    "baseOperation": "ColorizedCopy",
                    "laterParts": true
                },
                {
                    "name": "lashesDiffuse",
                    "region": "head",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": false,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "ColorizedCopy"
                },
                {
                    "name": "hairDiffuse",
                    "region": "hair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "hairNormal",
                    "region": "hair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "hairSpecular",
                    "region": "hair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "hairScalp",
                    "region": "head",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "hair",
                    "baseType": "partType",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "beardLength",
                    "region": "head",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "beard",
                    "baseType": "partType",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE"
                },
                {
                    "name": "glassesBodyDiffuse",
                    "region": "glassesBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesBodyNormal",
                    "region": "glassesBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesBodySpecular",
                    "region": "glassesBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesHeadDiffuse",
                    "region": "glassesHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesHeadNormal",
                    "region": "glassesHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesHeadSpecular",
                    "region": "glassesHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesHairDiffuse",
                    "region": "glassesHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesHairNormal",
                    "region": "glassesHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesHairSpecular",
                    "region": "glassesHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesAccDiffuse",
                    "region": "glassesAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesAccNormal",
                    "region": "glassesAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "glassesAccSpecular",
                    "region": "glassesAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowBodyDiffuse",
                    "region": "earsLowBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowBodyNormal",
                    "region": "earsLowBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowBodySpecular",
                    "region": "earsLowBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowHeadDiffuse",
                    "region": "earsLowHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowHeadNormal",
                    "region": "earsLowHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowHeadSpecular",
                    "region": "earsLowHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowHairDiffuse",
                    "region": "earsLowHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowHairNormal",
                    "region": "earsLowHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowHairSpecular",
                    "region": "earsLowHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowAccDiffuse",
                    "region": "earsLowAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowAccNormal",
                    "region": "earsLowAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsLowAccSpecular",
                    "region": "earsLowAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighBodyDiffuse",
                    "region": "earsHighBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighBodyNormal",
                    "region": "earsHighBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighBodySpecular",
                    "region": "earsHighBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighHeadDiffuse",
                    "region": "earsHighHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighHeadNormal",
                    "region": "earsHighHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighHeadSpecular",
                    "region": "earsHighHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighHairDiffuse",
                    "region": "earsHighHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighHairNormal",
                    "region": "earsHighHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighHairSpecular",
                    "region": "earsHighHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighAccDiffuse",
                    "region": "earsHighAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighAccNormal",
                    "region": "earsHighAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHighAccSpecular",
                    "region": "earsHighAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsBodyDiffuse",
                    "region": "earsBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsBodyNormal",
                    "region": "earsBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsBodySpecular",
                    "region": "earsBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHeadDiffuse",
                    "region": "earsHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHeadNormal",
                    "region": "earsHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHeadSpecular",
                    "region": "earsHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHairDiffuse",
                    "region": "earsHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHairNormal",
                    "region": "earsHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsHairSpecular",
                    "region": "earsHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsAccDiffuse",
                    "region": "earsAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsAccNormal",
                    "region": "earsAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "earsAccSpecular",
                    "region": "earsAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseBodyDiffuse",
                    "region": "noseBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseBodyNormal",
                    "region": "noseBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseBodySpecular",
                    "region": "noseBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseHeadDiffuse",
                    "region": "noseHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseHeadNormal",
                    "region": "noseHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseHeadSpecular",
                    "region": "noseHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseHairDiffuse",
                    "region": "noseHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseHairNormal",
                    "region": "noseHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseHairSpecular",
                    "region": "noseHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseAccDiffuse",
                    "region": "noseAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseAccNormal",
                    "region": "noseAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "noseAccSpecular",
                    "region": "noseAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsBodyDiffuse",
                    "region": "lipsBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsBodyNormal",
                    "region": "lipsBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsBodySpecular",
                    "region": "lipsBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsHeadDiffuse",
                    "region": "lipsHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsHeadNormal",
                    "region": "lipsHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsHeadSpecular",
                    "region": "lipsHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsHairDiffuse",
                    "region": "lipsHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsHairNormal",
                    "region": "lipsHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsHairSpecular",
                    "region": "lipsHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsAccDiffuse",
                    "region": "lipsAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsAccNormal",
                    "region": "lipsAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "lipsAccSpecular",
                    "region": "lipsAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinBodyDiffuse",
                    "region": "chinBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinBodyNormal",
                    "region": "chinBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinBodySpecular",
                    "region": "chinBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinHeadDiffuse",
                    "region": "chinHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinHeadNormal",
                    "region": "chinHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinHeadSpecular",
                    "region": "chinHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinHairDiffuse",
                    "region": "chinHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinHairNormal",
                    "region": "chinHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinHairSpecular",
                    "region": "chinHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinAccDiffuse",
                    "region": "chinAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinAccNormal",
                    "region": "chinAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "chinAccSpecular",
                    "region": "chinAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browBodyDiffuse",
                    "region": "browBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browBodyNormal",
                    "region": "browBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browBodySpecular",
                    "region": "browBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browHeadDiffuse",
                    "region": "browHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browHeadNormal",
                    "region": "browHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browHeadSpecular",
                    "region": "browHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browHairDiffuse",
                    "region": "browHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browHairNormal",
                    "region": "browHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browHairSpecular",
                    "region": "browHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browAccDiffuse",
                    "region": "browAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browAccNormal",
                    "region": "browAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "browAccSpecular",
                    "region": "browAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskBodyDiffuse",
                    "region": "maskBody",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskBodyNormal",
                    "region": "maskBody",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskBodySpecular",
                    "region": "maskBody",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        1024
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskHeadDiffuse",
                    "region": "maskHead",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskHeadNormal",
                    "region": "maskHead",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskHeadSpecular",
                    "region": "maskHead",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        1024,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskHairDiffuse",
                    "region": "maskHair",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskHairNormal",
                    "region": "maskHair",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskHairSpecular",
                    "region": "maskHair",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskAccDiffuse",
                    "region": "maskAcc",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskAccNormal",
                    "region": "maskAcc",
                    "channel": "NormalMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                },
                {
                    "name": "maskAccSpecular",
                    "region": "maskAcc",
                    "channel": "SpecularMap",
                    "compressRole": "pack",
                    "size": [
                        512,
                        512
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "baseType": "none",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE",
                    "neutral": true
                }
            ]
        },
        {
            "target": "BODY",
            "binding": "body",
            "whenSelected": false,
            "reads": [
                "SKIN"
            ],
            "outputs": [
                {
                    "name": "bodyDiffuse",
                    "region": "body",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        2048
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "skinBody",
                    "baseType": "output",
                    "baseOperation": "Copy"
                },
                {
                    "name": "bodyCutMask",
                    "region": "body",
                    "channel": "CutMaskMap",
                    "compressRole": "mask",
                    "size": [
                        2048,
                        2048
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "dynamic:/color/1,1,1,1",
                    "baseType": "path",
                    "baseOperation": "SimpleOpaque"
                },
                {
                    "name": "drapeDiffuse",
                    "region": "body",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        2048
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "topMiddle",
                    "baseType": "partType",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE"
                },
                {
                    "name": "tuckDiffuse",
                    "region": "body",
                    "channel": "DiffuseMap",
                    "compressRole": "colour",
                    "size": [
                        2048,
                        2048
                    ],
                    "mips": true,
                    "clearColor": [
                        0,
                        0,
                        0,
                        0
                    ],
                    "base": "topMiddle",
                    "baseType": "partType",
                    "baseOperation": "",
                    "renderingMode": "RM_OPAQUE"
                }
            ]
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataTarget, value));

    /**
     * What a part type that clears under its coverage (`CjsAvatarDataPartType.coverageClear`) draws first into each
     * channel: the texture by channel name.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    coverageClears = [
        {
            "name": "NormalMap",
            "value": "dynamic:/color/0.5,0.5,1,1"
        },
        {
            "name": "SpecularMap",
            "value": "dynamic:/color/0,0,0,1"
        }
    ].map(value => CjsDataString.from(value));

    /** The operation a coverage clear (`coverageClears`) draws with. */
    @type.string
    coverageClearOperation = "CoverageClear";

    /**
     * What an output marked `neutral` draws, over the whole output, when no layer draws into it: the texture by channel
     * name.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    neutralLayers = [
        {
            "name": "DiffuseMap",
            "value": "dynamic:/color/0,0,0,0"
        },
        {
            "name": "NormalMap",
            "value": "dynamic:/color/0.5,0.5,0,1"
        },
        {
            "name": "SpecularMap",
            "value": "dynamic:/color/0,0,0,0"
        }
    ].map(value => CjsDataString.from(value));

    /** The operation a neutral layer (`neutralLayers`) draws with. */
    @type.string
    neutralOperation = "Simple";

    /**
     * The channel (a map role's property) whose map, in each region of an item, is its coverage: the map whose alpha a
     * covered map, a coverage clear and a palette's specular draw through (`CjsAvatarSources.getMapLayers`). Of the
     * region's maps in it, the one drawn with `colorizedOperation` is taken first, else the one drawn with any.
     */
    @type.string
    coverageChannel = "DiffuseMap";

    /**
     * The map role operation that colourises: a map drawn with it is colourised through its region's zone map in the
     * part's colours (`CjsAvatarSources.getMapLayers`).
     */
    @type.string
    colorizedOperation = "Colorized";

    /** The operation a `colorizedOperation` map draws with when its region has no zone map or its part no colours. */
    @type.string
    colorizedPlainOperation = "Simple";

    /** The operation a `colorizedOperation` map draws with when its part's palette is patterned. */
    @type.string
    patternOperation = "Patterned";

    /**
     * The compositing operations a layer names, each its effect and how a layer binds to it, keyed by `name`
     * (`CjsAvatarCompositor`).
     * @type {CjsAvatarDataOperation[]}
     */
    @type.list("CjsAvatarDataOperation")
    operations = [
        {
            "name": "Simple",
            "effect": "res:/graphics/effect/utility/compositing/simpleblit.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                },
                {
                    "name": "MaskMap",
                    "value": "coverage"
                },
                {
                    "name": "MaskMap",
                    "value": "texture"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                },
                {
                    "name": "MaskReverseUV",
                    "value": "MaskMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "Texture"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                },
                {
                    "name": "maskmap",
                    "value": "MaskMap"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                },
                {
                    "name": "MultAlpha",
                    "value": 0
                },
                {
                    "name": "texture_blitAsNormal",
                    "value": 0
                }
            ]
        },
        {
            "name": "CoverageClear",
            "effect": "res:/graphics/effect/utility/compositing/simpleblit.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "coverage",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                },
                {
                    "name": "MaskMap",
                    "value": "coverage"
                },
                {
                    "name": "MaskMap",
                    "value": "texture"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                },
                {
                    "name": "MaskReverseUV",
                    "value": "MaskMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "MaskMap"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                },
                {
                    "name": "maskmap",
                    "value": "MaskMap"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                },
                {
                    "name": "MultAlpha",
                    "value": 0
                },
                {
                    "name": "texture_blitAsNormal",
                    "value": 0
                }
            ]
        },
        {
            "name": "SimpleOpaque",
            "effect": "res:/graphics/effect/utility/compositing/simpleblit.fx",
            "renderingMode": "RM_OPAQUE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                },
                {
                    "name": "MaskMap",
                    "value": "coverage"
                },
                {
                    "name": "MaskMap",
                    "value": "texture"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                },
                {
                    "name": "MaskReverseUV",
                    "value": "MaskMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "Texture"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                },
                {
                    "name": "maskmap",
                    "value": "MaskMap"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                },
                {
                    "name": "MultAlpha",
                    "value": 0
                },
                {
                    "name": "texture_blitAsNormal",
                    "value": 0
                }
            ]
        },
        {
            "name": "Copy",
            "effect": "res:/graphics/effect/utility/compositing/copyblit.fx",
            "renderingMode": "RM_OPAQUE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "Texture"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                }
            ],
            "floats": [
                {
                    "name": "AlphaMultiplier",
                    "value": 1
                },
                {
                    "name": "texture_blitAsNormal",
                    "value": 0
                }
            ],
            "alpha": "AlphaMultiplier"
        },
        {
            "name": "CopyNormal",
            "effect": "res:/graphics/effect/utility/compositing/copyblit.fx",
            "renderingMode": "RM_OPAQUE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "Texture"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                }
            ],
            "floats": [
                {
                    "name": "AlphaMultiplier",
                    "value": 1
                },
                {
                    "name": "texture_blitAsNormal",
                    "value": 1
                }
            ],
            "alpha": "AlphaMultiplier"
        },
        {
            "name": "Colorized",
            "effect": "res:/graphics/effect/utility/compositing/colorizedblit.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "DetailMap",
                    "value": "texture"
                },
                {
                    "name": "ZoneMap",
                    "value": "zone"
                },
                {
                    "name": "OverlayMap",
                    "value": "dynamic:/color/0,0,0,0",
                    "valueType": "path"
                },
                {
                    "name": "MaskMap",
                    "value": "dynamic:/color/0,0,0,0",
                    "valueType": "path"
                }
            ],
            "cutouts": [
                {
                    "name": "DetailReverseUV",
                    "value": "DetailMap"
                },
                {
                    "name": "ZoneReverseUV",
                    "value": "ZoneMap"
                },
                {
                    "name": "OverlayReverseUV",
                    "value": "OverlayMap"
                },
                {
                    "name": "MaskReverseUV2",
                    "value": "MaskMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "DetailMap"
                }
            ],
            "encodings": [
                {
                    "name": "zonemap",
                    "value": "ZoneMap"
                },
                {
                    "name": "detailmap",
                    "value": "DetailMap"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                },
                {
                    "name": "UseMask",
                    "value": 0
                },
                {
                    "name": "overlaymap_L8",
                    "value": 0
                },
                {
                    "name": "overlaymap_L8A8",
                    "value": 0
                },
                {
                    "name": "maskmap_L8",
                    "value": 0
                },
                {
                    "name": "maskmap_L8A8",
                    "value": 0
                }
            ],
            "colours": [
                "Color1",
                "Color2",
                "Color3"
            ],
            "weight": "Strength"
        },
        {
            "name": "ColorizedCopy",
            "effect": "res:/graphics/effect/utility/compositing/colorizedcopyblit.fx",
            "renderingMode": "RM_OPAQUE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "DetailMap",
                    "value": "texture"
                },
                {
                    "name": "ZoneMap",
                    "value": "zone"
                },
                {
                    "name": "OverlayMap",
                    "value": "dynamic:/color/0,0,0,0",
                    "valueType": "path"
                },
                {
                    "name": "MaskMap",
                    "value": "dynamic:/color/0,0,0,0",
                    "valueType": "path"
                }
            ],
            "cutouts": [
                {
                    "name": "DetailReverseUV",
                    "value": "DetailMap"
                },
                {
                    "name": "ZoneReverseUV",
                    "value": "ZoneMap"
                },
                {
                    "name": "OverlayReverseUV",
                    "value": "OverlayMap"
                },
                {
                    "name": "MaskReverseUV2",
                    "value": "MaskMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "DetailMap"
                }
            ],
            "encodings": [
                {
                    "name": "zonemap",
                    "value": "ZoneMap"
                },
                {
                    "name": "detailmap",
                    "value": "DetailMap"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                },
                {
                    "name": "UseMask",
                    "value": 0
                },
                {
                    "name": "overlaymap_L8",
                    "value": 0
                },
                {
                    "name": "overlaymap_L8A8",
                    "value": 0
                },
                {
                    "name": "maskmap_L8",
                    "value": 0
                },
                {
                    "name": "maskmap_L8A8",
                    "value": 0
                }
            ],
            "colours": [
                "Color1",
                "Color2",
                "Color3"
            ]
        },
        {
            "name": "ColorizedMasked",
            "effect": "res:/graphics/effect/utility/compositing/colorizedblit.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "mask",
            "textures": [
                {
                    "name": "DetailMap",
                    "value": "texture"
                },
                {
                    "name": "ZoneMap",
                    "value": "zone"
                },
                {
                    "name": "OverlayMap",
                    "value": "dynamic:/color/0,0,0,0",
                    "valueType": "path"
                },
                {
                    "name": "MaskMap",
                    "value": "mask"
                }
            ],
            "cutouts": [
                {
                    "name": "DetailReverseUV",
                    "value": "DetailMap"
                },
                {
                    "name": "ZoneReverseUV",
                    "value": "ZoneMap"
                },
                {
                    "name": "OverlayReverseUV",
                    "value": "OverlayMap"
                },
                {
                    "name": "MaskReverseUV2",
                    "value": "MaskMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "DetailMap"
                }
            ],
            "encodings": [
                {
                    "name": "zonemap",
                    "value": "ZoneMap"
                },
                {
                    "name": "detailmap",
                    "value": "DetailMap"
                },
                {
                    "name": "maskmap",
                    "value": "MaskMap"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                },
                {
                    "name": "UseMask",
                    "value": 1
                },
                {
                    "name": "overlaymap_L8",
                    "value": 0
                },
                {
                    "name": "overlaymap_L8A8",
                    "value": 0
                }
            ],
            "colours": [
                "Color1",
                "Color2",
                "Color3"
            ]
        },
        {
            "name": "BlitIntoAlphaWithZones",
            "effect": "res:/graphics/effect/utility/compositing/blitintoalphawithzones.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "mask",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                },
                {
                    "name": "MaskMap",
                    "value": "mask"
                },
                {
                    "name": "ZoneMap",
                    "value": "zone"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                },
                {
                    "name": "MaskReverseUV",
                    "value": "MaskMap"
                },
                {
                    "name": "ZoneReverseUV",
                    "value": "ZoneMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "Texture"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                },
                {
                    "name": "maskmap",
                    "value": "MaskMap"
                },
                {
                    "name": "zonemap",
                    "value": "ZoneMap"
                }
            ],
            "floats": [],
            "gloss": "Color1"
        },
        {
            "name": "Twist",
            "effect": "res:/graphics/effect/utility/compositing/twistnormalblit.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "Texture"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                }
            ]
        },
        {
            "name": "MaskedNormal",
            "effect": "res:/graphics/effect/utility/compositing/maskednormalblit.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "Texture",
                    "value": "texture"
                }
            ],
            "cutouts": [
                {
                    "name": "TextureReverseUV",
                    "value": "Texture"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "Texture"
                }
            ],
            "encodings": [
                {
                    "name": "texture",
                    "value": "Texture"
                }
            ],
            "floats": [
                {
                    "name": "Strength",
                    "value": 1
                }
            ]
        },
        {
            "name": "Patterned",
            "effect": "res:/graphics/effect/utility/compositing/patternblit.fx",
            "renderingMode": "RM_ALPHA_ADDITIVE",
            "regionRole": "texture",
            "textures": [
                {
                    "name": "DetailMap",
                    "value": "texture"
                },
                {
                    "name": "ZoneMap",
                    "value": "zone"
                },
                {
                    "name": "OverlayMap",
                    "value": "dynamic:/color/0,0,0,0",
                    "valueType": "path"
                },
                {
                    "name": "PatternMap",
                    "value": "pattern"
                }
            ],
            "cutouts": [
                {
                    "name": "DetailReverseUV",
                    "value": "DetailMap"
                },
                {
                    "name": "ZoneReverseUV",
                    "value": "ZoneMap"
                },
                {
                    "name": "OverlayReverseUV",
                    "value": "OverlayMap"
                }
            ],
            "bounds": [
                {
                    "name": "SourceUVs",
                    "value": "DetailMap"
                }
            ],
            "encodings": [
                {
                    "name": "zonemap",
                    "value": "ZoneMap"
                },
                {
                    "name": "detailmap",
                    "value": "DetailMap"
                },
                {
                    "name": "patternmap",
                    "value": "PatternMap"
                }
            ],
            "floats": [
                {
                    "name": "overlaymap_L8",
                    "value": 0
                },
                {
                    "name": "overlaymap_L8A8",
                    "value": 0
                }
            ],
            "patternColours": [
                "PatternColor1",
                "PatternColor2",
                "PatternColor3"
            ],
            "patternAreas": [
                "Color2",
                "Color3"
            ],
            "patternTransform": "PatternTransform",
            "patternRotation": "PatternRotation"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataOperation, value));

    /**
     * The encoding flag suffixes a compositing effect reads (`name`, as `_L8`) and the pixel formats, by
     * `PixelFormat` name (`value`), that set each: a flag is 1 for a texture of a listed format, else 0. A suffix
     * repeats for each of its formats.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    textureEncodings = [
        {
            "name": "_L8",
            "value": "PIXEL_FORMAT_R8_UNORM"
        },
        {
            "name": "_L8",
            "value": "PIXEL_FORMAT_R16_UNORM"
        },
        {
            "name": "_L8A8",
            "value": "PIXEL_FORMAT_R8G8_UNORM"
        },
        {
            "name": "_L8A8",
            "value": "PIXEL_FORMAT_R16G16_UNORM"
        }
    ].map(value => CjsDataString.from(value));

    /** The grid step, in texels, over which an output's base takes the median alpha of a layer's texture. */
    @type.uint32
    medianAlphaStride = 16;

    /** The parameter whose rect places an area in the character atlas (`textureAtlas`), which area setup rewrites. */
    @type.string
    textureAtlasParameter = "TransformUV0";

    /**
     * The texture parameters a built area samples as full colour: a single- or two-channel texture there (a format of
     * `textureEncodings`) is drawn into a full-colour copy, which the parameter binds instead.
     */
    @type.string.array()
    materialMaps = [
        "SpecularMap"
    ];

    /** The operation a `materialMaps` texture's full-colour copy is drawn with. */
    @type.string
    materialOperation = "Copy";

    /**
     * The setup an area whose effect a row of `meshDependantEffects`, `bodyEffects` or `garmentEffects` replaces takes
     * for the effect it then draws, keyed by that path (`effect`): the lookups and values the effect samples that the
     * area's own file, authored for another effect, does not hold (`CjsAvatarBuildLayer.swapEffects`). An effect no row
     * keys takes none.
     * @type {import("../data/CjsAvatarDataEffectSetup.js").CjsAvatarDataEffectSetup[]}
     */
    @type.list("CjsAvatarDataEffectSetup")
    swapEffectSetups = [
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx",
            "textures": [
                {
                    "name": "FresnelLookupMap",
                    "resFilePath": "res:/texture/global/brdflibrary.dds"
                }
            ],
            "parameters": [
                {
                    "name": "Material2SpecularFactors",
                    "value": [
                        3,
                        0,
                        1,
                        1
                    ]
                },
                {
                    "name": "Material2SpecularCurve",
                    "value": [
                        50,
                        300,
                        0.2,
                        10
                    ]
                },
                {
                    "name": "Material2SpecularColor",
                    "value": [
                        3,
                        3,
                        3,
                        1
                    ]
                },
                {
                    "name": "Material2LibraryID",
                    "value": [
                        10,
                        23,
                        26,
                        0
                    ]
                }
            ]
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single.fx",
            "textures": [
                {
                    "name": "BeckmannLookup",
                    "resFilePath": "res:/texture/global/beckmannspecular.dds"
                }
            ],
            "parameters": []
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataEffectSetup, value));

    /**
     * The V5 entry each shipped effect an area draws takes while the character is handed V5 scene inputs
     * (`CjsAvatar.SceneInputs`, `CjsAvatarBuildLayer.pickSceneEntries`), keyed by the shipped path after any swap above
     * (`effect`); an area in its mesh's transparent list takes the row's `transparentEntry`. An effect no row keys keeps
     * its file.
     * @type {CjsAvatarDataSceneEffect[]}
     */
    @type.list("CjsAvatarDataSceneEffect")
    v5Effects = [
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/eyeshader.fx",
            "entry": "res:/graphics/effect/cjs/interior/eyeshader.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/eyeshader.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/eyewetnessshader.fx",
            "entry": "res:/graphics/effect/cjs/interior/eyewetnessshader.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/eyewetnessshader.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/eyewetnessshader_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/eyewetnessshader_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/eyewetnessshader_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/glassshader.fx",
            "entry": "res:/graphics/effect/cjs/interior/glassshader.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/glassshader.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/portraitbasic.fx",
            "entry": "res:/graphics/effect/cjs/interior/portraitbasic.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/portraitbasic.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdf.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdf.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdf_transparent.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdflinear.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear_transparent.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarhair.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarhair.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarhair.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarhair_detailed.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarhair_detailed_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdf_detailed.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdf_detailed.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdf_detailed.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdouble.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdouble.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdouble.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfdoublelinear_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdflinear_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear_transparent_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdflinear_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear_transparent.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdflinear_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdflinear_transparent_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatar.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatar.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatar.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/auraavatar.fx",
            "entry": "res:/graphics/effect/cjs/interior/auraavatar.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/auraavatar.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/auraavatar2.fx",
            "entry": "res:/graphics/effect/cjs/interior/auraavatar2.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/auraavatar2.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/eyeshader_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/eyeshader_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/eyeshader_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/eyeshader_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/eyeshader_fast.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/eyeshader_fast.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/eyeshader_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/eyeshader_fast_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/eyeshader_fast_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/glassshader_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/glassshader_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/glassshader_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/glassshader_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/glassshader_fast.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/glassshader_fast.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/glassshader_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/glassshader_fast_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/glassshader_fast_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/glassshadercellcube.fx",
            "entry": "res:/graphics/effect/cjs/interior/glassshadercellcube.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/glassshadercellcube.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/invisibleavatar.fx",
            "entry": "res:/graphics/effect/cjs/interior/invisibleavatar.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/invisibleavatar.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/materialcollapsed.fx",
            "entry": "res:/graphics/effect/cjs/interior/materialcollapsed.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/materialcollapsed.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/portraitbasic_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/portraitbasic_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/portraitbasic_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/portraitbasicadditive.fx",
            "entry": "res:/graphics/effect/cjs/interior/portraitbasicadditive.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/portraitbasicadditive.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double_transparent_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_double_transparent_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarbrdfsinglepassskin_single_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarfurshells.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarfurshells.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarfurshells.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarfurshells_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarfurshells_fast.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarfurshells_fast.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarfurshells_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarfurshells_fast.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarfurshells_fast.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarhair_detailed_fast.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed_fast.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed_fast.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarhair_detailed_fast_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed_fast.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_detailed_fast.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarhair_dxt5n.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_dxt5n.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarhair_dxt5n.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatarskin.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatarskin.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatarskin.fx"
        },
        {
            "effect": "res:/graphics/effect/managed/interior/avatar/skinnedavatartattoobrdf.fx",
            "entry": "res:/graphics/effect/cjs/interior/skinnedavatartattoobrdf.fx",
            "transparentEntry": "res:/graphics/effect/cjs/interior/skinnedavatartattoobrdf.fx"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataSceneEffect, value));

    /**
     * The environment reflection response each consumer group's effects take on the V5 entries
     * (`CjsAvatarBuildLayer.addConsumers`), keyed by group (`name`): the skin entries' `MaterialSpaceReflection`, the
     * garment weight, the roughness at full and at zero gloss, and the reflectance at normal incidence. A group no row
     * keys takes none, and adds no reflection.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    spaceReflections = [
        {
            "name": "headSkinMeshes",
            "value": [
                0,
                0.12,
                0.52,
                0.028
            ]
        },
        {
            "name": "bodyCarriers",
            "value": [
                0,
                0.12,
                0.52,
                0.028
            ]
        },
        {
            "name": "garment",
            "value": [
                1,
                0.035,
                0.34,
                0.065
            ]
        }
    ].map(value => CjsDataVector4.from(value));

    /**
     * Each shoe item's sole, by `<part type>/<item folder>` (its variations alike): [lift, pitch], the metres its soles
     * lift the body (the hips' rise that stands it on them) and the degrees its heel tips the foot toe down
     * (`CjsAvatarBuildSole`). An item with no row, or no worn shoes, stands flat.
     *
     * Ours: Carbon ships no sole data, and shipped feet metadata holds none.
     * @type {CjsDataVector2[]}
     */
    @type.list("CjsDataVector2")
    feetSoles = [];

    /**
     * The bones a sole moves (`CjsAvatar._ApplySole`), each its name and [x, y, z, role]: role 0, the bone the lift
     * offsets, along the axis in its parent's space; role 1, a bone the pitch turns about the axis in its own space;
     * role -1, a bone the pitch turns back by as much, so the toes stay flat.
     *
     * Ours: the rig's names and axes, data so no code names a bone.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    soleBones = [
        {
            "name": "Hips",
            "value": [
                0,
                1,
                0,
                0
            ]
        },
        {
            "name": "LeftFoot",
            "value": [
                0,
                0.0911,
                -0.9958,
                1
            ]
        },
        {
            "name": "RightFoot",
            "value": [
                0,
                0.0911,
                -0.9958,
                1
            ]
        },
        {
            "name": "LeftToeBase",
            "value": [
                0.0911,
                0,
                -0.9958,
                -1
            ]
        },
        {
            "name": "RightToeBase",
            "value": [
                0.0911,
                0,
                -0.9958,
                -1
            ]
        }
    ].map(value => CjsDataVector4.from(value));

    /** The pattern a morph target's name loses to give the name it is weighted by (`fatShape2` is `fatShape`). */
    @type.string
    morphNameSuffix = "\\d+$";

    /**
     * Whether a character's named animation layers blend additively over the base layer (`SetAdditiveBlendMode`):
     * one value, as Carbon has one `m_additiveMode` per `Tr2GrannyAnimation` (`Tr2GrannyAnimation.h:235`).
     */
    @type.boolean
    additiveBlendMode = true;

    /**
     * Each sex's animation layers, the base layer's included: the graph each is read from and the values it is played
     * with (`CjsAvatarDataMgr.GetAnimationData`).
     * @type {CjsAvatarDataAnimationLayer[]}
     */
    @type.list("CjsAvatarNextDataAnimationLayer")
    animationLayers = [
        {
            "sex": "female",
            "layer": "",
            "graph": "res:/animation_gstate/gstate/charactercreator_gstate_female_master.gsf",
            "clips": [
                "Base_Animations/FullBody",
                "Base_Animations/CloseUp"
            ],
            "files": [
                "res:/animation/portraitcreator/female/common/female_walk.gr2",
                "res:/animation_gstate/female/granny/female_idletowalk_l180.gr2",
                "res:/animation_gstate/female/granny/female_walktoidle.gr2",
                "res:/animation_gstate/female/granny/fem_emote_turns.gr2"
            ],
            "clip": ""
        },
        {
            "sex": "female",
            "layer": "1face",
            "graph": "res:/animation_gstate/gstate/charactercreator_gstate_female_master.gsf",
            "clips": [
                "Female/FaceEmotions"
            ],
            "clip": "Female_Additive_Face_Relaxed_03",
            "mask": "Female/Face",
            "parameters": "CharacterRoot/Controls",
            "amount": "EmotionsAmount",
            "base": "Female/Female_Additive_Face_Default_03"
        },
        {
            "sex": "female",
            "layer": "2breath",
            "graph": "res:/animation_gstate/gstate/charactercreator_gstate_female_master.gsf",
            "clips": [
                "Female/FemBreathing"
            ],
            "clip": "",
            "mask": "Female/NoEyes",
            "parameters": "CharacterRoot/Controls",
            "amount": "BreathingAmount",
            "base": "Female/Female_Additive_Face_Default_03"
        },
        {
            "sex": "female",
            "layer": "3mouth%02u",
            "graph": "res:/animation_gstate/gstate/female_gstate_speech_03.gsf",
            "blends": "Female/Visemes",
            "controlParamEnabled": true,
            "controlParam": 0.5,
            "loopCount": 1,
            "baseControlParam": 0.5
        },
        {
            "sex": "male",
            "layer": "",
            "graph": "res:/animation_gstate/gstate/charactercreator_gstate_male_master.gsf",
            "clips": [
                "BaseAnimationsMale/FullBodyMale",
                "BaseAnimationsMale/CloseUpMale"
            ],
            "files": [
                "res:/animation/portraitcreator/male/common/male_walk.gr2",
                "res:/animation_gstate/male/granny/male_walktostop.gr2"
            ],
            "exclude": [
                "FullBodyMale/Male_Fidget_WeightShift"
            ],
            "clip": ""
        },
        {
            "sex": "male",
            "layer": "1face",
            "graph": "res:/animation_gstate/gstate/charactercreator_gstate_male_master.gsf",
            "clips": [
                "Male/FaceEmotions"
            ],
            "clip": "Male_Additive_Face_Relaxed_03",
            "mask": "Male/Face",
            "parameters": "CharacterRoot/Controls",
            "amount": "EmotionsAmount",
            "base": "Male/Male_Additive_Face_Default_03"
        },
        {
            "sex": "male",
            "layer": "2breath",
            "graph": "res:/animation_gstate/gstate/charactercreator_gstate_male_master.gsf",
            "clips": [
                "Male/Breathing"
            ],
            "clip": "",
            "mask": "Male/NoEyes",
            "parameters": "CharacterRoot/Controls",
            "amount": "BreathingAmount",
            "base": "Male/Male_Additive_Face_Default_03"
        },
        {
            "sex": "male",
            "layer": "3mouth%02u",
            "graph": "res:/animation_gstate/gstate/male_master_gstate.gsf",
            "blends": "Male/Visemes",
            "controlParamEnabled": true,
            "controlParam": 0.5,
            "loopCount": 1,
            "baseControlParam": 0.5
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarNextDataAnimationLayer, value));

    /**
     * The movement states file: its groups' static states, each with its speed, heading and transitions
     * (`CjsAvatarDataMgr.LoadMovementData`), read through resMan.
     */
    @type.path
    movementStatesFile = "res:/animation/movementstates.yaml";

    /** The group of the movement states file the character's states are read from (`MOVING`). */
    @type.string
    movementGroup = "MOVING";

    /** The most YAML aliases the movement states file may use (its transitions share values through them). */
    @type.uint32
    movementMaxAliasCount = 1024;

    /**
     * The movement state the character starts in, its state machine's start state (`Tr2StateMachine::m_startState`,
     * `Tr2StateMachine.h:46`): a static state of the file with a loop clip (`IDLE`).
     */
    @type.string
    movementStartState = "IDLE";

    /**
     * The bone a movement clip's root motion is read from (`CjsAvatarActionCarry`): the pelvis, which a turning start
     * moves and a stop clip moves with its root.
     */
    @type.string
    movementBone = "Hips";

    /** The pose order of the movement's cross-fade among the avatar's pose producers (`CjsAvatarActionCrossFade`). */
    @type.int32
    movementPoseOrder = -10;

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
    movementStateVariable = "MovementState";

    /** The movement controller's variable that holds the turn requested, in degrees. */
    @type.string
    movementTurnVariable = "MovementTurn";

    /** The movement controller's trigger variable: 1 for a request not yet taken, set back to 0 by the transition taking it. */
    @type.string
    movementRequestVariable = "MovementRequest";

    /** The movement controller's variable a transition sets to its `executeRotation`, which the next state's carry turns by. */
    @type.string
    movementRotationVariable = "MovementRotation";

    /**
     * The movement controller's variable a transition sets to 1 as it starts and a state sets back to 0, which the
     * transition hands over on. A transition held to its clip stays active once it hands over, and starts again only
     * when its hand-over condition fails (`Tr2StateMachineState.cpp:190-203`), so the condition must fail on its way in.
     */
    @type.string
    movementHandOverVariable = "MovementHandOver";

    /**
     * The movement controller's variable a transition sets to the seconds the fade into its destination's loop takes
     * as it hands over (`CjsAvatarActionCrossFade.blendVariable`): its blend time when it plays a clip, whose last frame
     * the loop's first does not meet, 0 when it plays none, as its own fade covers the switch.
     */
    @type.string
    movementBlendVariable = "MovementBlend";

    /**
     * The controller event a pick of another base-layer clip fires on the avatar's controllers
     * (`CjsAvatar.HandleControllerEvent`), whose handler on the movement controller fades the pose into the clip picked.
     */
    @type.string
    movementClipEvent = "BaseClipPicked";

    /**
     * Seconds the fade into a base-layer clip picked takes (`movementClipEvent`). Ours, a setting: no Carbon door
     * and no content blend a pick. The creator graphs' machines hold `AnyTransitionDuration` 0.25, but none sets
     * `AllowAnyTransition`, so that value is likely the editor's default rather than authored.
     */
    @type.float32
    movementClipBlendTime = 0.25;

    /**
     * The movement controller's variable holding a base-layer clip picked while a transition clip held: its place
     * among the base layer's clip choices plus one, 0 for none (`CjsAvatarController.SetAnimationLayerClip`). Read and
     * set back to 0 when the next loop starts (`movementClipCallback`).
     */
    @type.string
    movementClipVariable = "MovementClip";

    /**
     * The movement controller's variable holding a sequence asked for while a transition clip held: its place among
     * the sex's sequences plus one, 0 for none (`CjsAvatarController.PlayMovementSequence`). Read and set back to 0
     * when the next loop starts (`movementSequenceCallback`).
     */
    @type.string
    movementSequenceVariable = "MovementSequence";

    /**
     * The controller callback every movement loop fires first as it starts (`Tr2ActionCallback`), which the avatar
     * controller registers (`Tr2Controller::RegisterCallback`) to start a sequence that waited for a held transition
     * clip (`movementSequenceVariable`). It comes before the loop's fade keeps the avatar's place, so a sequence that
     * starts at home cuts there rather than fading across.
     */
    @type.string
    movementSequenceCallback = "MovementStartWaitingSequence";

    /**
     * The controller callback every movement loop fires last as it starts, after it plays its clip (`Tr2ActionCallback`),
     * which the avatar controller registers to play a base-layer clip that waited for a held transition clip
     * (`movementClipVariable`) in place of the loop's.
     */
    @type.string
    movementClipCallback = "MovementPlayWaitingClip";

    /** The movement sequence a host plays when it saves a character (`exit`); "" for none. */
    @type.string
    movementSaveSequence = "exit";

    /** The movement sequence a host plays when it loads a character (`enter`); "" for none. */
    @type.string
    movementLoadSequence = "enter";

    /**
     * Each sex's movement clips: each state's loop and each transition's clip (`CjsAvatarDataMgr.GetMovementData`).
     * @type {import("../data/CjsAvatarDataMovementClip.js").CjsAvatarDataMovementClip[]}
     */
    @type.list("CjsAvatarDataMovementClip")
    movementClips = [
        {
            "sex": "female",
            "state": "IDLE",
            "fromState": "",
            "executeRotation": 0,
            "clip": ""
        },
        {
            "sex": "female",
            "state": "FORWARD",
            "fromState": "",
            "executeRotation": 0,
            "clip": "female_walk"
        },
        {
            "sex": "female",
            "state": "FORWARD",
            "fromState": "IDLE",
            "executeRotation": 180,
            "clip": "female_idletowalk_l180"
        },
        {
            "sex": "female",
            "state": "IDLE",
            "fromState": "FORWARD",
            "executeRotation": 0,
            "clip": "female_walktoidle"
        },
        {
            "sex": "male",
            "state": "IDLE",
            "fromState": "",
            "executeRotation": 0,
            "clip": ""
        },
        {
            "sex": "male",
            "state": "FORWARD",
            "fromState": "",
            "executeRotation": 0,
            "clip": "male_walk"
        },
        {
            "sex": "male",
            "state": "IDLE",
            "fromState": "FORWARD",
            "executeRotation": 0,
            "clip": "male_walktostop"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataMovementClip, value));

    /**
     * Each sex's named movement sequences (`CjsAvatarController.PlayMovementSequence`).
     * @type {import("../data/CjsAvatarDataMovementSequence.js").CjsAvatarDataMovementSequence[]}
     */
    @type.list("CjsAvatarDataMovementSequence")
    movementSequences = [
        {
            "sex": "female",
            "name": "exit",
            "startsAtHome": false,
            "offset": [
                0,
                0
            ],
            "offsetYaw": 0,
            "steps": [
                {
                    "time": 0,
                    "state": "FORWARD",
                    "turn": 170
                },
                {
                    "time": 5.4,
                    "state": "IDLE",
                    "turn": 0
                }
            ]
        },
        {
            "sex": "female",
            "name": "enter",
            "startsAtHome": true,
            "offset": [
                0,
                -6.313
            ],
            "offsetYaw": 0,
            "steps": [
                {
                    "time": 0,
                    "state": "FORWARD",
                    "turn": 0
                },
                {
                    "time": 3,
                    "state": "IDLE",
                    "turn": 0
                }
            ]
        },
        {
            "sex": "male",
            "name": "exit",
            "startsAtHome": false,
            "offset": [
                0,
                0
            ],
            "offsetYaw": 0,
            "steps": [
                {
                    "time": 0,
                    "state": "FORWARD",
                    "turn": 170
                },
                {
                    "time": 3,
                    "state": "IDLE",
                    "turn": 0
                }
            ]
        },
        {
            "sex": "male",
            "name": "enter",
            "startsAtHome": true,
            "offset": [
                0,
                -6.231
            ],
            "offsetYaw": 0,
            "steps": [
                {
                    "time": 0,
                    "state": "FORWARD",
                    "turn": 0
                },
                {
                    "time": 3,
                    "state": "IDLE",
                    "turn": 0
                }
            ]
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataMovementSequence, value));

    /**
     * Each sex's emotes: states the character passes through and is handed back from (`CjsAvatarBuildMovement`).
     * @type {import("../data/CjsAvatarDataMovementEmote.js").CjsAvatarDataMovementEmote[]}
     */
    @type.list("CjsAvatarDataMovementEmote")
    movementEmotes = [
        {
            "sex": "female",
            "name": "EMOTE",
            "fromState": "IDLE",
            "returnState": "IDLE",
            "graph": "res:/animation_gstate/gstate/female_master_gstate.gsf",
            "source": "Default/Idle",
            "emote": "Default/Emote"
        },
        {
            "sex": "male",
            "name": "EMOTE",
            "fromState": "IDLE",
            "returnState": "IDLE",
            "graph": "res:/animation_gstate/gstate/male_master_gstate.gsf",
            "source": "Default/Idle",
            "emote": "Default/Emote"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataMovementEmote, value));

    /**
     * Each sculpt region, in order (`head`, `body`): its zone map, whose texels name the zone under the pointer
     * (`CjsAvatarDataMgr.GetSculptZoneData`), and the consumer group whose areas the region is (`CjsAvatarSculptOverlay`,
     * `CjsAvatarSculptPick`).
     * @type {CjsAvatarDataSculptZoneMap[]}
     */
    @type.list("CjsAvatarDataSculptZoneMap")
    sculptZoneMaps = [
        {
            "name": "head",
            "zoneMap": "res:/graphics/character/global/facesetup/sculptzones.png",
            "consumer": "headSkinMeshes"
        },
        {
            "name": "body",
            "zoneMap": "res:/graphics/character/global/facesetup/bodysculptzones.png",
            "consumer": "bodyCarriers"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataSculptZoneMap, value));

    /**
     * Every sculpt zone of every region: its value in its region's zone map, the colour its texels are written in and
     * the sculpt location it selects.
     * @type {CjsAvatarDataSculptZone[]}
     */
    @type.list("CjsAvatarDataSculptZone")
    sculptZones = [
        {
            "region": "head",
            "value": 10,
            "color": [
                10,
                255,
                10
            ],
            "location": "Nose"
        },
        {
            "region": "head",
            "value": 20,
            "color": [
                20,
                255,
                20
            ],
            "location": "NoseTip"
        },
        {
            "region": "head",
            "value": 30,
            "color": [
                30,
                255,
                30
            ],
            "location": "Nostrils"
        },
        {
            "region": "head",
            "value": 40,
            "color": [
                40,
                255,
                40
            ],
            "location": "CheeksUpper"
        },
        {
            "region": "head",
            "value": 50,
            "color": [
                50,
                255,
                50
            ],
            "location": "Jaw"
        },
        {
            "region": "head",
            "value": 60,
            "color": [
                60,
                255,
                60
            ],
            "location": "Chin"
        },
        {
            "region": "head",
            "value": 70,
            "color": [
                70,
                255,
                70
            ],
            "location": "MouthCorner"
        },
        {
            "region": "head",
            "value": 80,
            "color": [
                80,
                255,
                80
            ],
            "location": "LowerLip"
        },
        {
            "region": "head",
            "value": 91,
            "color": [
                91,
                255,
                91
            ],
            "location": "UpperLip"
        },
        {
            "region": "head",
            "value": 101,
            "color": [
                101,
                255,
                101
            ],
            "location": "InnerBrow"
        },
        {
            "region": "head",
            "value": 111,
            "color": [
                111,
                255,
                111
            ],
            "location": "OuterBrow"
        },
        {
            "region": "head",
            "value": 120,
            "color": [
                120,
                255,
                120
            ],
            "location": "Ears"
        },
        {
            "region": "head",
            "value": 130,
            "color": [
                130,
                255,
                130
            ],
            "location": "Eyes"
        },
        {
            "region": "head",
            "value": 141,
            "color": [
                141,
                255,
                141
            ],
            "location": "CheeksMiddle"
        },
        {
            "region": "head",
            "value": 150,
            "color": [
                150,
                255,
                150
            ],
            "location": "NoseBone"
        },
        {
            "region": "head",
            "value": 170,
            "color": [
                170,
                255,
                170
            ],
            "location": "EyesOuter"
        },
        {
            "region": "head",
            "value": 180,
            "color": [
                180,
                255,
                180
            ],
            "location": "JawCheek"
        },
        {
            "region": "body",
            "value": 10,
            "color": [
                10,
                255,
                10
            ],
            "location": "Legs"
        },
        {
            "region": "body",
            "value": 20,
            "color": [
                20,
                255,
                20
            ],
            "location": "Abs"
        },
        {
            "region": "body",
            "value": 30,
            "color": [
                30,
                255,
                30
            ],
            "location": "Pelvis"
        },
        {
            "region": "body",
            "value": 40,
            "color": [
                40,
                255,
                40
            ],
            "location": "Shoulders"
        },
        {
            "region": "body",
            "value": 50,
            "color": [
                50,
                255,
                50
            ],
            "location": "Chest"
        },
        {
            "region": "body",
            "value": 60,
            "color": [
                60,
                255,
                60
            ],
            "location": "Feet"
        },
        {
            "region": "body",
            "value": 70,
            "color": [
                70,
                255,
                70
            ],
            "location": "Neck"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataSculptZone, value));

    /**
     * The pattern the sculpt zone highlight draws over the zone under the pointer, per sex and region: a `res:` path
     * with `{sex}` standing for the sex's name and `{region}` for the region's (`sculptZoneMaps`), resolved by
     * `CjsAvatarDataMgr.GetSculptData`. It is the vein atlas `facesetup/<sex>_<region>_fx.png`, mapped once across the
     * region's texture coordinates (`sculptOverlayParameters` gives `SculptingTexture` tiling 1, shift 0). The effect's
     * `HexGridMap` (`sculptPatternParameter`) takes it despite that parameter's name: the shipped hex tile
     * `facesetup/sculptgrid.png` is not the highlight's pattern (decided 2026-11-22).
     */
    @type.string
    sculptPattern = "res:/graphics/character/global/facesetup/{sex}_{region}_fx.png";

    /** The effect the sculpt zone highlight draws each region with (`CjsAvatarSculptOverlay`): a `res:` path. */
    @type.path
    sculptOverlayEffect = "res:/graphics/effect/managed/interior/avatar/sculptingoverlay.fx";

    /** The highlight effect's texture parameter that takes the region's zone map. */
    @type.string
    sculptZoneMapParameter = "ZoneMap";

    /** The highlight effect's texture parameter that takes the pattern (`sculptPattern`). */
    @type.string
    sculptPatternParameter = "HexGridMap";

    /**
     * The highlight effect's Vector4 parameter whose w is the shown zone's value / 255: the effect lights where its zone
     * map's red equals it. Its x, y and z keep their value (`sculptOverlayParameters`, else the effect's authored one).
     */
    @type.string
    sculptZoneParameter = "SculptingZoneColor";

    /**
     * The highlight effect's Vector4 parameter whose x, y and z are the pressed point in world space. Its w (the
     * pointer's radius) keeps its value (`sculptOverlayParameters`, else the effect's authored one).
     */
    @type.string
    sculptPositionParameter = "SculptingMousePos";

    /**
     * Values the highlight effects take over the effect's authored ones, each a Vector4 parameter by name. Empty: the
     * shipped effect draws with its authored values.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    sculptOverlayParameters = [
        {
            "name": "SculptingTexture",
            "value": [
                1,
                0,
                0,
                0
            ]
        },
        {
            "name": "SculptingZoneColor",
            "value": [
                1,
                1,
                1,
                0
            ]
        },
        {
            "name": "SculptingMousePos",
            "value": [
                0,
                0,
                0,
                0.06
            ]
        }
    ].map(value => CjsDataVector4.from(value));

    /**
     * The name of a sculpt location's morph for one drag direction, with `{location}` standing for the location
     * (`NoseTip`) and `{direction}` for the direction (`up`): `NoseTip_upShape`. Meshes spell the names in their own
     * case, so a name is matched without case (`CjsAvatarDataMgr.GetSculptMorphData`).
     */
    @type.string
    sculptMorphPattern = "{location}_{direction}Shape";

    /** The drag directions a sculpt location's morphs are named for (`sculptMorphPattern`), in order. */
    @type.string.array()
    sculptMorphDirections = [
        "up",
        "down",
        "left",
        "right"
    ];

    /**
     * How far a sculpt weight may go either way while the sculpt is not held to the sculpt limits
     * (`CjsAvatarController.characterSculptRestricted`): every morph's weight lies in -range to range. The shipped data
     * says 1; it is configured by changing the data.
     */
    @type.float32
    sculptRange = 1;

    /**
     * The morph weight one canvas pixel of sculpt drag moves a drag axis's value by (`sculptDragAxes`;
     * `CjsAvatarController.GetSculptDragWeightData`). Ours: the creator's rate is not known.
     */
    @type.float64
    sculptDragScale = 0.006666666666666667;

    /**
     * The axes a sculpt drag moves a location's morphs along, each its two drag directions (`sculptMorphDirections`)
     * and how the pointer moves it (`CjsAvatarController.GetSculptDragWeightData`).
     * @type {CjsAvatarDataSculptDragAxis[]}
     */
    @type.list("CjsAvatarDataSculptDragAxis")
    sculptDragAxes = [
        {
            "name": "vertical",
            "direction": "up",
            "negativeDirection": "down",
            "drag": [
                0,
                -1
            ],
            "oneModeDrag": [
                -1,
                -1
            ]
        },
        {
            "name": "horizontal",
            "direction": "right",
            "negativeDirection": "left",
            "drag": [
                1,
                0
            ],
            "oneModeDrag": [
                1,
                0
            ]
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarDataSculptDragAxis, value));

    /**
     * The whole-body sculpt controls (the creator's Shape step: Weight, Muscularity), each the morphs it drives
     * (`CjsAvatarController.SetSculptControl`).
     * @type {CjsAvatarDataSculptControl[]}
     */
    @type.list("CjsAvatarNextDataSculptControl")
    sculptControls = [
        {
            "name": "weight",
            "morph": "fatshape",
            "negativeMorph": "thinshape"
        },
        {
            "name": "muscularity",
            "morph": "muscularshape",
            "negativeMorph": ""
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarNextDataSculptControl, value));

    /**
     * The groups the body's other sculpt morphs are listed in, in order (`CjsAvatarFactory.ListMorphNames`).
     * @type {CjsAvatarDataSculptGroup[]}
     */
    @type.list("CjsAvatarNextDataSculptGroup")
    sculptGroups = [
        {
            "name": "face",
            "pattern": "^[A-Z][A-Za-z]*_[a-z]+Shape$",
            "exclude": "Eye(Patch|Missing)"
        },
        {
            "name": "body",
            "pattern": "^[a-z]",
            "exclude": ""
        },
        {
            "name": "eyes",
            "pattern": "Eye(Patch|Missing)Shape$",
            "exclude": ""
        },
        {
            "name": "other",
            "pattern": "",
            "exclude": ""
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsAvatarNextDataSculptGroup, value));

    /** The name of the group of the morphs only fitted meshes carry (garments, hair), which the worn items weight. */
    @type.string
    sculptFittingGroup = "fitting";

    /** The composed target region ordinary garment areas bind. Today's generic's, read in place. */
    @type.string
    garmentRegion = "body";

    /** The ordinary garment's composed diffuse parameter. Today's generic's, read in place. */
    @type.string
    garmentDiffuseMap = "DiffuseMap";

    /** The parameters an ordinary garment's surface binds together. Today's generic's, read in place. */
    @type.string.array()
    garmentSurfaceMaps = [
        "NormalMap",
        "SpecularMap"
    ];

    /** The support maps a part fitted to the head takes from the foundation. Today's generic's, read in place. */
    @type.string.array()
    garmentSupportMaps = [
        "CutMaskMap"
    ];

    /**
     * The paper doll texture roles: what a map whose name ends in a suffix is (its property, operation, the role it is
     * an input of, replace or add, whether it draws through its option's diffuse coverage). Today's generic's
     * (`CjsCharacterGeneric.textureRoles`), read in place from the shipped generic; with the four members below it is
     * the set the catalogue reads every map name by (`CjsAvatarDataMgr.GetTextureRoleSet`).
     * @type {CjsCharacterDataTextureRole[]}
     */
    @type.list("CjsCharacterDataTextureRole")
    textureRoles = [
        {
            "name": "d",
            "families": [
                {
                    "str": "comp"
                }
            ],
            "property": "DiffuseMap",
            "channels": [
                {
                    "name": "rgb",
                    "value": "colour"
                },
                {
                    "name": "a",
                    "value": "coverage"
                }
            ],
            "operation": "Simple",
            "inputOf": "",
            "plan": "replace",
            "covered": false,
            "source": "simpleblit (res:/graphics/effect/utility/compositing/simpleblit.fx): RGB = Texture.rgb, SRC_ALPHA/INV_SRC_ALPHA; DiffuseMap, the character effects' texture parameter",
            "derived": "its alpha is coverage: matches the look Graphene's earlier character view drew"
        },
        {
            "name": "l",
            "families": [
                {
                    "str": "colorize"
                },
                {
                    "str": "comp"
                }
            ],
            "property": "DiffuseMap",
            "channels": [
                {
                    "name": "rgb",
                    "value": "detail, multiplied by the colour areas"
                },
                {
                    "name": "a",
                    "value": "coverage (UseMask 0 keeps the detail's alpha)"
                }
            ],
            "operation": "Colorized",
            "inputOf": "",
            "plan": "replace",
            "covered": false,
            "source": "colorizedblit D (res:/graphics/effect/utility/compositing/colorizedblit.fx)",
            "derived": "drawn as it is (Simple) without a zone map or palette; comp_body_l is a garment detail: matches the look Graphene's earlier character view drew"
        },
        {
            "name": "z",
            "families": [
                {
                    "str": "colorize"
                }
            ],
            "property": "DiffuseMap",
            "channels": [
                {
                    "name": "r",
                    "value": "colour area 1 weight"
                },
                {
                    "name": "g",
                    "value": "colour area 2 weight"
                },
                {
                    "name": "b",
                    "value": "colour area 3 weight"
                },
                {
                    "name": "a",
                    "value": "where colourising applies"
                }
            ],
            "operation": "",
            "inputOf": "l",
            "plan": "replace",
            "covered": false,
            "source": "colorizedblit Z, and its one-channel compact zone decode (res:/graphics/effect/utility/compositing/colorizedblit.fx)"
        },
        {
            "name": "comp_z",
            "families": [
                {
                    "str": "comp"
                }
            ],
            "property": "DiffuseMap",
            "channels": [
                {
                    "name": "r",
                    "value": "colour area 1 weight"
                },
                {
                    "name": "g",
                    "value": "colour area 2 weight"
                },
                {
                    "name": "b",
                    "value": "colour area 3 weight"
                },
                {
                    "name": "a",
                    "value": "where colourising applies"
                }
            ],
            "operation": "",
            "inputOf": "",
            "plan": "replace",
            "covered": false,
            "source": "the colorizedblit Z decode (res:/graphics/effect/utility/compositing/colorizedblit.fx); every head tattoo folder holds one `comp_head_z` beside its `projection.proj` (resource index)",
            "derived": "provisional: the zone of the head tattoo's bake, which is its colourised detail (no source states it): matches the look Graphene's earlier character view drew; every head tattoo's is a 16x16 map of one texel selecting colour area 1 everywhere (all 115, both sexes)"
        },
        {
            "name": "n",
            "families": [
                {
                    "str": "comp"
                }
            ],
            "property": "NormalMap",
            "channels": [
                {
                    "name": "rgb",
                    "value": "normal (or two-channel: R = X, A = Y, Z rebuilt)"
                }
            ],
            "operation": "Simple",
            "inputOf": "",
            "plan": "replace",
            "covered": true,
            "source": "covered SimpleBlit replacement (res:/graphics/effect/utility/compositing/simpleblit.fx); RGB at 4k, LA at base (the shipped PNGs' colour types)",
            "derived": "the coverage is the option's own diffuse: matches the look Graphene's earlier character view drew"
        },
        {
            "name": "s",
            "families": [
                {
                    "str": "comp"
                },
                {
                    "str": "colorize"
                }
            ],
            "property": "SpecularMap",
            "channels": [
                {
                    "name": "rgba",
                    "value": "specular (LA at base, RGBA in some variations)"
                }
            ],
            "operation": "Simple",
            "inputOf": "",
            "plan": "replace",
            "covered": true,
            "source": "LA versus RGBA (the shipped PNGs: LA at base, RGBA in some variations); SpecularMap, the character effects' texture parameter",
            "derived": "drawn by simpleblit, through the option's diffuse coverage as n; colorize_body_s is a boot's only specular: matches the look Graphene's earlier character view drew"
        },
        {
            "name": "tn",
            "families": [
                {
                    "str": "comp"
                }
            ],
            "property": "NormalMap",
            "channels": [
                {
                    "name": "rg",
                    "value": "signed XY perturbation, (2 * value - 1) * strength / 2 (two-channel: A gives Y)"
                }
            ],
            "operation": "Twist",
            "inputOf": "",
            "plan": "add",
            "covered": false,
            "source": "twistnormalblit (res:/graphics/effect/utility/compositing/twistnormalblit.fx), two passes ONE/ONE ADD then REV_SUBTRACT, destination alpha kept"
        },
        {
            "name": "mn",
            "families": [
                {
                    "str": "comp"
                }
            ],
            "property": "NormalMap",
            "channels": [
                {
                    "name": "rg",
                    "value": "normal XY, Z rebuilt"
                },
                {
                    "name": "b",
                    "value": "coverage"
                }
            ],
            "operation": "MaskedNormal",
            "inputOf": "",
            "plan": "replace",
            "covered": false,
            "source": "maskednormalblit (res:/graphics/effect/utility/compositing/maskednormalblit.fx): XY = 2 * rg - 1, alpha = b * strength; SRC_ALPHA/INV_SRC_ALPHA, destination alpha kept"
        },
        {
            "name": "m",
            "families": [
                {
                    "str": "comp"
                }
            ],
            "property": "CutMaskMap",
            "channels": [
                {
                    "name": "rgb",
                    "value": "black"
                },
                {
                    "name": "a",
                    "value": "where the body is cut"
                }
            ],
            "operation": "Simple",
            "inputOf": "",
            "plan": "replace",
            "covered": false,
            "source": "black RGB, variable alpha (the shipped comp_body_m.png files), drawn through alpha onto a white target; CutMaskMap, the character effects' texture parameter",
            "derived": "the white target and a simpleblit: matches the look Graphene's earlier character view drew"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsCharacterDataTextureRole, value));

    /**
     * The regions a texture file name can carry (`head`, `body`, `hair`, `acc`). Today's generic's.
     * @type {CjsCharacterDataString[]}
     */
    @type.list("CjsCharacterDataString")
    textureRegions = [
        {
            "str": "head"
        },
        {
            "str": "body"
        },
        {
            "str": "hair"
        },
        {
            "str": "acc"
        }
    ].map(value => CjsCharacterDataString.from(value));

    /**
     * Where each region sits in the character atlas, as an area's `TransformUV0` places it: [u0, v0, u1, v1] by region.
     * Today's generic's.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    textureAtlas = [
        {
            "name": "body",
            "value": [
                0,
                0,
                0.5,
                1
            ]
        },
        {
            "name": "head",
            "value": [
                0.5,
                0,
                1,
                0.5
            ]
        },
        {
            "name": "hair",
            "value": [
                0.5,
                0.5,
                0.75,
                1
            ]
        },
        {
            "name": "acc",
            "value": [
                0.75,
                0.5,
                1,
                1
            ]
        }
    ].map(value => CjsDataVector4.from(value));

    /** How far an authored rect may lie outside an atlas region and still be placed in it. Today's generic's. */
    @type.float64
    textureAtlasTolerance = 0.001;

    /**
     * The garment map names, by the map they give (`detail`, `zone`, `normal`, `twist`, `specular`, `cutMask`), one name
     * per entry, searched in order. Today's generic's.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    textureGarmentMaps = [
        {
            "name": "detail",
            "value": "colorize_body_l"
        },
        {
            "name": "detail",
            "value": "comp_body_l"
        },
        {
            "name": "detail",
            "value": "comp_body_d"
        },
        {
            "name": "detail",
            "value": "_l"
        },
        {
            "name": "detail",
            "value": "colorize_body_d"
        },
        {
            "name": "detail",
            "value": "<part>_d"
        },
        {
            "name": "zone",
            "value": "colorize_body_z"
        },
        {
            "name": "normal",
            "value": "comp_body_n"
        },
        {
            "name": "normal",
            "value": "<part>_n"
        },
        {
            "name": "normal",
            "value": "_n"
        },
        {
            "name": "normal",
            "value": "colorize_body_n"
        },
        {
            "name": "normal",
            "value": "<part>_body_n"
        },
        {
            "name": "normal",
            "value": "comp_body_mn"
        },
        {
            "name": "normal",
            "value": "*_n"
        },
        {
            "name": "twist",
            "value": "comp_body_tn"
        },
        {
            "name": "twist",
            "value": "_tn"
        },
        {
            "name": "specular",
            "value": "comp_body_s"
        },
        {
            "name": "specular",
            "value": "<part>_s"
        },
        {
            "name": "specular",
            "value": "_s"
        },
        {
            "name": "specular",
            "value": "colorize_body_s"
        },
        {
            "name": "specular",
            "value": "comb_body_s"
        },
        {
            "name": "specular",
            "value": "<part>_body_s"
        },
        {
            "name": "specular",
            "value": "*_s"
        },
        {
            "name": "cutMask",
            "value": "comp_body_m"
        }
    ].map(value => CjsDataString.from(value));

    /** The share of a garment mesh's bind-pose vertices on a carrier mesh at which it is the carrier's copy. */
    @type.float64
    meshCopyShare = 0.1;

    /** The scale bind-pose positions are compared at. Today's generic's. */
    @type.float32
    meshCopyPositionScale = 10000;

    /** The share of a garment body piece's mesh on a nude carrier's at which the piece replaces the carrier whole. */
    @type.float64
    meshReplaceShare = 1;

    /**
     * The morph corrections, keyed by `name`: the model and morph each corrects and how. Today's generic's
     * (`CjsCharacterGeneric.morphCorrections`), read in place.
     * @type {CjsCharacterDataMorphCorrection[]}
     */
    @type.list("CjsCharacterDataMorphCorrection")
    morphCorrections = [
        {
            "name": "male-head-weight-face",
            "model": "res:/graphics/character/male/paperdoll/head/head_generic/head_generic.gr2",
            "morph": "^fatShape",
            "mirrorTolerance": 0.0005,
            "seamPrecision": 1000000,
            "cell": 0.0005,
            "carrySmoothing": 0.005,
            "meshes": [
                {
                    "name": "meshShape",
                    "mirror": [
                        {
                            "name": "right nostril",
                            "center": [
                                -0.016,
                                1.728,
                                0.13
                            ],
                            "inner": 0.012,
                            "outer": 0.022
                        },
                        {
                            "name": "left upper lid",
                            "center": [
                                0.0375,
                                1.771,
                                0.12
                            ],
                            "inner": 0.006,
                            "outer": 0.014
                        }
                    ]
                },
                {
                    "name": "Eyelashes_GeoShape",
                    "carry": "meshShape"
                },
                {
                    "name": "EyeWet_GeoShape",
                    "carry": "meshShape"
                },
                {
                    "name": "EyeShadow_GeoShape",
                    "carry": "meshShape"
                },
                {
                    "name": "Tearducts_GeoShape",
                    "carry": "meshShape"
                }
            ]
        },
        {
            "name": "male-head-weight-mouth",
            "model": "res:/graphics/character/male/paperdoll/head/head_generic/head_generic.gr2",
            "morph": "^fatShape",
            "mirrorTolerance": 0.0005,
            "seamPrecision": 1000000,
            "cell": 0.0005,
            "carrySmoothing": 0.005,
            "meshes": [
                {
                    "name": "TeethLower_GeoShape",
                    "mirror": [
                        {
                            "name": "right half of the mouth",
                            "right": true,
                            "inner": 0.004,
                            "outer": 0.0005
                        }
                    ]
                },
                {
                    "name": "Tongue_GeoShape",
                    "mirror": [
                        {
                            "name": "right half of the mouth",
                            "right": true,
                            "inner": 0.004,
                            "outer": 0.0005
                        }
                    ]
                },
                {
                    "name": "TeethUpper_GeoShape",
                    "mirror": [
                        {
                            "name": "right half of the mouth",
                            "right": true,
                            "inner": 0.004,
                            "outer": 0.0005
                        }
                    ]
                }
            ]
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsCharacterDataMorphCorrection, value));

    /** The `res:` roots the library indexes (`res:/graphics/character/`). */
    @type.string.array()
    sourceRoots = [
        "res:/graphics/character/",
        "res:/animation/",
        "res:/animation_gstate/",
        "res:/dx9/model/character/",
        "res:/dx9/scene/postprocess/",
        "res:/ui/texture/charactercreation/backdrops/",
        "res:/staticdata/"
    ];

    /** The `res:` patterns below the roots it never indexes (Python files, pickles, texture mip files). */
    @type.string.array()
    sourceExcludes = [
        "**/*.py",
        "**/*.pickle",
        "**/*.apb",
        "**/*.16",
        "**/*.64",
        "**/*.128",
        "**/*.256",
        "**/*.512",
        "**/*.1024"
    ];

    /** The library's source types: each its record class, file shape and layout. */
    @type.object.embed.array("CjsCharacterDataSourceType")
    sourceTypes = [
        {
            "name": "parts",
            "className": "CjsCharacterPart",
            "pdpType": 1,
            "derived": true
        },
        {
            "name": "avatarPartMetaData",
            "className": "paperDoll.AvatarPartMetaData",
            "pdpType": 2
        },
        {
            "name": "colorVariations",
            "className": "CjsCharacterColorVariation",
            "pdpType": 3
        },
        {
            "name": "baseColors",
            "className": "CjsCharacterBaseColor",
            "pdpType": 4,
            "envelope": true
        },
        {
            "name": "types",
            "className": "CjsCharacterType",
            "pdpType": 5,
            "envelope": true,
            "slots": [
                "partPath",
                "variation",
                "colorVariant",
                "bloodlineIDs"
            ]
        },
        {
            "name": "projectedDecals",
            "className": "paperDoll.ProjectedDecal",
            "pdpType": 6
        },
        {
            "name": "cameras",
            "className": "CjsCharacterCamera",
            "pdpType": 7
        },
        {
            "name": "cameraSequences",
            "className": "CjsCharacterCamera",
            "pdpType": 8
        },
        {
            "name": "positions",
            "className": "CjsCharacterPosition",
            "pdpType": 9
        },
        {
            "name": "poses",
            "className": "CjsCharacterPose",
            "pdpType": 10,
            "envelope": true
        },
        {
            "name": "lights",
            "className": "CjsCharacterLightRig",
            "pdpType": 39
        },
        {
            "name": "backgrounds",
            "className": "CjsCharacterBackground",
            "pdpType": 11
        },
        {
            "name": "posts",
            "className": "CjsCharacterPost",
            "pdpType": 12
        },
        {
            "name": "scalarPosts",
            "className": "CjsCharacterPost",
            "pdpType": 13
        },
        {
            "name": "characters",
            "className": "CjsCharacterPreset",
            "pdpType": 14
        },
        {
            "name": "scenes",
            "className": "CjsCharacterScene",
            "pdpType": 15
        },
        {
            "name": "curveSetMetadata",
            "className": "CjsCharacterCurveSetMetadata",
            "pdpType": 16
        },
        {
            "name": "curveCacheLists",
            "className": "CjsCharacterCurveCacheList",
            "pdpType": 17,
            "envelope": true
        },
        {
            "name": "materialSets",
            "className": "CjsCharacterMaterialSet",
            "pdpType": 18
        },
        {
            "name": "animationInfo",
            "className": "CjsCharacterAnimationInfo",
            "pdpType": 19,
            "envelope": true,
            "generic": true
        },
        {
            "name": "movementStates",
            "className": "CjsCharacterMovementStates",
            "pdpType": 20,
            "envelope": true,
            "generic": true
        },
        {
            "name": "animationData",
            "className": "CjsCharacterAnimationData",
            "pdpType": 21,
            "envelope": true,
            "generic": true
        },
        {
            "name": "animationOffsets",
            "className": "CjsCharacterAnimationOffsets",
            "pdpType": 22,
            "envelope": true,
            "generic": true
        },
        {
            "name": "bindPoses",
            "className": "CjsCharacterBindPose",
            "pdpType": 23,
            "envelope": true,
            "generic": true
        },
        {
            "name": "postBaseNames",
            "className": "CjsCharacterPostBaseNames",
            "pdpType": 24,
            "envelope": true,
            "generic": true
        },
        {
            "name": "blendShapes",
            "className": "CjsCharacterBlendShapes",
            "pdpType": 25,
            "envelope": true,
            "generic": true
        },
        {
            "name": "faceMappings",
            "className": "CjsCharacterFaceMapping",
            "pdpType": 26,
            "envelope": true,
            "generic": true
        },
        {
            "name": "faceTweakSettings",
            "className": "CjsCharacterFaceTweakSettings",
            "pdpType": 27,
            "generic": true
        },
        {
            "name": "modifierNames",
            "className": "CjsCharacterModifierNames",
            "pdpType": 28,
            "envelope": true,
            "generic": true
        },
        {
            "name": "sculptingLimits",
            "className": "CjsCharacterSculptingLimits",
            "pdpType": 29,
            "generic": true
        },
        {
            "name": "fieldSets",
            "className": "CjsCharacterFieldSet",
            "pdpType": 30,
            "generic": true
        },
        {
            "name": "clips",
            "className": "CjsCharacterClip",
            "pdpType": 31,
            "pathOnly": true
        },
        {
            "name": "rigs",
            "className": "CjsCharacterRig",
            "pdpType": 32,
            "pathOnly": true
        },
        {
            "name": "gstates",
            "className": "CjsCharacterGState",
            "pdpType": 33,
            "pathOnly": true
        },
        {
            "name": "textures",
            "className": "CjsCharacterTexture",
            "pdpType": 34,
            "pathOnly": true
        },
        {
            "name": "blackResources",
            "className": "CjsCharacterNamedValue",
            "pdpType": 35,
            "pathOnly": true
        },
        {
            "name": "geometryResources",
            "className": "CjsCharacterNamedValue",
            "pdpType": 36,
            "pathOnly": true
        },
        {
            "name": "staticResources",
            "className": "CjsCharacterNamedValue",
            "pdpType": 37,
            "pathOnly": true
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsCharacterDataSourceType, value));

    /** The path rules: which files are of which source type. */
    @type.object.embed.array("CjsCharacterDataSourceRow")
    sourceRows = [
        {
            "match": "res:/graphics/character/global/facesetup/animationdata.yaml",
            "sourceType": "animationData"
        },
        {
            "match": "res:/graphics/character/unique/characterselect/*/animationoffsets.yaml",
            "sourceType": "animationOffsets"
        },
        {
            "match": "res:/graphics/character/**/metadata.yaml",
            "sourceType": "avatarPartMetaData"
        },
        {
            "match": "res:/graphics/character/global/paperdolllibrary/backgrounds/*.yaml",
            "sourceType": "backgrounds"
        },
        {
            "match": "res:/graphics/character/**/*.base",
            "sourceType": "baseColors"
        },
        {
            "match": "res:/graphics/character/global/facesetup/basefemalebindpose.yaml",
            "sourceType": "bindPoses"
        },
        {
            "match": "res:/graphics/character/global/facesetup/basemalebindpose.yaml",
            "sourceType": "bindPoses"
        },
        {
            "match": "res:/graphics/character/global/paperdolllibrary/posts/basename",
            "sourceType": "postBaseNames"
        },
        {
            "match": "res:/graphics/character/unique/characterselect/*/blendshapes.yaml",
            "sourceType": "blendShapes"
        },
        {
            "match": "res:/graphics/character/global/paperdolllibrary/cameras/*.yaml",
            "sourceType": "cameras"
        },
        {
            "match": "res:/graphics/character/global/paperdolllibrary/characters/*.yaml",
            "sourceType": "characters"
        },
        {
            "match": "res:/graphics/character/**/*.color",
            "sourceType": "colorVariations"
        },
        {
            "match": "res:/graphics/character/global/facesetup/*.face",
            "sourceType": "faceMappings"
        },
        {
            "match": "res:/graphics/character/global/facesetup/facetweaksettings.yaml",
            "sourceType": "faceTweakSettings"
        },
        {
            "match": "res:/graphics/character/**/*.info",
            "sourceType": "materialSets"
        },
        {
            "match": "res:/graphics/character/**/modifiernames.yaml",
            "sourceType": "modifierNames"
        },
        {
            "match": "res:/graphics/character/**/*.pose",
            "sourceType": "poses"
        },
        {
            "match": "res:/graphics/character/global/paperdolllibrary/positions/*.yaml",
            "sourceType": "positions"
        },
        {
            "match": "res:/graphics/character/global/paperdolllibrary/posts/*.yaml",
            "sourceType": "posts"
        },
        {
            "match": "res:/graphics/character/**/*.proj",
            "sourceType": "projectedDecals"
        },
        {
            "match": "res:/graphics/character/global/facesetup/scultpinglimits/*.yaml",
            "sourceType": "sculptingLimits"
        },
        {
            "match": "res:/graphics/character/global/facesetup/*.trif",
            "sourceType": "fieldSets"
        },
        {
            "match": "res:/graphics/character/**/*.type",
            "sourceType": "types"
        },
        {
            "match": "res:/animation/animinfo.yaml",
            "sourceType": "animationInfo"
        },
        {
            "match": "res:/animation/movementstates.yaml",
            "sourceType": "movementStates"
        },
        {
            "match": "res:/animation_gstate/scenes/**/curvesets/*_metadata.yaml",
            "sourceType": "curveSetMetadata"
        },
        {
            "match": "res:/animation_gstate/scenes/**/background.yaml",
            "sourceType": "backgrounds"
        },
        {
            "match": "res:/animation_gstate/scenes/**/camera.yaml",
            "sourceType": "cameras"
        },
        {
            "match": "res:/animation_gstate/scenes/**/curve_cache_list.yaml",
            "sourceType": "curveCacheLists"
        },
        {
            "match": "res:/animation_gstate/scenes/**/*_curve_cache_list.yaml",
            "sourceType": "curveCacheLists"
        },
        {
            "match": "res:/animation_gstate/scenes/**/position_*.yaml",
            "sourceType": "positions"
        },
        {
            "match": "res:/animation_gstate/scenes/**/post.yaml",
            "sourceType": "posts"
        },
        {
            "match": "res:/animation_gstate/scenes/**/scene.yaml",
            "sourceType": "scenes"
        },
        {
            "match": "res:/animation_gstate/scenes/**/scene-new.yaml",
            "sourceType": "scenes"
        },
        {
            "match": "res:/graphics/character/global/paperdolllibrary/lights/*.yaml",
            "sourceType": "lights"
        },
        {
            "match": "res:/animation_gstate/scenes/**/lights.yaml",
            "sourceType": "lights"
        },
        {
            "match": "res:/animation/charactercreatorv2/gstate/*.gsf",
            "sourceType": "gstates"
        },
        {
            "match": "res:/animation_gstate/gstate/*.gsf",
            "sourceType": "gstates"
        },
        {
            "match": "res:/animation/charactercreatorv2/female/**/*.gr2",
            "sourceType": "clips"
        },
        {
            "match": "res:/animation/charactercreatorv2/male/**/*.gr2",
            "sourceType": "clips"
        },
        {
            "match": "res:/animation/portraitcreator/female/**/*.gr2",
            "sourceType": "clips"
        },
        {
            "match": "res:/animation/portraitcreator/male/**/*.gr2",
            "sourceType": "clips"
        },
        {
            "match": "res:/animation_gstate/female/granny/**/*.gr2",
            "sourceType": "clips"
        },
        {
            "match": "res:/animation_gstate/male/granny/**/*.gr2",
            "sourceType": "clips"
        },
        {
            "match": "res:/animation/charactercreatorv2/master_rigs/**/*.gr2",
            "sourceType": "rigs"
        },
        {
            "match": "res:/animation_gstate/master_rigs/granny/**/*.gr2",
            "sourceType": "rigs"
        },
        {
            "match": "res:/graphics/character/**/*.gr2",
            "sourceType": "geometryResources"
        },
        {
            "match": "res:/graphics/character/**/*.png",
            "sourceType": "textures"
        },
        {
            "match": "res:/graphics/character/**/*.dds",
            "sourceType": "textures"
        },
        {
            "match": "res:/graphics/character/**/*.tga",
            "sourceType": "textures"
        },
        {
            "match": "res:/ui/texture/charactercreation/backdrops/*.dds",
            "sourceType": "textures"
        },
        {
            "match": "res:/ui/texture/charactercreation/backdrops/*.png",
            "sourceType": "textures"
        },
        {
            "match": "res:/dx9/scene/postprocess/lutdefault.dds",
            "sourceType": "textures"
        },
        {
            "match": "res:/dx9/scene/postprocess/ncc_normal.dds",
            "sourceType": "textures"
        }
    ].map(value => BeClasses.graph.ClassFrom(CjsCharacterDataSourceRow, value));

    /** The `res:` patterns (without extension) of the `.black`/`.red` resources it indexes by path. */
    @type.string.array()
    sourceBlackPatterns = [
        "res:/graphics/character/**/*",
        "res:/animation_gstate/scenes/**/curvesets/*",
        "res:/animation_gstate/scenes/**/lights_client",
        "res:/dx9/model/character/corpse/corpse_rotation",
        "res:/dx9/scene/postprocess/character_postprocess",
        "res:/dx9/scene/postprocess/portraitlut"
    ];

    /** Python class tags the content writes for a class registered under another name: name the tag's, value the registered. */
    @type.list("CjsDataString")
    sourceTagNames = [
        {
            "name": "eve.client.script.paperDoll.projectedDecals.ProjectedDecal",
            "value": "paperDoll.ProjectedDecal"
        }
    ].map(value => CjsDataString.from(value));

    /** The `res:/staticdata/<name>.fsdbinary` files it indexes by path. */
    @type.string.array()
    sourceStaticNames = [
        "ancestries",
        "archetypes",
        "bloodlines",
        "character_avatarbehaviors",
        "character_colorlocations",
        "character_colornames",
        "character_modifierlocations",
        "character_portraitresources",
        "character_resources",
        "character_sculptinglocations",
        "npccharacters",
        "paperdolls",
        "races"
    ];

    /** How the reader lays a record class's file keys onto its fields: one record per class and key, by form. */
    @type.object.embed.array("CjsCharacterDataListForm")
    sourceListForms = [
        {
            "_type": "CjsCharacterDataListFormPositional",
            "className": "CjsCharacterColorVariation",
            "key": "colors",
            "fields": [
                "color1",
                "color2",
                "color3"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormPositional",
            "className": "CjsCharacterColorVariation",
            "key": "specularColors",
            "fields": [
                "specularColor1",
                "specularColor2",
                "specularColor3"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormPositional",
            "className": "CjsCharacterColorVariation",
            "key": "patternColors",
            "fields": [
                "patternColor1",
                "patternColor2",
                "patternColor3",
                "patternAreaColor2",
                "patternAreaColor3",
                "patternTransform",
                "patternRotation"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormPositional",
            "className": "CjsCharacterAttributes",
            "key": "ambientColor",
            "fields": [
                "ambientColor"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormPositional",
            "className": "CjsCharacterAttributes",
            "key": "color",
            "fields": [
                "color"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormPositional",
            "className": "CjsCharacterAttributes",
            "key": "incandescence",
            "fields": [
                "incandescence"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormPositional",
            "className": "CjsCharacterAttributes",
            "key": "transparency",
            "fields": [
                "transparency"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterPose",
            "key": "value",
            "keyed": "name"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterBindPose",
            "key": "value",
            "keyed": "name"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterAnimationData",
            "key": "value",
            "keyed": "name"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterAnimationInfo",
            "key": "value",
            "keyed": "name"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterFieldSet",
            "key": "Fields",
            "keyed": "name"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterMaterialSet",
            "key": "Materials",
            "keyed": "name"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterMaterial",
            "key": "Textures",
            "keyed": "name",
            "value": "value"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterAnimationInfoEntry",
            "key": "ControlParameters",
            "keyed": "name",
            "value": "value"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterBlendShapes",
            "key": "value",
            "keyed": "name",
            "value": "value"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterFaceTweakSettings",
            "key": "gammaCurves",
            "keyed": "name",
            "value": "value"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterAnimationOffsets",
            "key": "value",
            "keyed": "name",
            "value": "value"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterSculptingLimits",
            "key": "limits",
            "keyed": "name",
            "tuple": [
                "min",
                "max"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterFaceMapping",
            "key": "value",
            "keyed": "name",
            "tupleByLength": [
                {
                    "length": 4,
                    "fields": [
                        "joint",
                        "index",
                        "axis"
                    ]
                },
                {
                    "length": 7,
                    "fields": [
                        "joint",
                        "pairedJoint",
                        "index"
                    ]
                }
            ],
            "rest": "values"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterField",
            "key": "Triangles",
            "keyed": "index",
            "value": "vertices"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterField",
            "key": "Tris",
            "value": "corners"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterField",
            "key": "VertData",
            "keyed": "index",
            "value": "parameters"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterField",
            "key": "VertPositions",
            "keyed": "index",
            "value": "position"
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterFieldTri",
            "key": "corners",
            "tuple": [
                "vertex",
                "position"
            ]
        },
        {
            "_type": "CjsCharacterDataListFormRecords",
            "className": "CjsCharacterFieldVertexData",
            "key": "parameters",
            "tuple": [
                "name",
                "value"
            ]
        }
    ].map(value => blue.classes.GetClassRegistration(value._type).type.from(value));

    /**
     * Paper doll category rules, one per category path `name`, each overriding the shipped default of that name
     * (`avatar/data/defaults/generic.js`). Empty: the defaults are in force.
     */
    @type.list("CjsCharacterDataCategory")
    categories = [
        {
            "name": "bottominner",
            "options": "type",
            "maps": "",
            "palettes": ""
        },
        {
            "name": "skintype",
            "options": "type",
            "maps": "",
            "palettes": ""
        },
        {
            "name": "tattoo/armleft",
            "options": "type",
            "maps": "",
            "palettes": ""
        },
        {
            "name": "makeup/blemish",
            "options": "type",
            "maps": "",
            "palettes": ""
        },
        {
            "name": "makeup/implants",
            "options": "type",
            "maps": "",
            "palettes": ""
        },
        {
            "name": "makeup/teeth",
            "options": "type",
            "maps": "",
            "palettes": ""
        },
        {
            "name": "accessories/piercings",
            "options": "type",
            "maps": "accessory",
            "palettes": "folders",
            "requiresModel": true,
            "skipPatternedPalettes": true
        },
        {
            "name": "head",
            "options": "",
            "maps": "",
            "palettes": ""
        }
    ].map(value => CjsCharacterDataCategory.from(value));

    /**
     * Each character area shader's generic data, keyed by `shader` (its file name, lowercase): its default textures and
     * parameters and the rules that set more on some of its areas (`CjsAvatarDataMgr.GetEffectSetup`). Today's
     * generic's (`CjsCharacterGeneric.areaShaders`), read in place.
     * @type {CjsCharacterDataShader[]}
     */
    @type.list("CjsCharacterDataShader")
    areaShaders = [
        {
            "shader": "skinnedavatarfurshells.fx",
            "parameters": [],
            "defaultTextures": [],
            "defaultParameters": []
        },
        {
            "shader": "skinnedavatarbrdf.fx",
            "parameters": [],
            "defaultTextures": [
                {
                    "_type": "CjsDataPath",
                    "name": "FresnelLookupMap",
                    "resFilePath": "res:/texture/global/brdflibrary.dds"
                },
                {
                    "_type": "CjsDataPath",
                    "name": "ColorNdotLLookupMap",
                    "resFilePath": "res:/texture/global/ndotllibrary.png"
                }
            ],
            "defaultParameters": []
        },
        {
            "shader": "skinnedavatarbrdflinear.fx",
            "parameters": [],
            "defaultTextures": [
                {
                    "_type": "CjsDataPath",
                    "name": "FresnelLookupMap",
                    "resFilePath": "res:/texture/global/brdflibrary.dds"
                },
                {
                    "_type": "CjsDataPath",
                    "name": "ColorNdotLLookupMap",
                    "resFilePath": "res:/texture/global/ndotllibrary.png"
                }
            ],
            "defaultParameters": []
        },
        {
            "shader": "skinnedavatarbrdfdoublelinear.fx",
            "parameters": [],
            "defaultTextures": [
                {
                    "_type": "CjsDataPath",
                    "name": "FresnelLookupMap",
                    "resFilePath": "res:/texture/global/brdflibrary.dds"
                },
                {
                    "_type": "CjsDataPath",
                    "name": "ColorNdotLLookupMap",
                    "resFilePath": "res:/texture/global/ndotllibrary.png"
                }
            ],
            "defaultParameters": []
        },
        {
            "shader": "portraitbasic.fx",
            "parameters": [],
            "defaultTextures": [],
            "defaultParameters": []
        },
        {
            "shader": "glassshader.fx",
            "parameters": [],
            "defaultTextures": [],
            "defaultParameters": []
        },
        {
            "shader": "eyeshader.fx",
            "parameters": [],
            "defaultTextures": [],
            "defaultParameters": []
        },
        {
            "shader": "skinnedavatarhair.fx",
            "parameters": [],
            "defaultTextures": [],
            "defaultParameters": []
        },
        {
            "shader": "skinnedavatarhair_detailed.fx",
            "parameters": [],
            "defaultTextures": [],
            "defaultParameters": []
        }
    ].map(value => CjsCharacterDataShader.from(value));
}
