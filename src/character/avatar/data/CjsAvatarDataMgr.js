import { blue } from "#blue";
import { LOADOBJECT_INIT_FLAG } from "#consts/blue";
import { TriBatchType } from "#consts/graphics";
import { normalizeResourcePath, normalizeResPath } from "#utils/path";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { Tr2Effect } from "../../../trinity/shader/Tr2Effect.js";
import { TriTextureParameter } from "../../../trinity/shader/parameter/TriTextureParameter.js";
import { Tr2Vector4Parameter } from "../../../trinity/shader/parameter/Tr2Vector4Parameter.js";
import { Tr2FloatParameter } from "../../../trinity/shader/parameter/Tr2FloatParameter.js";
import { Tr2SkinnedModel } from "../../trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2IntSkinnedObject } from "../../trinity/interior/Tr2IntSkinnedObject.js";
import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import "../../model/index.js";
import { CjsCharacterPart } from "../../model/catalog/CjsCharacterPart.js";
import { CjsCharacterPdpType } from "../../formats/characterPdpType.js";
import { CjsCharacterObjectBuilder } from "../../formats/CjsCharacterObjectBuilder.js";
import { CjsCharacterLibraryConfiguration } from "./CjsCharacterLibraryConfiguration.js";
import { genericDefaults } from "./defaults/generic.js";
import partCategories from "./defaults/partCategories.json" with { type: "json" };
import defaultFemalePaperDoll from "./defaults/defaultFemalePaperDoll.json" with { type: "json" };
import defaultMalePaperDoll from "./defaults/defaultMalePaperDoll.json" with { type: "json" };
import { CjsCharacterTextureRoles } from "./CjsCharacterTextureRoles.js";
import { CjsCharacterTexture } from "../../model/resources/CjsCharacterTexture.js";
import avatarData from "./avatarData.json" with { type: "json" };
import { CjsAvatarData } from "./CjsAvatarData.js";
import { CjsAvatarRules } from "../CjsAvatarRules.js";
import { CjsAvatarDataPartType } from "./CjsAvatarDataPartType.js";
import { CjsAvatarDataSectionField } from "./CjsAvatarDataSectionField.js";
import { CjsAvatarPart } from "../CjsAvatarPart.js";
import { CjsAvatarDefinition } from "../CjsAvatarDefinition.js";
import { CjsAvatarDataOutput } from "./CjsAvatarDataOutput.js";
import { CjsAvatarDataOperationTexture } from "./CjsAvatarDataOperationTexture.js";
import { CjsGrannyCurves } from "../../../trinity/curves/track/CjsGrannyCurves.js";
import { CjsYamlFormat } from "../../../resource/formats/yaml/CjsYamlFormat.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";

/**
 * @typedef {import("./CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("../../model/catalog/CjsProjectedDecal.js").CjsProjectedDecal} CjsProjectedDecal
 * @typedef {import("../../model/source/CjsCharacterColorVariation.js").CjsCharacterColorVariation} CjsCharacterColorVariation
 * @typedef {import("./CjsCharacterTextureRoles.js").CjsCharacterTextureRoleSet} CjsCharacterTextureRoleSet
 * @typedef {import("./CjsCharacterDataSex.js").CjsCharacterDataSex} CjsCharacterDataSex
 * @typedef {import("../../model/source/CjsCharacterType.js").CjsCharacterType} CjsCharacterType
 * @typedef {import("./CjsAvatarDataAnimationLayer.js").CjsAvatarDataAnimationLayer} CjsAvatarDataAnimationLayer
 */

/**
 * One entry of an editor's list: its name, the value a door takes, and its label, as the panel shows it.
 * @typedef {{ name: string, label: string }} CjsAvatarListEntry
 */

/**
 * One animation layer as an animation panel lists it (`CjsAvatarDataMgr.GetAnimationListData`): its Carbon layer name
 * ("" for the base), its title, its class (`layerClass`), the row it came from (`group`, "" for a row that is one
 * layer), its default clip, the graph parameter its weight is (`parameters`, `amount`; "" for none), its default weight
 * and its clip choices.
 * @typedef {{ layer: string, title: string, layerClass: string, group: string, clip: string, parameters: string,
 *   amount: string, weight: number, clips: CjsAvatarListEntry[] }} CjsAvatarAnimationListEntry
 * @typedef {import("../../../trinity/resources/texture/Tr2ImageRes.js").Tr2ImageRes} Tr2ImageRes
 * @typedef {import("../../../trinity/resources/geometry/granny/Tr2GrannyStateRes.js").Tr2GrannyStateRes} Tr2GrannyStateRes
 * @typedef {import("../../model/source/CjsCharacterLightRig.js").CjsCharacterLightRig} CjsCharacterLightRig
 */

/**
 * One backdrop of the character creator (`GetBackdropData`): its name (the first group of the generic's
 * `backdropPattern` in its file's name), its texture's `res:` path and its thumbnail's (null for none).
 * @typedef {{ name: string, path: string, thumbnail: ?string }} CjsAvatarBackdropData
 */

/**
 * One map of an item, decoded: its path, its name's parts and its texture role (the role table's entry: the property
 * it draws into, its operation, the role it is an input of, `replace` or `add`, whether it draws through its item's
 * diffuse coverage). An empty `operation` or `inputOf` is none.
 * @typedef {{ path: string, family: string, region: string, suffix: string, tier: string, property: string,
 *   operation: string, inputOf: string, plan: string, covered: boolean }} CjsAvatarMapRole
 */

/**
 * An item's maps, as the catalogue hands them to the sources (`GetPartMapData`): each map's role, the map names in its
 * folders that no rule draws, and its projection (a `.proj` record directly in its part folder), or null.
 * @typedef {{ roles: CjsAvatarMapRole[], skipped: string[], projectedDecal: ?CjsProjectedDecal }} CjsAvatarMapData
 */

/**
 * One palette file of an item: its path, its name and the colour areas (1 to 3) it sets.
 * @typedef {{ path: string, name: string, areas: number[] }} CjsAvatarPalette
 */

/**
 * An item's palettes and the one it takes (`GetPartPaletteData`): every palette offered; the chosen one's path ("" for
 * none); its colours and specular colours for the areas it sets (null for the others, and all null with no palette or
 * an unloaded one); and its pattern, or null for none.
 * @typedef {{ palettes: CjsAvatarPalette[], palette: string, colors: Array<?Float32Array>,
 *   specularColors: Array<?Float32Array>, pattern: ?CjsAvatarPattern }} CjsAvatarPaletteData
 */

/**
 * A patterned palette's pattern, as a compositing layer draws it: the pattern texture's path, its three colours (the
 * texture's R, G and B select them), the colours of areas 2 and 3 under it, its placement (offset x, y; repeat x, y)
 * and its rotation in degrees.
 * @typedef {{ map: string, colours: Float32Array[], areas: Float32Array[], transform: Float32Array,
 *   rotation: number }} CjsAvatarPattern
 */


/**
 * One clip choice of an animation layer (`GetAnimationData`): its animation source's name in the graph, its clip's `res:`
 * path, the index of its animation in that file (`GetSecondaryAnimationName`) and the speed the graph plays it at; for
 * one of a row's `files`, the file's name less its extension, the path, 0 and 1.
 * @typedef {{ name: string, path: string, index: number, speed: number }} CjsAvatarAnimationClip
 */

/**
 * One animation layer of a sex's character, decoded from its graph (`GetAnimationData`): its Carbon layer name ("" for
 * the base layer); its clip choices and the default's name; the bones its mask weighs 1, in the graph's order; its
 * weight and the range the graph gives it (1, 1 and 1 for no weight); its control parameter, loop count and
 * `clearWhenDone`; and its authored additive base and the control parameter it is sampled at (null for none). The
 * parameter that gives its weight: its graph's `res:` path, the name of the graph's root-level parameters node and the
 * output's name (`parameters` and `amount` "" for none), the names its graph's parameter objects carry
 * (`Tr2GStateParameter` `nodename` and `name`). Its row's title, and the row it came from (`group`: a `blends` row's
 * `layer`, "" for a row that is one layer), and its row's class (`layerClass`).
 * @typedef {{ layer: string, title: string, layerClass: string, group: string, clips: CjsAvatarAnimationClip[], clip: string, bones: string[], weight: number,
 *   weightMin: number, weightMax: number, controlParamEnabled: boolean, controlParam: number, loopCount: number,
 *   clearWhenDone: boolean, base: ?CjsAvatarAnimationClip, baseControlParam: number, graph: string,
 *   parameters: string, amount: string }} CjsAvatarAnimationLayer
 */

/**
 * One Granny State graph a sex's layers are read from (`GetAnimationData`): its `res:` path and its root-level
 * parameters nodes, in child order, as `Tr2GStateAnimation.InstantiateCharacter` takes them.
 * @typedef {{ path: string,
 *   parameterNodes: import("../../trinity/trinityCore/Tr2GStateAnimation.js").CjsGStateParameterNodeData[] }}
 *   CjsAvatarAnimationGraph
 */

/**
 * A sex's animation (`GetAnimationData`): whether its named layers blend additively, its graphs in the order its
 * layers first name them, and its layers in the generic's order.
 * @typedef {{ additiveBlendMode: boolean, graphs: CjsAvatarAnimationGraph[], layers: CjsAvatarAnimationLayer[] }}
 *   CjsAvatarAnimationData
 */

/**
 * A movement transition into a state, as the movement states file gives it: the state it comes from (null for any
 * state, the file's absent `fromState`), its blend time, the turn it is taken for (null for any turn, an absent
 * `targetRotation`) within its tolerance (0 when absent), and the turn it executes (0 when absent); and the seconds the
 * fade from its clip's end into the state it hands over to takes: its blend time, an emote's `returnBlendTime`.
 * @typedef {{ fromState: ?string, blendTime: number, targetRotation: ?number, tolerance: number,
 *   executeRotation: number, handOverBlendTime: number }} CjsAvatarMovementTransition
 */

/**
 * A movement state the character can be asked for: its name, its speed (a share of the file's `baseSpeed`), its
 * heading in model space, the file's transitions into it from states the character can be in, and the state an emote
 * hands the character back to (null for a state of the file, which the character stays in).
 * @typedef {{ name: string, speed: number, heading: number[], transitions: CjsAvatarMovementTransition[],
 *   returnState: ?string }} CjsAvatarMovementState
 */

/**
 * A movement clip row, its clip resolved among the base layer's choices and the motion bone's ground place at its
 * first key, in model space (`readClipMotion`).
 * @typedef {{ state: string, fromState: string, executeRotation: number, clip: CjsAvatarAnimationClip,
 *   start: { x: number, z: number } }} CjsAvatarMovementClip
 */

/**
 * A movement sequence: its name, whether it starts at the character's home and where from it, and its steps.
 * @typedef {{ name: string, startsAtHome: boolean, offset: number[], offsetYaw: number, steps: Array<{ time: number, state: string, turn: number }> }}
 *   CjsAvatarMovementSequence
 */

/**
 * The names of the movement controller's variables (the generic's `movementStateVariable` and the others).
 * @typedef {{ state: string, turn: string, request: string, rotation: string, handOver: string, blend: string }}
 *   CjsAvatarMovementVariables
 */

/**
 * A sex's movement (`GetMovementData`): the group's name and `baseSpeed`, the start state, the motion bone, the
 * cross-fade's pose order, whether its controllers throttle, the controller's variable names, the states the character
 * can be asked for (each of the file's with a loop clip, in the file's order, then its emotes), the clips, the
 * sequences, the sequences a save and a load play, and the event a base-layer clip pick fires with its fade's seconds.
 * @typedef {{ name: string, baseSpeed: number, startState: string, motionBone: string, poseOrder: number,
 *   updateThrottle: boolean, variables: CjsAvatarMovementVariables, states: CjsAvatarMovementState[],
 *   clips: CjsAvatarMovementClip[], sequences: CjsAvatarMovementSequence[], saveSequence: string, loadSequence: string,
 *   clipEvent: string, clipBlendTime: number }} CjsAvatarMovementData
 */

/**
 * An area's shader values by name: textures as `res:` paths, parameters as four floats (a float parameter reads x).
 * @typedef {{ textures: Object<string, string>, parameters: Object<string, number[]> }} CjsAvatarAreaValues
 */

/**
 * One area of a model (`GetModelAreaData`): its batch type, name, index and count, its shader file (lowercase) and
 * effect name, the atlas region its `TransformUV0` places it in (null for none) and the setup it takes.
 * @typedef {{ batchType: number, name: string, index: number, count: number, shader: string, effect: string,
 *   region: ?string, setup: CjsAvatarAreaValues }} CjsAvatarModelArea
 */

/**
 * One mesh of a model (`GetModelAreaData`): its name, the geometry mesh it draws and the geometry, and its areas.
 * @typedef {{ name: string, meshIndex: number, geometry: string, areas: CjsAvatarModelArea[] }} CjsAvatarModelMesh
 */

/**
 * One area shader's generic data, compiled once in `SetData`: its default textures and parameters, and its rules, each
 * picking areas by part category, batch type name and atlas region (an empty list picks any).
 * @typedef {{ defaultTextures: Object<string, string>, defaultParameters: Object<string, number[]>,
 *   rules: Array<{ categories: string[], batches: string[], regions: string[], parameters: Object<string, number[]> }> }}
 *   CjsAvatarAreaShaderData
 */

/**
 * One `areaBatches` row of a part type, compiled once in `SetData` (`areaBatchData`): the pattern the area effect's name
 * must match (null for any), the authored batch type it must have (null for any) and the batch type it is drawn in.
 * @typedef {{ effect: ?RegExp, batchType: ?number, drawBatchType: number }} CjsAvatarAreaBatchRow
 */

/**
 * A part folder's metadata, decoded (`decodeMetadata`): the file, the parts it occludes and depends on, its utility
 * shapes, its dependants with their weights, and the two scalar fields as the file states them.
 * @typedef {{ metadataPath: string, occludes: string[], dependants: string[], shapes: { requests: object[],
 *   occlusions: object[] }, dependantParts: Array<{ path: string, weight: number }>, numColorAreas: number,
 *   alternativeTextureSourcePath: string }} CjsAvatarMetadata
 */

/**
 * One modifier entry of a part's metadata, decoded once (`decodeModifier`): its path in lower case (res paths are
 * case-insensitive and indexed lower-case) and its weight as authored; whether it names a utility shape (it lies below
 * the generic's `utilityShapeFolder`); and, for a utility shape that normalizes, its morph's path (lower-case,
 * normalized) and its morph target's name (the path's last segment, in lower case as the morph bake keys it). A path
 * that is not a utility shape's, or names an empty, `.` or `..` segment, has a null `modifierPath` and an empty
 * `targetName`.
 * @typedef {{ path: string, weight: ?number, utility: boolean, modifierPath: ?string, targetName: string }}
 *   CjsAvatarModifier
 */

/**
 * A part folder's metadata with each modifier entry decoded (`GetPartMetadataData`): the file and its two lists.
 * @typedef {{ metadataPath: string, dependantModifiers: CjsAvatarModifier[], occludesModifiers: CjsAvatarModifier[] }}
 *   CjsAvatarPartMetadata
 */

/**
 * One `.type` the catalogue holds, decoded once when its part loads (`decodeType`): its `res:` path, the part folder
 * it names below the sex's root, its variation and its colour variant, each lower-case, as res paths are indexed (a
 * `.type` may name them in mixed case); and its record.
 * @typedef {{ path: string, part: string, variation: string, colorVariant: string, record: CjsCharacterType }} CjsAvatarType
 */

/**
 * Where one option is (`GetOptionFolderData`): its item folder below the sex's root, the part folder its `.type` names
 * below the root (or the item folder), that part folder's `res:` path, its variation ("" for none), and its `.type`'s
 * colour variant ("" for none), each lower-case.
 * @typedef {{ path: string, part: string, base: string, variation: string, colorVariant: string }} CjsAvatarOptionFolder
 */

/**
 * One option of a part type (`GetOptionData`): its name, unique in its part type (`_GetOptionIds`), the part folder it
 * names below the sex's root, its variation ("" for none) and its `.type`'s colour variant ("" for none), each
 * lower-case.
 * @typedef {{ name: string, part: string, variation: string, colorVariant: string }} CjsAvatarOption
 */

/**
 * One body carrier (`GetBodyCarrierData`): its folder below the sex's root (`part` and `path`), its category, whether it
 * is a garment's own body piece, what its metadata occludes and its utility shapes.
 * @typedef {{ part: string, category: string, path: string, garment: boolean, occludes: string[], utility: { requests:
 *   object[], occlusions: object[] } }} CjsAvatarBodyCarrier
 */

/**
 * One part of a foundation (`GetFoundationData`): its folder below the root, its metadata, the parts it depends on,
 * its foundation maps by role, its model (null for none) and the files directly in its folder.
 * @typedef {{ id: string, metadataPath: ?string, metadata: ?CjsAvatarMetadata,
 *   dependencies: Array<{ part: string, weight: number, source: string }>, textures: Object<string, string>,
 *   model: ?string, inventory: string[] }} CjsAvatarFoundationPart
 */

/**
 * A character's foundation (`GetFoundationData`): the archetype (below the root), its `.type` (or null), its head,
 * the generic head and the category it sits in, the body, the skeleton, every part it reads and the body fallbacks; and
 * resolved: its maps by region and channel with where each came from, the generic head's support maps, the parts with a
 * model, and the dependency edges walked from the archetype, the head, the generic head and the body.
 * @typedef {{ id: string, definition: ?string, head: string, genericHead: string, genericHeadCategory: string, body: string,
 *   skeleton: string, parts: CjsAvatarFoundationPart[], fallbacks: Object<string, string>,
 *   bindings: Object<string, Object<string, string>>,
 *   origins: Object<string, Object<string, { part: string, fallback: boolean }>>,
 *   supportBindings: Object<string, string>, models: Array<{ part: string, path: string }>,
 *   dependencies: Array<{ from: string, to: string, weight: number, source: string }> }} CjsAvatarFoundation
 */

/**
 * A mesh dependant (`GetMeshDependantData`): its entry in the generic, its category and its versions, each a model
 * its folder holds (its own as version 0, each `vN/` folder's as version N).
 * @typedef {{ path: string, owner: string, diffuseOwner: string, state: string, diffuseSize: number[],
 *   category: string, versions: Array<{ index: number, name: string, model: string }> }} CjsAvatarMeshDependant
 */

/**
 * One area of the eye-wet borrow (`GetEyeWetData`): a model, a mesh by name, and an area by batch type and position.
 * @typedef {{ model: string, mesh: string, batchType: number, area: number }} CjsAvatarEyeWetArea
 */

/**
 * The character catalogue: holds the data and its lookups. Only the avatar factory reads from it. It indexes the
 * character sources once through `blue.paths` (`_IndexSources`), lists files from that index, and loads only through
 * resMan.
 *
 * `SetData` builds one map by name per record class, as Carbon's does. A record lookup answers the catalogue's own
 * record, as Carbon answers a const pointer: the caller reads it and never changes it. Parts are also supplied lazily:
 * `LoadPartData` reads the named parts' records through resMan into the part map and decodes each once, as
 * `EveSOFDataMgr::LoadHullData` generates its derived data once at load (`EveSOFDataMgr.cpp:645-672`): the metadata's
 * modifier entries and each `.type`'s facts, lower-cased where they are res paths. Their lookups are then synchronous.
 * What a door derives from loaded records alone (the foundation, the bloodline, the eyelashes, the mesh dependants) is
 * kept once derived, until the next `SetData`. A load that fails is not kept: the next request tries again. A door
 * that answers a decoded or derived value hands each caller its own copy (`structuredClone`); the catalogue's own
 * stays inside, and its doors read it through private members.
 *
 * Doors are added in the layer whose consumer needs them: `LoadData`/`SetData`, `LoadPartData` and the lookups the
 * factory uses in layer 1; the build's in layer 8 (the foundation and bloodline with `LoadFoundationData`, the area
 * shader setup and model areas, mesh dependants, brow carrier, eye-wet borrow, eyelashes, beard effect and morph
 * corrections; the models a build draws, with `LoadModelData` and `GetPartModelData`); the animation layers, read from
 * their graphs, in layer 9 (`LoadAnimationData`, `GetAnimationData`); the edit doors in layer 10 (`Has<Type>Data`
 * for the controller's edit check, and what the panel lists: tuck states, option colour areas, sculpt limits and
 * zones; the zone under a sculpt pick, `LoadSculptZoneData` and `GetSculptZoneData`, and a location's morph names); the stage's at the cutover (`ListLightNames`, `GetLightListData`, `LoadLightData`, `GetLightData`, `ListBackdropNames`, `GetBackdropListData`, `GetBackdropData`, `GetReflectionListData`; `GetAnimationListData`). Carbon's `Update<Type>` waits for a consumer. A door that reads a model takes it as the caller read it
 * through resMan.
 *
 * Modelled on: EveSOFDataMgr (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.h:839-871)
 * Lookups as `EveSOFDataMgr.cpp:191-660`. Ours (extensions register).
 */
export class CjsAvatarDataMgr
{

    /** The class's registered name; never `Function.name`. The catalogue is a manager, not on the graph. */
    static className = "CjsAvatarDataMgr";

    /** @type {Map<string, CjsCharacterPart>} Every loaded part record by name. */
    _partData = new Map();

    /** @type {Map<string, CjsAvatarDataPartType>} Every part type's rules by name. */
    _partTypeData = new Map();

    /** @type {CjsAvatarDataGeneric|null} The facts that span part types. */
    _genericData = null;

    /**
     * Every indexed character source's configured kind, by its `res:` path; null until the first lazy load indexes them
     * through `blue.paths` (`_IndexSources`).
     * @type {Map<string, string>|null}
     */
    _sourceKinds = null;

    /** @type {string[]|null} Every indexed source's path, sorted, so a folder's sources are one range (`_ListSources`). */
    _sourcePaths = null;

    /**
     * The character object builders `_IndexSources` registered on resMan, to take out again when the data is replaced
     * (`_UnregisterBuilders`): the resMan, each extension's loader before, and the one registered; null for none.
     * @type {?{ resMan: object, displaced: Map<string, ?Function>, registered: Map<string, Function> }}
     */
    _builders = null;

    /** @type {Map<string, CjsAvatarPartMetadata>} Each loaded part's metadata, its entries decoded at load, by part name. */
    _metadataData = new Map();

    /**
     * Each loaded part's metadata as the rules read it (`decodeMetadata`), decoded on first read, by part name.
     * @type {Map<string, CjsAvatarMetadata>}
     */
    _decodedMetadata = new Map();

    /** @type {Map<string, CjsAvatarType>} Each loaded `.type`, decoded at load, by its `res:` path. */
    _typeData = new Map();

    /** The name of the part type that is the archetype (`archetype`), found in `SetData`; "" for none. */
    _archetypeName = "";

    /** @type {Map<string, ?{ bloodline: string, head: string, morphTarget: string }>} `GetBloodlineData`, by sex and archetype. */
    _bloodlineData = new Map();

    /** @type {Map<string, CjsAvatarFoundation>} `GetFoundationData`, by sex and archetype. */
    _foundationData = new Map();

    /** @type {Map<string, boolean>} `_IsOfferedFoundation`, by sex and archetype. */
    _offeredFoundationData = new Map();

    /** @type {Map<string, object>} `GetEyelashData`, by sex. */
    _eyelashData = new Map();

    /** @type {Map<string, CjsAvatarMeshDependant[]>} `GetMeshDependantData`, by sex. */
    _meshDependantData = new Map();

    /**
     * The texture tables `CjsCharacterTextureRoles` reads map names by, built from the generic in `SetData`, as
     * `EveSOFDataMgr::GenerateGenericData` builds its derived tables once (`EveSOFDataMgr.cpp:1892-2103`).
     * @type {CjsCharacterTextureRoleSet|null}
     */
    _textureRoles = null;

    /**
     * Each area shader's generic data by its file name, compiled from the generic in `SetData`, as
     * `EveSOFDataMgr::GenerateGenericData` builds `areaShaderData` once (`EveSOFDataMgr.cpp:1892-2103`, :2030).
     * @type {Map<string, CjsAvatarAreaShaderData>|null}
     */
    _areaShaderData = null;

    /**
     * Each part type's `areaBatches` rows compiled for matching (`areaBatchData`), by part type name, built in `SetData`
     * as `_areaShaderData` is; a part type with no rows has none.
     * @type {Map<string, CjsAvatarAreaBatchRow[]>}
     */
    _areaBatchData = new Map();

    /**
     * Every model the catalogue loaded, by its `res:` path: its authored values, as resMan built it without initializing
     * (`LoadModelData`).
     * @type {Map<string, object>}
     */
    _modelData = new Map();

    /**
     * The colour areas each zone map the catalogue read selects, by its `res:` path, ascending (`LoadColorAreaData`).
     * @type {Map<string, number[]>}
     */
    _colorAreaData = new Map();

    /**
     * The colour areas each colourise detail the catalogue read paints through its zone map, by the pair's key
     * (`maskAreaKey`), ascending (`LoadColorAreaData__Detail`).
     * @type {Map<string, number[]>}
     */
    _maskAreaData = new Map();

    /**
     * Each sculpt limits file the catalogue read, by its `res:` path: its limits, each morph's name in lower case, the
     * spelling the morph bake keys by (`CjsAvatarBuildMorph.namedWeights`) (`LoadSculptLimitData`).
     * @type {Map<string, Array<{ name: string, min: number, max: number }>>}
     */
    _sculptLimitData = new Map();

    /**
     * Each sex's default morphs, by the sex's name, decoded once in `SetData`: each morph's name in lower case, the
     * spelling the morph bake keys by (`CjsAvatarBuildMorph.namedWeights`), and its weight (`GetDefaultMorphData`).
     * @type {Map<string, Array<{ name: string, value: number }>>}
     */
    _defaultMorphData = new Map();

    /**
     * Each sculpt zone map the catalogue read, by its `res:` path: the CPU image resMan holds it as (`Tr2ImageRes`, on
     * `ex` "raw"), sampled while it is good, as `Tr2Sprite2dPickingMask` holds its mask (`LoadSculptZoneData`).
     * @type {Map<string, Tr2ImageRes>}
     */
    _sculptZoneData = new Map();

    /**
     * Each sex's graphs' parameters nodes and its animation layers, decoded once from the graphs (`LoadAnimationData`),
     * by the sex's name. The graphs are not kept.
     * @type {Map<string, { graphs: CjsAvatarAnimationGraph[], layers: CjsAvatarAnimationLayer[] }>}
     */
    _animationData = new Map();

    /**
     * Each sex's movement data, decoded once (`LoadMovementData`).
     * @type {Map<string, CjsAvatarMovementData>}
     */
    _movementData = new Map();

    /**
     * Each light rig the catalogue read, by its `res:` path: its authored values, as resMan built it (`LoadLightData`).
     * @type {Map<string, object>}
     */
    _lightData = new Map();

    /**
     * The backdrops, by name, in listing order (`_GetBackdrops`); null until first listed after `SetData`.
     * @type {Map<string, CjsAvatarBackdropData>|null}
     */
    _backdropData = null;

    /**
     * Loads the whole catalogue from one file through resMan, then `SetData`, as `EveSOFDataMgr::LoadData` does
     * (`EveSOFDataMgr.cpp:592-611`).
     * @adapted resMan's LoadObject answers a promise in the browser, so this does too.
     * @param {string} filePath The catalogue's `res:` path.
     * @returns {Promise<boolean>}
     */
    async LoadData(filePath)
    {
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: start loading data from: %s", filePath);
        const data = await blue.resMan.LoadObject(filePath);
        if (!data)
        {
            CcpLog.CCP_LOGERR("Couldn't find avatar catalogue resource file %s or it is not of correct type!", filePath);
            return false;
        }
        if (!this.SetData(data))
        {
            CcpLog.CCP_LOGERR("resource set avatar catalogue resource file: %s", filePath);
            return false;
        }
        return true;
    }

    /**
     * Takes catalogue data handed in and builds the lookups from it: clears every map, the source index and what was
     * derived from them, taking out the object builders the index registered (`_UnregisterBuilders`), then indexes each
     * record class by name, failing on a duplicate, as `EveSOFDataMgr::SetData` and `LoadHullData` do
     * (`EveSOFDataMgr.cpp:514-589, 645-660`); checks every rule's vocabulary (`checkVocabulary`), as
     * `areaShaderData` checks its rules' names; and decodes each sex's default morphs into the bake's spelling
     * (`GetDefaultMorphData`).
     * @param {CjsAvatarData} data The data.
     * @returns {boolean}
     * @throws {Error} For a part type, output or operation texture whose rule names a value its class does not list, a
     *   `neutral` output another output names as its base, an area shader rule naming a batch or region areas do
     *   not carry, and a sculpt drag axis naming a direction the generic's `sculptMorphDirections` do not list.
     */
    SetData(data)
    {
        if (!data)
        {
            CcpLog.CCP_LOGERR("No data passed to CjsAvatarDataMgr::SetData");
            return false;
        }

        this._partData.clear();
        this._partTypeData.clear();
        this._genericData = null;
        this._textureRoles = null;
        this._areaShaderData = null;
        this._areaBatchData = new Map();
        this._UnregisterBuilders();
        this._sourceKinds = null;
        this._sourcePaths = null;
        this._metadataData.clear();
        this._decodedMetadata.clear();
        this._typeData.clear();
        this._archetypeName = "";
        this._bloodlineData.clear();
        this._foundationData.clear();
        this._offeredFoundationData.clear();
        this._eyelashData.clear();
        this._meshDependantData.clear();
        this._modelData.clear();
        this._colorAreaData.clear();
        this._maskAreaData.clear();
        this._sculptLimitData.clear();
        this._defaultMorphData.clear();
        this._sculptZoneData.clear();
        this._animationData.clear();
        this._movementData.clear();
        this._lightData.clear();
        this._backdropData = null;

        if (!CjsAvatarDataMgr.indexByName(data.partType, this._partTypeData, "part type"))
        {
            CcpLog.CCP_LOGERR("Error loading part type data!");
            return false;
        }
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: loaded %d part types", this._partTypeData.size);
        for (const partType of this._partTypeData.values()) if (partType.archetype && this._archetypeName === "") this._archetypeName = partType.name;

        if (!CjsAvatarDataMgr.indexByName(data.part, this._partData, "part"))
        {
            CcpLog.CCP_LOGERR("Error loading part data!");
            return false;
        }
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: loaded %d parts", this._partData.size);

        if (!data.generic)
        {
            CcpLog.CCP_LOGERR("Error loading generic data!");
            return false;
        }
        CjsAvatarDataMgr.checkVocabulary(data.partType, data.generic);
        this._genericData = data.generic;
        for (const sex of data.generic.sexes) this._defaultMorphData.set(sex.name, sex.defaultMorphs.map(entry => ({ name: entry.name.toLowerCase(), value: entry.value })));
        this._textureRoles = CjsAvatarDataMgr.textureRoleSet(data.generic);
        this._areaShaderData = CjsAvatarDataMgr.areaShaderData(data.generic, this._textureRoles);
        this._areaBatchData = CjsAvatarDataMgr.areaBatchData(data.partType);
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: loaded generics");
        return true;
    }

    /**
     * Loads the named part records and what each names, so a synchronous build can follow: for each part not in the
     * part map, its folder's own `metadata.yaml` and every `.type`, `.color` and `.proj` below its folder, each read
     * through resMan and identified by its path (`_pdpID`), joined into one `CjsCharacterPart` whose `partType` is the
     * part type whose category holds it. A part that has no indexed file, or one of whose records does not load, is
     * logged and left out; the others still load. Call `SetData` first: the part types and sexes come from its data.
     *
     * Ours: the lazy supply the old library made (`CjsCharacterLibraryManager.GetPart` and `JoinPart`), moved here.
     * Carbon loads its whole data in `LoadData`; the paper doll's content is thousands of files, read as they are needed.
     * @param {string[]} names Part names: each part folder's `res:` path, without a trailing slash.
     * @returns {Promise<boolean>} Whether every named part is in the part map.
     */
    async LoadPartData(names)
    {
        this._IndexSources();

        const pending = names.filter(name => !this._partData.has(name));
        const parts = await Promise.all(pending.map(name => this._LoadPart(name)));

        let loaded = true;
        for (const part of parts)
        {
            if (part === null) loaded = false;
            else if (!this._partData.has(part.name)) this._AddPart(part);
        }
        return loaded;
    }

    /**
     * Puts a loaded part into the part map and decodes what its doors read, once: its metadata's modifier entries
     * (`decodePartMetadata`) and each of its `.type`s (`decodeType`), as `EveSOFDataMgr::LoadHullData` generates a
     * hull's derived data as it indexes it (`EveSOFDataMgr.cpp:645-672`).
     * @param {CjsCharacterPart} part The part.
     * @returns {void}
     */
    _AddPart(part)
    {
        this._partData.set(part.name, part);
        if (part.metadata !== null) this._metadataData.set(part.name, CjsAvatarDataMgr.decodePartMetadata(part.metadata, this._genericData.utilityShapeFolder));

        // An item's records hold every type below its folder, so a nested item's are decoded once.
        for (const type of part.types) if (!this._typeData.has(type._pdpID)) this._typeData.set(type._pdpID, CjsAvatarDataMgr.decodeType(type));
    }

    /**
     * One part record, for the avatar factory: the catalogue's own, or null when the catalogue has none.
     * @adapted Carbon answers a const pointer into its map (`EveSOFDataMgr.cpp:201-209`); JavaScript has no const, so
     *   the caller must not change it.
     * @param {string} name The part's name.
     * @returns {CjsCharacterPart|null}
     */
    GetPartData(name)
    {
        const record = this._partData.get(name);
        return record === undefined ? null : record;
    }

    /**
     * One part type's rules, for the avatar factory and the paper doll rules: the catalogue's own, or null.
     * @adapted As `GetPartData`: the caller must not change it.
     * @param {string} name The part type's name.
     * @returns {CjsAvatarDataPartType|null}
     */
    GetPartTypeData(name)
    {
        const record = this._partTypeData.get(name);
        return record === undefined ? null : record;
    }

    /**
     * The name of the part type that is the archetype (`archetype`): the foundation's, whose part holds the sculpt.
     * Found once, in `SetData`; "" for none.
     *
     * Ours: the factory's scan of every part type (`CjsAvatarFactory.GetArchetypeName`), moved here as a lookup.
     * @returns {string}
     */
    GetArchetypeName()
    {
        return this._archetypeName;
    }

    /**
     * Whether the catalogue holds a part record (`LoadPartData` loaded it).
     *
     * Modelled on: `EveSOFDataMgr::HasHullData` (`EveSOFDataMgr.h:854`).
     * @param {string} name The part's name.
     * @returns {boolean}
     */
    HasPartData(name)
    {
        return this._partData.has(name);
    }

    /**
     * Whether the catalogue holds a part type's rules. The controller checks an edit's part type with it, as
     * `EveSOFDNA::ValidateContent` checks each name a DNA gives against the data manager (`EveSOFDNA.cpp:130-199`).
     *
     * Modelled on: `EveSOFDataMgr::HasHullData` (`EveSOFDataMgr.h:854`, `EveSOFDataMgr.cpp:191-195`).
     * @param {string} name The part type's name.
     * @returns {boolean}
     */
    HasPartTypeData(name)
    {
        return this._partTypeData.has(name);
    }

    /**
     * Whether a part type offers an option for a sex: `GetOptionData` lists it by name, the archetype's by its part
     * folder below the sex's root (`_OptionValue`), the value its part takes. The controller checks an edit's option with
     * it, as `EveSOFDNA::ValidateContent` checks a material name (`EveSOFDNA.cpp:124-133`). A `.type` part type's items
     * must be loaded (`LoadPartData`); the part type must be known (`HasPartTypeData`).
     *
     * Modelled on: `EveSOFDataMgr::HasMaterialData` (`EveSOFDataMgr.h:863`, `EveSOFDataMgr.cpp:263-267`).
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {boolean}
     */
    HasOptionData(sex, partTypeName, option)
    {
        return this.ListOptionNames(sex, partTypeName).includes(option);
    }

    /**
     * Whether the catalogue holds a palette record: a `.color` file a loaded part folder holds (`LoadPartData`). The
     * controller checks an edit's palette with it, as `EveSOFDNA::ValidateContent` checks a pattern name
     * (`EveSOFDNA.cpp:172-190`).
     *
     * Modelled on: `EveSOFDataMgr::HasPatternData` (`EveSOFDataMgr.h:866`, `EveSOFDataMgr.cpp:287-291`).
     * @param {string} path The palette's `res:` path.
     * @returns {boolean}
     */
    HasPaletteData(path)
    {
        return this._GetColorVariation(path) !== null;
    }

    /**
     * One loaded part folder's metadata for the paper doll rules, each modifier entry decoded once, when the part loaded
     * (`decodeModifier`), or null when the folder holds no `metadata.yaml`.
     *
     * Ours: the old library decoded the entries where it read them (`CjsCharacterLibraryManager.decodeModifiers`,
     * `CjsCharacterLibraryManager.js:846-867`); the catalogue hands them out decoded, so the rules parse no path.
     * @param {string} name The part folder's `res:` path.
     * @returns {CjsAvatarPartMetadata|null} A copy.
     * @throws {Error} For a part `LoadPartData` has not loaded.
     */
    GetPartMetadataData(name)
    {
        this._GetLoadedPart(name);
        const metadata = this._metadataData.get(name);
        return metadata === undefined ? null : structuredClone(metadata);
    }

    /**
     * A recipe's kept entries that are utility shapes (below the generic's `utilityShapeFolder`), each decoded
     * (`decodeModifier`), in order: the fitting requests the recipe states (`CjsAvatarRules.fitting`). New objects.
     *
     * Ours: the entries come decoded as a part's metadata entries do (`GetPartMetadataData`), so the rules parse no path.
     * @param {Array<{ path: string, weight: ?number }>} modifiers The recipe's kept entries (`CjsAvatarDefinition.modifiers`).
     * @returns {CjsAvatarModifier[]}
     */
    GetRecipeShapeData(modifiers)
    {
        const folder = this._genericData.utilityShapeFolder;
        return modifiers.map(modifier => CjsAvatarDataMgr.decodeModifier(modifier, folder)).filter(modifier => modifier.utility);
    }

    /**
     * Where one option of a part type is for a sex: for an option a recipe names by folder (no `option`), that folder
     * and variation (`FetchRecipeOption`, `CjsCharacterLibraryManager.js:1768-1774`); for a part type whose options are
     * `.type`s, the item that offers the option's `.type` (the folder its `types/` folder sits in) and the part folder
     * and variation the `.type` names (`FetchOptionPart`, :799-814), the `.type` being the one among the part type's
     * items' types whose option name is the option (`_GetOptionIds`); otherwise the item folder its options rule names (`self`: the
     * category; else the category's folder named by the option; `FetchOptions`, :730-753). The items must be loaded
     * (`LoadPartData`).
     *
     * Ours: moved from the rules' `optionFolder` and the factory's `_GetOptionTypes`, which read the `.type`'s path.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name, or "" for a recipe's folder.
     * @param {string} recipePath The folder a recipe names below the root, when `option` is "".
     * @param {string} recipeVariation The variation a recipe names, when `option` is "".
     * @returns {CjsAvatarOptionFolder|null} Null for a `.type` option the catalogue holds no `.type` for.
     */
    GetOptionFolderData(sex, partTypeName, option, recipePath, recipeVariation)
    {
        const root = this._GetSex(sex).root, partType = this._partTypeData.get(partTypeName);
        if (option === "") return { path: recipePath, part: recipePath, base: root + recipePath, variation: recipeVariation, colorVariant: "" };

        if (partType.options === CjsAvatarDataPartType.Options.type)
        {
            const type = this._GetOptionType(sex, partTypeName, option);
            if (type === null) return null;

            const path = type.path.slice(root.length, type.path.lastIndexOf("/types/"));
            return { path, part: type.part, base: root + type.part, variation: type.variation, colorVariant: type.colorVariant };
        }

        const path = partType.options === CjsAvatarDataPartType.Options.self ? partType.category : partType.category + "/" + option;
        return { path, part: path, base: root + path, variation: "", colorVariant: "" };
    }

    /**
     * One part type's options for a sex, in the order a recipe entry is matched against them: for a part type whose
     * options are `.type`s, every `.type` its loaded items hold, each once, by path (`_ListOptionTypes`), with the part
     * folder and variation it names and its colour variant, each named uniquely in the part type (`_GetOptionIds`);
     * otherwise each item (`ListPartNames`), its folder the part, with no variation or colour variant, named as the
     * default DNA names options (`optionName`). A `.type` part type's items must be loaded (`LoadPartData`).
     *
     * Ours: moved from the factory's recipe reading (`_GetTypes`, `_CollectTypes`), which listed the `.type`s itself
     * and named each from its path; the old `CjsCharacterLibraryManager.ResolveRecipeEntry` and `FetchRecipeOption`
     * (`CjsCharacterLibraryManager.js:1734-1777`).
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarOption[]} New objects.
     */
    GetOptionData(sex, partTypeName)
    {
        if (this._partTypeData.get(partTypeName).options === CjsAvatarDataPartType.Options.type)
        {
            const types = this._ListOptionTypes(sex, partTypeName), ids = this._GetOptionIds(sex, partTypeName, types);
            return types.map((type, index) => ({ name: ids[index], part: type.part, variation: type.variation, colorVariant: type.colorVariant }));
        }

        const root = this._GetSex(sex).root;
        return this.ListPartNames(sex, partTypeName).map(name => ({ name: CjsAvatarDataMgr.optionName(name), part: name.slice(root.length), variation: "", colorVariant: "" }));
    }

    /**
     * One sex's body carriers, for the paper doll rules: the nude parts (the generic's `bodyCarriers`); the dependants
     * each names in its own carrier categories (the torso's sleeves, from its metadata); then every model folder in the
     * garments' dependant categories (`bodyCarrierGarmentDependants`, `ListModelFolderNames`), a garment's own body
     * piece (`garment` true). Each with its category (the dependant category the data names that holds it, else its
     * first folder) and its metadata's occludes and utility shapes (`CjsAvatarRules.decodeModifiers`). The carriers'
     * folders and the dependants they name must be loaded (`LoadPartData`); one that is not reads as having no metadata.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchBodyCarriers` (`CjsCharacterLibraryManager.js:393-440`) and the
     * carrier record `CjsPaperDollInstance.PrepareBodyCarrierAssembly` made of it (`CjsPaperDollInstance.js:488-492`),
     * moved here from the rules' `bodyCarriers`.
     * @adapted no model: a carrier's model, its meshes and what replaces them are the body build's (layer 8).
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarBodyCarrier[]} New objects, in order: the nude parts, their dependants, the body pieces.
     * @throws {Error} For a metadata entry no rule reads (`CjsAvatarRules.decodeModifiers`).
     */
    GetBodyCarrierData(sex)
    {
        const root = this._GetSex(sex).root, parts = this._genericData.bodyCarriers;
        const garmentDependants = this._genericData.bodyCarrierGarmentDependants.map(value => value.str);
        // The dependant categories the data names; any other carrier's category is its first folder.
        const categories = [ ...parts.flatMap(part => part.dependants.map(value => value.str)), ...garmentDependants ];

        // The nude parts, then the dependants each names in its own carrier categories.
        const own = parts.map(part => part.path);
        for (const part of parts.filter(value => value.dependants.length))
        {
            const decoded = this._DecodeCarrierMetadata(root + part.path);
            for (const dependant of decoded ? decoded.dependants : [])
                if (part.dependants.some(category => dependant.startsWith(category.str + "/"))) own.push(dependant);
        }

        // The garments' own body pieces.
        const paths = new Set(own);
        for (const category of garmentDependants)
        {
            for (const name of this.ListModelFolderNames(root + category)) paths.add(name.slice(root.length));
        }

        const carriers = [];
        for (const path of paths)
        {
            const decoded = this._DecodeCarrierMetadata(root + path);
            carriers.push({
                part: path, category: categories.find(category => path.startsWith(category + "/")) ?? path.slice(0, path.indexOf("/")), path,
                garment: !own.includes(path), occludes: decoded ? Array.from(decoded.occludes) : [],
                utility: decoded ? structuredClone(decoded.shapes) : { requests: [], occlusions: [] }
            });
        }
        return carriers;
    }

    /**
     * A carrier folder's metadata as a worn part's (`CjsAvatarRules.decodeModifiers`, through `_GetMetadata`), or null
     * when the folder is not loaded or holds none.
     * @param {string} name The folder's `res:` path.
     * @returns {?CjsAvatarMetadata} The catalogue's own.
     * @throws {Error} For a metadata entry no rule reads.
     */
    _DecodeCarrierMetadata(name)
    {
        const folder = this._FirstMetadataFolder([ name + "/" ]);
        return folder === null ? null : this._GetMetadata(folder);
    }

    /**
     * The facts that span part types: the catalogue's own, or null before data is set.
     * @adapted As `GetPartData`: the caller must not change it (`EveSOFDataMgr.cpp:356-359`).
     * @returns {CjsAvatarDataGeneric|null}
     */
    GetGenericData()
    {
        return this._genericData;
    }

    /**
     * The names of one part type's items for one sex, sorted, listed from the catalogue's index by its options rule: the
     * category folder itself (`self`); each first-level folder below it (`folder`); or each folder holding a `types/`
     * folder (`type`). Lists only indexed character sources, as `LoadPartData` loads them. Call `SetData` first.
     *
     * Ours: the listing the old library made for its options (`CjsCharacterLibraryManager.FetchOptions`), moved here.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {string[]} Part folders' `res:` paths, without a trailing slash.
     */
    ListPartNames(sex, partTypeName)
    {
        this._IndexSources();
        const partType = this._partTypeData.get(partTypeName);
        const folder = this._GetSex(sex).root + partType.category, Options = CjsAvatarDataPartType.Options;
        if (partType.options === Options.self) return [ folder ];

        const names = new Set();
        for (const path of this._ListSources(folder + "/"))
        {
            // A file directly in the category folder is in no item.
            const end = partType.options === Options.folder ? path.indexOf("/", folder.length + 1) : path.lastIndexOf("/types/");
            if (end > 0 && (partType.options === Options.folder || this._sourceKinds.get(path) === CjsAvatarDataMgr.typeKind)) names.add(path.slice(0, end));
        }
        return Array.from(names).sort();
    }

    /**
     * Every part type's name, in the catalogue's order (the order its data lists them).
     * @returns {string[]}
     */
    ListPartTypeNames()
    {
        return Array.from(this._partTypeData.keys());
    }

    /**
     * The folders directly below a folder that hold an indexed character source anywhere below them, sorted: the
     * variation folders of a part, the version folders of a dependant. Lists from the index, as `ListPartNames`.
     *
     * Ours: the folder test the old library made on its file list (`CjsCharacterLibraryManager.FetchOptionPart` and
     * `FetchDependantPart`, a folder that lists any file), moved here.
     * @param {string} folder A folder's `res:` path, without a trailing slash.
     * @returns {string[]} The folders' `res:` paths, without a trailing slash.
     */
    ListFolderNames(folder)
    {
        const names = new Set();
        for (const path of this._ListSources(folder + "/"))
        {
            const end = path.indexOf("/", folder.length + 1);
            if (end > 0) names.add(path.slice(0, end));
        }
        return Array.from(names).sort();
    }

    /**
     * Whether the catalogue lists a folder: an indexed character source lies below it, so `ListFolderNames` lists it
     * among its parent folder's. The name compares with its case, as the index's names are lower-case.
     *
     * Ours: the factory's folder test (`_IsFolder`), moved here so the factory cuts no path.
     * @param {string} name A folder's `res:` path, without a trailing slash.
     * @returns {boolean}
     */
    HasFolderData(name)
    {
        return this._HasSources(name + "/");
    }

    /**
     * The folders directly below a folder that hold a model directly in them (a model source that is not a lower LOD),
     * sorted: the body pieces a garment can ask for, in one of the generic's garment dependant categories.
     *
     * Ours: the listing the old library made for the body carriers (`CjsCharacterLibraryManager.FetchBodyCarriers`,
     * `CjsCharacterLibraryManager.js:405, 413-421`), moved here.
     * @param {string} folder A folder's `res:` path, without a trailing slash.
     * @returns {string[]} The folders' `res:` paths, without a trailing slash.
     */
    ListModelFolderNames(folder)
    {
        const names = new Set();
        for (const path of this._ListSources(folder + "/"))
        {
            if (this._sourceKinds.get(path) !== CjsAvatarDataMgr.modelKind) continue;
            const rest = path.slice(folder.length + 1).split("/");
            if (rest.length === 2 && !CjsAvatarDataMgr.lowerLodModel.test(rest[1])) names.add(folder + "/" + rest[0]);
        }
        return Array.from(names).sort();
    }

    /**
     * The tuck state names of one garment option, in the order its `tuck` member indexes them: the versions of the mesh
     * dependant its part type owns and its metadata lists among its dependants (`GetMeshDependantData`; the drape's
     * `standard`, `tuck`, `bunchedup`), else the generic's `defaultTuckStates`. The option's folders must be loaded
     * (`LoadPartData`).
     *
     * Ours: Graphene's `tuckStates` (`TrinityCharacter.js:1849-1853`, read by the panel's Tucking stepper at :1986-1989),
     * over the drape states the old library had (`FetchMeshDependants`, `CjsPaperDollInstance.js:1153, 1328`) and the
     * garment's dependants (`bodyComposition.js:153-155`), moved here.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {string[]} A new list.
     * @throws {Error} For a mesh dependant whose versions are not 0 to N (`GetMeshDependantData`), or a metadata entry no
     *   rule reads.
     */
    ListTuckStateNames(sex, partTypeName, option)
    {
        const where = this.GetOptionFolderData(sex, partTypeName, option, "", "");
        const folder = where === null ? null : this._FirstMetadataFolder(this._PartFolders(where.base, where.variation));
        if (folder !== null)
        {
            const dependants = this._GetMetadata(folder).dependants;
            const entry = this._GetMeshDependants(sex).find(value => value.owner === partTypeName && dependants.includes(value.path));
            if (entry !== undefined) return entry.versions.map(version => version.name);
        }
        return Array.from(this._genericData.defaultTuckStates);
    }

    /**
     * The options a part type offers a sex, as an editor lists them, in `GetOptionData`'s order: each option's name
     * (`_GetOptionIds`), for the archetype its part folder below the sex's root, which its part takes as its option
     * (`CjsAvatarFactory.ReadRecipe`); a part type that offers an option only where its part ships a mesh
     * (`requiresModel`) leaves out each whose part folder holds no model (`GetPartModelData`). A `.type` part type's items
     * and each option's part folder must be loaded (`LoadPartData`).
     *
     * Ours: the option dropdown Graphene's panel fills from the old components (`TrinityCharacter.js:1991-1994`, from
     * `CjsCharacterLibraryManager.FetchOptions`, `CjsCharacterLibraryManager.js:697-768`, its `requiresModel` filter
     * at :740-746), moved here.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {string[]} A new list.
     */
    ListOptionNames(sex, partTypeName)
    {
        const partType = this._partTypeData.get(partTypeName);
        return this._ListOfferedOptions(sex, partTypeName).map(option => CjsAvatarDataMgr._OptionValue(partType, option));
    }

    /**
     * The options a part type offers a sex, as `ListOptionNames` lists them, each its value (`name`, the one
     * `ListOptionNames` gives) and its label by the part type's `optionLabel` rule (`CjsAvatarDataPartType.OptionLabel`):
     * `name`, its value; `bloodline`, an archetype's bloodline head's folder name (`GetBloodlineData`), its words split at
     * the generic's `optionLabelSeparator`, each capitalised and joined by `optionLabelJoin` (every listed foundation
     * has one, `_IsOfferedFoundation`). Loaded as `ListOptionNames`; for `bloodline`, the heads too (`LoadOptionData`,
     * `LoadFoundationData`).
     *
     * Ours: the option dropdown's labels Graphene's panel showed: a foundation's from its head's name
     * (`foundation.js:25-31`, over `CjsCharacterLibraryManager.FetchFoundationOptions`, `CjsCharacterLibraryManager.js:
     * 1563`), every other option by its id (`TrinityCharacter.js:2070`, `value.label || value.id`, its records carrying no
     * label), moved here as part type data.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarListEntry[]} New objects.
     * @throws {Error} As `GetBloodlineData` does, for a `bloodline` part type.
     */
    GetOptionListData(sex, partTypeName)
    {
        const partType = this._partTypeData.get(partTypeName), root = this._GetSex(sex).root;
        const { optionLabelSeparator, optionLabelJoin } = this._genericData;

        return this._ListOfferedOptions(sex, partTypeName).map(option =>
        {
            const name = CjsAvatarDataMgr._OptionValue(partType, option);
            if (partType.optionLabel !== CjsAvatarDataPartType.OptionLabel.bloodline) return { name, label: name };

            // An offered foundation has a bloodline (`_IsOfferedFoundation`).
            const head = this._GetBloodline(sex, root + option.part).head;
            const words = head.slice(head.lastIndexOf("/") + 1).split(optionLabelSeparator);
            return { name, label: words.map(CjsAvatarDataMgr.capitalize).join(optionLabelJoin) };
        });
    }

    /**
     * The options a part type offers a sex, in `GetOptionData`'s order: a part type that offers an option only where
     * its part ships a mesh (`requiresModel`) leaves out each whose part folder holds no model (`GetPartModelData`); the
     * archetype leaves out each archetype that is not an offered foundation (`_IsOfferedFoundation`), as the old
     * `FetchFoundationOptions` did, and offers none until the bloodline heads that say so are loaded
     * (`CjsAvatarFactory.LoadOptionData`, `CjsAvatarFactory._ReadRecipeEntry`, `LoadFoundationData`): the panel's doors
     * count the choices loaded (`CjsAvatarController.GetSectionData`), so a section asked before then shows no Item
     * field, not an error.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarOption[]} New objects.
     */
    _ListOfferedOptions(sex, partTypeName)
    {
        const partType = this._partTypeData.get(partTypeName), root = this._GetSex(sex).root;
        let options = this.GetOptionData(sex, partTypeName);
        if (partType.archetype)
        {
            if (!this.ListFolderNames(root + this._genericData.bloodlineHeadFolder).every(head => this.HasPartData(head))) return [];
            options = options.filter(option => this._IsOfferedFoundation(sex, root + option.part));
        }
        if (!partType.requiresModel) return options;

        return options.filter(option =>
        {
            const where = this.GetOptionFolderData(sex, partTypeName, option.name, "", "");
            return this.GetPartModelData(where.base, where.variation) !== "";
        });
    }

    /**
     * The value a part takes as its option for one of its part type's options: for the archetype its part folder below
     * the sex's root, as a recipe sets it (`CjsAvatarFactory._ReadRecipeEntry`); otherwise its name.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarOption} option The option (`GetOptionData`).
     * @returns {string}
     */
    static _OptionValue(partType, option)
    {
        return partType.archetype ? option.part : option.name;
    }

    /**
     * The palettes an editor offers for one option of a part type, by the part type's `paletteMenu` rule, each with its
     * label (`paletteLabel`) and the palettes it stands for: `listed`, each palette the item lists
     * (`GetPartPaletteData`) as listed; `swatches`, its area-1 swatches (a palette setting area 1 alone) where it lists
     * any, else every one, ordered by label; `merged`, every option's of the part type (`GetOptionData`), in option order,
     * each once, a palette whose colours equal an earlier one's standing in that one (its `paths`), and labels two
     * entries share told apart by each one's folder. Where the part type has a secondary palette (`secondaryPalettes`),
     * only the palettes that set area 1 are offered (`GetSecondaryPaletteListData` lists the rest). No rule offers none;
     * the part type's section does, where it says so (`CjsAvatarDataSection.neutral`): a first entry labelled by the
     * generic's `neutralPaletteLabel`, whose path is "", the palette `CjsAvatarController.SetPalette` takes for none.
     * The option's palettes and their records must be loaded (`LoadPartPaletteData`); for `merged`, every option's.
     *
     * Ours: Graphene's palette menus (`paletteMenus.js:36-89`, `PaletteMenu`, `preparePaletteMenus`; `SkinMenu`
     * :91-99), from the old palette records (`CjsCharacterLibraryManager.paletteRecord`), moved here with their
     * per-class branches as part type data; the neutral entry is Graphene's (graphene 3bcd4b0
     * `TrinityCharacter.js:2119`, its `SECTIONS` `neutral` switch).
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {Array<{ path: string, label: string, paths: string[] }>} New objects.
     */
    GetPaletteListData(sex, partTypeName, option)
    {
        const entries = this._ListMenuPalettes(sex, partTypeName, option);
        if (this._genericData.sections.find(row => row.name === partTypeName).neutral) entries.unshift({ path: "", label: this._genericData.neutralPaletteLabel, paths: [ "" ] });
        return entries;
    }

    /**
     * The palettes one option's palette menu lists by its part type's `paletteMenu` rule (`GetPaletteListData`),
     * without the section's neutral entry.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {Array<{ path: string, label: string, paths: string[] }>} New objects.
     */
    _ListMenuPalettes(sex, partTypeName, option)
    {
        const partType = this._partTypeData.get(partTypeName), Menu = CjsAvatarDataPartType.PaletteMenu;
        const primary = palettes => partType.secondaryPalettes ? palettes.filter(palette => palette.areas.includes(1)) : palettes;

        if (partType.paletteMenu === Menu.merged)
        {
            const entries = [], byColors = new Map(), seen = new Set();
            for (const value of this.GetOptionData(sex, partTypeName))
            {
                for (const palette of primary(this._ListOptionPalettes(sex, partTypeName, value.name)))
                {
                    if (seen.has(palette.path)) continue;
                    seen.add(palette.path);
                    const record = this._GetColorVariation(palette.path);
                    const key = record === null ? palette.path : JSON.stringify([ record.color1, record.color2, record.color3 ].map(color => Array.from(color)));
                    const found = byColors.get(key);
                    if (found !== undefined)
                    {
                        found.paths.push(palette.path);
                        continue;
                    }
                    const entry = { path: palette.path, label: this._PaletteLabel(sex, partType, palette), paths: [ palette.path ] };
                    byColors.set(key, entry);
                    entries.push(entry);
                }
            }
            return CjsAvatarDataMgr._DistinctLabels(entries);
        }

        const palettes = primary(this._ListOptionPalettes(sex, partTypeName, option));
        if (partType.paletteMenu === Menu.listed) return palettes.map(palette => ({ path: palette.path, label: this._PaletteLabel(sex, partType, palette), paths: [ palette.path ] }));
        if (partType.paletteMenu !== Menu.swatches) return [];

        const swatches = palettes.filter(palette => palette.areas.length === 1 && palette.areas[0] === 1);
        return CjsAvatarDataMgr._ByLabel((swatches.length > 0 ? swatches : palettes).map(palette => ({ path: palette.path, label: this._PaletteLabel(sex, partType, palette), paths: [ palette.path ] })));
    }

    /**
     * The secondary palettes an editor offers for one option of a part type that has them (`secondaryPalettes`): the
     * palettes the item lists that do not set area 1 (eye shadow's and hair's areas-2-and-3 swatches), each labelled
     * (`paletteLabel`), ordered by label where the part type's menu is `swatches`, else as listed. None for a part type
     * without. Loaded as `GetPaletteListData`.
     *
     * Ours: Graphene's `SecondaryPaletteMenu` (`paletteMenus.js:108-113`) and the hair source's secondary list
     * (`CjsPaperDollHairSource.js:76-85`), moved here.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {Array<{ path: string, label: string, paths: string[] }>} New objects.
     */
    GetSecondaryPaletteListData(sex, partTypeName, option)
    {
        const partType = this._partTypeData.get(partTypeName);
        if (!partType.secondaryPalettes) return [];

        const entries = this._ListOptionPalettes(sex, partTypeName, option).filter(palette => !palette.areas.includes(1))
            .map(palette => ({ path: palette.path, label: this._PaletteLabel(sex, partType, palette), paths: [ palette.path ] }));
        return partType.paletteMenu === CjsAvatarDataPartType.PaletteMenu.swatches ? CjsAvatarDataMgr._ByLabel(entries) : entries;
    }

    /**
     * The palettes one option's item lists (`GetPartPaletteData`); none for an option the catalogue holds no `.type` for,
     * and none for no option (""), which names no item: its folder would be the sex's root (`GetOptionFolderData`).
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name, or "".
     * @returns {CjsAvatarPalette[]}
     */
    _ListOptionPalettes(sex, partTypeName, option)
    {
        if (option === "") return [];
        const where = this.GetOptionFolderData(sex, partTypeName, option, "", "");
        if (where === null) return [];
        return this.GetPartPaletteData(where.base, this._GetSex(sex).root + where.path, where.variation, "", "", where.colorVariant).palettes;
    }

    /**
     * A palette's label by its part type's `paletteLabel` rule (`CjsAvatarDataPartType.PaletteLabel`).
     * @param {string} sex The sex's name.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarPalette} palette The palette.
     * @returns {string}
     */
    _PaletteLabel(sex, partType, palette)
    {
        const generic = this._genericData, Label = CjsAvatarDataPartType.PaletteLabel, { path, name } = palette;
        const ending = generic.paletteAreas.find(entry => name.endsWith(entry.name)).name, bare = name.slice(0, name.length - ending.length);
        const separator = generic.paletteLabelSeparator;

        switch (partType.paletteLabel)
        {
            case Label.suffixless:
                return bare;

            case Label.capitalized:
                return CjsAvatarDataMgr.capitalize(bare);

            case Label.words:
                return name.split("_").map(CjsAvatarDataMgr.capitalize).join(" ");

            case Label.folder:
                return path.split("/").at(-2) + separator + name;

            case Label.shade:
            {
                const whole = generic.paletteNameLabels.find(entry => entry.name === name);
                if (whole !== undefined) return whole.value;
                const [ bloodline, shade ] = name.split("_"), label = generic.paletteShadeLabels.find(entry => entry.name === shade);
                return CjsAvatarDataMgr.capitalize(bloodline) + separator + (label === undefined ? shade : label.value);
            }

            case Label.selection:
                return path.slice((this._GetSex(sex).root + partType.selectionRoot).length, path.lastIndexOf("."));
        }
        return name;
    }

    /**
     * A text with its first letter capital.
     * @param {string} text The text.
     * @returns {string}
     */
    static capitalize(text)
    {
        return text.length === 0 ? text : text[0].toUpperCase() + text.slice(1);
    }

    /**
     * Palette entries ordered by label, as `String.prototype.localeCompare` orders them.
     * @param {Array<{ label: string }>} entries The entries, sorted in place.
     * @returns {Array<{ label: string }>} The same list.
     */
    static _ByLabel(entries)
    {
        return entries.sort((a, b) => a.label.localeCompare(b.label));
    }

    /**
     * Palette entries with each label two of them share told apart by the entry's folder (`blonde (colors)`).
     * @param {Array<{ path: string, label: string }>} entries The entries, changed in place.
     * @returns {Array<{ path: string, label: string }>} The same list.
     */
    static _DistinctLabels(entries)
    {
        const counts = new Map();
        for (const entry of entries) counts.set(entry.label, (counts.get(entry.label) ?? 0) + 1);
        for (const entry of entries) if (counts.get(entry.label) > 1) entry.label += " (" + entry.path.split("/").at(-2) + ")";
        return entries;
    }

    /**
     * The sexes the catalogue holds, in the generic's order.
     *
     * Ours: Graphene's sex field (`TrinityCharacter.js:1938`, the literal `['female', 'male']`), moved here.
     * @returns {string[]} A new list.
     */
    ListSexNames()
    {
        return this._genericData.sexes.map(sex => sex.name);
    }

    /**
     * The sexes the catalogue holds, in the generic's order, each its name and its label (the generic's `sexLabels`; a
     * sex they do not label is its own label).
     *
     * Ours: Graphene's sex field's labels (`TrinityCharacter.js:2015`), moved here as generic data.
     * @returns {CjsAvatarListEntry[]} New objects.
     */
    GetSexListData()
    {
        const labels = this._genericData.sexLabels;
        return this._genericData.sexes.map(sex =>
        {
            const found = labels.find(entry => entry.name === sex.name);
            return { name: sex.name, label: found === undefined ? sex.name : found.value };
        });
    }

    /**
     * One item's maps by role, at the character texture quality (`CjsCharacterTextureRoles.characterTextureQuality`),
     * for the avatar factory to hand to the sources. The part type is the one whose category holds the item, and its
     * maps rule says where the maps are and how each is read:
     * - `name`: the maps directly in the part folder, one per name, a variation's folder's replacing the part folder's
     *   of that name; a variation with no folder that is not the generic's `defaultVariation` throws;
     * - `composed`: the composed maps directly in the item folder (`CjsCharacterTextureRoles.readFolder`);
     * - `variation`: as `composed` over the variation's folder then the part folder, a name in the first found first;
     * - `catalog`: one map per name directly in the part folder; a variation, or a name with two maps at its tier, throws;
     * - `garment`: the garment maps (`CjsCharacterTextureRoles.pickGarmentMaps`) and the cut masks of the part and of
     *   each dependant its metadata names, each read as the generic's `textureGarmentRoles` say, in the region of the
     *   part type's first `regions` entry;
     * - `accessory`: each region's maps by role across the accessory's folders (`_GetAccessoryFolders`), as
     *   `CjsCharacterTextureRoles.pickAccessoryMaps` picks them, a map with no region in its name standing in while the
     *   `characterAccessoryMapFallback` setting is on; the accessory's part type routes each region into its own outputs
     *   (its `regions`);
     * - no rule: no maps.
     * Each map's role comes from the generic's texture roles. The records the folders hold must be loaded
     * (`LoadPartData`) for a garment's dependants and the projection.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchOptionMaps` (`CjsCharacterLibraryManager.js:946-1012`), its `name`,
     * `composed`, `variation`, `catalog` and `garment` rules moved here over the catalogue's own listing, with the
     * role decode and tier rules `CjsCharacterTextureRoles` holds (read from the library until it moves, as the
     * source configuration is), and the projection `FetchOptionPart` finds (:830).
     * @param {string} partName The part folder's `res:` path, without a trailing slash: the item's own, or the one its
     *   `.type` names.
     * @param {string} option The item folder's `res:` path, without a trailing slash: the folder its part type lists.
     * @param {string} variation The variation its `.type` or recipe names, or "".
     * @returns {CjsAvatarMapData}
     * @throws {Error} For a map name the role table does not source, and as each rule above says.
     */
    GetPartMapData(partName, option, variation)
    {
        this._IndexSources();
        const partType = this._partTypeData.get(this.GetPartTypeName(option)), Maps = CjsAvatarDataPartType.Maps;
        const folders = this._PartFolders(partName, variation), base = partName + "/", roles = this._textureRoles;
        const result = { roles: [], skipped: [], projectedDecal: this._GetProjectedDecal(partName) };

        switch (partType.maps)
        {
            case Maps.composed:
            {
                const read = CjsCharacterTextureRoles.readFolder(roles, option + "/", this._ListFiles(option));
                result.roles = read.roles.map(CjsAvatarDataMgr.mapRole);
                result.skipped = read.skipped;
                break;
            }

            case Maps.variation:
            {
                // A name is found in the variation's folder, else the part folder.
                const byName = new Map(), skipped = new Set();
                for (const folder of folders)
                {
                    const read = CjsCharacterTextureRoles.readFolder(roles, folder, this._ListFiles(folder.slice(0, -1)));
                    for (const role of read.roles)
                    {
                        const stem = CjsCharacterTextureRoles.splitTier(role.path)[0];
                        const name = stem.slice(stem.lastIndexOf("/") + 1);
                        if (!byName.has(name)) byName.set(name, role);
                    }
                    for (const name of read.skipped) skipped.add(name);
                }
                result.roles = Array.from(byName.values(), CjsAvatarDataMgr.mapRole);
                result.skipped = Array.from(skipped);
                break;
            }

            case Maps.name:
            {
                const files = this._ListFiles(partName);
                const variant = variation !== "" ? base + variation + "/" : base, own = CjsAvatarDataMgr.mapsIn(files, variant);
                if (variant !== base && own.length === 0 && variation !== this._genericData.defaultVariation)
                {
                    throw new Error("Map decal part " + partName + " names a variation with no folder: " + variation);
                }
                const paths = new Map();
                if (variant !== base) CjsAvatarDataMgr.pickByName(CjsAvatarDataMgr.mapsIn(files, base), paths);
                CjsAvatarDataMgr.pickByName(own, paths);
                result.roles = Array.from(paths.values(), path => CjsAvatarDataMgr.mapRole(CjsCharacterTextureRoles.lookup(roles, path)));
                break;
            }

            case Maps.catalog:
            {
                if (variation !== "") throw new Error("Catalog part " + partName + " names a variation: " + variation);
                const direct = CjsAvatarDataMgr.mapsIn(this._ListFiles(partName), base);
                for (const stem of new Set(direct.map(path => CjsCharacterTextureRoles.splitTier(path)[0].slice(base.length))))
                {
                    const candidates = CjsCharacterTextureRoles.tierCandidates(direct, stem);
                    if (candidates.length !== 1) throw new Error("Ambiguous catalog map: " + base + stem);
                    result.roles.push(CjsAvatarDataMgr.mapRole(CjsCharacterTextureRoles.lookup(roles, candidates[0])));
                }
                break;
            }

            case Maps.garment:
                result.roles = this._GetGarmentRoles(partType, partName, folders);
                break;

            case Maps.accessory:
                result.roles = this._GetAccessoryRoles(partName, option, variation);
                break;
        }
        return result;
    }

    /**
     * An accessory's maps as roles: each region's map of each role `CjsCharacterTextureRoles.pickAccessoryMaps` picks
     * across its folders (`_GetAccessoryFolders`), read as that role of the generic's `textureRoles`, as
     * `_GetGarmentRoles` reads a garment's. Where no map is named for a region or for accessories, a map with no region
     * in its name stands in while `CjsCharacterTextureRoles.characterAccessoryMapFallback` is on (extensions register,
     * § *Character accessory map fallback*).
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchOptionMaps` `accessory` rule (`CjsCharacterLibraryManager.js:953-957`).
     * @param {string} partName The part folder's `res:` path.
     * @param {string} option The item folder's `res:` path.
     * @param {string} variation The variation, or "".
     * @returns {CjsAvatarMapRole[]} By region, then role, in the order the pick lists them.
     * @throws {Error} For a role the generic's texture roles do not hold.
     */
    _GetAccessoryRoles(partName, option, variation)
    {
        const roles = this._textureRoles, folders = this._GetAccessoryFolders(partName, option, variation).map(folder => folder + "/");
        const picked = CjsCharacterTextureRoles.pickAccessoryMaps(roles, folders, folder => this._ListFiles(folder.slice(0, -1)));

        const result = [];
        for (const [ region, byRole ] of Object.entries(picked))
        {
            for (const [ suffix, found ] of Object.entries(byRole))
            {
                if (found === null) continue;
                if (!Object.hasOwn(roles.table, suffix)) throw new Error("No texture role " + suffix + " for the accessory map " + found.path);
                const tier = CjsCharacterTextureRoles.splitTier(found.path)[1];
                result.push(CjsAvatarDataMgr.mapRole({ path: found.path, family: "", region, suffix, tier, ...roles.table[suffix] }));
            }
        }
        return result;
    }

    /**
     * Loads the part records an item's palettes are read from, so `GetPartPaletteData` answers synchronously: its part
     * folder first (an accessory's metadata names one of its folders), then each folder its part type's palettes rule
     * reads (`_GetPaletteFolders`). An accessory's folders can lie outside every part type's items (its metadata's
     * `alternativeTextureSourcePath`), so nothing else loads them.
     *
     * Ours: the old library read each palette as it listed it (`CjsCharacterLibraryManager.FetchPalettes`,
     * `CjsCharacterLibraryManager.js:1075-1122`, and `FetchPalette`, :2248-2252); the catalogue loads them ahead of the
     * synchronous build, as `LoadPartData` does the items.
     * @adapted the catalogue's records load through resMan, which answers a promise in the browser.
     * @param {string} partName The part folder's `res:` path, without a trailing slash.
     * @param {string} option The item folder's `res:` path, without a trailing slash.
     * @param {string} variation The variation its `.type` or recipe names, or "".
     * @returns {Promise<boolean>} Whether every folder is in the part map.
     */
    async LoadPartPaletteData(partName, option, variation)
    {
        let loaded = await this.LoadPartData([ partName ]);
        if (!await this.LoadPartData(this._GetPaletteFolders(partName, option, variation))) loaded = false;
        return loaded;
    }

    /**
     * One item's palettes and the one it takes, for the avatar factory to hand to the sources. Its part type's palettes
     * rule lists them:
     * - `own`: the `.color` files directly in the item folder;
     * - `shared`: those, then those in the category's shared palette folder (the generic's `sharedPaletteFolder`);
     * - `variant`: its own where one is named as its `.type`'s colour variant, else the shared ones;
     * - `styles`: its style's palette, then each other style's of its part type, in option order, each once
     *   (`_StylePalettes`): any style may wear any style's palette;
     * - `folders`: the `.color` files directly in each of an accessory's folders (`_GetAccessoryFolders`), each once; where
     *   the part type says so (`skipPatternedPalettes`), a patterned one is left out, as nothing composes its pattern
     *   yet, which reads each one's record (unloaded: logged and left out);
     * - any other rule (none): none.
     * The folders each rule reads are loaded by `LoadPartPaletteData`.
     * Each palette sets the colour areas the generic's `paletteAreas` give its name. The one taken: the palette chosen by
     * path; else the one named as the recipe's colour variation, then as the `.type`'s colour variant, then each of the
     * generic's `defaultPalettes`; else the part type's `paletteFallback`; else none. Its colours are read from its record,
     * which must be loaded (`LoadPartData` of a folder holding it); an unloaded one is logged and gives none. A patterned
     * one also gives its pattern (`_GetPattern`). A secondary palette, where the part type has one (`secondaryPalettes`)
     * and the item lists a palette that does not set area 1, then gives the colours of the areas it sets (eye shadow's
     * and hair's areas 2 and 3), the specular colours staying the first's; one that is not loaded is logged and gives
     * none.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchPalettes`, `ResolveColors` and `_FallbackPalette`
     * (`CjsCharacterLibraryManager.js:1074-1129, 1193-1247, 1797-1802`) and `paletteRecord` (:671-676), moved here; the
     * `folders` rule is `FetchPalettes`' (:1095-1104) with the pattern test of `FetchPalette` (:2248-2252). The
     * colour areas an item paints are read from its texels, so restricting the colours to them is the compositor's
     * (layer 7); the provided colours of `ResolveColors` are the part's own, which the sources lay over these.
     * @param {string} partName The part folder's `res:` path, without a trailing slash.
     * @param {string} option The item folder's `res:` path, without a trailing slash.
     * @param {string} variation The variation its `.type` or recipe names, or "".
     * @param {string} palette The chosen palette's `res:` path, or "".
     * @param {string} colorVariation The palette name a recipe names, or "".
     * @param {string} colorVariant The palette name the item's `.type` names, or "".
     * @param {string} [secondaryPalette=""] The chosen secondary palette's `res:` path, or "" for none.
     * @returns {CjsAvatarPaletteData}
     */
    GetPartPaletteData(partName, option, variation, palette, colorVariation, colorVariant, secondaryPalette = "")
    {
        this._IndexSources();
        const partType = this._partTypeData.get(this.GetPartTypeName(option)), generic = this._genericData, Palettes = CjsAvatarDataPartType.Palettes;

        // Palette names and paths are res paths, compared in lower case as they are indexed.
        const chosen = palette.toLowerCase(), recipeName = colorVariation.toLowerCase(), typeName = colorVariant.toLowerCase();
        const own = this._PalettesIn(option);
        let paths = [];
        switch (partType.palettes)
        {
            case Palettes.own:
                paths = own;
                break;

            case Palettes.shared:
                paths = Array.from(new Set([ ...own, ...this._PalettesIn(this._SharedPaletteFolder(option, partType)) ]));
                break;

            case Palettes.variant:
                paths = own.some(path => CjsAvatarDataMgr.paletteName(path) === typeName) ? own : this._PalettesIn(this._SharedPaletteFolder(option, partType));
                break;

            case Palettes.styles:
                paths = this._StylePalettes(partName, option, variation, typeName);
                break;

            case Palettes.folders:
            {
                const found = new Set();
                for (const folder of this._GetAccessoryFolders(partName, option, variation))
                {
                    for (const path of this._PalettesIn(folder)) found.add(path);
                }
                paths = Array.from(found);
                if (partType.skipPatternedPalettes) paths = paths.filter(path => this._IsPlainPalette(path));
                break;
            }
        }

        const palettes = paths.map(path => ({ path, name: CjsAvatarDataMgr.paletteName(path), areas: this._PaletteAreas(path) }));
        const taken = this._ChoosePalette(palettes, partType, chosen, recipeName, typeName);
        const result = { palettes, palette: taken === null ? "" : taken.path, colors: [ null, null, null ], specularColors: [ null, null, null ], pattern: null };
        const record = taken === null ? null : this._GetColorVariation(taken.path);
        if (taken !== null && record === null) CcpLog.CCP_LOGERR("Avatar catalogue: the palette %s is not loaded", taken.path);
        if (record !== null)
        {
            const colors = [ record.color1, record.color2, record.color3 ], specular = [ record.specularColor1, record.specularColor2, record.specularColor3 ];
            for (const area of taken.areas)
            {
                result.colors[area - 1] = Float32Array.from(colors[area - 1]);
                result.specularColors[area - 1] = Float32Array.from(specular[area - 1]);
            }
            if (record.pattern !== "") result.pattern = this._GetPattern(record);
        }

        // The secondary palette's areas over the first's, where the item lists any palette that does not set area 1.
        if (secondaryPalette === "" || !partType.secondaryPalettes || !palettes.some(entry => !entry.areas.includes(1))) return result;
        const path = secondaryPalette.toLowerCase(), secondary = this._GetColorVariation(path);
        if (secondary === null)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the secondary palette %s is not loaded", path);
            return result;
        }
        const colors = [ secondary.color1, secondary.color2, secondary.color3 ];
        for (const area of this._PaletteAreas(path)) result.colors[area - 1] = Float32Array.from(colors[area - 1]);
        return result;
    }

    /**
     * A patterned palette record's pattern: its texture, named by the record's `pattern` lower-cased between the
     * generic's `patternFolder` and `patternSuffix`, and its pattern colours, area colours, placement and rotation.
     *
     * Ours: today's `CjsCharacterColorVariation.patternOf` (`CjsCharacterColorVariation.js:118-127`), its
     * `patternRoot` and `_z.dds` ending now generic data.
     * @param {CjsCharacterColorVariation} record The palette record.
     * @returns {CjsAvatarPattern}
     */
    _GetPattern(record)
    {
        const generic = this._genericData;
        return {
            map: generic.patternFolder + record.pattern.toLowerCase() + generic.patternSuffix,
            colours: [ record.patternColor1, record.patternColor2, record.patternColor3 ].map(color => Float32Array.from(color)),
            areas: [ record.patternAreaColor2, record.patternAreaColor3 ].map(color => Float32Array.from(color)),
            transform: Float32Array.from(record.patternTransform),
            rotation: record.patternRotation
        };
    }

    /**
     * The setup an effect needs for its part category and batch type: the values its area shader's generic data
     * resolves (`_ResolveAreaValues`) that the effect does not already hold, compared at float precision. Reads the
     * effect's authored fields only; loads nothing. Model areas and a bare effect a part attaches (a beard's fur) both
     * take it.
     *
     * Ours: the old `CjsCharacterLibraryManager.GetEffectSetup` (`CjsCharacterLibraryManager.js:1330-1358`), moved here
     * over the catalogue's area shader data.
     * @param {Tr2Effect} effect The effect, built without initializing.
     * @param {string} category The category path of the part it belongs to (`hair`, `dependants/drape`).
     * @param {number} batchType Its `TriBatchType`.
     * @param {string} [description] The area or effect a parameter-type error names.
     * @returns {{ region: ?string, setup: CjsAvatarAreaValues }} The atlas region it is placed in and its setup.
     * @throws {Error} For a shader with no generic data, or a changed parameter it authors as other than a Vector4.
     */
    GetEffectSetup(effect, category, batchType, description = "Effect " + effect.name + " (" + effect.effectFilePath + ")")
    {
        // A float parameter reads as Carbon's repeated-component Vector4 (AddParameterFloat).
        const authored = { textures: {}, parameters: {} }, floats = new Set(), others = new Set();
        for (const resource of effect.resources)
        {
            const texture = CjsGraph.cast(resource, TriTextureParameter);
            if (texture !== null) authored.textures[texture.name] = texture.resourcePath;
        }
        for (const parameter of effect.parameters)
        {
            const vector = CjsGraph.cast(parameter, Tr2Vector4Parameter), scalar = CjsGraph.cast(parameter, Tr2FloatParameter);
            if (vector !== null) authored.parameters[parameter.name] = Array.from(vector.value);
            else if (scalar !== null)
            {
                const x = scalar.GetValue();
                authored.parameters[parameter.name] = [ x, x, x, x ];
                floats.add(parameter.name);
            }
            else others.add(parameter.name);
        }

        const resolved = this._ResolveAreaValues(CjsAvatarDataMgr.shaderName(effect.effectFilePath), category, batchType, authored);
        const holds = (name, value) => floats.has(name) ? authored.parameters[name][0] === Math.fround(value[0])
            : authored.parameters[name] !== undefined && authored.parameters[name].every((component, index) => component === Math.fround(value[index]));
        const setup = {
            textures: Object.fromEntries(Object.entries(resolved.textures).filter(([ name, value ]) => authored.textures[name] !== value)),
            parameters: Object.fromEntries(Object.entries(resolved.parameters).filter(([ name, value ]) => !holds(name, value)))
        };

        for (const name of Object.keys(setup.parameters))
        {
            if (floats.has(name) || others.has(name)) throw new Error(description + " authors " + name + " as other than a Vector4");
        }
        return { region: resolved.region, setup };
    }

    /**
     * One area's values, in the order Carbon resolves a generic shader for an area (`EveSOFDNA::GetGenericAreaShaderData`,
     * `EveSOFDNA.cpp:613-621`, applied at `EveSOF.cpp:816-883`): the shader's default textures and parameters, the
     * values provided for the area over them, the generic's `textureAtlasParameter` as the provided rect's placement in
     * its atlas region (`CjsCharacterTextureRoles.placeInRegion`; ours), then each rule whose lists all hold the area's
     * part category, batch and region (ours). A parameter nobody gives keeps the compiled shader's own default.
     *
     * Ours: the old `CjsCharacterLibraryManager._ResolveAreaValues` (`CjsCharacterLibraryManager.js:1882-1900`), moved.
     * @adapted an empty provided texture path is not provided, so the default fills it, where Carbon's
     *   `AddResourceTexture2D` keeps an empty one (Tr2Effect.cpp:424-439); provided parameters are not filtered by the
     *   shader's `parameters` (EveSOF.cpp:818-826), which the paper doll leaves empty; a shader without generic data
     *   throws, where Carbon logs it and stops building that batch type's areas (EveSOF.cpp:785-790).
     * @param {string} shader The area's shader file name, lowercase.
     * @param {string} category The category path of the part the area belongs to.
     * @param {number} batchType The area's `TriBatchType`.
     * @param {CjsAvatarAreaValues} provided The values given for the area.
     * @returns {CjsAvatarAreaValues & { region: ?string }} The area's region (null outside every one) and its values.
     * @throws {Error} For a shader without generic data.
     */
    _ResolveAreaValues(shader, category, batchType, provided)
    {
        const data = this._areaShaderData.get(shader);
        if (data === undefined) throw new Error("No generic area shader data for " + shader);

        const textures = { ...data.defaultTextures };
        for (const [ name, path ] of Object.entries(provided.textures)) if (path) textures[name] = path;
        const parameters = {};
        for (const [ name, value ] of Object.entries({ ...data.defaultParameters, ...provided.parameters })) parameters[name] = Array.from(value);

        const placementName = this._genericData.textureAtlasParameter, rect = provided.parameters[placementName];
        const placement = rect === undefined ? null : CjsCharacterTextureRoles.placeInRegion(this._textureRoles, rect);
        if (placement !== null) parameters[placementName] = placement.transform;

        const batch = CjsAvatarDataMgr.batchNames[batchType], region = placement === null ? null : placement.region;
        const holds = (list, value) => list.length === 0 || list.includes(value);
        for (const rule of data.rules)
        {
            if (!holds(rule.categories, category) || !holds(rule.batches, batch) || !holds(rule.regions, region)) continue;
            for (const [ name, value ] of Object.entries(rule.parameters)) parameters[name] = Array.from(value);
        }
        return { region, textures, parameters };
    }

    /**
     * A model's meshes and their areas, each area set up for a part of the given category: per mesh its name, geometry
     * mesh index and geometry; per area, in the order `Tr2MeshBase.GetAreas` lists them by batch type, its batch type,
     * name, index, count, shader file, effect name, atlas region and setup (`GetEffectSetup`). An area without an effect
     * answers an empty shader, effect and setup. A bare effect (a beard's fur model) answers no mesh. The model is the
     * caller's, read through resMan without initializing; it is read, never changed.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchModelAreas` (`CjsCharacterLibraryManager.js:1284-1316`), moved here;
     * its model read through resMan stays with the caller, so only resMan loads.
     * @param {string} path The model's `res:` path, which the answer and its errors name.
     * @param {Tr2SkinnedModel|Tr2Effect} model The model, built without initializing.
     * @param {string} category The category path of the part the model belongs to (`topinner`, `hair`).
     * @returns {{ model: string, meshes: CjsAvatarModelMesh[] }}
     * @throws {Error} For a model that is neither a `Tr2SkinnedModel` nor a `Tr2Effect`, and as `GetEffectSetup` does.
     */
    GetModelAreaData(path, model, category)
    {
        if (CjsGraph.cast(model, Tr2Effect) !== null) return { model: path, meshes: [] };
        const skinned = CjsGraph.cast(model, Tr2SkinnedModel);
        if (skinned === null) throw new Error("Unsupported character model " + path);

        const meshes = [];
        for (const mesh of skinned.meshes)
        {
            const areas = [];
            for (let batchType = 0; batchType < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batchType++)
            {
                for (const area of mesh.GetAreas(batchType))
                {
                    const record = { batchType, name: area.name, index: area.index, count: area.count, shader: "", effect: "", region: null, setup: { textures: {}, parameters: {} } };
                    const effect = area.effect;
                    if (effect !== null)
                    {
                        record.shader = CjsAvatarDataMgr.shaderName(effect.effectFilePath);
                        record.effect = effect.name;
                        Object.assign(record, this.GetEffectSetup(effect, category, batchType, "Area " + area.name + " of " + path));
                    }
                    areas.push(record);
                }
            }
            meshes.push({ name: mesh.name, meshIndex: mesh.meshIndex, geometry: mesh.geometryResPath, areas });
        }
        return { model: path, meshes };
    }

    /**
     * The batch type each area of a part's model is drawn in, by its part type's `areaBatches` rows: the
     * `drawBatchType` of the first row whose effect pattern matches the area's effect name and whose batch type, where
     * it names one, is the area's authored one; the authored batch type where no row matches, and for every area of a
     * part type with no rows. An area without an effect has the effect name "".
     *
     * Ours (extensions register): the client's baked characters draw a hair style's areas in batches other than its
     * `.black` authors (`res:/graphics/character/unique/characterselect/<name>/unique.black`); the rows are that rule as
     * data.
     * @param {string} partType The part type's name.
     * @param {Array<{ batchType: number, effect: string }>} records The areas' records (`GetModelAreaData`), in order.
     * @returns {number[]} A `TriBatchType` per record, in order.
     */
    GetAreaBatchData(partType, records)
    {
        const rows = this._areaBatchData.get(partType);
        if (rows === undefined) return records.map(record => record.batchType);
        return records.map(record =>
        {
            const row = rows.find(value => (value.effect === null || value.effect.test(record.effect)) && (value.batchType === null || value.batchType === record.batchType));
            return row === undefined ? record.batchType : row.drawBatchType;
        });
    }

    /**
     * One sex's mesh dependants: each of the generic's `meshDependants` with its category and its versions, each model
     * its folder holds, its version the first group of the generic's `meshDependantVersionPattern` in its path below the
     * folder (none is 0), in version order (the drape's `standard`, then `v1/tuck`, `v2/bunchedup`, ...). Read from
     * the index once per sex (`_GetMeshDependants`); a copy.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchMeshDependants` (`CjsCharacterLibraryManager.js:453-468`), moved
     * here over the catalogue's own listing.
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarMeshDependant[]}
     * @throws {Error} For a dependant whose versions are not 0 to N.
     */
    GetMeshDependantData(sex)
    {
        return structuredClone(this._GetMeshDependants(sex));
    }

    /**
     * One sex's mesh dependants (`GetMeshDependantData`), read from the index on the first call and kept.
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarMeshDependant[]} The catalogue's own list; not handed out.
     * @throws {Error} For a dependant whose versions are not 0 to N.
     */
    _GetMeshDependants(sex)
    {
        const kept = this._meshDependantData.get(sex);
        if (kept !== undefined) return kept;

        this._IndexSources();
        const root = this._GetSex(sex).root, pattern = new RegExp(this._genericData.meshDependantVersionPattern, "u");
        const dependants = this._genericData.meshDependants.map(entry =>
        {
            const folder = root + entry.path + "/";
            const versions = this._ListModels(folder).map(model =>
            {
                const relative = model.slice(folder.length), version = pattern.exec(relative);
                return { index: version === null ? 0 : Number(version[1]), name: relative.slice(relative.lastIndexOf("/") + 1, -CjsAvatarDataMgr.modelExtension.length), model };
            }).sort((a, b) => a.index - b.index);

            if (versions.length === 0 || versions.some((version, index) => version.index !== index))
            {
                throw new Error("Mesh dependant versions are not the folder and v1..vN: " + folder + " " + versions.map(version => version.model).join(", "));
            }
            return {
                path: entry.path, owner: entry.owner, diffuseOwner: entry.diffuseOwner, state: entry.state, diffuseSize: Array.from(entry.diffuseSize),
                category: CjsAvatarDataMgr.partPathCategory(entry.path), versions
            };
        });
        this._meshDependantData.set(sex, dependants);
        return dependants;
    }

    /**
     * An archetype's bloodline: the head whose metadata depends on the archetype, among the part folders of the generic's
     * `bloodlineHeadFolder` (`head`, `head/caldari_deteis`); the bloodline, the match of the generic's `bloodlinePattern`
     * in that head folder's name (`deteis`); and the morph target the archetype drives, the first group of the generic's
     * `morphTargetPattern` in the archetype folder's name, in capitals where `morphTargetUpperCase` says, then
     * `morphTargetSuffix` (`archetypes/cdshape` is `CDShape`). The head folders' records must be loaded
     * (`LoadFoundationData`). Found once per sex and archetype (`_GetBloodline`); a copy.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchBloodline` (`CjsCharacterLibraryManager.js:1692-1713`), its two name
     * rules now generic data.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {?{ bloodline: string, head: string, morphTarget: string }} The bloodline (its head below the root), or
     *   null for an archetype no head depends on.
     * @throws {Error} For an archetype more than one head depends on, or whose name the morph target pattern misses.
     */
    GetBloodlineData(sex, archetype)
    {
        return structuredClone(this._GetBloodline(sex, archetype));
    }

    /**
     * An archetype's bloodline (`GetBloodlineData`), found on the first call and kept.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {?{ bloodline: string, head: string, morphTarget: string }} The catalogue's own; not handed out.
     * @throws {Error} As `GetBloodlineData` does.
     */
    _GetBloodline(sex, archetype)
    {
        const key = sex + "|" + archetype;
        if (this._bloodlineData.has(key)) return this._bloodlineData.get(key);

        this._IndexSources();
        const generic = this._genericData, root = this._GetSex(sex).root, own = archetype.slice(root.length);
        const heads = root + generic.bloodlineHeadFolder + "/";

        const found = [];
        for (const head of this.ListFolderNames(heads.slice(0, -1)))
        {
            this._GetLoadedPart(head);
            const metadata = this._metadataData.get(head);
            if (metadata !== undefined && metadata.dependantModifiers.some(value => value.path === own)) found.push(head.slice(heads.length));
        }
        if (found.length > 1) throw new Error("Archetype " + own + " has more than one head: " + found.join(", "));

        let bloodline = null;
        if (found.length === 1)
        {
            const code = new RegExp(generic.morphTargetPattern, "u").exec(archetype.slice(archetype.lastIndexOf("/") + 1));
            if (code === null) throw new Error("Archetype " + own + " names no morph target");
            bloodline = {
                bloodline: new RegExp(generic.bloodlinePattern, "u").exec(found[0])[0],
                head: generic.bloodlineHeadFolder + "/" + found[0],
                morphTarget: (generic.morphTargetUpperCase ? code[1].toUpperCase() : code[1]) + generic.morphTargetSuffix
            };
        }
        this._bloodlineData.set(key, bloodline);
        return bloodline;
    }

    /**
     * The morph target each of a sex's archetypes drives, in lower case, the spelling the morph bake keys by: the
     * generic's `morphTargetPattern` in its folder's name, in capitals where `morphTargetUpperCase` says, then
     * `morphTargetSuffix`, as `GetBloodlineData` names it; an archetype whose name the pattern misses drives none. They
     * are the archetypes' own morphs, not sculpt morphs. Lists from the index (`ListPartNames`).
     *
     * Ours: the archetype targets the old morph controller left out of its sculpt names
     * (`CjsPaperDollMorphController.js:103`, from Graphene's `morphNames`), from the catalogue's archetypes.
     * @param {string} sex The sex's name.
     * @returns {string[]} A new list.
     */
    ListArchetypeMorphNames(sex)
    {
        const generic = this._genericData, pattern = new RegExp(generic.morphTargetPattern, "u"), names = [];
        for (const path of this.ListPartNames(sex, this._archetypeName))
        {
            const code = pattern.exec(path.slice(path.lastIndexOf("/") + 1));
            if (code !== null) names.push(((generic.morphTargetUpperCase ? code[1].toUpperCase() : code[1]) + generic.morphTargetSuffix).toLowerCase());
        }
        return names;
    }

    /**
     * The morph target an archetype drives, in lower case, the spelling the morph bake keys by: its bloodline's
     * `morphTarget` (`GetBloodlineData`), as `ListArchetypeMorphNames` names each archetype's. Its records must be
     * loaded as `GetBloodlineData` needs them.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {string}
     * @throws {Error} As `GetBloodlineData` does.
     */
    GetArchetypeMorphName(sex, archetype)
    {
        return this._GetBloodline(sex, archetype).morphTarget.toLowerCase();
    }

    /**
     * A sex's default morphs, the weights its builds bake before the fitting and the sculpt
     * (`CjsAvatarBuildMorph.getWeights`): each morph's name in lower case, the spelling the morph bake keys by
     * (`CjsAvatarBuildMorph.namedWeights`), and its weight, decoded once in `SetData` from the sex's `defaultMorphs`.
     * @param {string} sex The sex's name.
     * @returns {Array<{ name: string, value: number }>} A copy.
     */
    GetDefaultMorphData(sex)
    {
        return structuredClone(this._defaultMorphData.get(sex));
    }

    /**
     * Loads the records a foundation reads, so `GetBloodlineData`, `GetFoundationData` and the doors over it are
     * synchronous: the heads a bloodline is found among and the archetype, then the archetype's head, the sex's generic
     * head, body and body fallbacks, then every part their metadata depends on, until none is new.
     *
     * Ours: the reads the old `CjsCharacterLibraryManager.FetchFoundation` made
     * (`CjsCharacterLibraryManager.js:1601-1626`), moved ahead of the synchronous door as `LoadPartData` moves them.
     * @adapted the catalogue loads through resMan, which answers a promise in the browser.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {Promise<boolean>} Whether every record loaded; one that did not is logged by `LoadPartData`.
     */
    async LoadFoundationData(sex, archetype)
    {
        this._IndexSources();
        const facts = this._GetSex(sex), root = facts.root;
        let loaded = await this.LoadPartData([ ...this.ListFolderNames(root + this._genericData.bloodlineHeadFolder), archetype ]);

        const bloodline = this._GetBloodline(sex, archetype);
        let names = [ archetype, root + facts.genericHead, root + facts.body, ...facts.bodyFallbacks.map(entry => root + entry.value) ];
        if (bloodline !== null) names.push(root + bloodline.head);

        const seen = new Set();
        while (names.length > 0)
        {
            if (!await this.LoadPartData(names)) loaded = false;
            for (const name of names) seen.add(name);

            const next = new Set();
            for (const name of names)
            {
                if (!this._metadataData.has(name)) continue;
                for (const part of this._GetMetadata(name).dependantParts)
                {
                    if (!seen.has(root + part.path)) next.add(root + part.path);
                }
            }
            names = Array.from(next);
        }
        return loaded;
    }

    /**
     * A character's foundation: its archetype, which must be offered (a head depends on it, `GetBloodlineData`, and it
     * ships one map of each of the generic's `foundationRequiredMaps` at the character texture quality); the parts it
     * reads (the archetype, its head, the sex's generic head, body and body fallbacks, and every part their metadata
     * depends on), each with its metadata, its foundation maps by role (`foundationMaps`), its model (the generic head's
     * is the generic's `foundationHeadModel`) and its files; and resolved over them (`_ResolveFoundation`). Its records
     * must be loaded (`LoadFoundationData`). Computed once per sex and archetype (`_GetFoundation`); a copy.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchFoundation` and the offer test of `FetchFoundationOptions`
     * (`CjsCharacterLibraryManager.js:1546-1630`), at the character texture quality as the catalogue's other doors are,
     * with `CjsPaperDollArchetype.resolve` (`CjsPaperDollArchetype.js:256-310`) laid over it.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {CjsAvatarFoundation}
     * @throws {Error} For an archetype not offered, and for missing, ambiguous, unsupported or cyclic foundation content.
     */
    GetFoundationData(sex, archetype)
    {
        return structuredClone(this._GetFoundation(sex, archetype));
    }

    /**
     * Whether an archetype is an offered foundation: a bloodline head depends on it (`GetBloodlineData`) and it ships
     * one map of each of the generic's `foundationRequiredMaps` (by `foundationMaps`) at the character texture quality.
     * Found once per sex and archetype. The heads' records must be loaded (`LoadFoundationData`,
     * `CjsAvatarFactory.LoadOptionData`).
     *
     * Ours: the offer test of the old `CjsCharacterLibraryManager.FetchFoundationOptions`
     * (`CjsCharacterLibraryManager.js:1547-1580`), shared by `_GetFoundation` and the archetype's listing.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {boolean}
     */
    _IsOfferedFoundation(sex, archetype)
    {
        const key = sex + "|" + archetype, kept = this._offeredFoundationData.get(key);
        if (kept !== undefined) return kept;

        const generic = this._genericData, roles = generic.foundationMaps.map(entry => [ entry.name, entry.value ]);
        const own = this._ListDirect(archetype + "/");
        const required = generic.foundationRequiredMaps.map(entry => roles.find(([ name ]) => name === entry.str)[1]);
        const offered = this._GetBloodline(sex, archetype) !== null && required.every(ending => CjsCharacterTextureRoles.tierCandidates(own, ending).length === 1);
        this._offeredFoundationData.set(key, offered);
        return offered;
    }

    /**
     * A character's foundation (`GetFoundationData`), computed on the first call and kept.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {CjsAvatarFoundation} The catalogue's own; not handed out.
     * @throws {Error} As `GetFoundationData` does.
     */
    _GetFoundation(sex, archetype)
    {
        const key = sex + "|" + archetype, kept = this._foundationData.get(key);
        if (kept !== undefined) return kept;

        this._IndexSources();
        const generic = this._genericData, facts = this._GetSex(sex), root = facts.root, id = archetype.slice(root.length);
        const roles = generic.foundationMaps.map(entry => [ entry.name, entry.value ]);

        // Offered: a head depends on it, and it ships one map of each required role.
        if (!this._IsOfferedFoundation(sex, archetype)) throw new Error("Unknown foundation " + id);
        const bloodline = this._GetBloodline(sex, archetype);

        // Its own `.type`, where it ships one, names it alone.
        const typePath = this._ListFiles(archetype).filter(path => path.startsWith(archetype + "/types/") && this._sourceKinds.get(path) === CjsAvatarDataMgr.typeKind).sort()[0] ?? null;
        if (typePath !== null)
        {
            this._GetLoadedPart(archetype);
            const type = this._typeData.get(typePath);
            if (type.variation !== "" || type.colorVariant !== "" || type.record.bloodlineIDs.length !== 0) throw new Error("Unsupported foundation definition");
            if (type.part !== id) throw new Error("Foundation type " + typePath + " names " + type.record.partPath + ", not " + id);
        }

        const parts = new Map(), visiting = new Set();
        const collect = part =>
        {
            if (visiting.has(part)) throw new Error("Cyclic authored foundation dependency " + part);
            if (parts.has(part)) return;
            visiting.add(part);

            const folder = root + part + "/", files = this._ListDirect(folder);
            if (files.length === 0) throw new Error("Missing foundation part " + part);
            this._GetLoadedPart(root + part);
            const metadata = this._metadataData.has(root + part) ? this._GetMetadata(root + part) : null;
            const dependencies = metadata === null ? [] : metadata.dependantParts.map(value => ({ part: value.path, weight: value.weight, source: metadata.metadataPath }));

            const textures = {};
            for (const [ role, ending ] of roles)
            {
                const candidates = CjsCharacterTextureRoles.tierCandidates(files, ending);
                if (candidates.length > 1) throw new Error("Ambiguous foundation channel " + part + " " + role);
                if (candidates.length === 1) textures[role] = candidates[0];
            }
            const models = files.filter(path => path.endsWith(CjsAvatarDataMgr.modelExtension));
            const model = part === facts.genericHead ? folder + generic.foundationHeadModel : models.length === 1 ? models[0] : null;
            if (models.length > 0 && (model === null || !models.includes(model))) throw new Error("Ambiguous foundation model " + part);

            parts.set(part, { id: part, metadataPath: metadata === null ? null : metadata.metadataPath, metadata, dependencies, textures, model, inventory: files });
            for (const edge of dependencies) collect(edge.part);
            visiting.delete(part);
        };
        for (const part of [ id, bloodline.head, facts.genericHead, facts.body, ...facts.bodyFallbacks.map(entry => entry.value) ]) collect(part);

        const foundation = {
            id, definition: typePath, head: bloodline.head, genericHead: facts.genericHead,
            genericHeadCategory: CjsAvatarDataMgr.partPathCategory(facts.genericHead), body: facts.body, skeleton: facts.skeleton,
            parts: Array.from(parts.values()), fallbacks: Object.fromEntries(facts.bodyFallbacks.map(entry => [ entry.name, entry.value ]))
        };
        Object.assign(foundation, this._ResolveFoundation(foundation));
        this._foundationData.set(key, foundation);
        return foundation;
    }

    /**
     * A foundation's maps, support maps, models and dependency edges: the edges walked depth first from the archetype,
     * the head, the generic head and the body (the head must name the archetype); each of the generic's
     * `foundationBindings` (a region and channel) the archetype's own map of that role, else its fallback part's; each
     * of the generic's `foundationSupportMaps` the generic head's map of its role; and the walked parts with a model (the
     * generic head and the body must have one).
     *
     * Ours: the old `CjsPaperDollArchetype.resolve` (`CjsPaperDollArchetype.js:256-310`), its region, channel and support
     * lists now generic data.
     * @param {{ id: string, head: string, genericHead: string, body: string, parts: CjsAvatarFoundationPart[],
     *   fallbacks: Object<string, string> }} foundation The foundation's parts.
     * @returns {{ bindings: Object<string, Object<string, string>>,
     *   origins: Object<string, Object<string, { part: string, fallback: boolean }>>, supportBindings: Object<string, string>,
     *   models: Array<{ part: string, path: string }>, dependencies: Array<{ from: string, to: string, weight: number, source: string }> }}
     * @throws {Error} For a cyclic or missing dependency, a head that does not name the archetype, or a map, support map
     *   or model the foundation does not have.
     */
    _ResolveFoundation(foundation)
    {
        const { id, head, genericHead, body, fallbacks } = foundation, generic = this._genericData;
        const records = new Map(foundation.parts.map(part => [ part.id, part ]));

        const visited = new Set(), active = new Set(), dependencies = [];
        const visit = key =>
        {
            if (active.has(key)) throw new Error("Cyclic foundation dependency: " + key);
            if (visited.has(key)) return;
            const part = records.get(key);
            if (part === undefined) throw new Error("Missing foundation dependency: " + key);
            active.add(key);
            for (const edge of part.dependencies)
            {
                if (!Number.isFinite(edge.weight) || edge.weight < 0) throw new TypeError("Invalid dependency weight");
                dependencies.push({ from: key, to: edge.part, weight: edge.weight, source: edge.source });
                visit(edge.part);
            }
            active.delete(key);
            visited.add(key);
        };
        for (const key of [ id, head, genericHead, body ]) visit(key);
        if (!dependencies.some(edge => edge.from === head && edge.to === id)) throw new Error("Head does not declare the selected archetype");

        const bindings = {}, origins = {};
        for (const { name: region, value: channel } of generic.foundationBindings)
        {
            const role = region + "." + channel;
            let owner = id, path = records.get(id).textures[role];
            if (path === undefined)
            {
                owner = fallbacks[role];
                path = owner === undefined || !records.has(owner) ? undefined : records.get(owner).textures[role];
            }
            if (owner === undefined || !visited.has(owner) || path === undefined) throw new Error("Unresolved foundation channel: " + role);
            bindings[region] ??= {};
            origins[region] ??= {};
            bindings[region][channel] = path;
            origins[region][channel] = { part: owner, fallback: owner !== id };
        }

        const support = records.get(genericHead).textures, supportBindings = {};
        for (const { name: channel, value: role } of generic.foundationSupportMaps)
        {
            if (support[role] === undefined) throw new Error("Missing generic support channel: " + channel);
            supportBindings[channel] = support[role];
        }

        const models = Array.from(visited).filter(key => records.get(key).model !== null).map(key => ({ part: key, path: records.get(key).model }));
        for (const key of [ genericHead, body ]) if (records.get(key).model === null) throw new Error("Missing foundation model: " + key);
        return { bindings, origins, supportBindings, models, dependencies };
    }

    /**
     * A foundation's brow carrier: its one model part below the generic's `browSupportPrefix`, that part's category (its
     * parent folder), its model, the foundation's skeleton, the dependency edges to it, and the foundation's support
     * maps a part fitted to the head takes (the generic's `garmentSupportMaps`).
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchBrowCarrierInput` (`CjsCharacterLibraryManager.js:1509-1536`) less
     * its model read and areas, which are the build's (`GetModelAreaData` over the model resMan reads).
     * @param {CjsAvatarFoundation} foundation The foundation (`GetFoundationData`).
     * @returns {{ part: string, category: string, modelPath: string, skeleton: string,
     *   dependencies: Array<{ from: string, to: string, weight: number, source: string }>, supportBindings: Object<string, string> }}
     * @throws {Error} For a foundation without exactly one brow carrier.
     */
    GetBrowCarrierData(foundation)
    {
        const generic = this._genericData;
        const supports = foundation.models.filter(value => value.part.startsWith(generic.browSupportPrefix));
        if (supports.length !== 1) throw new Error("Foundation requires one qualified brow support");

        const { part, path } = supports[0];
        return {
            part, category: CjsAvatarDataMgr.partPathCategory(part), modelPath: path, skeleton: foundation.skeleton,
            dependencies: foundation.dependencies.filter(value => value.to === part).map(value => ({ ...value })),
            supportBindings: Object.fromEntries(generic.garmentSupportMaps.map(name => [ name, foundation.supportBindings[name] ]))
        };
    }

    /**
     * Where a sex's generic head takes its eye-wet effect from: the generic head's one mesh named as the sex's
     * `eyeWetMesh`, with an area of the generic's `eyeWetBatch`, and the area of the sex's `eyeWetReference` whose effect
     * it takes: the reference's one mesh of the same geometry mesh index on the same geometry, its first area of that
     * batch. Both models are the caller's, read through resMan without initializing: the generic head (the generic's
     * `foundationHeadModel` in the generic head's folder) and the reference.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchEyeWet` (`CjsCharacterLibraryManager.js:1380-1409`), a workaround
     * (the generic head authors its eye-wet area with `SkinnedAvatarBRDF.fx`; a baked character-select model's effect for
     * the same area is borrowed), its model reads left to the caller and its batch type now data.
     * @param {string} sex The sex's name.
     * @param {Tr2SkinnedModel} head The generic head's model.
     * @param {Tr2IntSkinnedObject} reference The reference's object.
     * @returns {{ head: CjsAvatarEyeWetArea, reference: CjsAvatarEyeWetArea }}
     * @throws {Error} For a reference that is not a `Tr2IntSkinnedObject`, a model without exactly one area the borrow
     *   names, or a reference mesh whose name is not unique.
     */
    GetEyeWetData(sex, head, reference)
    {
        const generic = this._genericData, facts = this._GetSex(sex), batchType = TriBatchType[generic.eyeWetBatch];
        const headPath = facts.root + facts.genericHead + "/" + generic.foundationHeadModel;

        const named = head.meshes.filter(mesh => mesh.name === facts.eyeWetMesh);
        if (named.length !== 1 || named[0].GetAreas(batchType).length === 0) throw new Error("No one eye-wet area " + facts.eyeWetMesh + " in " + headPath);
        const wet = named[0];

        const object = CjsGraph.cast(reference, Tr2IntSkinnedObject);
        if (object === null) throw new Error("The eye-wet reference " + facts.eyeWetReference + " is not a Tr2IntSkinnedObject");
        const geometry = normalizeResourcePath(wet.geometryResPath);
        const matching = object.visualModel.meshes.filter(mesh => mesh.meshIndex === wet.meshIndex && normalizeResourcePath(mesh.geometryResPath) === geometry);
        const area = matching.length === 1 ? matching[0].GetAreas(batchType)[0] : undefined;
        if (area === undefined || area.effect === null) throw new Error("No one eye-wet area of meshIndex " + wet.meshIndex + " in " + facts.eyeWetReference);
        if (object.visualModel.meshes.filter(mesh => mesh.name === matching[0].name).length !== 1) throw new Error("The eye-wet mesh name " + matching[0].name + " is not unique in " + facts.eyeWetReference);

        return {
            head: { model: headPath, mesh: wet.name, batchType, area: 0 },
            reference: { model: facts.eyeWetReference, mesh: matching[0].name, batchType, area: 0 }
        };
    }

    /**
     * A sex's eyelash inputs: the sex's `eyelashOption` `.type` in its `eyelashCategory` (the first by path), its item
     * folder, that folder's composed maps by use (each of the generic's `eyelashMaps`: the map whose family, region and
     * suffix join to the entry's value), and the sex's eyelash target size. Read from the index once per sex
     * (`_GetEyelashes`); a copy.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchEyelashes` (`CjsCharacterLibraryManager.js:1645-1672`) less its
     * colours, which come from the zone map's texels (the compositor's, layer 7 decision 8), its map picks now data.
     * @param {string} sex The sex's name.
     * @returns {{ option: string, folder: string, partName: string, maps: Object<string, string>, width: number,
     *   height: number }} The `.type`'s path, the item folder's `res:` path (ending in "/") and its part name (the same
     *   path without the slash, as `LoadPartData` takes it), and the map paths by use.
     * @throws {Error} For a sex whose eyelash option or maps are not in the catalogue.
     */
    GetEyelashData(sex)
    {
        return structuredClone(this._GetEyelashes(sex));
    }

    /**
     * A sex's eyelash inputs (`GetEyelashData`), read from the index on the first call and kept.
     * @param {string} sex The sex's name.
     * @returns {{ option: string, folder: string, partName: string, maps: Object<string, string>, width: number,
     *   height: number }} The catalogue's own; not handed out.
     * @throws {Error} As `GetEyelashData` does.
     */
    _GetEyelashes(sex)
    {
        const kept = this._eyelashData.get(sex);
        if (kept !== undefined) return kept;

        this._IndexSources();
        const facts = this._GetSex(sex), category = facts.root + facts.eyelashCategory;
        const option = this._ListFiles(category).filter(path => this._sourceKinds.get(path) === CjsAvatarDataMgr.typeKind && CjsAvatarDataMgr.optionName(path) === facts.eyelashOption).sort()[0];
        if (option === undefined) throw new Error("No eyelash option " + facts.eyelashOption + " for " + sex);

        const folder = option.slice(0, option.lastIndexOf("/types/") + 1);
        const roles = CjsCharacterTextureRoles.readFolder(this._textureRoles, folder, this._ListFiles(folder.slice(0, -1))).roles;
        const maps = {};
        for (const entry of this._genericData.eyelashMaps)
        {
            const found = roles.find(role => role.family + "_" + role.region + "_" + role.suffix === entry.value);
            if (found === undefined) throw new Error("Incomplete eyelash maps for " + option);
            maps[entry.name] = found.path;
        }
        const lashes = { option, folder, partName: folder.slice(0, -1), maps, width: facts.eyelashWidth, height: facts.eyelashHeight };
        this._eyelashData.set(sex, lashes);
        return lashes;
    }

    /**
     * A sex's eyelash colours for areas 1 to 3: for each area the eyelashes' zone map selects (`GetColorAreaData`), the
     * palette the eyelash folder takes (its first palette named as one of the generic's `defaultPalettes`, where that
     * palette sets the area), else, with no such palette, the generic's `eyelashColors`; null for any other area. The
     * zone map's areas and the folder's records must be loaded (`LoadColorAreaData`, `LoadPartData`).
     *
     * Ours: the colours of the old `CjsCharacterLibraryManager.FetchEyelashes` (`CjsCharacterLibraryManager.js:1662, 1667-1670`),
     * which `ResolveColors` gives (`:1193-1230`: the named palette, then `default`, then `default_a`, else the category's
     * `defaultColors`, each for the areas `FetchColorAreas` reads from the zone map's texels by the category's rule
     * `zone`, `:1131-1166`). The old category fallback palette is not carried: the eyelash category names none.
     * @param {string} sex The sex's name.
     * @returns {Array<?Float32Array>}
     * @throws {Error} For a zone map whose areas are not loaded or could not be read.
     */
    GetEyelashColorData(sex)
    {
        const lashes = this._GetEyelashes(sex), areas = this.GetColorAreaData(lashes.maps.zones);
        if (areas === null) throw new Error("Avatar catalogue: the eyelash zone map " + lashes.maps.zones + " has no colour areas loaded");

        const palettes = this._PalettesIn(lashes.folder.slice(0, -1));
        let chosen = "";
        for (const name of this._genericData.defaultPalettes)
        {
            const found = palettes.find(path => CjsAvatarDataMgr.paletteName(path) === name);
            if (found !== undefined && chosen === "") chosen = found;
        }

        const colors = [ null, null, null ];
        if (chosen === "")
        {
            for (const area of areas) colors[area - 1] = Float32Array.from(this._genericData.eyelashColors[area - 1]);
            return colors;
        }

        const record = this._GetColorVariation(chosen);
        if (record === null)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the eyelash palette %s is not loaded", chosen);
            return colors;
        }
        const values = [ record.color1, record.color2, record.color3 ], set = this._PaletteAreas(chosen);
        for (const area of areas) if (set.includes(area)) colors[area - 1] = Float32Array.from(values[area - 1]);
        return colors;
    }

    /**
     * Reads the colour areas each named zone map selects from its texels (`readZoneAreas`), so the build that follows
     * reads them synchronously (`GetColorAreaData`). A map already read is not read again; one whose texels cannot be
     * read is logged and not kept, so the next request reads it again.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchMaterialMaskAreas__Zone` (`CjsCharacterLibraryManager.js:2299-2303`),
     * moved ahead of the synchronous build as `LoadModelData` moves the models (layer 7 decision 8: colour areas from
     * texels are a catalogue door).
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string[]} paths The zone maps' `res:` paths.
     * @returns {Promise<boolean>} Whether every named zone map's areas are known.
     * @throws {Error} For a zone map that selects no colour area (`CjsCharacterTexture.areasOfZone`).
     */
    async LoadColorAreaData(paths)
    {
        const pending = Array.from(new Set(paths)).filter(path => !this._colorAreaData.has(path));
        const areas = await Promise.all(pending.map(path => CjsAvatarDataMgr.readZoneAreas(path)));
        for (let i = 0; i < pending.length; i++) if (areas[i] !== null) this._colorAreaData.set(pending[i], areas[i]);
        return paths.every(path => this._colorAreaData.has(path));
    }

    /**
     * The colour areas a zone map selects (`LoadColorAreaData`): a new list, ascending; null for one not loaded or not
     * read.
     * @param {string} path The zone map's `res:` path.
     * @returns {number[]|null}
     */
    GetColorAreaData(path)
    {
        const areas = this._colorAreaData.get(path);
        return areas === undefined ? null : areas.slice();
    }

    /**
     * Reads the colour areas a colourise detail paints through its zone map, from both maps' texels
     * (`readMaskAreas`), so `GetColorAreaData__Detail` answers synchronously. A pair already read is not read again; one
     * whose texels cannot be read is logged and not kept, so the next request reads it again.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchMaterialMaskAreas` (`CjsCharacterLibraryManager.js:2277-2285`), moved
     * ahead of the synchronous door as `LoadColorAreaData` moves its zone-only form.
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {Array<{ detail: string, zone: string }>} pairs Each detail map's and its zone map's `res:` paths.
     * @returns {Promise<boolean>} Whether every named pair's areas are known.
     * @throws {Error} For an encoding or cutout the colourize blit does not cover (`CjsCharacterTexture.usedColourAreas`).
     */
    async LoadColorAreaData__Detail(pairs)
    {
        const pending = new Map();
        for (const { detail, zone } of pairs)
        {
            const key = CjsAvatarDataMgr.maskAreaKey(detail, zone);
            if (!this._maskAreaData.has(key)) pending.set(key, { detail, zone });
        }
        const keys = Array.from(pending.keys());
        const areas = await Promise.all(keys.map(key => CjsAvatarDataMgr.readMaskAreas(pending.get(key).detail, pending.get(key).zone)));
        for (let i = 0; i < keys.length; i++) if (areas[i] !== null) this._maskAreaData.set(keys[i], areas[i]);
        return pairs.every(({ detail, zone }) => this._maskAreaData.has(CjsAvatarDataMgr.maskAreaKey(detail, zone)));
    }

    /**
     * The colour areas a colourise detail paints through its zone map (`LoadColorAreaData__Detail`): a new list,
     * ascending; null for a pair not loaded or not read.
     * @param {string} detail The detail map's `res:` path.
     * @param {string} zone The zone map's `res:` path.
     * @returns {number[]|null}
     */
    GetColorAreaData__Detail(detail, zone)
    {
        const areas = this._maskAreaData.get(CjsAvatarDataMgr.maskAreaKey(detail, zone));
        return areas === undefined ? null : areas.slice();
    }

    /**
     * Reads the texels the named options' colour areas come from (`_ColorAreaSources`): each zone map read alone
     * (`LoadColorAreaData`) and each colourise detail with its zone map (`LoadColorAreaData__Detail`), so
     * `GetOptionColorAreaData` answers synchronously. The options' folders and, for a `.type` part type, its items must be
     * loaded (`LoadPartData`), and their palettes (`LoadPartPaletteData`).
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string[]} options The options' names.
     * @returns {Promise<boolean>} Whether every named option's colour areas are known.
     */
    async LoadOptionColorAreaData(sex, partTypeName, options)
    {
        const zones = [], pairs = [];
        for (const option of options)
        {
            const sources = this._ColorAreaSources(sex, partTypeName, option);
            zones.push(...sources.zones);
            pairs.push(...sources.details);
        }
        const [ zoned, detailed ] = await Promise.all([ this.LoadColorAreaData(zones), this.LoadColorAreaData__Detail(pairs) ]);
        return zoned && detailed;
    }

    /**
     * The colour areas an option paints, by its part type's `areas` rule (`_ColorAreaSources`), ascending: the areas its
     * metadata states, else those its maps' texels select, each region's joined. The texels must be read
     * (`LoadOptionColorAreaData`).
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchColorAreas` (`CjsCharacterLibraryManager.js:1132-1170`), read by
     * Graphene's panel for an item's colour slots (`TrinityCharacter.js:2015-2017`, the options' `colorAreas` and
     * `GetColorAreas`), moved here over the catalogue's own doors.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {number[]} A new list.
     * @throws {Error} For a map whose texels are not read (`LoadOptionColorAreaData`) or could not be.
     */
    GetOptionColorAreaData(sex, partTypeName, option)
    {
        const sources = this._ColorAreaSources(sex, partTypeName, option);
        if (sources.stated !== null) return sources.stated;

        const areas = new Set(), read = (found, path) =>
        {
            if (found === null) throw new Error("Avatar catalogue: the colour areas of " + path + " are not read");
            for (const area of found) areas.add(area);
        };
        for (const zone of sources.zones) read(this.GetColorAreaData(zone), zone);
        for (const { detail, zone } of sources.details) read(this.GetColorAreaData__Detail(detail, zone), detail);
        return Array.from(areas).sort((a, b) => a - b);
    }

    /**
     * What an option's colour areas come from, by its part type's `areas` rule: `none`, none; `stated`, its part folder's
     * metadata's `numColorAreas` where it states one and the item has a palette (`GetPartPaletteData`), else none;
     * `count`, its metadata's `numColorAreas` where stated, else as below. Otherwise a garment (maps rule `garment`)
     * takes its metadata's count where stated, else its picked detail through its zone (none without both); any other
     * item, for each region of its maps (`GetPartMapData`) holding a colourised map or a zone map, the zone alone (rule
     * `zone`) or the colourised map through the zone (a region missing what it needs adds nothing). An option the
     * catalogue holds no `.type` for has none.
     *
     * Ours: the rule walk of the old `FetchColorAreas` (`CjsCharacterLibraryManager.js:1132-1170`), its option facts
     * (`FetchOptionPart`, :795-826) now the catalogue's folders and metadata.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {{ stated: ?number[], zones: string[], details: Array<{ detail: string, zone: string }> }} The stated areas
     *   (null where texels decide), or the zone maps and detail pairs whose texels select them.
     * @throws {Error} For ambiguous maps.
     */
    _ColorAreaSources(sex, partTypeName, option)
    {
        const partType = this._partTypeData.get(partTypeName), none = { stated: [], zones: [], details: [] }, Areas = CjsAvatarDataPartType.Areas;
        const counted = count => ({ stated: Array.from({ length: count }, (_, index) => index + 1), zones: [], details: [] });
        if (partType.areas === Areas.none) return none;

        const where = this.GetOptionFolderData(sex, partTypeName, option, "", "");
        if (where === null) return none;
        const item = this._GetSex(sex).root + where.path, folders = this._PartFolders(where.base, where.variation);

        if (partType.areas === Areas.stated)
        {
            const own = this._FirstMetadataFolder([ where.base + "/" ]), count = own === null ? -1 : this._partData.get(own).metadata.numColorAreas;
            const palettes = this.GetPartPaletteData(where.base, item, where.variation, "", "", where.colorVariant).palettes;
            return count > 0 && palettes.length > 0 ? counted(count) : none;
        }

        const metadata = this._FirstMetadataFolder(folders), count = metadata === null ? -1 : this._partData.get(metadata).metadata.numColorAreas;
        if (partType.areas === Areas.count && count >= 0) return counted(count);

        if (partType.maps === CjsAvatarDataPartType.Maps.garment)
        {
            const maps = CjsCharacterTextureRoles.pickGarmentMaps(this._textureRoles, folders, this._ListFiles(where.base));
            if (maps.detail === null || maps.zone === null) return none;
            return count >= 0 ? counted(count) : { stated: null, zones: [], details: [ { detail: maps.detail, zone: maps.zone } ] };
        }

        // Each region's colourised map and its zone map (the role that is another's input).
        const roles = this.GetPartMapData(where.base, item, where.variation).roles, colorized = this._genericData.colorizedOperation;
        const sources = { stated: null, zones: [], details: [] };
        for (const region of new Set(roles.filter(role => role.operation === colorized || role.inputOf !== "").map(role => role.region)))
        {
            const detail = CjsCharacterTextureRoles.one(roles, role => role.region === region && role.operation === colorized);
            const zone = CjsCharacterTextureRoles.one(roles, role => role.region === region && role.inputOf !== "");
            if (zone === null || partType.areas !== Areas.zone && detail === null) continue;
            if (partType.areas === Areas.zone) sources.zones.push(zone.path);
            else sources.details.push({ detail: detail.path, zone: zone.path });
        }
        return sources;
    }

    /**
     * A beard style's fur effect: the generic's `beardEffectFile` in the first of its folders that holds it (its
     * variation's, then its part's), or "" for a baked-only style.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchBeardEffectPath` (`CjsCharacterLibraryManager.js:1019-1028`), its
     * file name now data.
     * @param {string} partName The part folder's `res:` path, without a trailing slash.
     * @param {string} variation The variation its `.type` names, or "".
     * @returns {string} The effect's `res:` path, or "".
     */
    GetBeardEffectData(partName, variation)
    {
        this._IndexSources();
        for (const folder of this._PartFolders(partName, variation))
        {
            const path = folder + this._genericData.beardEffectFile;
            if (this._ListModels(folder).includes(path)) return path;
        }
        return "";
    }

    /**
     * The morph corrections, by name, as `CjsAvatarBuildMorph` reads them: each correction's model, normalised
     * as Carbon normalises a res path (`normalizeResPath`), and its morph, its meshes by name (a carry, or its mirrored regions, a right-half region's `inner` and `outer` under `right`) and
     * its tuning under `parameters`. A new object per call.
     *
     * Ours: the old `CjsCharacterLibraryManager._MorphCorrections` (`CjsCharacterLibraryManager.js:238-266`) over the
     * catalogue's generic.
     * @returns {Object<string, { model: string, morph: string, meshes: Object<string, object>,
     *   parameters: { mirrorTolerance: number, seamPrecision: number, cell: number, carrySmoothing: number } }>}
     * @throws {Error} For a correction with a tuning number not above 0, or a mesh with neither a carry nor a region.
     */
    GetMorphCorrectionData()
    {
        const region = entry => entry.right
            ? { name: entry.name, right: { inner: entry.inner, outer: entry.outer } }
            : { name: entry.name, center: Array.from(entry.center), inner: entry.inner, outer: entry.outer };

        const corrections = {};
        for (const correction of this._genericData.morphCorrections)
        {
            const { mirrorTolerance, seamPrecision, cell, carrySmoothing } = correction;
            if (!(mirrorTolerance > 0 && seamPrecision > 0 && cell > 0 && carrySmoothing > 0)) throw new Error("Morph correction " + correction.name + " needs every tuning number above 0");

            const meshes = {};
            for (const mesh of correction.meshes)
            {
                if (mesh.carry === "" && mesh.mirror.length === 0) throw new Error("Morph correction " + correction.name + " gives mesh " + mesh.name + " neither a carry nor a region");
                meshes[mesh.name] = mesh.carry !== "" ? { carry: mesh.carry } : { mirror: mesh.mirror.map(region) };
            }
            corrections[correction.name] = { model: normalizeResPath(correction.model), morph: correction.morph, meshes, parameters: { mirrorTolerance, seamPrecision, cell, carrySmoothing } };
        }
        return corrections;
    }

    /**
     * The model an item draws: in the first of its folders (its variation's, then its part's) that holds a model directly
     * in it that is not a lower LOD, the one named as that folder, else the first by path; "" for an item with none (a
     * baked-only hair style).
     *
     * Ours: the model pick of the old `CjsCharacterLibraryManager.FetchOptionAreas` (`CjsCharacterLibraryManager.js:
     * 1425-1434`), moved here over the catalogue's own listing.
     * @param {string} partName The part folder's `res:` path, without a trailing slash.
     * @param {string} variation The variation its `.type` or recipe names, or "".
     * @returns {string} The model's `res:` path, or "".
     */
    GetPartModelData(partName, variation)
    {
        this._IndexSources();
        for (const folder of this._PartFolders(partName, variation))
        {
            const models = this._ListModels(folder).filter(path => path.lastIndexOf("/") === folder.length - 1 && !CjsAvatarDataMgr.lowerLodModel.test(path));
            if (models.length === 0) continue;
            const own = folder.slice(0, -1);
            const named = folder + own.slice(own.lastIndexOf("/") + 1) + CjsAvatarDataMgr.modelExtension;
            return models.includes(named) ? named : models[0];
        }
        return "";
    }

    /**
     * Loads the named models through resMan, each built without initializing (`LoadObject` with
     * `LDOBJ_DONT_INITIALIZE`, `BlueResMan.cpp:777-781`), and keeps each one's authored values, so the build that
     * follows reads them synchronously (`GetModelData`). A model already loaded is not read again; one resMan cannot read
     * is logged by resMan and not kept (`HasModelData` is false), so the next request reads it again.
     *
     * Ours: the model read the old library made (`CjsCharacterLibraryManager._FetchModelValues`,
     * `CjsCharacterLibraryManager.js:1249-1257`), moved ahead of the synchronous build as `LoadPartData` moves the records.
     * @adapted resMan's LoadObject answers a promise in the browser, so this does too.
     * @param {string[]} paths The models' `res:` paths: skinned models, objects and effects.
     * @returns {Promise<boolean>} Whether every named model loaded.
     */
    async LoadModelData(paths)
    {
        const pending = Array.from(new Set(paths)).filter(path => !this._modelData.has(path));
        const models = await Promise.all(pending.map(path => blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE)));
        for (let i = 0; i < pending.length; i++)
        {
            if (models[i] !== null) this._modelData.set(pending[i], CjsGraph.get(models[i], { roundTrip: true, typeTags: true, full: true, persistOnly: false }));
        }
        return paths.every(path => this.HasModelData(path));
    }

    /**
     * Whether a model loaded (`LoadModelData`).
     * @param {string} path The model's `res:` path.
     * @returns {boolean}
     */
    HasModelData(path)
    {
        return this._modelData.has(path);
    }

    /**
     * A loaded model, for the avatar factory: a new object built from its authored values without initializing, so
     * nothing it names is requested until the factory makes it real. Null for a model that did not load.
     * @adapted Carbon answers a const pointer into its map (`EveSOFDataMgr.cpp:201-209`); JavaScript has no const, so
     *   the answer is a new object.
     * @param {string} path The model's `res:` path.
     * @returns {object|null} The `Tr2SkinnedModel`, `Tr2IntSkinnedObject` or `Tr2Effect`.
     */
    GetModelData(path)
    {
        return this.HasModelData(path) ? CjsGraph.from(null, this._modelData.get(path), { initialize: false }) : null;
    }

    /**
     * Reads the graphs a sex's animation layers name (the generic's `animationLayers`), each once, through resMan, and
     * decodes each graph's root-level parameters nodes (`decodeParameterNodes`) and each row, as one layer
     * (`decodeAnimationLayer`) or, for a row that names a container of blends, one layer per blend
     * (`decodeBlendLayers`), so `GetAnimationData` is synchronous. A sex already read is not read again. A graph that
     * cannot be read is logged (`readGraph`), and the sex's layers stay unread.
     *
     * Ours: the graph reads Graphene's `createAuthoredAnimation` makes (`authoredAnimation.js:86-96`), moved ahead of
     * the synchronous build as `LoadModelData` moves the models.
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string} sex The sex's name.
     * @returns {Promise<boolean>} Whether the sex's layers are known.
     * @throws {Error} For a layer whose graph lacks a node it names, whose parameters node is not one of the graph's
     *   root-level parameters nodes, whose mask weighs a bone other than 0 or 1, or whose container's blends do not chain
     *   from the container's input.
     */
    async LoadAnimationData(sex)
    {
        if (this._animationData.has(sex)) return true;

        const rows = this._genericData.animationLayers.filter(row => row.sex === sex);
        const paths = Array.from(new Set(rows.map(row => row.graph)));
        const graphs = await Promise.all(paths.map(path => CjsAvatarDataMgr.readGraph(path)));
        if (graphs.includes(null)) return false;

        const read = new Map(), decoded = [];
        for (let i = 0; i < paths.length; i++)
        {
            read.set(paths[i], { graph: graphs[i], nodes: CjsAvatarDataMgr.graphNodes(graphs[i]) });
            decoded.push({ path: paths[i], parameterNodes: CjsAvatarDataMgr.decodeParameterNodes(graphs[i]) });
        }

        const layers = [];
        for (const row of rows)
        {
            const { graph, nodes } = read.get(row.graph);
            if (row.blends === "") layers.push(CjsAvatarDataMgr.decodeAnimationLayer(row, graph, nodes));
            else layers.push(...CjsAvatarDataMgr.decodeBlendLayers(row, graph, nodes));
        }
        this._animationData.set(sex, { graphs: decoded, layers });
        return true;
    }

    /**
     * A sex's animation, read (`LoadAnimationData`): the generic's `additiveBlendMode`, the sex's graphs with their
     * root-level parameters nodes, and the sex's layers, in the generic's order. Paths, names and values only; the
     * caller loads the clips through resMan. A new object; its graphs and layers are copies.
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarAnimationData}
     * @throws {Error} For a sex whose layers are not read.
     */
    GetAnimationData(sex)
    {
        const data = this._animationData.get(sex);
        if (data === undefined) throw new Error("Avatar catalogue: the animation of " + sex + " is not loaded");
        return { additiveBlendMode: this._genericData.additiveBlendMode, graphs: structuredClone(data.graphs), layers: structuredClone(data.layers) };
    }

    /**
     * Reads a sex's movement data once, its animation layers read first (`LoadAnimationData`): the movement states
     * file (`movementStatesFile`) through resMan (`ReadResource`, read as YAML with `movementMaxAliasCount`), its
     * `movementGroup`'s static states that have a loop clip for the sex, in the file's order, with their speeds,
     * headings and the transitions into them from those states; the sex's `movementClips`, each clip one of the base
     * layer's choices ("" its default) with the motion bone's (`movementBone`) place at its first key, read from the
     * clip file through resMan (`readClipMotion`); the sex's `movementEmotes`, as states after the file's, each with its
     * one transition from its `fromState`, its clip the start clip of its graph's emote node and its fades the
     * `Duration`s of the graph's transitions into that node and back (`readGraph`, `graphTransition`); the sex's
     * `movementSequences`; and the generic's start state, variables, save and load sequences and base-layer clip event.
     * A file that cannot be read is logged, and the sex's movement stays unread.
     *
     * The file leaves a key out for its default: no `fromState` is a transition from any state, no `targetRotation` one
     * for any turn, no `tolerance` or `executeRotation` 0. Every transition in it holds until its clip ends
     * (`maxInterruptPercent` 0, which `Tr2SyncToAnimation` is); one that may be interrupted part way has no Carbon
     * finalizer and is refused.
     *
     * Ours (extensions register: movement on Carbon's controllers). The file is the client's
     * (`res:/animation/movementstates.yaml`), read by its Python movement code; Carbon has no reader for it.
     * @param {string} sex The sex's name.
     * @returns {Promise<boolean>} Whether the sex's movement is known; async, as resMan's `ReadResource` is.
     * @throws {Error} For a clip row whose clip is not a base layer choice, a group the file lacks, a start state with no
     *   loop clip, a transition that may be interrupted, an emote whose states the character cannot be in, or an emote
     *   whose graph lacks its nodes or one transition between them.
     */
    async LoadMovementData(sex)
    {
        if (this._movementData.has(sex)) return true;
        if (!await this.LoadAnimationData(sex)) return false;

        const generic = this._genericData;
        let groups;
        try
        {
            groups = CjsYamlFormat.read(await blue.resMan.ReadResource(generic.movementStatesFile), { maxAliasCount: generic.movementMaxAliasCount });
        }
        catch (error)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the movement states %s could not be read: %s", generic.movementStatesFile, error.message);
            return false;
        }
        const group = groups.find(value => value.name === generic.movementGroup);
        if (group === undefined) throw new Error("Avatar catalogue: " + generic.movementStatesFile + " has no group " + generic.movementGroup);

        // The clips: each row's clip among the base layer's choices, and where its motion bone starts.
        const body = this._animationData.get(sex).layers.find(layer => layer.layer === "");
        const clips = generic.movementClips.filter(row => row.sex === sex).map(row =>
        {
            const clip = body.clips.find(value => value.name === (row.clip === "" ? body.clip : row.clip));
            if (clip === undefined) throw new Error("Avatar catalogue: movement clip " + row.clip + " is not a base layer choice of " + sex);
            return { state: row.state, fromState: row.fromState, executeRotation: row.executeRotation, clip, start: null };
        });

        // The emotes: each its graph's emote node's start clip, and the graph's fades into the node and back.
        const emotes = [];
        for (const row of generic.movementEmotes.filter(value => value.sex === sex))
        {
            const graph = await CjsAvatarDataMgr.readGraph(row.graph);
            if (graph === null) return false;
            const nodes = CjsAvatarDataMgr.graphNodes(graph), source = CjsAvatarDataMgr.graphNode(nodes, row.source, row.graph), emote = CjsAvatarDataMgr.graphNode(nodes, row.emote, row.graph);
            const start = emote.containerToken.ChildTokens[emote.state_machineToken.StartState].Variant;
            clips.push({ state: row.name, fromState: row.fromState, executeRotation: 0, clip: CjsAvatarDataMgr.graphClip(graph, row.graph, start), start: null });
            emotes.push({
                name: row.name, speed: 0, heading: [ 0, 0, 0 ], returnState: row.returnState,
                transitions: [ {
                    fromState: row.fromState, blendTime: CjsAvatarDataMgr.graphTransition(source, emote, row.graph), targetRotation: null, tolerance: 0,
                    executeRotation: 0, handOverBlendTime: CjsAvatarDataMgr.graphTransition(emote, source, row.graph)
                } ]
            });
        }

        const starts = await Promise.all(clips.map(row => CjsAvatarDataMgr.readClipMotion(row.clip.path, row.clip.index, generic.movementBone)));
        if (starts.includes(null)) return false;
        for (let i = 0; i < clips.length; i++) clips[i].start = starts[i];

        // The states the character can be in: those with a loop clip, and the transitions between them.
        const names = group.staticStates.map(state => state.name).filter(name => clips.some(row => row.state === name && row.fromState === ""));
        if (!names.includes(generic.movementStartState)) throw new Error("Avatar catalogue: the movement start state " + generic.movementStartState + " has no loop clip for " + sex);
        const states = group.staticStates.filter(state => names.includes(state.name)).map(state => ({
            name: state.name, speed: state.speed, heading: state.heading,
            transitions: state.transitions.filter(transition => transition.fromState === undefined || names.includes(transition.fromState)).map(transition =>
            {
                if (transition.maxInterruptPercent !== 0) throw new Error("Avatar catalogue: " + state.name + " has a transition that may be interrupted");
                // Ours: the file gives the fade into a transition's clip; its fade out, into the loop handed over to,
                // is taken to be the same.
                return {
                    fromState: transition.fromState ?? null, blendTime: transition.blendTime, targetRotation: transition.targetRotation ?? null,
                    tolerance: transition.tolerance ?? 0, executeRotation: transition.executeRotation ?? 0, handOverBlendTime: transition.blendTime
                };
            }),
            returnState: null
        }));

        // The emotes, after the file's states.
        for (const emote of emotes)
        {
            if (!names.includes(emote.transitions[0].fromState) || !names.includes(emote.returnState)) throw new Error("Avatar catalogue: the movement emote " + emote.name + " of " + sex + " comes from or returns to a state the character cannot be in");
            states.push(emote);
        }

        const sequences = generic.movementSequences.filter(row => row.sex === sex).map(row => ({
            name: row.name, startsAtHome: row.startsAtHome, offset: Array.from(row.offset), offsetYaw: row.offsetYaw,
            steps: row.steps.map(step => ({ time: step.time, state: step.state, turn: step.turn }))
        }));
        this._movementData.set(sex, {
            name: group.name, baseSpeed: group.baseSpeed, startState: generic.movementStartState, motionBone: generic.movementBone,
            poseOrder: generic.movementPoseOrder, updateThrottle: generic.movementUpdateThrottle,
            variables: {
                state: generic.movementStateVariable, turn: generic.movementTurnVariable, request: generic.movementRequestVariable,
                rotation: generic.movementRotationVariable, handOver: generic.movementHandOverVariable, blend: generic.movementBlendVariable
            },
            states, clips, sequences, saveSequence: generic.movementSaveSequence, loadSequence: generic.movementLoadSequence,
            clipEvent: generic.movementClipEvent, clipBlendTime: generic.movementClipBlendTime
        });
        return true;
    }

    /**
     * A sex's movement data, read (`LoadMovementData`): a copy; null for a sex whose movement is not read, so its
     * character animates without movement.
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarMovementData|null}
     */
    GetMovementData(sex)
    {
        const data = this._movementData.get(sex);
        return data === undefined ? null : structuredClone(data);
    }

    /**
     * Reads the sculpt limits file of an archetype's bloodline (`_GetSculptLimitPath`) through resMan, so
     * `GetSculptLimitData` answers synchronously; first the records its bloodline is found by (the heads and the
     * archetype, as `LoadFoundationData` loads them). A file already read is not read again; one that does not load is
     * logged by resMan and not kept, so the next request reads it again. Each limit's morph name is kept in lower case,
     * the spelling the morph bake keys by (`CjsAvatarBuildMorph.namedWeights`).
     *
     * Ours: the read the old `CjsCharacterLibraryManager.FetchSculptingLimits` made (`CjsCharacterLibraryManager.js:
     * 2801-2815`), moved ahead of the synchronous door as `LoadModelData` moves the models.
     * @adapted the catalogue loads through resMan, which answers a promise in the browser.
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {Promise<boolean>} Whether the limits are known.
     */
    async LoadSculptLimitData(sex, archetype)
    {
        this._IndexSources();
        const loaded = await this.LoadPartData([ ...this.ListFolderNames(this._GetSex(sex).root + this._genericData.bloodlineHeadFolder), archetype ]);

        const path = this._GetSculptLimitPath(sex, archetype);
        if (!this._sculptLimitData.has(path))
        {
            const record = await CjsAvatarDataMgr.loadRecord(path);
            if (record !== null) this._sculptLimitData.set(path, record.limits.map(limit => ({ name: limit.name.toLowerCase(), min: limit.min, max: limit.max })));
        }
        return loaded && this._sculptLimitData.has(path);
    }

    /**
     * An archetype's sculpt limits, as its bloodline's limits file states them (`LoadSculptLimitData`): each morph's name
     * in lower case, the spelling the morph bake keys by (the file writes `FatShape`, the meshes `fatShape`), and its
     * least and greatest weight. A copy.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchSculptingLimits` (`CjsCharacterLibraryManager.js:2801-2815`), read
     * by Graphene's Morphs section to bound and clamp each sculpt (`TrinityCharacter.js:2491-2506`, used at :2521 and
     * :2580), moved here over the catalogue's bloodline (`GetBloodlineData`).
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {Array<{ name: string, min: number, max: number }>}
     * @throws {Error} For limits not read (`LoadSculptLimitData`), or a file that did not load.
     */
    GetSculptLimitData(sex, archetype)
    {
        const path = this._GetSculptLimitPath(sex, archetype), limits = this._sculptLimitData.get(path);
        if (limits === undefined) throw new Error("Avatar catalogue: the sculpt limits " + path + " are not loaded");
        return structuredClone(limits);
    }

    /**
     * The sculpt limits file of an archetype's bloodline: the generic's `sculptingLimitsPattern` with its head folder's
     * name and the sex, where the catalogue indexes that file; else the generic's `sculptingLimitsDefault`. The heads
     * must be loaded (`GetBloodlineData`).
     * @param {string} sex The sex's name.
     * @param {string} archetype The archetype's part folder `res:` path.
     * @returns {string}
     */
    _GetSculptLimitPath(sex, archetype)
    {
        this._IndexSources();
        const generic = this._genericData, bloodline = this._GetBloodline(sex, archetype);
        if (bloodline !== null)
        {
            const head = bloodline.head.slice(bloodline.head.lastIndexOf("/") + 1);
            const path = generic.sculptingLimitsPattern.replaceAll("{head}", head).replaceAll("{sex}", sex);
            if (this._sourceKinds.has(path)) return path;
        }
        return generic.sculptingLimitsDefault;
    }

    /**
     * The sculpt zones, for picking a sculpt location and drawing its highlight, for a sex: each region of
     * `sculptZoneMaps` with its zone map, its highlight's pattern (the generic's `sculptPattern` with `{sex}` the sex
     * and `{region}` the region's name) and its zones (`sculptZones`), each zone's value in that map and the sculpt
     * location it selects. A new object.
     *
     * Ours: Graphene's zone tables and maps (`sculptPicking.js:18-33`, read by its pick at :104-121 and the overlay at
     * :173-181 and :282-343), moved into data; the pattern is the pre-cutover editor's per-sex, per-region vein atlas
     * (graphene fe8b5cd `sculptPicking.js:291-292`).
     * @param {string} sex The sex.
     * @returns {{ regions: Array<{ name: string, zoneMap: string, pattern: string,
     *   zones: Array<{ value: number, location: string }> }> }}
     */
    GetSculptData(sex)
    {
        const generic = this._genericData;
        return {
            regions: generic.sculptZoneMaps.map(map => ({
                name: map.name, zoneMap: map.zoneMap,
                pattern: generic.sculptPattern.replaceAll("{sex}", sex).replaceAll("{region}", map.name),
                zones: generic.sculptZones.filter(zone => zone.region === map.name).map(zone => ({ value: zone.value, location: zone.location }))
            }))
        };
    }

    /**
     * Reads every sculpt region's zone map (`sculptZoneMaps`) as resMan's CPU image (`readImage`) and keeps the
     * resource, as `Tr2Sprite2dPickingMask::SetMaskPath` keeps its mask (`Tr2Sprite2dPickingMask.cpp:23-31`), so
     * `GetSculptZoneData` answers synchronously. A map already read is not read again; one that does not read, or whose
     * texels `HostBitmap.GetPixel` cannot read, is logged and not kept, so the next request reads it again.
     *
     * Ours: Graphene's zone map load (`sculptPicking.js:188-192, 215-220`), moved onto resMan's raw image route.
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @returns {Promise<boolean>} Whether every region's zone map is read.
     */
    async LoadSculptZoneData()
    {
        let loaded = true;
        for (const map of this._genericData.sculptZoneMaps)
        {
            if (!this._sculptZoneData.has(map.zoneMap))
            {
                const image = await CjsAvatarDataMgr.readImage(map.zoneMap);
                if (image !== null && image.GetBitmap().GetPixel(0, 0) === null) CcpLog.CCP_LOGERR("Avatar catalogue: the zone map %s's texels cannot be read", map.zoneMap);
                else if (image !== null) this._sculptZoneData.set(map.zoneMap, image);
            }
            if (!this._sculptZoneData.has(map.zoneMap)) loaded = false;
        }
        return loaded;
    }

    /**
     * The sculpt zone at a texture coordinate of a region: the zone (`sculptZones`) whose colour its zone map's texel
     * there is, exactly, with its value and location; null where the texel is no zone's (a zone's edge band, its
     * anti-aliasing, the background). The texel is the nearest one, clamped to the map, with `v` running down from its
     * top row, as a pick's texture coordinate addresses the map. While resMan reloads the map after expiring it, no zone
     * is found, as `Tr2Sprite2dPickingMask::SampleMask` samples only a good mask (`Tr2Sprite2dPickingMask.cpp:33-39`).
     *
     * Ours: Graphene's zone lookup (`sculptPicking.js:89-121, 273-275`: `SampleBitmap`, then a decode rule per region
     * and its table), with the rules replaced by each zone's colour, as data.
     * @param {string} region The region's name (`head`, `body`).
     * @param {number} u The texture coordinate across.
     * @param {number} v The texture coordinate down.
     * @returns {?{ value: number, location: string }} A new object, or null.
     * @throws {Error} For a region the generic does not name, or one whose zone map is not read (`LoadSculptZoneData`).
     */
    GetSculptZoneData(region, u, v)
    {
        const generic = this._genericData, map = generic.sculptZoneMaps.find(row => row.name === region);
        if (map === undefined) throw new Error("Avatar catalogue: no sculpt region " + region);
        const image = this._sculptZoneData.get(map.zoneMap);
        if (image === undefined) throw new Error("Avatar catalogue: the zone map " + map.zoneMap + " is not read");
        if (!image.IsGood()) return null;

        const bitmap = image.GetBitmap(), width = bitmap.GetWidth(), height = bitmap.GetHeight();
        const x = Math.min(width - 1, Math.max(0, Math.floor(u * width))), y = Math.min(height - 1, Math.max(0, Math.floor(v * height)));
        const pixel = bitmap.GetPixel(x, y), red = Math.round(pixel.r * 255), green = Math.round(pixel.g * 255), blue = Math.round(pixel.b * 255);

        for (const zone of generic.sculptZones)
        {
            if (zone.region === region && zone.color[0] === red && zone.color[1] === green && zone.color[2] === blue) return { value: zone.value, location: zone.location };
        }
        return null;
    }

    /**
     * A sculpt location's morph name for each drag direction (`sculptMorphDirections`), as the generic's
     * `sculptMorphPattern` writes it, in lower case, the spelling the morph bake keys by
     * (`CjsAvatarBuildMorph.namedWeights`): `NoseTip_upShape` is `nosetip_upshape`. A new object.
     *
     * Ours: Graphene's `LocationMorphs` (`sculptPicking.js:129-134`), its naming moved into data.
     * @param {string} location The sculpt location (`NoseTip`).
     * @returns {Object<string, string>} Each direction's morph name, by direction.
     */
    GetSculptMorphData(location)
    {
        const generic = this._genericData, names = {};
        for (const direction of generic.sculptMorphDirections) names[direction] = generic.sculptMorphPattern.replaceAll("{location}", location).replaceAll("{direction}", direction).toLowerCase();
        return names;
    }

    /**
     * The light rigs the catalogue indexes, by `res:` path, sorted: every one, or those below the folder a light set of
     * the generic's `lightSets` names. Lists from the index; reads no rig.
     *
     * Ours: the old `CjsCharacterLibraryManager.ListLightNames` (`CjsCharacterLibraryManager.js:2477-2495`), read by
     * Graphene's stage (`TrinityCharacter.js:1373`), moved here over the catalogue's index.
     * @param {?string} [set=null] The light set's name, or null for every rig.
     * @returns {string[]} A new list.
     * @throws {Error} For a set the generic does not name.
     */
    ListLightNames(set = null)
    {
        this._IndexSources();
        if (set === null) return this._sourcePaths.filter(path => this._sourceKinds.get(path) === CjsAvatarDataMgr.lightKind);

        const entry = this._genericData.lightSets.find(value => value.name === set);
        if (entry === undefined) throw new Error("Avatar catalogue: the generic names no light set " + set);
        return this._ListSources(entry.value).filter(path => this._sourceKinds.get(path) === CjsAvatarDataMgr.lightKind);
    }

    /**
     * Reads the named light rigs through resMan, each once, and keeps each one's authored values, so `GetLightData`
     * answers synchronously. A rig that does not load is logged by resMan and not kept, so the next request reads it
     * again.
     *
     * Ours: the read the old `CjsCharacterLibraryManager.GetLight` made (`CjsCharacterLibraryManager.js:2466-2474`),
     * moved ahead of the synchronous door as `LoadModelData` moves the models.
     * @adapted resMan's LoadObject answers a promise in the browser, so this does too.
     * @param {string[]} names The rigs' `res:` paths (`ListLightNames`).
     * @returns {Promise<boolean>} Whether every named rig loaded.
     */
    async LoadLightData(names)
    {
        this._IndexSources();
        const pending = Array.from(new Set(names)).filter(name => !this._lightData.has(name));
        const rigs = await Promise.all(pending.map(name => CjsAvatarDataMgr.loadRecord(name)));
        for (let i = 0; i < pending.length; i++)
        {
            if (rigs[i] !== null) this._lightData.set(pending[i], CjsGraph.get(rigs[i], { roundTrip: true, typeTags: true, full: true, persistOnly: false }));
        }
        return names.every(name => this._lightData.has(name));
    }

    /**
     * A light rig, read (`LoadLightData`): a new `CjsCharacterLightRig` built from its authored values without
     * initializing, whose `lights` a caller adds to a scene of its own.
     *
     * Ours: the old `CjsCharacterLibraryManager.GetLight` (`CjsCharacterLibraryManager.js:2466-2474`), read by
     * Graphene's stage (`TrinityCharacter.js:1377, 2250`), moved here.
     * @param {string} name The rig's `res:` path.
     * @returns {CjsCharacterLightRig}
     * @throws {Error} For a rig not read.
     */
    GetLightData(name)
    {
        const values = this._lightData.get(name);
        if (values === undefined) throw new Error("Avatar catalogue: the light rig " + name + " is not loaded");
        return CjsGraph.from(null, values, { initialize: false });
    }

    /**
     * The light rigs of a light set, for a stage's rig menu, each its `res:` path (`name`, which `LoadLightData` and
     * `GetLightData` take) and its label, the first group of the generic's `lightLabelPattern` in its path. In
     * `ListLightNames` order. Lists from the index; reads no rig.
     *
     * Ours: Graphene's rig menu (graphene 73257b5, `TrinityCharacter.BuildStage` and `DescribeEnvironment`), which cut
     * each path to its file name, moved here over the generic's pattern.
     * @param {string} set The light set's name (`lightSets`; the generic's `defaultLightSet` for a stage's).
     * @returns {CjsAvatarListEntry[]} New objects.
     * @throws {Error} For a set the generic does not name, or a rig whose path the pattern does not match.
     */
    GetLightListData(set)
    {
        const pattern = new RegExp(this._genericData.lightLabelPattern, "u");
        return this.ListLightNames(set).map(name =>
        {
            const match = pattern.exec(name);
            if (match === null) throw new Error("Avatar catalogue: the light rig " + name + " does not match the generic's lightLabelPattern");
            return { name, label: match[1] };
        });
    }

    /**
     * The backdrops' names, in listing order: those whose name is a number (the generic's `backdropNumberPattern`)
     * first, in number order, then the others by name (`_GetBackdrops`).
     *
     * Ours: the old `CjsCharacterBackdrops.list` (`application/CjsCharacterBackdrops.js:35-51`), read by Graphene's
     * background control (graphene 73257b5, `TrinityCharacter.BackdropOptions`), moved here over the catalogue's index
     * and the generic's `backdropFolder`, `backdropPattern`, `backdropThumbnailSuffix` and `backdropNumberPattern`.
     * @returns {string[]} A new list.
     */
    ListBackdropNames()
    {
        return Array.from(this._GetBackdrops().keys());
    }

    /**
     * One backdrop (`ListBackdropNames`): its name, its texture's path and its thumbnail's. A copy; null for a name the
     * catalogue does not list.
     * @param {string} name The backdrop's name.
     * @returns {CjsAvatarBackdropData|null}
     */
    GetBackdropData(name)
    {
        const backdrop = this._GetBackdrops().get(name);
        return backdrop === undefined ? null : structuredClone(backdrop);
    }

    /**
     * The backdrops, for a background menu, in `ListBackdropNames` order, each its name (`name`, which `GetBackdropData`
     * and `CjsAvatarController.SetBackdrop` take) and its label: for a name the generic's `backdropNumberPattern`
     * matches, its `backdropNumberedLabel` with the name for `{name}`; else the name's words, split at its
     * `backdropLabelSeparator` and joined by its `backdropLabelJoin`, the first letter capital where
     * `backdropLabelCapitalized` says so.
     *
     * Ours: Graphene's `BackdropOptions` labels (graphene 73257b5, `TrinityCharacter.BackdropOptions`), moved here over
     * the generic's values.
     * @returns {CjsAvatarListEntry[]} New objects.
     */
    GetBackdropListData()
    {
        const { backdropNumberedLabel, backdropLabelSeparator, backdropLabelJoin, backdropLabelCapitalized } = this._genericData;
        const numbered = new RegExp(this._genericData.backdropNumberPattern, "u");
        return Array.from(this._GetBackdrops().keys(), name =>
        {
            if (numbered.test(name)) return { name, label: backdropNumberedLabel.replaceAll("{name}", name) };

            const words = name.split(backdropLabelSeparator).join(backdropLabelJoin);
            return { name, label: backdropLabelCapitalized ? CjsAvatarDataMgr.capitalize(words) : words };
        });
    }

    /**
     * The reflection maps, for a stage's reflection menu, each its `res:` path (`name`, which
     * `CjsAvatarController.SetReflection` takes) and its label: the generic's `stageReflectionMaps` first, then each file
     * directly in its `stageReflectionMapFolder` whose name its `stageReflectionMapPattern` matches, by name, labelled by
     * the pattern's first group. Lists through `blue.paths` (Carbon's `IBluePaths::GetDirectoryContents`); reads no map.
     *
     * Ours: Graphene's `ReflectionCubeOptions` (graphene d2e7ebd~1, `TrinityCharacter.js:817-824`), moved here over the
     * generic's values.
     * @returns {CjsAvatarListEntry[]} New objects.
     */
    GetReflectionListData()
    {
        const { stageReflectionMaps, stageReflectionMapFolder, stageReflectionMapPattern } = this._genericData;
        const pattern = new RegExp(stageReflectionMapPattern, "u");
        const maps = stageReflectionMaps.map(entry => ({ name: entry.name, label: entry.value }));
        for (const name of Array.from(blue.paths.GetDirectoryContents(stageReflectionMapFolder)).sort())
        {
            const match = pattern.exec(name);
            if (match !== null) maps.push({ name: stageReflectionMapFolder + name, label: match[1] });
        }
        return maps;
    }

    /**
     * A sex's animation layers, read (`LoadAnimationData`), for an animation panel: each layer's name (`layer`, "" for
     * the base), its title (`title`, its row's), its class (`layerClass`, its row's), the row it came from (`group`: a `blends` row's `layer`, which its
     * layers share, so a panel shows them as one choice; "" for a row that is one layer), its default clip's name (`clip`), the graph parameter its weight is (`parameters`, the parameters
     * node, and `amount`, the output; "" for none), its default weight (`weight`: that parameter's `DefaultValue` in
     * the graph, which a reset puts back; 1 for a layer with none) and its clip choices, each its name and its label. A clip's label is
     * the first group of the generic's `animationClipLabelPattern` in its name, its words split at
     * `animationClipLabelSeparator` and joined by `animationClipLabelJoin`; a name the pattern does not match is its
     * own label.
     *
     * Ours: Graphene's animation section choices and labels (graphene 73257b5, `TrinityCharacter.Describe` over
     * `authoredAnimation.js`), moved here over the catalogue's layer rows and the generic's values.
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarAnimationListEntry[]} New objects.
     * @throws {Error} For a sex whose layers are not read.
     */
    GetAnimationListData(sex)
    {
        const data = this._animationData.get(sex);
        if (data === undefined) throw new Error("Avatar catalogue: the animation of " + sex + " is not loaded");

        const { animationClipLabelPattern, animationClipLabelSeparator, animationClipLabelJoin } = this._genericData;
        const pattern = new RegExp(animationClipLabelPattern, "u");
        const label = name =>
        {
            const match = pattern.exec(name);
            return match === null ? name : match[1].split(animationClipLabelSeparator).join(animationClipLabelJoin);
        };

        return data.layers.map(layer => ({
            layer: layer.layer,
            title: layer.title,
            layerClass: layer.layerClass,
            group: layer.group,
            clip: layer.clip,
            parameters: layer.parameters,
            amount: layer.amount,
            weight: layer.weight,
            clips: layer.clips.map(clip => ({ name: clip.name, label: label(clip.name) }))
        }));
    }

    /**
     * The backdrops, derived once from the index after `SetData`: each indexed file directly in the generic's
     * `backdropFolder` whose name matches `backdropPattern`, named by the pattern's first group; a name that ends in
     * `backdropThumbnailSuffix` is a thumbnail, listed as the thumbnail of the backdrop named without it. Names the
     * generic's `backdropNumberPattern` matches come first, in number order, then the others by name.
     * @returns {Map<string, CjsAvatarBackdropData>} The catalogue's own map, by name in listing order; not handed out.
     */
    _GetBackdrops()
    {
        if (this._backdropData !== null) return this._backdropData;

        const { backdropFolder, backdropPattern, backdropThumbnailSuffix } = this._genericData;
        const pattern = new RegExp(backdropPattern, "u");
        const files = new Map();
        for (const path of this._ListDirect(backdropFolder))
        {
            const match = pattern.exec(path.slice(backdropFolder.length));
            if (match !== null) files.set(match[1], path);
        }

        const names = Array.from(files.keys()).filter(name => !name.endsWith(backdropThumbnailSuffix));
        const numbered = new RegExp(this._genericData.backdropNumberPattern, "u");
        const number = name => numbered.test(name) ? Number(name) : Infinity;
        names.sort((a, b) => number(a) - number(b) || a.localeCompare(b));

        this._backdropData = new Map();
        for (const name of names)
        {
            const thumbnail = files.get(name + backdropThumbnailSuffix);
            this._backdropData.set(name, { name, path: files.get(name), thumbnail: thumbnail === undefined ? null : thumbnail });
        }
        return this._backdropData;
    }

    /**
     * A sex's record in the generic.
     * @param {string} sex The sex's name.
     * @returns {CjsCharacterDataSex} The catalogue's own record; not handed out.
     */
    _GetSex(sex)
    {
        return this._genericData.sexes.find(value => value.name === sex);
    }

    /**
     * A loaded part's record.
     * @param {string} name The part folder's `res:` path.
     * @returns {CjsCharacterPart} The catalogue's own record; not handed out.
     * @throws {Error} For a part `LoadPartData` has not loaded.
     */
    _GetLoadedPart(name)
    {
        const record = this._partData.get(name);
        if (record === undefined) throw new Error("Avatar catalogue: the part " + name + " is not loaded");
        return record;
    }

    /**
     * The `.type` an option of a part type names for a sex: the one, among every `.type` the loaded items of the part
     * type hold (each once), whose option name is the option (`_GetOptionIds`).
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {CjsAvatarType|null} The catalogue's own; not handed out.
     */
    _GetOptionType(sex, partTypeName, option)
    {
        const types = this._ListOptionTypes(sex, partTypeName), index = this._GetOptionIds(sex, partTypeName, types).indexOf(option);
        return index < 0 ? null : types[index];
    }

    /**
     * Every `.type` the loaded items of a part type hold for a sex, each once, decoded (`decodeType`), sorted by path.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarType[]} The catalogue's own; not handed out.
     */
    _ListOptionTypes(sex, partTypeName)
    {
        // An item's records hold every type below its folder, so a nested item's appear twice.
        const byPath = new Map();
        for (const name of this.ListPartNames(sex, partTypeName))
        {
            const record = this._partData.get(name);
            if (record !== undefined) for (const type of record.types) byPath.set(type._pdpID, this._typeData.get(type._pdpID));
        }
        return Array.from(byPath.keys()).sort().map(path => byPath.get(path));
    }

    /**
     * Each `.type` option's name, unique in its part type: its name (`optionName`), as the default DNA names options;
     * where more than one of the part type's `.type`s has that name (`stud02` in five piercing folders), each of them is
     * named by its path below the part type's category folder instead (`optionPath`), as the old library told
     * location options apart (`selectionId`, `CjsCharacterLibraryManager.js:725`).
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {CjsAvatarType[]} types The part type's `.type`s (`_ListOptionTypes`).
     * @returns {string[]} Each one's name, in their order.
     */
    _GetOptionIds(sex, partTypeName, types)
    {
        const folder = this._GetSex(sex).root + this._partTypeData.get(partTypeName).category + "/";
        const names = types.map(type => CjsAvatarDataMgr.optionName(type.path)), counts = new Map();
        for (const name of names) counts.set(name, counts.has(name) ? counts.get(name) + 1 : 1);
        return names.map((name, index) => counts.get(name) === 1 ? name : CjsAvatarDataMgr.optionPath(types[index].path, folder));
    }

    /**
     * The indexed models below a folder, each named by its stored `.black` (a remote listing names it `.red`,
     * `BlueResFileSystemRemote.cpp:23-36`), sorted.
     * @param {string} folder The folder's `res:` path, ending in "/".
     * @returns {string[]}
     */
    _ListModels(folder)
    {
        const models = new Set();
        for (const path of this._ListSources(folder)) if (this._sourceKinds.get(path) === CjsAvatarDataMgr.modelKind) models.add(CjsAvatarDataMgr.modelPath(path));
        return Array.from(models).sort();
    }

    /**
     * The indexed character sources directly in a folder, a model named by its stored `.black` (`_ListModels`), sorted.
     * @param {string} folder The folder's `res:` path, ending in "/".
     * @returns {string[]}
     */
    _ListDirect(folder)
    {
        const files = new Set();
        for (const path of this._ListSources(folder))
        {
            if (path.lastIndexOf("/") === folder.length - 1) files.add(CjsAvatarDataMgr.modelPath(path));
        }
        return Array.from(files).sort();
    }

    /**
     * The palette an item takes (`GetPartPaletteData`), or null.
     * @param {CjsAvatarPalette[]} palettes Its palettes.
     * @param {CjsAvatarDataPartType} partType Its part type's rules.
     * @param {string} palette The chosen palette's path, lower-case, or "".
     * @param {string} colorVariation The recipe's palette name, lower-case, or "".
     * @param {string} colorVariant The `.type`'s palette name, lower-case, or "".
     * @returns {CjsAvatarPalette|null}
     */
    _ChoosePalette(palettes, partType, palette, colorVariation, colorVariant)
    {
        const named = name => name === "" ? undefined : palettes.find(record => record.name === name);
        const provided = () => palettes.find(record => palette !== "" && record.path === palette) ?? named(colorVariation);

        // A part type with a palette order takes the first its order finds, as the old library did.
        const Order = CjsAvatarDataPartType.PaletteOrder;
        if (partType.paletteOrder.length > 0)
        {
            for (const choice of partType.paletteOrder)
            {
                const chosen = choice === Order.provided ? provided() : choice === Order.variant ? named(colorVariant) : palettes[0];
                if (chosen !== undefined) return chosen;
            }
            return null;
        }

        const found = provided() ?? named(colorVariant) ?? this._genericData.defaultPalettes.map(named).find(record => record !== undefined);
        if (found !== undefined) return found;
        const fallback = CjsAvatarDataPartType.PaletteFallback;
        if (partType.paletteFallback === fallback.first) return palettes[0] ?? null;
        if (partType.paletteFallback === fallback.firstArea1) return palettes.find(record => record.areas.length === 1 && record.areas[0] === 1) ?? null;
        return null;
    }

    /**
     * A garment's maps as roles: each map the garment names pick (`CjsCharacterTextureRoles.pickGarmentMaps`), then its
     * cut masks, its own and each dependant folder's its metadata names (utility shapes are not folders). A map's role
     * is the entry of the generic's `textureGarmentRoles` for its map whose suffix ends its name, else that map's first.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {string} partName The part folder's `res:` path.
     * @param {string[]} folders The folders searched, most specific first, each ending in "/".
     * @returns {CjsAvatarMapRole[]}
     * @throws {Error} For a folder holding two candidates for one garment name at one tier.
     */
    _GetGarmentRoles(partType, partName, folders)
    {
        const roles = this._textureRoles, root = this._GetSexRoot(partName), region = partType.regions[0].value;
        const maps = CjsCharacterTextureRoles.pickGarmentMaps(roles, folders, this._ListFiles(partName));

        // The cut masks: its own, then each dependant folder's (`CjsCharacterLibraryManager.js:341-349`).
        const masks = [ maps.cutMask ];
        const metadata = this._FirstMetadataFolder(folders);
        if (metadata !== null)
        {
            for (const path of this._GetMetadata(metadata).dependants)
            {
                const folder = root + path + "/";
                masks.push(CjsCharacterTextureRoles.pickGarmentMaps(roles, [ folder ], this._ListFiles(folder.slice(0, -1))).cutMask);
            }
        }

        const result = [];
        for (const key of Object.keys(maps))
        {
            const paths = key === "cutMask" ? Array.from(new Set(masks)) : [ maps[key] ];
            for (const path of paths)
            {
                if (path === null) continue;
                const [ stem, tier ] = CjsCharacterTextureRoles.splitTier(path);
                const entries = this._genericData.textureGarmentRoles.filter(entry => entry.name === key);
                const ending = stem.slice(stem.lastIndexOf("_") + 1);
                const suffix = (entries.find(entry => entry.value === ending) ?? entries[0]).value;
                result.push(CjsAvatarDataMgr.mapRole({ path, family: "", region, suffix, tier, ...roles.table[suffix] }));
            }
        }
        return result;
    }

    /**
     * The folders an item's maps are searched in, most specific first, each ending in "/": its variation's folder where
     * the catalogue lists one, then its part folder.
     * @param {string} partName The part folder's `res:` path.
     * @param {string} variation The variation, or "".
     * @returns {string[]}
     */
    _PartFolders(partName, variation)
    {
        const own = partName + "/" + variation;
        return variation !== "" && this._HasSources(own + "/") ? [ own + "/", partName + "/" ] : [ partName + "/" ];
    }

    /**
     * The first of folders whose loaded part record has metadata.
     * @param {string[]} folders The folders, each ending in "/".
     * @returns {string|null} Its part name (the folder without its slash), or null for none.
     */
    _FirstMetadataFolder(folders)
    {
        for (const folder of folders)
        {
            const name = folder.slice(0, -1);
            if (this._metadataData.has(name)) return name;
        }
        return null;
    }

    /**
     * A loaded part's metadata as the rules read it (`decodeMetadata`): decoded on its first read and kept.
     * @param {string} name The part's name; its record has metadata (`_FirstMetadataFolder`).
     * @returns {CjsAvatarMetadata} The catalogue's own; not handed out.
     * @throws {Error} For an entry no rule reads (`CjsAvatarRules.decodeModifiers`); it is not kept.
     */
    _GetMetadata(name)
    {
        let decoded = this._decodedMetadata.get(name);
        if (decoded === undefined)
        {
            decoded = CjsAvatarDataMgr.decodeMetadata(this._metadataData.get(name), this._partData.get(name).metadata);
            this._decodedMetadata.set(name, decoded);
        }
        return decoded;
    }

    /**
     * The projection directly in a part folder: the loaded part's `.proj` record whose file is directly in it, or null.
     * @param {string} partName The part folder's `res:` path.
     * @returns {CjsProjectedDecal|null} The catalogue's own; the caller must not change it.
     */
    _GetProjectedDecal(partName)
    {
        const record = this._partData.get(partName);
        if (record === undefined) return null;
        const found = record.projectedDecals.find(decal => decal._pdpID.lastIndexOf("/") === partName.length);
        return found === undefined ? null : found;
    }

    /**
     * A palette's record, from the loaded part whose folder is the nearest above it that the catalogue holds.
     * @param {string} path The `.color` file's `res:` path.
     * @returns {CjsCharacterColorVariation|null} The catalogue's own record; not handed out.
     */
    _GetColorVariation(path)
    {
        for (let end = path.lastIndexOf("/"); end > 0; end = path.lastIndexOf("/", end - 1))
        {
            const record = this._partData.get(path.slice(0, end));
            if (record === undefined) continue;
            const found = record.colorVariations.find(value => value._pdpID === path);
            if (found !== undefined) return found;
        }
        return null;
    }

    /**
     * The `.color` files directly in a folder, sorted.
     * @param {string} folder The folder's `res:` path, without a trailing slash.
     * @returns {string[]}
     */
    _PalettesIn(folder)
    {
        return this._ListFiles(folder).filter(path => this._sourceKinds.get(path) === CjsAvatarDataMgr.paletteKind && path.lastIndexOf("/") === folder.length);
    }

    /**
     * The palettes a `styles` item lists: its own style's palette (`_StylePalette`), then each other style's of its part
     * type for its sex, in option order (`GetOptionData`), each once. The part type's items must be loaded.
     *
     * Ours: the old `FetchPalettes` `styles` rule (`CjsCharacterLibraryManager.js:1083-1094`, derived from Graphene's
     * beards: any style may wear any style's default palette, its own first).
     * @param {string} partName The item's part folder's `res:` path.
     * @param {string} option The item folder's `res:` path.
     * @param {string} variation Its variation, or "".
     * @param {string} colorVariant Its `.type`'s colour variant, lower-case, or "".
     * @returns {string[]} The palettes' `res:` paths.
     */
    _StylePalettes(partName, option, variation, colorVariant)
    {
        const own = this._StylePalette(partName, variation, colorVariant), paths = own === null ? [] : [ own ];
        const root = this._GetSexRoot(option), sex = this._genericData.sexes.find(value => value.root === root).name, partTypeName = this.GetPartTypeName(option);
        for (const value of this.GetOptionData(sex, partTypeName))
        {
            const where = this.GetOptionFolderData(sex, partTypeName, value.name, "", "");
            const path = where === null ? null : this._StylePalette(where.base, where.variation, where.colorVariant);
            if (path !== null && !paths.includes(path)) paths.push(path);
        }
        return paths;
    }

    /**
     * One style's palette: the one named as its `.type`'s colour variant, else the generic's first default palette, in
     * its variation's folder or its part folder, the first found; null for none.
     * @param {string} partName The style's part folder's `res:` path.
     * @param {string} variation Its variation, or "".
     * @param {string} colorVariant Its `.type`'s colour variant, lower-case, or "".
     * @returns {?string}
     */
    _StylePalette(partName, variation, colorVariant)
    {
        const name = colorVariant !== "" ? colorVariant : this._genericData.defaultPalettes[0];
        for (const folder of this._PartFolders(partName, variation))
        {
            const found = this._PalettesIn(folder.slice(0, -1)).find(path => CjsAvatarDataMgr.paletteName(path) === name);
            if (found !== undefined) return found;
        }
        return null;
    }

    /**
     * The folders a `styles` item's palettes are read from: its own part folders, then each other style's
     * (`_PartFolders`), each once. The part type's items must be loaded.
     * @param {string} partName The item's part folder's `res:` path.
     * @param {string} option The item folder's `res:` path.
     * @param {string} variation Its variation, or "".
     * @returns {string[]} The folders, each ending in "/".
     */
    _StyleFolders(partName, option, variation)
    {
        const folders = this._PartFolders(partName, variation);
        const root = this._GetSexRoot(option), sex = this._genericData.sexes.find(value => value.root === root).name, partTypeName = this.GetPartTypeName(option);
        for (const value of this.GetOptionData(sex, partTypeName))
        {
            const where = this.GetOptionFolderData(sex, partTypeName, value.name, "", "");
            if (where !== null) for (const folder of this._PartFolders(where.base, where.variation)) if (!folders.includes(folder)) folders.push(folder);
        }
        return folders;
    }

    /**
     * The folders an item's palettes rule (`GetPartPaletteData`) reads, each once, among those the catalogue lists a
     * source in: `own`, the item folder; `shared` and `variant`, it and the category's shared palette folder; `styles`,
     * every style's variation folder and part folder (`_StyleFolders`); `folders`, the accessory's folders
     * (`_GetAccessoryFolders`); any other rule, none.
     * @param {string} partName The part folder's `res:` path, without a trailing slash.
     * @param {string} option The item folder's `res:` path, without a trailing slash.
     * @param {string} variation The variation, or "".
     * @returns {string[]} The folders' `res:` paths, without a trailing slash.
     */
    _GetPaletteFolders(partName, option, variation)
    {
        const partType = this._partTypeData.get(this.GetPartTypeName(option)), Palettes = CjsAvatarDataPartType.Palettes;
        let folders = [];
        switch (partType.palettes)
        {
            case Palettes.own:
                folders = [ option ];
                break;

            case Palettes.shared:
            case Palettes.variant:
                folders = [ option, this._SharedPaletteFolder(option, partType) ];
                break;

            case Palettes.styles:
                folders = this._StyleFolders(partName, option, variation).map(folder => folder.slice(0, -1));
                break;

            case Palettes.folders:
                folders = this._GetAccessoryFolders(partName, option, variation);
                break;
        }
        return Array.from(new Set(folders)).filter(folder => this._ListFiles(folder).length > 0);
    }

    /**
     * An accessory's folders, in the order its maps and palettes are searched: its variation's folder and its part
     * folder (`_PartFolders`), the folder its part folder's metadata names as its `alternativeTextureSourcePath` (below
     * the sex's root), and its item folder (the one holding its `types/`); each once, and only those the catalogue lists
     * a source in. The part folder's record must be loaded for its metadata (`LoadPartData`); unloaded, it names none.
     *
     * Ours: the old `CjsCharacterLibraryManager._AccessoryFolders` (`CjsCharacterLibraryManager.js:1813-1819`), over the
     * catalogue's folders and metadata.
     * @param {string} partName The part folder's `res:` path, without a trailing slash.
     * @param {string} option The item folder's `res:` path, without a trailing slash.
     * @param {string} variation The variation, or "".
     * @returns {string[]} The folders' `res:` paths, without a trailing slash.
     */
    _GetAccessoryFolders(partName, option, variation)
    {
        const folders = this._PartFolders(partName, variation).map(folder => folder.slice(0, -1));

        // Res paths are case-insensitive and indexed lowercase; the metadata names the folder in mixed case.
        const metadata = this._FirstMetadataFolder([ partName + "/" ]), source = metadata === null ? "" : this._partData.get(metadata).metadata.alternativeTextureSourcePath;
        if (source !== "") folders.push(this._GetSexRoot(option) + source.toLowerCase().replace(/\/$/u, ""));

        folders.push(option);
        return Array.from(new Set(folders)).filter(folder => this._ListFiles(folder).length > 0);
    }

    /**
     * Whether a palette has no pattern, from its record; one whose record is not loaded is logged and answers false.
     * @param {string} path The `.color` file's `res:` path.
     * @returns {boolean}
     */
    _IsPlainPalette(path)
    {
        const record = this._GetColorVariation(path);
        if (record === null)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the palette %s is not loaded", path);
            return false;
        }
        return record.pattern === "";
    }

    /**
     * The shared palette folder of an item's category (the generic's `sharedPaletteFolder`).
     * @param {string} option The item folder's `res:` path.
     * @param {CjsAvatarDataPartType} partType Its part type's rules.
     * @returns {string} The folder's `res:` path, without a trailing slash.
     */
    _SharedPaletteFolder(option, partType)
    {
        return this._GetSexRoot(option) + partType.category + "/" + this._genericData.sharedPaletteFolder;
    }

    /**
     * The colour areas a palette sets: those of the first of the generic's `paletteAreas` whose name ends its name.
     * @param {string} path The palette's `res:` path.
     * @returns {number[]} The areas, ascending.
     */
    _PaletteAreas(path)
    {
        const name = CjsAvatarDataMgr.paletteName(path);
        const mask = this._genericData.paletteAreas.find(entry => name.endsWith(entry.name)).value;
        const areas = [];
        for (let i = 0; i < 3; i++) if (mask[i] !== 0) areas.push(i + 1);
        return areas;
    }

    /**
     * The colour areas one zone map selects, from its texels (`readTexels`), as `CjsCharacterTexture.areasOfZone` decodes
     * them. Null, logged, for a map that cannot be read.
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string} path The zone map's `res:` path.
     * @returns {Promise<number[]|null>}
     * @throws {Error} For a zone map that selects no colour area.
     */
    static async readZoneAreas(path)
    {
        const texture = await CjsAvatarDataMgr.readTexels(path);
        return texture === null ? null : CjsCharacterTexture.areasOfZone(texture, path);
    }

    /**
     * The colour areas a colourise detail paints through its zone map, from both maps' texels (`readTexels`), as
     * `CjsCharacterTexture.usedColourAreas` decodes them. Null, logged, for a map that cannot be read.
     *
     * Ours: the old `CjsCharacterLibraryManager.FetchMaterialMaskAreas` (`CjsCharacterLibraryManager.js:2277-2285`).
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string} detailPath The detail map's `res:` path.
     * @param {string} zonePath The zone map's `res:` path.
     * @returns {Promise<number[]|null>}
     * @throws {Error} For an encoding or cutout the colourize blit does not cover.
     */
    static async readMaskAreas(detailPath, zonePath)
    {
        const [ detail, zone ] = await Promise.all([ CjsAvatarDataMgr.readTexels(detailPath), CjsAvatarDataMgr.readTexels(zonePath) ]);
        if (detail === null || zone === null) return null;
        return CjsCharacterTexture.usedColourAreas(detail, zone, CjsCharacterTexture.encodingOf(detail), CjsCharacterTexture.encodingOf(zone));
    }

    /**
     * One map as resMan's CPU image: `Tr2ImageRes`, requested on `ex` "raw" as Carbon requests a CPU pick image
     * (`BeResMan->GetResource(path, L"raw", ...)`, `Tr2Sprite2dPickingMask.cpp:29`), its texels decoded with their native
     * channels and its cutout kept (`Tr2ImageRes.cutout`). Null, logged, for a map that does not load.
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string} path The map's `res:` path.
     * @returns {Promise<Tr2ImageRes|null>} The resource, good.
     */
    static async readImage(path)
    {
        try
        {
            return await blue.resMan.FetchResource(path, { ex: CjsAvatarDataMgr.rawRoute });
        }
        catch (error)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the map %s could not be read: %s", path, error.message);
            return null;
        }
    }

    /**
     * One map's texels, as the texture `CjsCharacterTexture` reads: its CPU image's bitmap (`readImage`), its format and
     * size, and its cutout. Null, logged, for a map that does not load.
     *
     * Ours: the old `LoadTexture` (`CjsCharacterLibraryManager.js:3050-3072`), over resMan's raw image route.
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string} path The map's `res:` path.
     * @returns {Promise<{ loadedBitmap: object, format: number, width: number, height: number, cutoutX: number,
     *   cutoutY: number, cutoutWidth: number, cutoutHeight: number }|null>} Its bitmap and its cutout.
     */
    static async readTexels(path)
    {
        const image = await CjsAvatarDataMgr.readImage(path);
        if (image === null) return null;

        const bitmap = image.GetBitmap(), cutout = image.cutout;
        return {
            loadedBitmap: bitmap, format: bitmap.GetFormat(), width: bitmap.GetWidth(), height: bitmap.GetHeight(),
            cutoutX: cutout.x, cutoutY: cutout.y, cutoutWidth: cutout.width, cutoutHeight: cutout.height
        };
    }

    /**
     * The key a colourise detail and its zone map's areas are kept by.
     * @param {string} detail The detail map's `res:` path.
     * @param {string} zone The zone map's `res:` path.
     * @returns {string}
     */
    static maskAreaKey(detail, zone)
    {
        return detail + "|" + zone;
    }

    /**
     * One Granny State graph (`.gsf`) as resMan's resource: `Tr2GrannyStateRes`, requested on `ex` "raw" as
     * `Tr2GStateAnimation` requests it (`Tr2GStateAnimation.cpp:206`). Null, logged, for a graph that does not load.
     * @adapted resMan's FetchResource answers a promise in the browser, so this does too.
     * @param {string} path The graph's `res:` path.
     * @returns {Promise<Tr2GrannyStateRes|null>} The resource, good.
     */
    static async readGraph(path)
    {
        try
        {
            return await blue.resMan.FetchResource(path, { ex: CjsAvatarDataMgr.rawRoute });
        }
        catch (error)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the animation graph %s could not be read: %s", path, error.message);
            return null;
        }
    }

    /**
     * A graph's nodes by `Parent/Name` (the root's parent name is ""), each once: the graph's objects reference each
     * other both ways, so the walk keeps the objects it has seen.
     * @param {Tr2GrannyStateRes} graph The graph (`readGraph`).
     * @returns {Map<string, object[]>} Every node of each name, in walk order.
     */
    static graphNodes(graph)
    {
        const nodes = new Map(), seen = new Set(), queue = [ graph.GetStateMachine() ];
        while (queue.length > 0)
        {
            const value = queue.pop();
            if (value === null || typeof value !== "object" || seen.has(value)) continue;
            seen.add(value);

            if (value.nodeToken)
            {
                const key = CjsAvatarDataMgr.graphNodeName(value);
                if (!nodes.has(key)) nodes.set(key, []);
                nodes.get(key).push(value);
            }
            for (const child of Object.values(value)) if (child !== null && typeof child === "object") queue.push(child);
        }
        return nodes;
    }

    /**
     * A graph node's `Parent/Name`; the root's parent name is "".
     * @param {object} node The node.
     * @returns {string}
     */
    static graphNodeName(node)
    {
        const parent = node.nodeToken.ParentToken;
        return (parent ? parent.nodeToken.Name : "") + "/" + node.nodeToken.Name;
    }

    /**
     * The node and output an input edge reads. A container hands its children each of its inputs as its internal
     * output of the same index, so where the edge reads a container's internal output, this follows that container's
     * input of the same index, until an output that is not internal.
     * @param {object} edge An input edge of a node (`InputEdges`).
     * @returns {{ node: object, output: number }}
     */
    static graphSource(edge)
    {
        let node = edge.OtherNode, output = edge.OtherNodeEdge;
        while (node.nodeToken.OutputEdges[output].IsInternal)
        {
            const input = node.nodeToken.InputEdges[output];
            node = input.OtherNode;
            output = input.OtherNodeEdge;
        }
        return { node, output };
    }

    /**
     * The seconds a graph's transition from one node to another blends over (`transitionToken.Duration`), the one
     * transition among the first node's (`nodeToken.Transitions`) that ends at the second.
     * @param {object} from The node the transition leaves.
     * @param {object} to The node it ends at.
     * @param {string} graph The graph's `res:` path, for the error.
     * @returns {number}
     * @throws {Error} For no transition, or several, from the one node to the other.
     */
    static graphTransition(from, to, graph)
    {
        const found = from.nodeToken.Transitions.filter(value => value.Variant.transitionToken.EndNode === to);
        if (found.length !== 1) throw new Error("Animation graph " + graph + " has " + found.length + " transitions from " + CjsAvatarDataMgr.graphNodeName(from) + " to " + CjsAvatarDataMgr.graphNodeName(to));
        return found[0].Variant.transitionToken.Duration;
    }

    /**
     * One graph node by `Parent/Name`.
     * @param {Map<string, object[]>} nodes The graph's nodes (`graphNodes`).
     * @param {string} name The node's `Parent/Name`.
     * @param {string} graph The graph's `res:` path, for the error.
     * @returns {object}
     * @throws {Error} For a name no node or several nodes have.
     */
    static graphNode(nodes, name, graph)
    {
        const found = nodes.get(name);
        if (found === undefined) throw new Error("Animation graph " + graph + " has no node " + name);
        if (found.length > 1) throw new Error("Animation graph " + graph + " has " + found.length + " nodes " + name);
        return found[0];
    }

    /**
     * A graph's root-level parameters nodes, as values: each child of the root state machine that has a parameters
     * token, in child order, with each output's edge name and its parameter's `DefaultValue`, `MinValue`, `MaxValue`,
     * `MaxSpeed`, `Accel` and `Type`, in output order. These are the nodes and outputs Carbon makes its parameter
     * objects from (`GetTopLevelParameterNodeNames`, `GetParameters`, `GetParameterRange`,
     * `Tr2GStateAnimation.cpp:151-193, 482-561`), in the shape `Tr2GStateAnimation.InstantiateCharacter` takes.
     * @param {Tr2GrannyStateRes} graph The graph (`readGraph`).
     * @returns {import("../../trinity/trinityCore/Tr2GStateAnimation.js").CjsGStateParameterNodeData[]}
     */
    static decodeParameterNodes(graph)
    {
        const parameterNodes = [];
        for (const child of graph.GetStateMachine().containerToken.ChildTokens)
        {
            const node = child.Variant;
            if (!node.parametersToken) continue;

            const edges = node.nodeToken.OutputEdges, parameters = [];
            for (let i = 0; i < node.parametersToken.Parameters.length; i++)
            {
                const parameter = node.parametersToken.Parameters[i];
                parameters.push({
                    name: edges[i].EdgeName,
                    value: parameter.DefaultValue, min: parameter.MinValue, max: parameter.MaxValue,
                    maxSpeed: parameter.MaxSpeed, accel: parameter.Accel, type: parameter.Type
                });
            }
            parameterNodes.push({ name: node.nodeToken.Name, parameters });
        }
        return parameterNodes;
    }

    /**
     * An animation source's clip: its clip file, from the spec of its slot in the graph's one animation set, resolved
     * against the graph's folder as Carbon resolves a res path (`normalizeResPath`); the spec's animation index; the
     * source's speed.
     * @param {Tr2GrannyStateRes} graph The graph.
     * @param {string} path The graph's `res:` path.
     * @param {object} source The animation source node.
     * @returns {CjsAvatarAnimationClip}
     * @throws {Error} For a graph with other than one animation set.
     */
    static graphClip(graph, path, source)
    {
        const sets = graph.GetAnimationSets();
        if (sets.length !== 1) throw new Error("Animation graph " + path + " has " + sets.length + " animation sets, not one");
        const spec = sets[0].raw.AnimationSpecs[source.anim_sourceToken.AnimationSlot.SlotIndex];
        return {
            name: source.nodeToken.Name,
            path: normalizeResPath(path.slice(0, path.lastIndexOf("/") + 1) + spec.SourceReference.SourceFilename),
            index: spec.AnimationIndex,
            speed: source.anim_sourceToken.Speed
        };
    }

    /**
     * Where a clip's root motion starts: where one bone stands on the ground plane in the clip's model space at the
     * first key of its animation (its `index` in the file, the one its play action plays). The bone's model transform
     * is its chain of local transforms from the root of the file's first model's skeleton, each its track's value at
     * time 0 in that model's track group, or its rest transform where the group has no track for it, built from
     * rotation and translation only: these skeletons' scale/shear is identity, and Granny composes it first (skill
     * gotcha 8), so it moves no bone's place.
     *
     * The clip is resMan's resource on the route the updater plays it from (`rawRoute`, the factory's
     * `animationRoute`), so the factory's load (`CjsAvatarFactory.LoadAnimation`) finds it good and the file is read
     * and decoded once. Its tracks are sampled with the Granny curve sampler the updater samples them with
     * (`CjsGrannyCurves`, `Tr2GrannyAnimation._sampleAtLocalTime`). Async, as resMan's `FetchResource` is in the
     * browser. Null, logged, for a clip that does not load.
     *
     * Ours (extensions register: the root-motion carry): Carbon reads no root motion (`Tr2GrannyAnimationLayer`
     * samples every track as authored).
     * @param {string} path The clip's `res:` path.
     * @param {number} index The clip's animation in the file (`CjsAvatarAnimationClip.index`).
     * @param {string} bone The bone's name.
     * @returns {Promise<{ x: number, z: number }|null>}
     * @throws {Error} For a clip whose skeleton lacks the bone, whose animation has no track group for its model, or
     *   whose curve cannot be decoded.
     */
    static async readClipMotion(path, index, bone)
    {
        let file;
        try
        {
            file = (await blue.resMan.FetchResource(path, { ex: CjsAvatarDataMgr.rawRoute })).GetGrannyFile();
        }
        catch (error)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the movement clip %s could not be read: %s", path, error.message);
            return null;
        }
        const model = file.models[0], bones = model.skeleton.bones, animation = file.animations[index];
        const boneIndex = bones.findIndex(value => value.name === bone);
        if (boneIndex < 0) throw new Error("Avatar catalogue: the movement clip " + path + " has no bone " + bone);
        const group = animation.trackGroups.find(value => value.name === model.name);
        if (group === undefined) throw new Error("Avatar catalogue: the movement clip " + path + " has no track group for its model " + model.name);

        const duration = CjsGrannyCurves.getAnimationDuration(animation);
        const sample = (out, curve, dimension) =>
        {
            const decoded = CjsGrannyCurves.decodeGrannyCurve(curve, dimension);
            if (decoded === null) throw new Error("Avatar catalogue: the movement clip " + path + " has a curve that cannot be decoded");
            return CjsGrannyCurves.sampleGrannyCurve(out, decoded, 0, false, duration);
        };

        const world = mat4.create(), local = mat4.create(), position = vec3.create(), rotation = quat.create(), chain = []; // alloc: once per clip, at load
        // A root bone's parent is -1.
        for (let i = boneIndex; i >= 0; i = bones[i].parentIndex) chain.unshift(i);
        for (const i of chain)
        {
            const rest = bones[i], track = CjsGrannyCurves.findTransformTrack(group, rest.name);
            if (track === null)
            {
                // The projection leaves out a rest member its flags do not set, which is Granny's identity.
                vec3.copy(position, rest.position ?? vec3.create()); // alloc: once per clip bone with no rest position, at load
                quat.copy(rotation, rest.orientation ?? quat.create()); // alloc: once per clip bone with no rest orientation, at load
            }
            else
            {
                sample(position, track.position, 3);
                sample(rotation, track.orientation, 4);
            }
            mat4.fromRotationTranslation(local, quat.normalize(rotation, rotation), position);
            // Carbon (row-vector): local * parentWorld, the local applied first.
            mat4.multiply(world, world, local);
        }
        return { x: world[12], z: world[14] };
    }

    /**
     * A clip choice that is a clip file of its own (a row's `files`), not a graph's source: Carbon's secondary resource
     * by path and animation index (`Tr2GrannyAnimation::GetSecondaryAnimationName`, `Tr2GrannyAnimation.cpp:362-370`),
     * its first animation, at speed 1, named by the file's name less its extension.
     * @param {string} path The clip file's `res:` path.
     * @returns {CjsAvatarAnimationClip}
     */
    static fileClip(path)
    {
        return { name: path.slice(path.lastIndexOf("/") + 1, path.lastIndexOf(".")), path, index: 0, speed: 1 };
    }

    /**
     * One animation layer row decoded from its graph: the animation sources of its `clips` containers, less its
     * `exclude`, then its `files` (`fileClip`), as clips; its `clip`, or the first container's `StartState`; the bones its `mask` weighs 1; the
     * `DefaultValue`, `MinValue` and `MaxValue` of its `parameters` node's `amount` output; its `base` as a clip; and
     * its `graph`, its `parameters` node's own name ("" for none) and its `amount`, which name the parameter object.
     * Masks are 0 or 1: Carbon's layer takes a bone at weight 1 (`AddAnimationLayerBone`,
     * `Tr2GrannyAnimationLayer.cpp:929-950`) and has no door for another weight.
     *
     * Ours: Graphene's graph walk (`authoredAnimation.js:11-58, 150-191`), its node names now the row's.
     * @param {CjsAvatarDataAnimationLayer} row The row.
     * @param {Tr2GrannyStateRes} graph Its graph.
     * @param {Map<string, object[]>} nodes The graph's nodes (`graphNodes`).
     * @returns {CjsAvatarAnimationLayer}
     * @throws {Error} For a node the graph lacks, a default clip that is not a choice, a parameters node that is not a
     *   child of the graph's root state machine, or a mask weight other than 0 or 1.
     */
    static decodeAnimationLayer(row, graph, nodes)
    {
        const node = name => CjsAvatarDataMgr.graphNode(nodes, name, row.graph);

        // The choices: each container's animation sources, less the excluded.
        const excluded = new Set(row.exclude.map(node)), clips = [];
        for (const name of row.clips)
        {
            for (const child of node(name).containerToken.ChildTokens)
            {
                if (child.Variant.anim_sourceToken && !excluded.has(child.Variant)) clips.push(CjsAvatarDataMgr.graphClip(graph, row.graph, child.Variant));
            }
        }
        for (const path of row.files) clips.push(CjsAvatarDataMgr.fileClip(path));

        let clip = row.clip;
        if (clip === "")
        {
            const machine = node(row.clips[0]);
            clip = machine.containerToken.ChildTokens[machine.state_machineToken.StartState].Variant.nodeToken.Name;
        }
        if (!clips.some(value => value.name === clip)) throw new Error("Animation layer " + row.sex + " '" + row.layer + "': " + clip + " is not one of its clips");

        const bones = row.mask === "" ? [] : CjsAvatarDataMgr.maskBones(node(row.mask));

        // The weight: the parameter's default, and its range; the parameter object's node name, a root-level node's.
        let parameter = { DefaultValue: 1, MinValue: 1, MaxValue: 1 }, parametersName = "";
        if (row.parameters !== "")
        {
            const parameters = node(row.parameters), output = parameters.nodeToken.OutputEdges.findIndex(edge => edge.EdgeName === row.amount);
            if (output < 0) throw new Error("Animation graph " + row.graph + ": " + row.parameters + " has no output " + row.amount);
            parameter = CjsAvatarDataMgr.rootParameter(graph, row.graph, parameters, output);
            parametersName = parameters.nodeToken.Name;
        }

        return {
            layer: row.layer, title: row.title, layerClass: row.layerClass, group: "", clips, clip, bones,
            weight: parameter.DefaultValue, weightMin: parameter.MinValue, weightMax: parameter.MaxValue,
            controlParamEnabled: row.controlParamEnabled, controlParam: row.controlParam, loopCount: row.loopCount,
            clearWhenDone: row.clearWhenDone,
            base: row.base === "" ? null : CjsAvatarDataMgr.graphClip(graph, row.graph, node(row.base)), baseControlParam: row.baseControlParam,
            graph: row.graph, parameters: parametersName, amount: row.amount
        };
    }

    /**
     * A row that names a container of additive blends (`blends`), decoded as one layer per blend, in the order the
     * blends chain through their `Into` input from the container's input to its output. Each blend's inputs are
     * followed through containers to what they read (`graphSource`): its `Delta` clip is the layer's one clip choice,
     * its `Mask`'s weight-1 bones its bones, its `Base` clip its authored additive base, and the root-level parameter
     * its `Amount` reads gives its weight, named by that parameters node's own name and the output's name. The layer's
     * name is the row's `layer` formatted with the blend's index in that order (`CcpLog.formatMessage`); its play
     * values are the row's. A blend whose `Delta` or `Base` is not an animation source has no layer form: it is left
     * out and logged.
     *
     * Ours (extensions register: animation layer rows); Carbon plays the blends in its closed gstate runtime.
     * @param {CjsAvatarDataAnimationLayer} row The row.
     * @param {Tr2GrannyStateRes} graph Its graph.
     * @param {Map<string, object[]>} nodes The graph's nodes (`graphNodes`).
     * @returns {CjsAvatarAnimationLayer[]}
     * @throws {Error} For a container the graph lacks, blends that do not chain from the container's input, an
     *   `Amount` that does not read a root-level parameters node, or a mask weight other than 0 or 1.
     */
    static decodeBlendLayers(row, graph, nodes)
    {
        const container = CjsAvatarDataMgr.graphNode(nodes, row.blends, row.graph);
        const input = (blend, name) => blend.nodeToken.InputEdges.find(edge => edge.EdgeName === name);

        // From the node the container's output reads, back along each blend's `Into`, to the container's input.
        const blends = [];
        let node = container.nodeToken.InputEdges.find(edge => edge.IsInternal).OtherNode;
        while (node.additive_blendToken)
        {
            blends.push(node);
            node = input(node, "Into").OtherNode;
        }
        if (node !== container) throw new Error("Animation graph " + row.graph + ": the blends of " + row.blends + " do not chain from its input");
        blends.reverse();

        const layers = [];
        for (let i = 0; i < blends.length; i++)
        {
            const blend = blends[i];
            const delta = CjsAvatarDataMgr.graphSource(input(blend, "Delta")).node, base = CjsAvatarDataMgr.graphSource(input(blend, "Base")).node;
            if (!delta.anim_sourceToken || !base.anim_sourceToken)
            {
                CcpLog.CCP_LOGWARN("Avatar catalogue: animation layer %s '%s' leaves out %s: its Delta or Base is not an animation source",
                    row.sex, row.layer, CjsAvatarDataMgr.graphNodeName(blend));
                continue;
            }

            const amount = CjsAvatarDataMgr.graphSource(input(blend, "Amount")), clip = CjsAvatarDataMgr.graphClip(graph, row.graph, delta);
            const parameter = CjsAvatarDataMgr.rootParameter(graph, row.graph, amount.node, amount.output);
            layers.push({
                layer: CcpLog.formatMessage(row.layer, [ i ]), title: row.title, layerClass: row.layerClass, group: row.layer, clips: [ clip ], clip: clip.name,
                bones: CjsAvatarDataMgr.maskBones(CjsAvatarDataMgr.graphSource(input(blend, "Mask")).node),
                weight: parameter.DefaultValue, weightMin: parameter.MinValue, weightMax: parameter.MaxValue,
                controlParamEnabled: row.controlParamEnabled, controlParam: row.controlParam, loopCount: row.loopCount,
                clearWhenDone: row.clearWhenDone,
                base: CjsAvatarDataMgr.graphClip(graph, row.graph, base), baseControlParam: row.baseControlParam,
                graph: row.graph, parameters: amount.node.nodeToken.Name, amount: amount.node.nodeToken.OutputEdges[amount.output].EdgeName
            });
        }
        return layers;
    }

    /**
     * A mask source's weight-1 bones, in its order; its default weighs every bone it does not list. Masks are 0 or 1:
     * Carbon's layer takes a bone at weight 1 (`AddAnimationLayerBone`, `Tr2GrannyAnimationLayer.cpp:929-950`) and
     * has no door for another weight.
     * @param {object} source The mask source node.
     * @returns {string[]}
     * @throws {Error} For a default weight other than 0, or a bone weight other than 0 or 1.
     */
    static maskBones(source)
    {
        const mask = source.mask_sourceToken.Mask, name = CjsAvatarDataMgr.graphNodeName(source), bones = [];
        if (mask.DefaultWeight !== 0) throw new Error("Animation mask " + name + " weighs its unlisted bones " + mask.DefaultWeight + ", not 0");
        for (const weight of mask.Weights)
        {
            if (weight.Weight !== 0 && weight.Weight !== 1) throw new Error("Animation mask " + name + " weighs " + weight.Name + " " + weight.Weight + ", not 0 or 1");
            if (weight.Weight === 1) bones.push(weight.Name);
        }
        return bones;
    }

    /**
     * The graph's parameter at one output of a parameters node that is a child of its root state machine, the nodes
     * Carbon makes its parameter objects from (`decodeParameterNodes`).
     * @param {Tr2GrannyStateRes} graph The graph.
     * @param {string} path The graph's `res:` path, for the error.
     * @param {object} parameters The parameters node.
     * @param {number} output The output's index.
     * @returns {{ DefaultValue: number, MinValue: number, MaxValue: number }}
     * @throws {Error} For a node that is not a child of the root state machine.
     */
    static rootParameter(graph, path, parameters, output)
    {
        if (!graph.GetStateMachine().containerToken.ChildTokens.some(child => child.Variant === parameters))
        {
            throw new Error("Animation graph " + path + ": " + CjsAvatarDataMgr.graphNodeName(parameters) + " is not a child of its root state machine");
        }
        return parameters.parametersToken.Parameters[output];
    }

    /**
     * The paper doll root of the sex whose content holds a path.
     * @param {string} path A `res:` path below a sex's root.
     * @returns {string}
     */
    _GetSexRoot(path)
    {
        return this._genericData.sexes.find(sex => path.startsWith(sex.root)).root;
    }

    /**
     * The indexed character sources below a folder.
     * @param {string} folder The folder's `res:` path, without a trailing slash.
     * @returns {string[]}
     */
    _ListFiles(folder)
    {
        return this._ListSources(folder + "/");
    }

    /**
     * The indexed character sources whose paths start with a prefix, sorted: one range of the sorted index, found by a
     * binary search, in place of a directory walk per call (`BluePaths.Filter` walks from its root).
     * @param {string} prefix A folder's `res:` path, ending in "/".
     * @returns {string[]}
     */
    _ListSources(prefix)
    {
        this._IndexSources();
        const paths = this._sourcePaths, found = [];
        for (let i = CjsAvatarDataMgr.lowerBound(paths, prefix); i < paths.length && paths[i].startsWith(prefix); i++) found.push(paths[i]);
        return found;
    }

    /**
     * Whether an indexed character source's path starts with a prefix (`_ListSources`).
     * @param {string} prefix A folder's `res:` path, ending in "/".
     * @returns {boolean}
     */
    _HasSources(prefix)
    {
        this._IndexSources();
        const paths = this._sourcePaths, index = CjsAvatarDataMgr.lowerBound(paths, prefix);
        return index < paths.length && paths[index].startsWith(prefix);
    }

    /**
     * Joins one part folder's records. Null, logged, for a folder with no indexed file or a record that does not load.
     * @param {string} name The part folder's `res:` path.
     * @returns {Promise<CjsCharacterPart|null>}
     */
    async _LoadPart(name)
    {
        const files = this._ListSources(name + "/");
        if (files.length === 0)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: no part data for %s", name);
            return null;
        }

        const part = new CjsCharacterPart();
        part.name = name;
        part._pdpID = name;
        part._pdpType = CjsCharacterPdpType.PART;
        part.partType = this.GetPartTypeName(name);

        // The folder's own metadata, then every type, colour variation and projection below it, in path order.
        const metadataPath = name + "/metadata.yaml";
        const listed = files.filter(path => path === metadataPath || CjsAvatarDataMgr.partListKinds.includes(this._sourceKinds.get(path)));
        const records = await Promise.all(listed.map(path => CjsAvatarDataMgr.loadRecord(path)));

        for (let i = 0; i < listed.length; i++)
        {
            const record = records[i];
            if (record === null)
            {
                CcpLog.CCP_LOGERR("Avatar catalogue: part %s left out: %s did not load", name, listed[i]);
                return null;
            }

            if (listed[i] === metadataPath)
            {
                part.metadata = record;
                part.dependantModifiers = record.dependantModifiers.map(modifier => blue.classes.CloneTo(modifier, null));
                part.occludesModifiers = record.occludesModifiers.map(modifier => blue.classes.CloneTo(modifier, null));
            }
            else part[this._sourceKinds.get(listed[i])].push(record);
        }
        return part;
    }

    /**
     * The part type whose category folder holds a part, under either sex's paper doll root, the deepest such folder where
     * categories nest; "" when none does. The avatar factory asks it of a recipe entry's folder, which need not exist
     * (`feet/feet_nude`).
     * @param {string} name The part folder's `res:` path.
     * @returns {string}
     */
    GetPartTypeName(name)
    {
        let found = "", depth = -1;
        for (const sex of this._genericData.sexes)
        {
            for (const partType of this._partTypeData.values())
            {
                const folder = sex.root + partType.category;
                if ((name === folder || name.startsWith(folder + "/")) && folder.length > depth)
                {
                    found = partType.name;
                    depth = folder.length;
                }
            }
        }
        return found;
    }

    /**
     * Indexes every configured character source's kind through `blue.paths`, once per `SetData`, sorts the paths for the
     * listing doors (`_ListSources`), and registers the character object builders on Blue's resMan with this index
     * answering each path's kind (`_RegisterBuilders`).
     *
     * Ours: the old `CjsCharacterLibraryBuilder.Index` and the registration in `CjsCharacterLibraryManager.Initialize`,
     * moved here.
     * @returns {void}
     */
    _IndexSources()
    {
        if (this._sourceKinds !== null) return;
        const configuration = CjsCharacterLibraryConfiguration.shipped();

        const excluded = new Set();
        for (const root of configuration.roots)
        {
            for (const pattern of configuration.excludes)
            {
                for (const path of blue.paths.Filter(root, pattern)) excluded.add(path);
            }
        }

        const sourceKinds = new Map();
        for (const row of configuration.getRows())
        {
            for (const path of blue.paths.Filter(row.match))
            {
                if (!excluded.has(path)) sourceKinds.set(path, row.kind);
            }
        }
        this._sourceKinds = sourceKinds;
        this._sourcePaths = Array.from(sourceKinds.keys()).sort();
        this._RegisterBuilders(configuration);
    }

    /**
     * Registers the character object builders on Blue's resMan, the index answering each path's kind, and keeps what
     * they displaced, so `_UnregisterBuilders` can put it back.
     * @param {CjsCharacterLibraryConfiguration} configuration The source configuration.
     * @returns {void}
     */
    _RegisterBuilders(configuration)
    {
        const resMan = blue.resMan, sourceKinds = this._sourceKinds, extensions = CjsCharacterObjectBuilder.getExtensions(configuration);
        const displaced = new Map(extensions.map(extension => [ extension, resMan.GetObjectLoader(extension) ]));

        CjsCharacterObjectBuilder.registerObjectBuilders(resMan, path =>
        {
            const kind = sourceKinds.get(path);
            return kind === undefined || configuration.kinds[kind].pathOnly ? null : kind;
        }, configuration);
        this._builders = { resMan, displaced, registered: new Map(extensions.map(extension => [ extension, resMan.GetObjectLoader(extension) ])) };
    }

    /**
     * Takes out the object builders `_RegisterBuilders` registered, when the catalogue's data is replaced (`SetData`):
     * each extension still answered by this catalogue's builder gets back the loader it displaced, or none. One a later
     * registration replaced is left as it is.
     * @adapted resMan has no door that removes an object loader (it unregisters resource constructors only,
     *   `UnregisterResourceConstructor`), so one with no loader before is deleted from its public `objectLoaders` map.
     * @returns {void}
     */
    _UnregisterBuilders()
    {
        if (this._builders === null) return;
        const { resMan, displaced, registered } = this._builders;
        for (const [ extension, loader ] of registered)
        {
            if (resMan.GetObjectLoader(extension) !== loader) continue;
            const before = displaced.get(extension);
            if (before === null) resMan.objectLoaders.delete(extension);
            else resMan.RegisterObjectLoader(extension, before);
        }
        this._builders = null;
    }

    /** The resMan route a CPU image and a Granny State graph are requested on (`Tr2ImageRes_Blue.cpp:15-18`, `Tr2GrannyStateRes_Blue.cpp:18`). */
    static rawRoute = "raw";

    /** The source kinds a part joins below its folder; each is also the part record's list of that name. */
    static partListKinds = [ "types", "colorVariations", "projectedDecals" ];

    /** The source kind of a `.type`, whose folder's parent is the item that offers it (`ListPartNames`). */
    static typeKind = "types";

    /** The source kind of a model (`.black`, listed as `.red`), as the shipped configuration names it (`getRows`). */
    static modelKind = "blackResources";

    /** A lower LOD's model file name, which is not a folder's model (`CjsCharacterLibraryManager.js:405`). */
    static lowerLodModel = /_lod\d+\.(black|red)$/u;

    /** The source kind of a light rig, as the shipped configuration names it (`ListLightNames`). */
    static lightKind = "lights";

    /** The source kind of a palette (`.color`), as the shipped configuration names it. */
    static paletteKind = "colorVariations";

    /** The extension of a composed map, as `CjsCharacterTextureRoles.splitTier` reads it. */
    static mapExtension = ".png";

    /** The extension of a stored model. */
    static modelExtension = ".black";

    /** The extension a remote listing names a stored model by (`BlueResFileSystemRemote.cpp:23-36`). */
    static listedModelExtension = ".red";

    /** The region `CjsCharacterTextureRoles.placeInRegion` names an area covering the whole image by. */
    static identityRegion = "identity";

    /** Each `TriBatchType` value's name, by which area shader rules name batches. */
    static batchNames = Object.fromEntries(Object.entries(TriBatchType).map(([ name, value ]) => [ value, name ]));

    /**
     * A listed model's path by its stored `.black`.
     * @param {string} path A listed `res:` path.
     * @returns {string}
     */
    static modelPath(path)
    {
        return path.endsWith(CjsAvatarDataMgr.listedModelExtension) ? path.slice(0, -CjsAvatarDataMgr.listedModelExtension.length) + CjsAvatarDataMgr.modelExtension : path;
    }

    /**
     * An effect's shader file name, lowercase, by which its area shader data is found.
     * @param {string} effectFilePath The effect's shader path.
     * @returns {string}
     */
    static shaderName(effectFilePath)
    {
        return effectFilePath.slice(effectFilePath.lastIndexOf("/") + 1).toLowerCase();
    }

    /**
     * The category a part folder sits in, the area shader rules picking by it: the folder its own folder sits in
     * (`dependants/drape` for `dependants/drape/standard`, `accessories/browbase` for a brow carrier). The old
     * `CjsCharacterLibraryManager.partPathCategory` (`CjsCharacterLibraryManager.js:616-621`), moved.
     * @param {string} partPath The part's folder below the sex's root.
     * @returns {string}
     * @throws {Error} For a part path with no folder above its own.
     */
    static partPathCategory(partPath)
    {
        const parent = partPath.lastIndexOf("/");
        if (parent <= 0) throw new Error("A part's path names no category: " + partPath);
        return partPath.slice(0, parent);
    }

    /**
     * The area shaders' generic data compiled for lookup, by shader file name, as the old library compiled it
     * (`CjsCharacterLibraryManager._AreaShaders`, `:1829-1858`). A rule's batch and region
     * names must be ones areas carry (a `TriBatchType` name; an atlas region or `identityRegion`), or it would pick nothing
     * without saying so.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @param {CjsCharacterTextureRoleSet} roles The texture tables built from it.
     * @returns {Map<string, CjsAvatarAreaShaderData>}
     * @throws {Error} For a rule naming a batch or region areas do not carry.
     */
    static areaShaderData(generic, roles)
    {
        const parameters = list => Object.fromEntries(list.map(parameter => [ parameter.name, Array.from(parameter.value) ]));
        const regions = [ CjsAvatarDataMgr.identityRegion, ...Object.keys(roles.atlas) ], batches = Object.keys(TriBatchType);
        const known = (shader, kind, names, valid) =>
        {
            for (const name of names) if (!valid.includes(name)) throw new Error("Area shader " + shader + " has a rule with an unknown " + kind + " " + name);
            return names;
        };

        const data = new Map();
        for (const shader of generic.areaShaders)
        {
            data.set(shader.shader, {
                defaultTextures: Object.fromEntries(shader.defaultTextures.map(texture => [ texture.name, texture.resFilePath ])),
                defaultParameters: parameters(shader.defaultParameters),
                rules: shader.rules.map(rule => ({
                    categories: rule.categories.map(entry => entry.str),
                    batches: known(shader.shader, "batch", rule.batches.map(entry => entry.str), batches),
                    regions: known(shader.shader, "region", rule.regions.map(entry => entry.str), regions),
                    parameters: parameters(rule.parameters)
                }))
            });
        }
        return data;
    }

    /**
     * Each part type's `areaBatches` rows compiled for matching (`GetAreaBatchData`), by part type name: the effect
     * pattern (`areaBatchPattern`) and the batch type names as `TriBatchType` values. A part type with no rows is left
     * out. The names are checked first (`checkVocabulary`).
     * @param {CjsAvatarDataPartType[]} partTypes The part types.
     * @returns {Map<string, CjsAvatarAreaBatchRow[]>}
     */
    static areaBatchData(partTypes)
    {
        const data = new Map();
        for (const partType of partTypes)
        {
            if (partType.areaBatches.length === 0) continue;
            data.set(partType.name, partType.areaBatches.map(row => ({
                effect: CjsAvatarDataMgr.areaBatchPattern("Part type " + partType.name, row.effect),
                batchType: row.batchType === "" ? null : TriBatchType[row.batchType],
                drawBatchType: TriBatchType[row.drawBatchType]
            })));
        }
        return data;
    }

    /**
     * An `areaBatches` row's effect pattern, compiled with the `u` flag as the generic's other patterns are; null for "",
     * which matches any effect.
     * @param {string} owner The part type the row belongs to, which an error names.
     * @param {string} pattern The pattern.
     * @returns {?RegExp}
     * @throws {Error} For a pattern that does not compile.
     */
    static areaBatchPattern(owner, pattern)
    {
        if (pattern === "") return null;
        try { return new RegExp(pattern, "u"); }
        catch (error) { throw new Error(owner + " has an area batch effect pattern that does not compile: " + JSON.stringify(pattern) + " (" + error.message + ")"); }
    }

    /**
     * A part folder's metadata decoded for the rules, as the old library gave it (`CjsCharacterLibraryManager.FetchPartMetadata`,
     * `CjsCharacterLibraryManager.js:910-924`): its occludes, dependants and utility shapes (`CjsAvatarRules.decodeModifiers`),
     * its dependants outside the utility shapes with their weights (`CjsAvatarRules.dependantWeight`), and the record's two
     * scalar fields. A new object.
     * @param {CjsAvatarPartMetadata} metadata The metadata, its entries decoded (`decodePartMetadata`).
     * @param {object} record The metadata record it was decoded from.
     * @returns {CjsAvatarMetadata}
     * @throws {Error} For an entry no rule reads (`decodeModifiers`).
     */
    static decodeMetadata(metadata, record)
    {
        const decoded = CjsAvatarRules.decodeModifiers(metadata), named = new Set(decoded.dependants);
        return {
            metadataPath: metadata.metadataPath, ...decoded,
            dependantParts: metadata.dependantModifiers.filter(entry => named.has(entry.path)).map(entry => ({ path: entry.path, weight: CjsAvatarRules.dependantWeight(entry) })),
            numColorAreas: record.numColorAreas, alternativeTextureSourcePath: record.alternativeTextureSourcePath
        };
    }

    /**
     * A part folder's metadata record with each modifier entry decoded (`decodeModifier`). A new object.
     * @param {object} metadata The metadata record, identified by its path (`_pdpID`).
     * @param {string} utilityShapeFolder The generic's `utilityShapeFolder`.
     * @returns {CjsAvatarPartMetadata}
     */
    static decodePartMetadata(metadata, utilityShapeFolder)
    {
        return {
            metadataPath: metadata._pdpID,
            dependantModifiers: metadata.dependantModifiers.map(modifier => CjsAvatarDataMgr.decodeModifier(modifier, utilityShapeFolder)),
            occludesModifiers: metadata.occludesModifiers.map(modifier => CjsAvatarDataMgr.decodeModifier(modifier, utilityShapeFolder))
        };
    }

    /**
     * One metadata modifier entry, decoded once: its path in lower case, as res paths are indexed (content names parts in
     * mixed case: `accessories/masks/mask_big_F`); whether it lies below the utility-shape folder; and for a utility shape
     * its morph's path (`normalizeUtilityPath`) and its morph target's name, the path's last segment in lower case, the
     * spelling the morph bake keys by (`CjsAvatarBuildMorph.namedWeights`). Moved from `CjsAvatarRules.decodeModifiers`, `decodeUtilityShape` and `decodeUtilityOcclusion`
     * (`CjsCharacterAppearanceResolver.js:80-113`), which read the path where they used it.
     * @param {{ path: string, weight: ?number }} modifier The entry, as the character format reads it.
     * @param {string} utilityShapeFolder The generic's `utilityShapeFolder`.
     * @returns {CjsAvatarModifier} A new object.
     */
    static decodeModifier(modifier, utilityShapeFolder)
    {
        const authored = modifier.path, path = authored.toLowerCase(), folder = utilityShapeFolder + "/";
        const modifierPath = CjsAvatarDataMgr.normalizeUtilityPath(authored, folder);
        return {
            path, weight: modifier.weight,
            utility: path.startsWith(folder),
            modifierPath,
            targetName: modifierPath === null ? "" : path.slice(path.lastIndexOf("/") + 1)
        };
    }

    /**
     * One `.type` decoded once, when its part loads: its path, and the part folder, variation and colour variant it names,
     * each lower-case as res paths are indexed (seven tattoo types name their part in mixed case).
     * @param {CjsCharacterType} type The `.type` record, identified by its path (`_pdpID`).
     * @returns {CjsAvatarType} A new object.
     */
    static decodeType(type)
    {
        return { path: type._pdpID, part: type.partPath.toLowerCase(), variation: type.variation.toLowerCase(), colorVariant: type.colorVariant.toLowerCase(), record: type };
    }

    /**
     * Checks the rule vocabulary of catalogue data against the values each row class lists: each part type's `options`,
     * `maps`, `palettes`, `areas`, `paletteFallback`, `optionPalette`, `secondaryPaletteFallback`, `paletteMenu` and
     * `paletteLabel` and `blend` (`CjsAvatarDataPartType`; empty is no rule), each target output's `baseType`
     * (`CjsAvatarDataOutput.BaseType`) and each operation texture's `valueType`
     * (`CjsAvatarDataOperationTexture.ValueType`) and, for a role binding, its role (`Role`). The doors switch on these, so a misspelt one would read as no rule.
     * Each part type's `areaBatches` row names `TriBatchType` names (its `batchType` "" for any) and an effect pattern
     * that compiles (`areaBatchPattern`), or it would pick or move nothing without saying so.
     * It also refuses `neutral` on an output another output names as its base (`BaseType.output`): such an output is
     * composed for the output over it, and `CjsAvatarSources.getNeutralLayers` gives a neutral layer only to an output an
     * area samples; and a section map (`CjsAvatarDataGeneric.sectionMap`) that places a section other than once, or a
     * row whose part type has no section.
     * @param {CjsAvatarDataPartType[]} partTypes The part types.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {void}
     * @throws {Error} For a value its class does not list, for an effect pattern that does not compile, for a `neutral`
     *   output another output names as its base, and for a section the section map does not place exactly once.
     */
    static checkVocabulary(partTypes, generic)
    {
        const known = (owner, field, value, values, empty) =>
        {
            if ((empty && value === "") || Object.values(values).includes(value)) return;
            throw new Error(owner + " has an unknown " + field + " " + JSON.stringify(value));
        };

        // The section fields: each row names a part's or the definition's member and knows its choices; each part
        // type's and the default list name a row.
        const fields = generic.sectionFields.map(row => row.name), part = new CjsAvatarPart(), definition = new CjsAvatarDefinition();

        // Every operation a part type or the generic names is one the generic holds: the compositor draws with them.
        const operations = generic.operations.map(row => row.name);
        for (const partType of partTypes)
        {
            for (const entry of partType.channelOperations) known("Part type " + partType.name, "channel operation", entry.value, operations, false);
        }
        for (const name of [ "coverageClearOperation", "colorizedOperation", "colorizedPlainOperation", "patternOperation", "neutralOperation", "materialOperation" ])
            known("The generic", name, generic[name], operations, true);
        for (const role of generic.textureRoles) known("Texture role " + role.name, "operation", role.operation, operations, true);
        for (const target of generic.targetOrder)
        {
            for (const output of target.outputs) known("Output " + output.name, "baseOperation", output.baseOperation, operations, true);
        }
        for (const row of generic.sectionFields)
        {
            if (!Object.hasOwn(part, row.name) && !Object.hasOwn(definition, row.name)) throw new Error("Section field " + row.name + " is no part or definition member");
            known("Section field " + row.name, "choices", row.choices, CjsAvatarDataSectionField.Choices, true);
        }
        for (const field of generic.defaultSectionFields) known("The generic", "default section field", field, fields, false);

        // The section map places every section exactly once, and a row only a section the generic holds.
        const sections = generic.sections.map(row => row.name), placed = [];
        const walk = nodes =>
        {
            for (const node of nodes)
            {
                if (node.partType === "") walk(node.contents);
                else placed.push(node.partType);
            }
        };
        walk(generic.sectionMap);
        for (const name of placed) known("The section map", "part type", name, sections, false);
        for (const name of sections)
        {
            const count = placed.filter(entry => entry === name).length;
            if (count !== 1) throw new Error("The section map places section " + name + " " + count + " times, not once");
        }

        // Every sculpt drag axis drives two of the directions a location's morphs are named for.
        for (const axis of generic.sculptDragAxes)
        {
            known("Sculpt drag axis " + axis.name, "direction", axis.direction, generic.sculptMorphDirections, false);
            known("Sculpt drag axis " + axis.name, "negativeDirection", axis.negativeDirection, generic.sculptMorphDirections, false);
        }

        for (const partType of partTypes)
        {
            const owner = "Part type " + partType.name;
            known(owner, "options", partType.options, CjsAvatarDataPartType.Options, true);
            known(owner, "maps", partType.maps, CjsAvatarDataPartType.Maps, true);
            known(owner, "palettes", partType.palettes, CjsAvatarDataPartType.Palettes, true);
            known(owner, "areas", partType.areas, CjsAvatarDataPartType.Areas, true);
            known(owner, "paletteFallback", partType.paletteFallback, CjsAvatarDataPartType.PaletteFallback, true);
            known(owner, "optionPalette", partType.optionPalette, CjsAvatarDataPartType.OptionPalette, true);
            known(owner, "secondaryPaletteFallback", partType.secondaryPaletteFallback, CjsAvatarDataPartType.SecondaryPaletteFallback, true);
            known(owner, "paletteMenu", partType.paletteMenu, CjsAvatarDataPartType.PaletteMenu, true);
            known(owner, "paletteLabel", partType.paletteLabel, CjsAvatarDataPartType.PaletteLabel, true);
            known(owner, "optionLabel", partType.optionLabel, CjsAvatarDataPartType.OptionLabel, true);
            for (const choice of partType.paletteOrder) known(owner, "paletteOrder", choice, CjsAvatarDataPartType.PaletteOrder, false);
            for (const field of partType.sectionFields) known(owner, "section field", field, fields, false);
            known(owner, "blend", partType.blend, CjsAvatarDataPartType.Blend, true);
            for (const row of partType.areaBatches)
            {
                known(owner, "area batch batchType", row.batchType, Object.keys(TriBatchType), true);
                known(owner, "area batch drawBatchType", row.drawBatchType, Object.keys(TriBatchType), false);
                CjsAvatarDataMgr.areaBatchPattern(owner, row.effect);
            }
        }
        const bases = new Set();
        for (const target of generic.targetOrder)
        {
            for (const output of target.outputs)
            {
                known("Output " + output.name, "baseType", output.baseType, CjsAvatarDataOutput.BaseType, false);
                if (output.baseType === CjsAvatarDataOutput.BaseType.output) bases.add(output.base);
            }
        }
        for (const target of generic.targetOrder)
        {
            for (const output of target.outputs) if (output.neutral && bases.has(output.name)) throw new Error("Output " + output.name + " is neutral and another output's base");
        }
        for (const operation of generic.operations)
        {
            for (const texture of operation.textures)
            {
                const owner = "Operation " + operation.name + " texture " + texture.name;
                known(owner, "valueType", texture.valueType, CjsAvatarDataOperationTexture.ValueType, false);
                if (texture.valueType === CjsAvatarDataOperationTexture.ValueType.role) known(owner, "role", texture.value, CjsAvatarDataOperationTexture.Role, false);
            }
        }
    }

    /**
     * The first index of a sorted list whose entry is not below a value: where its entries starting with the value begin.
     * @param {string[]} sorted The list, sorted as `Array.prototype.sort` sorts strings.
     * @param {string} value The value.
     * @returns {number}
     */
    static lowerBound(sorted, value)
    {
        let low = 0, high = sorted.length;
        while (low < high)
        {
            const middle = (low + high) >>> 1;
            if (sorted[middle] < value) low = middle + 1;
            else high = middle;
        }
        return low;
    }

    /**
     * A utility shape's path, lower-case and normalized; null when it is not below the utility-shape folder or names an
     * empty, `.` or `..` segment. Moved from the rules' `NormalizeUtilityPath` (`CjsCharacterAppearanceResolver.js:216-228`).
     * @param {string} path The entry's path.
     * @param {string} folder The utility-shape folder, ending in "/".
     * @returns {string|null}
     */
    static normalizeUtilityPath(path, folder)
    {
        const result = path.replaceAll("\\", "/").replace(/^\/+|\/+$/gu, "").toLowerCase();
        if (!result.startsWith(folder) || result.split("/").some(segment => !segment || segment === "." || segment === "..")) return null;
        return result;
    }

    /**
     * The texture tables `CjsCharacterTextureRoles` reads, from a generic's texture members, as the old library built
     * them (`CjsCharacterLibraryManager._TextureRoles`, `CjsCharacterLibraryManager.js:2038-2056`).
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {CjsCharacterTextureRoleSet}
     */
    static textureRoleSet(generic)
    {
        const garment = {};
        for (const entry of generic.textureGarmentMaps) (garment[entry.name] ??= []).push(entry.value);
        const table = {};
        for (const role of generic.textureRoles)
        {
            table[role.name] = {
                families: role.families.map(entry => entry.str), property: role.property,
                channels: Object.fromEntries(role.channels.map(entry => [ entry.name, entry.value ])),
                operation: role.operation, inputOf: role.inputOf, plan: role.plan, covered: role.covered,
                source: role.source, derived: role.derived
            };
        }
        return {
            regions: generic.textureRegions.map(entry => entry.str),
            atlas: Object.fromEntries(generic.textureAtlas.map(entry => [ entry.name, Array.from(entry.value) ])),
            atlasTolerance: generic.textureAtlasTolerance,
            table,
            garment
        };
    }

    /**
     * A map's role as the catalogue hands it: the decoded role's name parts and its drawing facts.
     * @param {object} role A role from `CjsCharacterTextureRoles.lookup`, or one built as it builds them.
     * @returns {CjsAvatarMapRole}
     */
    static mapRole(role)
    {
        return {
            path: role.path, family: role.family, region: role.region, suffix: role.suffix, tier: role.tier,
            property: role.property, operation: role.operation, inputOf: role.inputOf, plan: role.plan, covered: role.covered
        };
    }

    /**
     * The composed maps directly in a folder.
     * @param {string[]} files The listed files.
     * @param {string} folder The folder's `res:` path, ending in "/".
     * @returns {string[]}
     */
    static mapsIn(files, folder)
    {
        return files.filter(file => file.startsWith(folder) && file.lastIndexOf("/") === folder.length - 1 && file.endsWith(CjsAvatarDataMgr.mapExtension));
    }

    /**
     * Picks one map per name among maps of one folder, at the character texture quality, into a map by name; a name
     * already there is replaced.
     * @param {string[]} maps The maps.
     * @param {Map<string, string>} paths The picks, by name.
     * @returns {void}
     */
    static pickByName(maps, paths)
    {
        for (const map of maps)
        {
            const stem = CjsCharacterTextureRoles.splitTier(map)[0], name = stem.slice(stem.lastIndexOf("/") + 1);
            paths.set(name, CjsCharacterTextureRoles.pickTier(stem + CjsAvatarDataMgr.mapExtension, maps));
        }
    }

    /**
     * A palette's name: its file name without the extension.
     * @param {string} path The palette's `res:` path.
     * @returns {string}
     */
    static paletteName(path)
    {
        return CjsAvatarDataMgr.optionName(path);
    }

    /**
     * An option's name, as the old library and the default DNA name options: the last segment of its source's path,
     * without the extension (`.../types/eyes_01.type` is `eyes_01`; the folder `.../skintone/basic` is `basic`;
     * `CjsCharacterLibraryManager.js:735, 748, 759`).
     * @param {string} path A `.type`'s or an item folder's `res:` path.
     * @returns {string}
     */
    static optionName(path)
    {
        const name = path.slice(path.lastIndexOf("/") + 1);
        const extension = name.lastIndexOf(".");
        return extension < 0 ? name : name.slice(0, extension);
    }

    /**
     * A `.type`'s path below its part type's category folder, its `types/` folder and its extension left out, as the old
     * library named a location option (`selectionId`, `CjsCharacterLibraryManager.js:725`): the name of a `.type` whose
     * name another of the part type's shares (`.../piercings/earring02/types/stud02.type` is `earring02/stud02`).
     * @param {string} path The `.type`'s `res:` path.
     * @param {string} folder The category folder's `res:` path, ending in "/".
     * @returns {string}
     */
    static optionPath(path, folder)
    {
        const relative = path.slice(folder.length);
        return relative.slice(0, relative.lastIndexOf(".")).replace("/types/", "/");
    }

    /**
     * Reads one character source through resMan as its record, identified by its path (`_pdpID`).
     * @param {string} path The source's `res:` path.
     * @returns {Promise<object|null>} The record; null, logged by resMan, when it does not load.
     */
    static async loadRecord(path)
    {
        const record = await blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, CjsCharacterObjectBuilder.getLoadOptions(path));
        if (record !== null) record._pdpID = path;
        return record;
    }

    /**
     * The catalogue's shipped data, for `SetData`: the generic's bake order, target order and palette and garment
     * rules, and each part type's build class, targets and rules (`avatarData.json`); each part type's category path
     * (its row's own, else `partCategories.json`'s) and that category's rules, the sexes, the exclusive part groups, the
     * mesh dependants, the body carriers, the texture tables, the sculpt limits files and the light sets (all from the shipped generic,
     * `avatar/data/defaults/generic.js`); and each sex's default DNA (`avatar/data/defaults/default*PaperDoll.json`, keyed by the
     * sex it names). Built with the graph. No part is listed: parts come through `LoadPartData`.
     * @returns {CjsAvatarData}
     * @throws {Error} For a part type with no category path, or whose category has no single rule row.
     */
    static shippedData()
    {
        const partType = avatarData.partType.map(row =>
        {
            const partCategory = row.partCategory ?? partCategories.parts[row.name];
            if (partCategory === undefined) throw new Error("No category path for the part type " + row.name);
            const { name, ...rules } = CjsAvatarDataMgr.categoryRules(genericDefaults.categories, partCategory);
            return { ...rules, ...row, partCategory, category: name };
        });

        const defaults = {};
        for (const dna of [ defaultFemalePaperDoll, defaultMalePaperDoll ]) defaults[dna.sex] = structuredClone(dna);

        return CjsGraph.from(CjsAvatarData, {
            generic: {
                ...avatarData.generic, sexes: genericDefaults.sexes, defaults,
                exclusiveParts: genericDefaults.exclusiveParts, meshDependants: genericDefaults.meshDependants,
                bodyCarriers: genericDefaults.bodyCarriers, bodyCarrierGarmentDependants: genericDefaults.bodyCarrierGarmentDependants,
                textureRoles: genericDefaults.textureRoles, textureRegions: genericDefaults.textureRegions,
                textureAtlas: genericDefaults.textureAtlas, textureAtlasTolerance: genericDefaults.textureAtlasTolerance,
                textureGarmentMaps: genericDefaults.textureGarmentMaps,
                areaShaders: genericDefaults.areaShaders, morphCorrections: genericDefaults.morphCorrections,
                foundationMaps: genericDefaults.foundationMaps, foundationRequiredMaps: genericDefaults.foundationRequiredMaps,
                foundationHeadModel: genericDefaults.foundationHeadModel, browSupportPrefix: genericDefaults.browSupportPrefix,
                garmentRegion: genericDefaults.garmentRegion, garmentDiffuseMap: genericDefaults.garmentDiffuseMap,
                garmentSurfaceMaps: genericDefaults.garmentSurfaceMaps, garmentSupportMaps: genericDefaults.garmentSupportMaps,
                cutMaskClipResource: genericDefaults.cutMaskClipResource, cutMaskClipInfluence: genericDefaults.cutMaskClipInfluence,
                cutMaskClipAbove: genericDefaults.cutMaskClipAbove, cutMaskClipParameter: genericDefaults.cutMaskClipParameter,
                meshCopyShare: genericDefaults.meshCopyShare, meshCopyPositionScale: genericDefaults.meshCopyPositionScale,
                shellsDraw: genericDefaults.shellsDraw,
                backingCutoutParameter: genericDefaults.backingCutoutParameter, backingCutoutAlpha: genericDefaults.backingCutoutAlpha,
                sculptingLimitsPattern: genericDefaults.sculptingLimitsPattern, sculptingLimitsDefault: genericDefaults.sculptingLimitsDefault,
                lightSets: genericDefaults.lightSets
            },
            partType,
            part: []
        });
    }

    /**
     * The category rule row a part's category path reads: the row of that path, else the one row below it with a maps
     * rule, as `partCategories.json` states (`tattoo` reads `tattoo/head`; `skintone` reads `skintone/basic`).
     * @param {Array<{ name: string, maps: string }>} categories The generic's category rows, in values.
     * @param {string} path The part's category path.
     * @returns {{ name: string }} The row.
     * @throws {Error} When no row, or more than one row below the path, matches.
     */
    static categoryRules(categories, path)
    {
        const own = categories.find(row => row.name === path);
        if (own !== undefined) return own;

        const below = categories.filter(row => row.name.startsWith(path + "/") && row.maps);
        if (below.length !== 1) throw new Error("The category " + path + " has " + below.length + " rule rows with maps below it, not one");
        return below[0];
    }

    /**
     * Indexes records by `name` into a map, logging and failing on a repeated name, as `LoadHullData` does
     * (`EveSOFDataMgr.cpp:650-656`).
     * @param {Array<{name: string}>} records The records.
     * @param {Map<string, object>} map The map to fill.
     * @param {string} what The record class's name for the log.
     * @returns {boolean}
     */
    static indexByName(records, map, what)
    {
        for (const record of records)
        {
            if (map.has(record.name))
            {
                CcpLog.CCP_LOGERR("Found a duplicate %s name: %s", what, record.name);
                return false;
            }
            map.set(record.name, record);
        }
        return true;
    }

}
