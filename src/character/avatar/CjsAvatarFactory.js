import { meta, SettingCategory } from "#schema";
import { blue, CjsLoadingObject } from "#blue";
import { normalizeResourcePath } from "#utils/path";
import { TriBatchType } from "#consts/graphics";
import * as CcpLog from "#logging";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import { Tr2Vector4Parameter } from "../../trinity/shader/parameter/Tr2Vector4Parameter.js";
import { Tr2GrannyAnimation } from "../../trinity/core/animation/Tr2GrannyAnimation.js";
import { Tr2GStateAnimation } from "../trinity/trinityCore/Tr2GStateAnimation.js";
import { CjsCharacterObjectBuilder } from "../formats/CjsCharacterObjectBuilder.js";
import { createCharacterYamlTagHandlers } from "../formats/yaml.js";
import { CjsCharacterPdpType } from "../formats/characterPdpType.js";
import { CjsAvatar } from "./CjsAvatar.js";
import { CjsAvatarBackdrop } from "./CjsAvatarBackdrop.js";
import { CjsAvatarDefinition } from "./CjsAvatarDefinition.js";
import { CjsAvatarPart } from "./CjsAvatarPart.js";
import { CjsAvatarRules } from "./CjsAvatarRules.js";
import { CjsAvatarSculptOverlay } from "./CjsAvatarSculptOverlay.js";
import { CjsAvatarSculptPick } from "./CjsAvatarSculptPick.js";
import { CjsAvatarPoseModifier } from "./animation/CjsAvatarPoseModifier.js";
import { CjsAvatarBuildMovement } from "./build/CjsAvatarBuildMovement.js";
import { CjsAvatarBuildLayer } from "./build/CjsAvatarBuildLayer.js";
import { CjsAvatarBuildMorph } from "./build/CjsAvatarBuildMorph.js";
import { CjsAvatarBuildBody } from "./build/CjsAvatarBuildBody.js";
import { CjsAvatarBuildDrape } from "./build/CjsAvatarBuildDrape.js";
import { CjsAvatarCompositor } from "./compose/CjsAvatarCompositor.js";
import { Tr2Mesh } from "../../trinity/core/mesh/Tr2Mesh.js";
import { CjsAvatarSources } from "./compose/CjsAvatarSources.js";
import { CjsAvatarDataPartType } from "./data/CjsAvatarDataPartType.js";
import { CjsAvatarDataSectionField } from "./data/CjsAvatarDataSectionField.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDollBuild} CjsAvatarDollBuild
 * @typedef {import("./CjsAvatar.js").CjsAvatar} CjsAvatar
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarDataMgr} CjsAvatarDataMgr
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationData} CjsAvatarAnimationData
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarListEntry} CjsAvatarListEntry
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarPaletteData} CjsAvatarPaletteData
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationListEntry} CjsAvatarAnimationListEntry
 * @typedef {import("../model/source/CjsCharacterLightRig.js").CjsCharacterLightRig} CjsCharacterLightRig
 * @typedef {import("./data/CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./data/CjsAvatarDataSection.js").CjsAvatarDataSection} CjsAvatarDataSection
 * @typedef {import("./data/CjsAvatarDataSectionNode.js").CjsAvatarDataSectionNode} CjsAvatarDataSectionNode
 * @typedef {import("../model/source/CjsCharacterRecipeModifier.js").CjsCharacterRecipeModifier} CjsCharacterRecipeModifier
 * @typedef {import("../model/source/CjsCharacterRecipe.js").CjsCharacterRecipe} CjsCharacterRecipe
 * @typedef {import("./CjsAvatarRules.js").CjsAvatarRulesData} CjsAvatarRulesData
 * @typedef {import("./CjsAvatarRules.js").CjsAvatarRulesResult} CjsAvatarRulesResult
 * @typedef {import("./CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPartSettings
 * @typedef {import("./data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarFoundation} CjsAvatarFoundation
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarOptionFolder} CjsAvatarOptionFolder
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarOption} CjsAvatarOption
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarMeshDependant} CjsAvatarMeshDependant
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarModelArea} CjsAvatarModelArea
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarModelMesh} CjsAvatarModelMesh
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarAreaValues} CjsAvatarAreaValues
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarEyeWetArea} CjsAvatarEyeWetArea
 * @typedef {import("./compose/CjsAvatarSources.js").CjsAvatarSourceData} CjsAvatarSourceData
 * @typedef {import("./compose/CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("./data/CjsCharacterDataSex.js").CjsCharacterDataSex} CjsCharacterDataSex
 * @typedef {import("../../trinity/core/mesh/Tr2MeshArea.js").Tr2MeshArea} Tr2MeshArea
 * @typedef {import("../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 * @typedef {import("../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel} Tr2SkinnedModel
 */

/**
 * A recipe entry read over its part type: the part type's name and the part values the entry sets.
 * @typedef {{ partType: string, values: Object<string, *> }} CjsAvatarRecipeEdit
 */

/**
 * One field an editor section shows (`CjsAvatarFactory.GetSectionFieldData`): its name (a `CjsAvatarPart` member, or
 * `sex`), its label, and the colour area it sets (`CjsAvatarDataSectionField.colorArea`; 0 for none).
 * @typedef {{ name: string, label: string, colorArea: number }} CjsAvatarSectionFieldData
 */

/**
 * One editor section (`CjsAvatarFactory.GetSectionData`): its part type's name, its title for the definition's sex,
 * its palette menu switches, whether it is offered for the definition's sex, and the fields it shows.
 * @typedef {{ name: string, title: string, neutral: boolean, availableOnly: boolean, colors: boolean, offered: boolean,
 *   fields: CjsAvatarSectionFieldData[] }} CjsAvatarSectionData
 */

/**
 * One node of the editor's section map (`CjsAvatarFactory.GetSectionMapData`): a heading, its name, its title for the
 * definition's sex and its contents, in order, with `section` null; or a row, its part type's name, its section's title
 * and its section (`GetSectionData`'s entry), with no contents.
 * @typedef {{ name: string, title: string, section: ?CjsAvatarSectionData, contents: CjsAvatarSectionNodeData[] }}
 *   CjsAvatarSectionNodeData
 */

/**
 * A whole-body sculpt control a doll offers (`CjsAvatarFactory.GetSculptControlData`): its name and title and the
 * morphs it drives, in the bake's spelling ("" for no negative morph).
 * @typedef {{ name: string, title: string, morph: string, negativeMorph: string }} CjsAvatarSculptControlData
 */

/**
 * A group an editor lists a doll's morphs in (`CjsAvatarFactory.GetSculptGroupData`): its name and title.
 * @typedef {{ name: string, title: string }} CjsAvatarSculptGroupData
 */

/**
 * One axis a sculpt drag moves a location's morphs along (`CjsAvatarFactory.GetSculptDragData`): its name, the drag
 * directions whose morphs it drives above and below 0, and what a pixel dragged right and down adds to it, in drag
 * scales, where the location has morphs on other axes too (`drag`) and where on this axis alone (`oneModeDrag`).
 * @typedef {{ name: string, direction: string, negativeDirection: string, drag: number[], oneModeDrag: number[] }}
 *   CjsAvatarSculptDragAxisData
 */

/**
 * How a sculpt drag moves a location's morphs (`CjsAvatarFactory.GetSculptDragData`): the morph weight a canvas pixel
 * of drag moves an axis by, and the axes, in order.
 * @typedef {{ scale: number, axes: CjsAvatarSculptDragAxisData[] }} CjsAvatarSculptDragData
 */

/**
 * A backdrop placement's defaults and the fit and wrap modes it may name (`CjsAvatarFactory.GetBackdropPlacementData`).
 * @typedef {{ fit: string, wrap: string, offset: number[], scale: number[], color: number[],
 *   fits: CjsAvatarListEntry[], wraps: CjsAvatarListEntry[] }} CjsAvatarBackdropPlacementData
 */

/**
 * A stage's light set and rig, and its own sun, ambient and clear colour (`CjsAvatarFactory.GetDefaultLightData`): the
 * set's name, the rig's `res:` path, and the values the host gives its `Tr2InteriorScene` (`ambientColor`,
 * `sunDirection`, which the scene normalises as it publishes it, `Tr2InteriorScene.cpp:165, 412`, `sunDiffuseColor`,
 * `sunSpecularColor`) and the colour it clears the frame to, each RGBA or XYZ; and the reflection map the stage starts
 * with and its reset puts back (`reflectionMap`, a `res:` path, `CjsAvatarController.SetReflection`).
 * @typedef {{ set: string, rig: string, ambientColor: number[], sunDirection: number[], sunDiffuseColor: number[],
 *   sunSpecularColor: number[], clearColor: number[], reflectionMap: string }} CjsAvatarDefaultLightData
 */

/**
 * Where a stage's characters stand and what a host names them (`CjsAvatarFactory.GetStageCharacterData`): each place
 * `[x, z, heading]`, metres and degrees about +Y, and the display names.
 * @typedef {{ places: number[][], names: string[] }} CjsAvatarStageCharacterData
 */

/**
 * A part left out of a build because its model or effect did not load (`path`), because it has no model where its
 * step requires one (`path` ""), or because its content cannot be read (`read`, `path` its option's folder).
 * @typedef {{ name: string, path: string, read: boolean }} CjsAvatarBuildFailure
 */

/**
 * A model's meshes, made real for a build (`CjsAvatarFactory._CreateModel`): its path, its meshes, and each area with
 * the catalogue's record of it (its region, its setup) and the batch type it is drawn in (`drawBatchType`, a
 * `TriBatchType`): its authored one, or for a part's model the one its part type's `areaBatches` give
 * (`CjsAvatarDataMgr.GetAreaBatchData`).
 * @typedef {{ path: string, meshes: Tr2Mesh[],
 *   areas: Array<{ mesh: Tr2Mesh, area: Tr2MeshArea, record: CjsAvatarModelArea, drawBatchType: number }> }} CjsAvatarBuildModel
 */

/**
 * One part a build step builds (`CjsAvatarFactory._ReadPart`): its part type's name, rules and settings; its part
 * folder, item folder and variation; what the sources read for it and its bake layers (none for the archetype, whose
 * are the body build's, and for a failed part); its model and effect where its step draws them
 * (null otherwise, and for an item with none); and its failure, or null.
 * @typedef {{ name: string, partType: CjsAvatarDataPartType, part: CjsAvatarPartSettings, partName: string, option: string,
 *   variation: string, source: CjsAvatarSourceData, layers: CjsAvatarLayer[], effects: Array<{name:string,value:string}>,
 *   model: ?CjsAvatarBuildModel, effect: ?Tr2Effect,
 *   failure: ?CjsAvatarBuildFailure }} CjsAvatarBuildPart
 */

/**
 * The body a build draws (`CjsAvatarFactory._ReadBody`): the foundation's skeleton; the body's model, with no meshes
 * (null when it did not load); each body carrier, shown or not, with its model's path (its slot's name) and meshes; the
 * generic head's, shown or not; the eye-wet borrow and the borrowed effect (null when a model did not load); and the brow carrier's,
 * with its support maps, the worn carrier part it takes its maps from (null for none) and whether it is shown. Each
 * carrier, the head and the brow carrier says whether to build it (`build`): all of them in a build; in an update, those
 * whose own record or `reads` changed, the others' models null. An update reads no model of the body.
 * @typedef {{ skeleton: string, path: string, model: ?Tr2SkinnedModel,
 *   carriers: Array<{ carrier: import("./CjsAvatarRules.js").CjsAvatarCarrier, path: string, model: ?CjsAvatarBuildModel,
 *     build: boolean }>,
 *   head: { path: string, model: ?CjsAvatarBuildModel, shown: boolean, build: boolean },
 *   eyeWet: ?{ borrow: { head: CjsAvatarEyeWetArea, reference: CjsAvatarEyeWetArea }, effect: Tr2Effect },
 *   brow: { path: string, model: ?CjsAvatarBuildModel, supportBindings: Object<string, string>, part: ?CjsAvatarBuildPart,
 *     shown: boolean, build: boolean } }} CjsAvatarBuildBodyData
 */

/**
 * One mesh dependant a build draws (`CjsAvatarFactory._ReadDependants`): its entry, whether it is shown, the shown
 * version's path and meshes ("" and null when hidden; null too when it did not load, or when it is not built), and
 * whether to build it (`build`): every one in a build; in an update, those whose rule entry or step's `reads` changed.
 * @typedef {{ entry: CjsAvatarMeshDependant, shown: boolean, path: string, model: ?CjsAvatarBuildModel, build: boolean }}
 *   CjsAvatarBuildDependant
 */

/**
 * What the build steps apply to one definition (`CjsAvatarFactory.ReadBuildData`): the catalogue's copies and the real
 * objects made from them. No build class reads the catalogue.
 * @typedef {Object} CjsAvatarBuildData
 * @property {CjsAvatarDataGeneric} generic The generic.
 * @property {CjsCharacterDataSex} sex The sex's facts.
 * @property {CjsAvatarRulesResult} rules The rules' result, failed parts left out.
 * @property {string} archetype The archetype part type's name.
 * @property {CjsAvatarFoundation} foundation The foundation.
 * @property {Object<string, string>} supportMaps The foundation's support maps a fitted part takes, by parameter name.
 * @property {Map<string, CjsAvatarBuildPart>} parts Each part a step builds, by part type name: the archetype, the
 *   rules' parts and the failed parts; in an update (`UpdateSlots`), the archetype and the parts built again.
 * @property {Map<CjsAvatarDataBuildStep, Set<string>>} changed In an update, each step's slot roles (`reads` names)
 *   whose reads differ from those the doll was built with (`_GetChangedReads`); empty sets in a build.
 * @property {Map<string, CjsAvatarBuildPart>} layered In an update, each part whose item stayed and whose settings
 *   changed, read without its model, which takes new layers in its slot; empty in a build.
 * @property {CjsAvatarBuildFailure[]} failures The failed parts.
 * @property {CjsAvatarBuildBodyData} body The body.
 * @property {CjsAvatarBuildDependant[]} dependants The mesh dependants, in the generic's order, each to build or not.
 * @property {string} morphTarget The morph target the archetype drives, in the bake's spelling (`GetArchetypeMorphName`).
 * @property {Array<{ name: string, value: number }>} defaultMorphs The sex's default morphs, in the bake's spelling
 *   (`GetDefaultMorphData`).
 * @property {Object<string, object>} morphCorrections The morph corrections, by name (`GetMorphCorrectionData`).
 * @property {Object<string, object>} weightCorrections The skin weight corrections, by name (`GetWeightCorrectionData`).
 * @property {{ maps: Object<string, string>, colors: Array<?Float32Array> }} lashes The sex's eyelash maps by use
 *   (`GetEyelashData`) and colours (`GetEyelashColorData`).
 * @property {Map<string, Tr2Effect[]>} consumers Each consumer group's effects, by the group's name, which the build
 *   steps fill and the binding table binds (`CjsAvatarBuildLayer.bind`).
 * @property {number} sceneInputs The scene inputs the build draws for (`CjsAvatar.SceneInputs`), which pick each area's
 *   entry (`CjsAvatarBuildLayer.pickSceneEntries`); a read of the steps that name it (`_GetReads`).
 */


/**
 * The avatar factory: a thin entry that turns a definition into a doll, and updates that doll in place for every edit
 * but a sex change (`UpdateSlots`). It runs the paper doll rules, then each build class in the order the part-type
 * rules give, and each writes its part type's slot in the handed doll. It
 * builds real objects with resources held by path, keeps nothing it creates but a sculpt pick's swaps while the pick
 * runs (`BeginSculptPick`), and is the only reader of catalogue data. It also reads a recipe into a definition, since resolving an entry reads the catalogue.
 *
 * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-308)
 * It calls its `Setup*` sections; `BuildChild` and
 * `SetupTurretMaterialFrom*` write into a handed object (`EveSOF.h:56, 62-64`); `EveSOF` holds its data manager
 * (`EveSOF.h:165`) and reads its own DNA against it (`EveSOF::CreateDna`, `EveSOF.cpp:576-589`). The sections are
 * split into build classes, found by the name in each part type's rules.
 */
export class CjsAvatarFactory
{

    /** The class's registered name; never `Function.name`. The factory is a manager, not on the graph. */
    static className = "CjsAvatarFactory";

    /**
     * Whether a part's areas are drawn in the batch types its part type's `areaBatches` give (`GetAreaBatchData`), and
     * routed to their consumer groups by those batch types, else as their `.black` authors them. On by default: the
     * hair's row draws a style's main hair mesh transparent, as the client's baked characters draw it. Read each time a part's model is read
     * (`_ReadPart`), so a change shows on the parts built after it (the hair, once its style is built again).
     * Ours.
     * @type {boolean}
     */
    @meta.setting({
        name: "characterAreaBatches",
        category: SettingCategory.CHARACTERS
    })
    static characterAreaBatches = true;

    /** @type {CjsAvatarDataMgr|null} The catalogue, handed in; nothing else holds it. */
    _dataMgr = null;

    /**
     * The sculpt pick's swaps (`BeginSculptPick`), held from one pick's start to its end; the one thing the factory
     * keeps, as only it can read a doll's body carriers.
     * @type {CjsAvatarSculptPick}
     */
    _sculptPick = new CjsAvatarSculptPick();

    /**
     * Starts the library's characters: registers the character object builders on Blue's resource manager
     * (`registerObjectBuilders`). Ours: the library's character root, as `cjs.character`.
     * @returns {Promise<CjsAvatarFactory>} This factory.
     */
    async Initialize()
    {
        CjsAvatarFactory.registerObjectBuilders();
        return this;
    }

    /**
     * Hands the factory its catalogue.
     * @param {CjsAvatarDataMgr} dataMgr The catalogue, its data set.
     * @returns {void}
     */
    SetDataMgr(dataMgr)
    {
        this._dataMgr = dataMgr;
    }

    /**
     * Whether the catalogue holds a part type (`CjsAvatarDataMgr.HasPartTypeData`), for the controller's edit check.
     * @param {string} name The part type's name.
     * @returns {boolean}
     */
    HasPartTypeData(name)
    {
        return this._dataMgr.HasPartTypeData(name);
    }

    /**
     * Whether a part type offers a sex an option (`CjsAvatarDataMgr.HasOptionData`), for the controller's edit check.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {boolean}
     */
    HasOptionData(sex, partTypeName, option)
    {
        return this._dataMgr.HasOptionData(sex, partTypeName, option);
    }

    /**
     * Whether the catalogue holds a palette (`CjsAvatarDataMgr.HasPaletteData`), for the controller's edit check.
     * @param {string} path The palette's `res:` path.
     * @returns {boolean}
     */
    HasPaletteData(path)
    {
        return this._dataMgr.HasPaletteData(path);
    }

    /**
     * Whether a definition's kept recipe entry is a utility shape, one the fitting reads as a request
     * (`CjsAvatarDataMgr.GetRecipeShapeData`, below the generic's `utilityShapeFolder`), for the controller's outfit
     * edit, which drops them (`CjsAvatarController._DropRecipeShapes`).
     * @param {{ path: string, weight: ?number }} modifier The entry (`CjsAvatarDefinition.modifiers`).
     * @returns {boolean}
     */
    HasRecipeShapeData(modifier)
    {
        return this._dataMgr.GetRecipeShapeData([ modifier ]).length > 0;
    }

    /**
     * A garment option's tuck state names for a sex (`CjsAvatarDataMgr.ListTuckStateNames`), for the panel.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {string[]}
     */
    ListTuckStateNames(sex, partTypeName, option)
    {
        return this._dataMgr.ListTuckStateNames(sex, partTypeName, option);
    }

    /**
     * The colour areas an option paints for a sex (`CjsAvatarDataMgr.GetOptionColorAreaData`), for the panel; its
     * part type's options must be loaded (`LoadOptionData`).
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {number[]}
     */
    GetOptionColorAreaData(sex, partTypeName, option)
    {
        return this._dataMgr.GetOptionColorAreaData(sex, partTypeName, option);
    }

    /**
     * A definition's archetype's sculpt limits (`CjsAvatarDataMgr.GetSculptLimitData`), loaded with its records
     * (`LoadRecords`), for the panel.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Array<{ name: string, min: number, max: number }>}
     */
    GetSculptLimitData(definition)
    {
        const root = this._dataMgr.GetGenericData().sexes.find(value => value.name === definition.sex).root;
        return this._dataMgr.GetSculptLimitData(definition.sex, this._GetArchetypePath(definition, root));
    }

    /**
     * A sex's default morphs, the weights its builds bake before the fitting and the sculpt (`CjsAvatarBuildMorph.getWeights`),
     * for the controller's sculpt edit: each morph's name in lower case, the spelling the bake keys by
     * (`CjsAvatarBuildMorph.namedWeights`), and its weight, as the catalogue decodes them
     * (`CjsAvatarDataMgr.GetDefaultMorphData`).
     * @param {string} sex The sex's name.
     * @returns {Array<{ name: string, value: number }>} A copy.
     */
    GetDefaultMorphData(sex)
    {
        return this._dataMgr.GetDefaultMorphData(sex);
    }

    /**
     * The sculpt zones and each region's highlight pattern for a sex (`CjsAvatarDataMgr.GetSculptData`), for sculpt
     * picking.
     * @param {string} sex The sex.
     * @returns {{ regions: Array<{ name: string, zoneMap: string, pattern: string,
     *   zones: Array<{ value: number, location: string }> }> }}
     */
    GetSculptData(sex)
    {
        return this._dataMgr.GetSculptData(sex);
    }

    /**
     * Has the catalogue read each sculpt region's zone map (`CjsAvatarDataMgr.LoadSculptZoneData`), so
     * `GetSculptZoneData` answers synchronously: call it as sculpting is switched on.
     * @adapted the catalogue reads through resMan, which answers a promise in the browser.
     * @returns {Promise<boolean>} Whether every region's zone map is read.
     */
    async LoadSculptZoneData()
    {
        return this._dataMgr.LoadSculptZoneData();
    }

    /**
     * The sculpt zone at a texture coordinate of a region (`CjsAvatarDataMgr.GetSculptZoneData`), for a sculpt pick.
     * @param {string} region The region's name (`head`, `body`).
     * @param {number} u The texture coordinate across.
     * @param {number} v The texture coordinate down.
     * @returns {?{ value: number, location: string }} A new object, or null where the texel is no zone's.
     */
    GetSculptZoneData(region, u, v)
    {
        return this._dataMgr.GetSculptZoneData(region, u, v);
    }

    /**
     * A sculpt location's morph for each drag direction, as a doll's body carries it: each direction's name from the
     * catalogue in the bake's spelling (`CjsAvatarDataMgr.GetSculptMorphData`), where it is among the body morphs the
     * doll's morph step baked (`_GetMorphNames`), a key `CjsAvatarController.SetSculpt` takes; "" for a direction the
     * body carries no morph for.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string} location The sculpt location (`NoseTip`).
     * @returns {Object<string, string>} Each direction's morph, by direction. A new object.
     */
    GetSculptMorphData(definition, doll, location)
    {
        const morphs = this._GetMorphNames(definition, doll), names = this._dataMgr.GetSculptMorphData(location);
        for (const direction in names)
        {
            const found = morphs.get(names[direction]);
            names[direction] = found !== undefined && found.body ? found.key : "";
        }
        return names;
    }

    /**
     * A new sculpt zone highlight for a sex, its effects made from the generic and the sex's region patterns
     * (`CjsAvatarSculptOverlay.Setup`, `CjsAvatarDataMgr.GetSculptData`), which resMan loads from now on. The controller
     * hands one to each avatar it builds (`CjsAvatar.SetSculptOverlay`).
     * @param {string} sex The sex of the avatar it is for.
     * @returns {CjsAvatarSculptOverlay}
     */
    CreateSculptOverlay(sex)
    {
        const overlay = new CjsAvatarSculptOverlay();
        overlay.Setup(this._dataMgr.GetGenericData(), this._dataMgr.GetSculptData(sex));
        return overlay;
    }

    /**
     * Sets what a sculpt pick of a doll draws (`CjsAvatarSculptPick.BeginPick`), with the doll's body carriers and their
     * meshes: the carriers the rules the doll was built from give, each its slot's meshes, named by its model's path. The
     * host renders its pick, then calls `EndSculptPick`, whatever the pick did.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarDoll} doll The doll, shown.
     * @param {string} region The one region to show, by its `sculptZoneMaps` name, or "" for every region.
     * @returns {void}
     */
    BeginSculptPick(definition, doll, region)
    {
        const generic = this._dataMgr.GetGenericData(), root = generic.sexes.find(value => value.name === definition.sex).root;
        const carriers = doll.build.rules.carriers.map(carrier =>
        {
            const slot = doll.GetSlot(this._dataMgr.GetPartModelData(root + carrier.path, ""));
            return { carrier, meshes: slot === null ? [] : CjsAvatarFactory._MeshesOf(slot.built) };
        });
        this._sculptPick.BeginPick(doll, generic, carriers, region);
    }

    /**
     * Puts back what `BeginSculptPick` set (`CjsAvatarSculptPick.EndPick`).
     * @returns {void}
     */
    EndSculptPick()
    {
        this._sculptPick.EndPick();
    }

    /**
     * Has the catalogue load what an editor lists for one part type's options for a sex, so the list doors that follow
     * answer synchronously: the part type's items (`ListPartNames`), each option's part folder and its variation's
     * folder (`GetOptionFolderData`), whose metadata states the colour areas it paints (`GetOptionColorAreaData`), and
     * the folders each option's palettes are read from (`LoadPartPaletteData`); for the archetype, the bloodline heads
     * its offered foundations are found by (`CjsAvatarDataMgr._IsOfferedFoundation`).
     *
     * Ours: loaded per part type ahead of the synchronous doors, as `LoadRecords` loads a definition's.
     * @adapted the catalogue loads through resMan, which answers a promise in the browser.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {Promise<boolean>} Whether every record loaded; one that did not is logged by the catalogue.
     */
    async LoadOptionData(sex, partTypeName)
    {
        const root = this._dataMgr.GetGenericData().sexes.find(value => value.name === sex).root, partType = this._dataMgr.GetPartTypeData(partTypeName);
        let loaded = await this._dataMgr.LoadPartData(this._dataMgr.ListPartNames(sex, partTypeName));

        // Each option's part folder, which a `.type` may name outside its items, and its variation's.
        const options = this._dataMgr.GetOptionData(sex, partTypeName), folders = new Set(), places = [];
        for (const option of options)
        {
            const where = this._dataMgr.GetOptionFolderData(sex, partTypeName, option.name, "", "");
            places.push(where);
            folders.add(where.base);
            if (where.variation !== "" && this._dataMgr.HasFolderData(where.base + "/" + where.variation)) folders.add(where.base + "/" + where.variation);
        }
        if (!await this._dataMgr.LoadPartData(Array.from(folders))) loaded = false;

        for (const where of places) if (!await this._dataMgr.LoadPartPaletteData(where.base, root + where.path, where.variation)) loaded = false;

        // The archetype lists only offered foundations, which its bloodline heads say (`ListOptionNames`).
        if (partType.archetype && !await this._dataMgr.LoadPartData(this._dataMgr.ListFolderNames(root + this._dataMgr.GetGenericData().bloodlineHeadFolder))) loaded = false;
        return loaded;
    }

    /**
     * The options a part type offers a sex, as an editor lists them (`CjsAvatarDataMgr.ListOptionNames`); loaded by
     * `LoadOptionData`.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {string[]}
     */
    ListOptionNames(sex, partTypeName)
    {
        return this._dataMgr.ListOptionNames(sex, partTypeName);
    }

    /**
     * The options a part type offers a sex, each its name and label, as an editor lists them
     * (`CjsAvatarDataMgr.GetOptionListData`); loaded by `LoadOptionData`.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarListEntry[]}
     */
    GetOptionListData(sex, partTypeName)
    {
        return this._dataMgr.GetOptionListData(sex, partTypeName);
    }

    /**
     * The palettes an editor offers for one option (`CjsAvatarDataMgr.GetPaletteListData`); loaded by `LoadOptionData`.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {Array<{ path: string, label: string, paths: string[] }>}
     */
    GetPaletteListData(sex, partTypeName, option)
    {
        return this._dataMgr.GetPaletteListData(sex, partTypeName, option);
    }

    /**
     * The secondary palettes an editor offers for one option (`CjsAvatarDataMgr.GetSecondaryPaletteListData`); loaded by
     * `LoadOptionData`.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {Array<{ path: string, label: string, paths: string[] }>}
     */
    GetSecondaryPaletteListData(sex, partTypeName, option)
    {
        return this._dataMgr.GetSecondaryPaletteListData(sex, partTypeName, option);
    }

    /**
     * The sexes the catalogue holds (`CjsAvatarDataMgr.ListSexNames`).
     * @returns {string[]}
     */
    ListSexNames()
    {
        return this._dataMgr.ListSexNames();
    }

    /**
     * The sexes the catalogue holds, each its name and label (`CjsAvatarDataMgr.GetSexListData`).
     * @returns {CjsAvatarListEntry[]}
     */
    GetSexListData()
    {
        return this._dataMgr.GetSexListData();
    }

    /**
     * The colours and specular colours one part of a definition draws with, as its layers take them
     * (`CjsAvatarSources.getColours`): its own where it gives them, else its palettes' (`GetPartPaletteData`, the
     * secondary over the first), its part type's default colours standing for the areas they do not set; null for a
     * part type with neither. A part with no option has no palettes. The records must be loaded (`LoadRecords`).
     *
     * Ours: the colours an editor shows and starts custom colours from.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The part type's name.
     * @returns {?{ colors: Array<?Float32Array>, specularColors: Array<?Float32Array> }} New arrays.
     */
    GetPartColorData(definition, partTypeName)
    {
        const partType = this._dataMgr.GetPartTypeData(partTypeName), part = definition.GetPart(partTypeName);
        return CjsAvatarSources.getColours(part, partType, this._GetPartPalettes(definition, partTypeName));
    }

    /**
     * The palette one part of a definition draws, by its part type's rule (`CjsAvatarDataMgr.GetPartPaletteData`): the
     * one chosen by path, else the one its recipe's colour variation, its `.type`'s colour variant or the generic's
     * `defaultPalettes` name, else its part type's fallback; "" for none, and for a part with no option or the
     * archetype. A path as the palette menus list it (`GetPaletteListData`), so the menu entry whose `paths` hold it is
     * the one the part draws. The records must be loaded (`LoadRecords`).
     *
     * Ours: the palette an editor shows as chosen; a part may hold only a recipe's colour variation.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The part type's name.
     * @returns {string} The palette's `res:` path, or "".
     */
    GetDrawnPalette(definition, partTypeName)
    {
        return this._GetPartPalettes(definition, partTypeName).palette;
    }

    /**
     * One part's palettes and the one it takes (`CjsAvatarDataMgr.GetPartPaletteData`) at its option's folder
     * (`_GetOptionFolders`); none for the archetype, a part with no option, or an option the catalogue holds no `.type`
     * for. The records must be loaded (`LoadRecords`).
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarPaletteData}
     */
    _GetPartPalettes(definition, partTypeName)
    {
        const partType = this._dataMgr.GetPartTypeData(partTypeName), part = definition.GetPart(partTypeName);
        const where = partType.archetype || !CjsAvatarRules.hasOption(part) ? null : this._GetOptionFolders(definition).get(partTypeName) ?? null;
        if (where === null) return { palettes: [], palette: "", colors: [ null, null, null ], specularColors: [ null, null, null ], pattern: null };
        const root = this._dataMgr.GetGenericData().sexes.find(value => value.name === definition.sex).root;
        return this._dataMgr.GetPartPaletteData(where.base, root + where.path, where.variation, part.palette, part.colorVariation, where.colorVariant, part.secondaryPalette);
    }

    /**
     * The sculpt morphs a doll's body carries, or the fitting morphs, by group: each target of each mesh its morph step
     * bakes (`CjsAvatarDoll.GetMorphBake`), once baked, named as the mesh spells it with the generic's
     * `morphNameSuffix` cut; the archetypes' own targets left out (`CjsAvatarDataMgr.ListArchetypeMorphNames`). A morph
     * any body mesh carries (one a body carrier's, the generic head's or the brow carrier's slot built) is the body's; one only fitted
     * meshes carry (garments, hair) is in the generic's `sculptFittingGroup`. Each body morph not a sculpt control's
     * (`GetSculptControlData`) is in the first of the generic's `sculptGroups` whose pattern its name matches and whose
     * exclusion it does not. Names are in the bake's spelling, lower case (`CjsAvatarBuildMorph.namedWeights`), in the
     * order of their names as the meshes spell them.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string} group The group's name: one of `sculptGroups`, or `sculptFittingGroup`.
     * @returns {string[]} A new list.
     */
    ListMorphNames(definition, doll, group)
    {
        return this._ListMorphs(definition, doll, group).map(entry => entry.key);
    }

    /**
     * A doll's morphs of one group, as `ListMorphNames` lists them, each its name in the bake's spelling and its label:
     * the first group of the generic's `sculptMorphLabelPattern` in its name as the meshes spell it, its words split at
     * `sculptMorphLabelSeparator` and joined by `sculptMorphLabelJoin`; a name the pattern does not match is its own
     * label.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string} group The group's name: one of `sculptGroups`, or `sculptFittingGroup`.
     * @returns {CjsAvatarListEntry[]} New objects.
     */
    GetMorphListData(definition, doll, group)
    {
        const { sculptMorphLabelPattern, sculptMorphLabelSeparator, sculptMorphLabelJoin } = this._dataMgr.GetGenericData();
        const pattern = new RegExp(sculptMorphLabelPattern, "u");

        return this._ListMorphs(definition, doll, group).map(entry =>
        {
            const match = pattern.exec(entry.name);
            return { name: entry.key, label: match === null ? entry.name : match[1].split(sculptMorphLabelSeparator).join(sculptMorphLabelJoin) };
        });
    }

    /**
     * A doll's morphs of one group (`ListMorphNames`), in order.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string} group The group's name.
     * @returns {Array<{ key: string, name: string, body: boolean }>} The entries `_GetMorphNames` makes.
     */
    _ListMorphs(definition, doll, group)
    {
        const generic = this._dataMgr.GetGenericData(), morphs = this._GetMorphNames(definition, doll);
        if (group === generic.sculptFittingGroup) return Array.from(morphs.values()).filter(entry => !entry.body);

        const controlled = new Set(this.GetSculptControlData(definition, doll).flatMap(control => [ control.morph, control.negativeMorph ]));
        const groups = generic.sculptGroups.map(row => ({
            name: row.name, pattern: row.pattern === "" ? null : new RegExp(row.pattern, "u"), exclude: row.exclude === "" ? null : new RegExp(row.exclude, "u")
        }));
        const listed = [];
        for (const entry of morphs.values())
        {
            if (!entry.body || controlled.has(entry.key)) continue;
            const found = groups.find(row => (row.pattern === null || row.pattern.test(entry.name)) && (row.exclude === null || !row.exclude.test(entry.name)));
            if (found !== undefined && found.name === group) listed.push(entry);
        }
        return listed;
    }

    /**
     * The groups an editor lists a doll's morphs in, in order (the generic's `sculptGroups`, then its
     * `sculptFittingGroup` with `sculptFittingGroupTitle`), each its name and title. New objects.
     * @returns {CjsAvatarSculptGroupData[]}
     */
    GetSculptGroupData()
    {
        const generic = this._dataMgr.GetGenericData();
        const groups = generic.sculptGroups.map(group => ({ name: group.name, title: group.title }));
        groups.push({ name: generic.sculptFittingGroup, title: generic.sculptFittingGroupTitle });
        return groups;
    }

    /**
     * The whole-body sculpt controls a doll offers (the generic's `sculptControls`): each whose morphs its body carries
     * (`ListMorphNames`), as data rows. New objects.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {CjsAvatarSculptControlData[]}
     */
    GetSculptControlData(definition, doll)
    {
        const morphs = this._GetMorphNames(definition, doll), carried = name => name === "" || (morphs.has(name) && morphs.get(name).body);
        return this._dataMgr.GetGenericData().sculptControls.filter(control => carried(control.morph) && carried(control.negativeMorph))
            .map(control => ({ name: control.name, title: control.title, morph: control.morph, negativeMorph: control.negativeMorph }));
    }

    /**
     * Every morph target a doll's morph step has baked, by its name in the bake's spelling (`ListMorphNames`), the key
     * the bake found for it (`CjsAvatarBuildMorph.getTargetIndices`), sorted by its name as the meshes spell it (the
     * first mesh's spelling): whether a body mesh carries it.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {Map<string, { key: string, name: string, body: boolean }>}
     * @throws {Error} As `CjsAvatarBuildMorph.getTargetIndices` does, for a mesh the bake could not key.
     */
    _GetMorphNames(definition, doll)
    {
        const generic = this._dataMgr.GetGenericData(), suffix = new RegExp(generic.morphNameSuffix, "u");
        const archetypes = new Set(this._dataMgr.ListArchetypeMorphNames(definition.sex));

        // The body's meshes: those its step built into its carriers', head's and brow carrier's slots.
        const body = new Set();
        for (const name of this._GetBodySlotNames(definition, doll.build.rules))
        {
            const slot = doll.GetSlot(name);
            if (slot !== null) for (const value of slot.built) body.add(value);
        }

        const found = new Map();
        for (const path of doll.GetMorphBakePaths())
        {
            const morphs = doll.GetMorphBake(path);
            if (morphs.slot.built.length === 0) continue;
            const geometry = morphs.slot.built[0];
            for (const mesh of morphs.meshes)
            {
                if (geometry.GetMeshData(mesh.meshIndex) === null) continue;
                const targets = geometry.GetCMFData().meshes[mesh.meshIndex].morphTargets.targets;
                if (targets.length === 0) continue;

                const { keys } = CjsAvatarBuildMorph.getTargetIndices(morphs, targets, mesh);
                for (let i = 0; i < targets.length; i++)
                {
                    const key = keys[i];
                    if (archetypes.has(key)) continue;
                    if (!found.has(key)) found.set(key, { key, name: targets[i].name.replace(suffix, ""), body: false });
                    if (body.has(mesh)) found.get(key).body = true;
                }
            }
        }
        return new Map(Array.from(found).sort((a, b) => (a[1].name < b[1].name ? -1 : a[1].name > b[1].name ? 1 : 0)));
    }

    /**
     * The fitting weights a doll was built or last updated with (`CjsAvatarDoll.build`, the rules' fitting): each fitting
     * morph the worn items weight, by its name in the bake's spelling, and its weight. New objects.
     *
     * Ours: shown as a fitting slider's value where the sculpt names none.
     * @param {CjsAvatarDoll} doll The doll, built.
     * @returns {Array<{ name: string, weight: number }>}
     */
    GetFittingWeightData(doll)
    {
        const weights = doll.build.rules.fitting.weights;
        return Object.keys(weights).map(name => ({ name, weight: weights[name] }));
    }

    /**
     * The recipe format, as the catalogue's configuration declares the files it reads
     * (`CjsCharacterLibraryConfiguration`): a recipe entry, with its colours and shape weights, is DNA, not part data.
     * `kinds`: the `.prs` record, an envelope whose list's leading string is its `sex` and whose
     * mappings are its `modifiers`, `CjsCharacterRecipeModifier` records (`items`). `sourceLists`: the modifier's
     * list forms (`normalizeCharacterYamlValues`). A modifier's `colors` (the file writes it as Python repr text, which the character format reads as its list) takes two shapes (every `.prs` under
     * `res:/graphics/character/` and `res:/animation_gstate/`, build 3670638, 380 recipes): three RGBA tuples, one per
     * colour area (3990 entries); or, for an entry that names a `pattern`, the pattern's items as a patterned palette
     * writes them (20 entries, all garments and arms). `match`: the character recipes `listRecipes` lists.
     * @type {{ kinds: Object<string, object>, sourceLists: Object<string, Object<string, (string|string[]|object)>>, match: string }}
     */
    static recipeConfiguration = {
        kinds: { recipes: { className: "CjsCharacterRecipe", pdpType: CjsCharacterPdpType.RECIPE, envelope: true, items: "CjsCharacterRecipeModifier", leading: "sex", list: "modifiers" } },
        sourceLists: {
            CjsCharacterRecipeModifier: {
                colorvariation: "colorVariation",
                decaldata: "decalData",
                decalweight: "decalWeight",
                specularcolors: [ "specularColor1", "specularColor2", "specularColor3" ],
                colors: { list: "colors", pattern: [ "patternColor1", "patternColor2", "patternColor3", "patternAreaColor2", "patternAreaColor3", "patternTransform", "patternRotation" ] }
            }
        },
        tagNames: {},
        match: "res:/graphics/character/**/*.prs"
    };

    /**
     * Registers the recipe reader on the loading object's table: a `.prs` file (the extension of
     * `recipeConfiguration.match`) builds through `CjsCharacterObjectBuilder`, which reads it with the character format,
     * with `recipeConfiguration`. `CjsLibrary` calls it on every startup, once Blue's services are installed.
     *
     * The factory registers its own recipe extension, following Carbon's module-local extension registration
     * (`IBlueResMan.h:151`).
     * @returns {void}
     */
    static registerObjectBuilders()
    {
        const configuration = CjsAvatarFactory.recipeConfiguration;
        const extension = CjsCharacterObjectBuilder.getRouteExtension(configuration.match);
        const tagHandlers = createCharacterYamlTagHandlers(configuration.sourceLists, configuration.tagNames);
        CjsLoadingObject.registerObjectBuilder(extension, (bytes, context) =>
            new CjsCharacterObjectBuilder(bytes, "recipes", normalizeResourcePath(context.path), configuration, tagHandlers));
    }

    /**
     * A `.prs` recipe, as its typed record (`CjsCharacterRecipe`), read through Blue's resMan
     * (`registerObjectBuilders`). Each call answers the caller's own record, as every library answer is: the object
     * builder caches the file's parse, not its records. The record's `_pdpID` is its path, as the library gives one.
     * @param {string} path The file's canonical `res:` path.
     * @returns {Promise<CjsCharacterRecipe>} The record; a file that does not load rejects.
     */
    static async fetchRecipe(path)
    {
        const record = await blue.resMan.LoadObject(path);
        if (!record) throw new Error("Character recipe did not load: " + path);
        record._pdpID = path;
        return record;
    }

    /**
     * The shipped character recipes for a sex: the `.prs` files under the character root (`recipeConfiguration.match`;
     * the scenes' recipes are not characters) that name that sex (`sex`; a recipe that names none is left out),
     * sorted. Each recipe is read once (`fetchRecipe`); one that cannot be read is left out.
     * @param {"female"|"male"} sex The sex.
     * @returns {Promise<string[]>} The recipes' `res:` paths.
     */
    static async listRecipes(sex)
    {
        const found = [];
        for (const path of Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).sort())
        {
            let recipe;
            try { recipe = await CjsAvatarFactory.fetchRecipe(path); }
            catch { continue; }
            if (recipe.sex === sex) found.push(path);
        }
        return found;
    }

    /**
     * The shipped recipes for a sex, by `res:` path, sorted (`listRecipes`).
     *
     * Ours: asked of the avatar factory, which reads recipes.
     * @adapted the recipes are read through resMan, which answers a promise in the browser.
     * @param {string} sex The sex's name.
     * @returns {Promise<string[]>}
     */
    async ListRecipeNames(sex)
    {
        return CjsAvatarFactory.listRecipes(sex);
    }

    /**
     * The shipped recipes for a sex (`ListRecipeNames`), each its `res:` path (`name`, which `CjsAvatarController.Load`
     * takes) and its label: the first group of the generic's `recipeLabelPattern` in its path; a path the pattern does
     * not match is its own label.
     *
     * Ours: the labels are generic data.
     * @adapted the recipes are read through resMan, which answers a promise in the browser.
     * @param {string} sex The sex's name.
     * @returns {Promise<CjsAvatarListEntry[]>} New objects.
     */
    async GetRecipeListData(sex)
    {
        const pattern = new RegExp(this._dataMgr.GetGenericData().recipeLabelPattern, "u");
        return (await CjsAvatarFactory.listRecipes(sex)).map(path =>
        {
            const match = pattern.exec(path);
            return { name: path, label: match === null ? path : match[1] };
        });
    }

    /**
     * How far a free sculpt weight goes either way (the generic's `sculptRange`).
     * @returns {number}
     */
    GetSculptRangeData()
    {
        return this._dataMgr.GetGenericData().sculptRange;
    }

    /**
     * How a sculpt drag moves a location's morphs (the generic's `sculptDragScale` and `sculptDragAxes`), for
     * `CjsAvatarController.GetSculptDragWeightData`. New objects.
     * @returns {CjsAvatarSculptDragData}
     */
    GetSculptDragData()
    {
        const generic = this._dataMgr.GetGenericData();
        return {
            scale: generic.sculptDragScale,
            axes: generic.sculptDragAxes.map(axis => ({
                name: axis.name,
                direction: axis.direction,
                negativeDirection: axis.negativeDirection,
                drag: Array.from(axis.drag),
                oneModeDrag: Array.from(axis.oneModeDrag)
            }))
        };
    }

    /**
     * The range an editor offers each part value in (the generic's `partValueRanges`). New objects.
     * @returns {Array<{ name: string, min: number, max: number, step: number }>}
     */
    GetValueRangeData()
    {
        return this._dataMgr.GetGenericData().partValueRanges.map(range => ({ name: range.name, min: range.min, max: range.max, step: range.step }));
    }

    /**
     * The editor's sections for a definition, one per part type, in the generic's `sections` order (where the editor
     * lists them is `GetSectionMapData`): each section's row, its title for the definition's sex (`sexTitle`), whether
     * it is offered (`offered`: a section listed only while its part type offers an option, `availableOnly`,
     * is offered while `ListOptionNames` lists one for the definition's sex) and the fields it shows
     * (`GetSectionFieldData`), each its name, label and colour area. The records of a part type offered only while it
     * has options must be loaded (`LoadOptionData`), else it lists none; so must every part type's whose Item field
     * counts its options (`GetSectionFieldData`), else it counts only the items the definition's records loaded. New
     * objects.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {CjsAvatarSectionData[]}
     */
    GetSectionData(definition)
    {
        const generic = this._dataMgr.GetGenericData();
        return generic.sections.map(section => ({
            name: section.name,
            title: CjsAvatarFactory.sexTitle(section, definition.sex),
            neutral: section.neutral,
            availableOnly: section.availableOnly,
            colors: section.colors,
            offered: !section.availableOnly || this.ListOptionNames(definition.sex, section.name).length > 0,
            fields: this.GetSectionFieldData(definition, section.name)
        }));
    }

    /**
     * Where the editor lists a definition's sections (the generic's `sectionMap`), in the creator's order: each heading
     * its name, its title for the definition's sex (`sexTitle`) and its contents, nested as the map nests them; each row
     * its part type's section (`GetSectionData`), every section once. New objects.
     *
     * Ours: the creator's headings.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {CjsAvatarSectionNodeData[]}
     */
    GetSectionMapData(definition)
    {
        const generic = this._dataMgr.GetGenericData(), sections = this.GetSectionData(definition);
        const place = node =>
        {
            if (node.partType === "")
                return { name: node.name, title: CjsAvatarFactory.sexTitle(node, definition.sex), section: null, contents: node.contents.map(place) };
            const section = sections.find(entry => entry.name === node.partType);
            return { name: section.name, title: section.title, section, contents: [] };
        };
        return generic.sectionMap.map(place);
    }

    /**
     * The part types under one of the generic's section map headings (`sectionMap`), in the map's order, nested headings
     * included: the creator's "clothes" heading holds the outfit. Empty for a heading the map does not have.
     *
     * Ours: the creator's headings read as sets of part types, for the section values doors
     * (`CjsAvatarController.GetSectionValues`, `LoadSectionValues`).
     * @param {string} heading A heading's name, such as "clothes" or "hairAndHeadwear".
     * @returns {string[]} A new array.
     */
    GetSectionPartTypes(heading)
    {
        const types = [];
        const collect = node =>
        {
            if (node.partType !== "") types.push(node.partType);
            for (let i = 0; i < node.contents.length; i++) collect(node.contents[i]);
        };
        const find = nodes =>
        {
            for (let i = 0; i < nodes.length; i++)
            {
                if (nodes[i].partType === "" && nodes[i].name === heading)
                {
                    collect(nodes[i]);
                    return true;
                }
                if (find(nodes[i].contents)) return true;
            }
            return false;
        };
        find(this._dataMgr.GetGenericData().sectionMap);
        return types;
    }

    /**
     * A catalogue row's title for a sex: its `sexTitles` entry for the sex, else its `title`.
     * @param {CjsAvatarDataSection|CjsAvatarDataSectionNode} row The row.
     * @param {string} sex The sex's name.
     * @returns {string}
     */
    static sexTitle(row, sex)
    {
        const found = row.sexTitles.find(entry => entry.name === sex);
        return found === undefined ? row.title : found.value;
    }

    /**
     * The fields one part type's section shows for a definition: those its part type lists (`_ListSectionFieldRows`),
     * in its order, each with its row's label and colour area; a palette or colour field
     * (`CjsAvatarDataSectionField.colors`) only in a section that shows colour controls (`CjsAvatarDataSection.colors`),
     * and a field with choices only while it shows (`_IsFieldShown`). A field that counts a part type's options counts
     * those loaded (`LoadOptionData`), else the items the definition's records loaded. New objects.
     *
     * Ours: the fields are read from data.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The section's part type.
     * @returns {CjsAvatarSectionFieldData[]}
     */
    GetSectionFieldData(definition, partTypeName)
    {
        const part = definition.GetPart(partTypeName), fields = [];
        const colors = this._dataMgr.GetGenericData().sections.find(section => section.name === partTypeName).colors;
        for (const row of this._ListSectionFieldRows(partTypeName))
        {
            // A palette or colour field shows only in a section that shows colour controls.
            if (row.colors && !colors) continue;
            if (this._IsFieldShown(definition, partTypeName, part, row)) fields.push({ name: row.name, label: row.label, colorArea: row.colorArea });
        }
        return fields;
    }

    /**
     * The option a part of a part type worn with none takes: where the part type's section lists the `option` field
     * and that field does not show for want of choices (`_IsFieldShown`: the part type offers fewer options than the
     * row's `minimumChoices`), the first option it offers, so its switch alone wears it; else "", none. The part type's
     * options must be loaded (`LoadOptionData`).
     *
     * Ours: a section with one option has only its switch, which wears that option.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The part type's name.
     * @returns {string} The option's name, or "".
     */
    GetWornOptionData(definition, partTypeName)
    {
        const row = this._ListSectionFieldRows(partTypeName).find(entry => entry.name === "option");
        if (row === undefined || this._IsFieldShown(definition, partTypeName, definition.GetPart(partTypeName), row)) return "";
        const options = this.ListOptionNames(definition.sex, partTypeName);
        return options.length === 0 ? "" : options[0];
    }

    /**
     * The generic's `sectionFields` rows a part type's section lists, in its order: its own list
     * (`CjsAvatarDataPartType.sectionFields`), else the generic's `defaultSectionFields`.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarDataSectionField[]} The catalogue's rows, read only.
     */
    _ListSectionFieldRows(partTypeName)
    {
        const generic = this._dataMgr.GetGenericData(), partType = this._dataMgr.GetPartTypeData(partTypeName);
        const names = partType.sectionFields.length > 0 ? partType.sectionFields : generic.defaultSectionFields;
        return names.map(name => generic.sectionFields.find(entry => entry.name === name));
    }

    /**
     * Whether a section field shows for a part: a field with no choices always; one with choices
     * (`CjsAvatarDataSectionField.choices`) while the part is offered at least its row's `minimumChoices` of them
     * (`_CountFieldChoices`).
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The part type's name.
     * @param {?CjsAvatarPartSettings} part The definition's part, or null.
     * @param {CjsAvatarDataSectionField} row The field's row.
     * @returns {boolean}
     */
    _IsFieldShown(definition, partTypeName, part, row)
    {
        return row.choices === "" || this._CountFieldChoices(definition, partTypeName, part, row.choices) >= row.minimumChoices;
    }

    /**
     * How many choices a part is offered for a field (`CjsAvatarDataSectionField.Choices`): `options`, the options its
     * part type offers the definition's sex (`ListOptionNames`; a part type's must be loaded, `LoadOptionData`, else it
     * offers those of its loaded items); `tuckStates`, its option's tuck states (`ListTuckStateNames`), none for a part
     * type with no part, or a part with no option.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The part type's name.
     * @param {?CjsAvatarPartSettings} part The definition's part, or null.
     * @param {string} choices The field's choices.
     * @returns {number}
     * @throws {Error} For choices no rule here counts.
     */
    _CountFieldChoices(definition, partTypeName, part, choices)
    {
        const Choices = CjsAvatarDataSectionField.Choices;
        if (choices === Choices.options) return this.ListOptionNames(definition.sex, partTypeName).length;
        if (choices !== Choices.tuckStates) throw new Error("Avatar factory: no count of the section field choices " + choices);
        return part === null || part.option === "" ? 0 : this.ListTuckStateNames(definition.sex, partTypeName, part.option).length;
    }

    /**
     * The uniform scale a new definition takes (the generic's `defaultScale`; `CjsAvatarDefinition.scale`).
     * @returns {number}
     */
    GetDefaultScaleData()
    {
        return this._dataMgr.GetGenericData().defaultScale;
    }

    /**
     * The light set a stage lists its rigs from and the rig it starts with and its reset puts back (the generic's
     * `defaultLightSet` and `defaultLightRig`), and the stage's own sun, ambient and clear colour (`stageAmbientColor`,
     * `stageSunDirection`, `stageSunDiffuseColor`, `stageSunSpecularColor`, `stageClearColor`) and reflection map
     * (`stageReflectionMap`). A new object, its arrays new.
     * @returns {CjsAvatarDefaultLightData}
     */
    GetDefaultLightData()
    {
        const generic = this._dataMgr.GetGenericData();
        return {
            set: generic.defaultLightSet,
            rig: generic.defaultLightRig,
            ambientColor: Array.from(generic.stageAmbientColor),
            sunDirection: Array.from(generic.stageSunDirection),
            sunDiffuseColor: Array.from(generic.stageSunDiffuseColor),
            sunSpecularColor: Array.from(generic.stageSunSpecularColor),
            clearColor: Array.from(generic.stageClearColor),
            reflectionMap: generic.stageReflectionMap
        };
    }

    /**
     * Where the characters on a stage stand and the names a host gives them (the generic's `stagePlaces` and
     * `stageCharacterNames`): each place its x and z in metres and its heading about +Y in degrees, in the order a host
     * fills them, their count the most characters the stage holds. A new object, its arrays new.
     * @returns {CjsAvatarStageCharacterData}
     */
    GetStageCharacterData()
    {
        const generic = this._dataMgr.GetGenericData();
        return {
            places: generic.stagePlaces.map(place => Array.from(place)),
            names: generic.stageCharacterNames.slice()
        };
    }

    /**
     * The shadow map size, in pixels, a stage's scene takes for a shadow quality (the generic's `stageShadowSizes`); 0
     * casts no shadows.
     * @param {string} name The quality's `CjsAvatarShadowQuality` member name.
     * @returns {number}
     * @throws {Error} For a quality the generic gives no size.
     */
    GetShadowSizeData(name)
    {
        const entry = this._dataMgr.GetGenericData().stageShadowSizes.find(row => row.name === name);
        if (entry === undefined) throw new Error("Avatar factory: the generic gives no shadow size for " + name);
        return entry.value;
    }

    /**
     * A light set's rigs, each its `res:` path and label, asked of the catalogue (`CjsAvatarDataMgr.GetLightListData`).
     * @param {string} set The light set's name.
     * @returns {CjsAvatarListEntry[]}
     * @throws {Error} For a set the generic does not name, or a rig whose path its `lightLabelPattern` does not match.
     */
    GetLightListData(set)
    {
        return this._dataMgr.GetLightListData(set);
    }

    /**
     * Has the catalogue read the named light rigs (`CjsAvatarDataMgr.LoadLightData`).
     * @adapted the catalogue reads through resMan, which answers a promise in the browser.
     * @param {string[]} names The rigs' `res:` paths.
     * @returns {Promise<boolean>} Whether every named rig loaded.
     */
    async LoadLightData(names)
    {
        return this._dataMgr.LoadLightData(names);
    }

    /**
     * A light rig, read, asked of the catalogue (`CjsAvatarDataMgr.GetLightData`): a new rig whose `lights` the caller
     * adds to its scene.
     * @param {string} name The rig's `res:` path.
     * @returns {CjsCharacterLightRig}
     * @throws {Error} For a rig not read (`LoadLightData`).
     */
    GetLightData(name)
    {
        return this._dataMgr.GetLightData(name);
    }

    /**
     * The backdrops, each its name and label, asked of the catalogue (`CjsAvatarDataMgr.GetBackdropListData`).
     * @returns {CjsAvatarListEntry[]}
     */
    GetBackdropListData()
    {
        return this._dataMgr.GetBackdropListData();
    }

    /**
     * One backdrop, asked of the catalogue (`CjsAvatarDataMgr.GetBackdropData`): its name, texture and thumbnail paths.
     * @param {string} name The backdrop's name.
     * @returns {?{ name: string, path: string, thumbnail: ?string }} A copy; null for a name the catalogue does not list.
     */
    GetBackdropData(name)
    {
        return this._dataMgr.GetBackdropData(name);
    }

    /**
     * The reflection maps, each its `res:` path and label, asked of the catalogue (`CjsAvatarDataMgr.GetReflectionListData`).
     * @returns {CjsAvatarListEntry[]}
     */
    GetReflectionListData()
    {
        return this._dataMgr.GetReflectionListData();
    }

    /**
     * The variable-store names a stage's scene publishes its reflection map under (the generic's
     * `stageReflectionVariables`). A new list.
     * @returns {string[]}
     */
    ListReflectionVariableNames()
    {
        return Array.from(this._dataMgr.GetGenericData().stageReflectionVariables);
    }

    /**
     * The placement a backdrop takes where a call names none, and the fit and wrap names a placement may give, each its
     * name and label, for a background panel (the generic's `backdropFit`, `backdropWrap`, `backdropOffset`,
     * `backdropScale`, `backdropColor`, `backdropFits` and `backdropWraps`, labelled by `backdropFitLabels` and
     * `backdropWrapLabels`; a name they do not label is its own label). New arrays.
     * @returns {CjsAvatarBackdropPlacementData}
     */
    GetBackdropPlacementData()
    {
        const generic = this._dataMgr.GetGenericData();
        return {
            fit: generic.backdropFit,
            wrap: generic.backdropWrap,
            offset: Array.from(generic.backdropOffset),
            scale: Array.from(generic.backdropScale),
            color: Array.from(generic.backdropColor),
            fits: generic.backdropFits.map(entry => ({ name: entry.name, label: CjsAvatarFactory._label(generic.backdropFitLabels, entry.name) })),
            wraps: generic.backdropWraps.map(entry => ({ name: entry.name, label: CjsAvatarFactory._label(generic.backdropWrapLabels, entry.name) }))
        };
    }

    /**
     * The avatar's debug modes, for a debug menu, each its name, its label and its value of `CjsAvatar.DebugMode` (the
     * generic's `debugModes`, labelled by `debugModeLabels`; a name they do not label is its own label). New objects.
     * @returns {Array<{ name: string, label: string, value: number }>}
     */
    GetDebugModeListData()
    {
        const generic = this._dataMgr.GetGenericData();
        return generic.debugModes.map(entry => ({ name: entry.name, label: CjsAvatarFactory._label(generic.debugModeLabels, entry.name), value: entry.value }));
    }

    /**
     * A name's label among named labels (the generic's label rows); a name they do not label is its own label.
     * @param {Array<{ name: string, value: string }>} labels The labels, each a name and its label.
     * @param {string} name The name.
     * @returns {string}
     */
    static _label(labels, name)
    {
        const found = labels.find(entry => entry.name === name);
        return found === undefined ? name : found.value;
    }

    /**
     * A new backdrop that applies the generic's backdrop values (`CjsAvatarBackdrop.Setup`). The controller holds one
     * (`CjsAvatarController.SetBackdrop`).
     * @returns {CjsAvatarBackdrop}
     */
    CreateBackdrop()
    {
        const backdrop = new CjsAvatarBackdrop();
        backdrop.Setup(this._dataMgr.GetGenericData());
        return backdrop;
    }

    /**
     * A sex's animation layers, read (`LoadAnimation`), for an animation panel, asked of the catalogue
     * (`CjsAvatarDataMgr.GetAnimationListData`): each layer's title and row, its default clip, the graph parameter its
     * weight is, its default weight, and its clip choices with their labels.
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarAnimationListEntry[]} New objects.
     * @throws {Error} For a sex whose layers are not read.
     */
    GetAnimationListData(sex)
    {
        return this._dataMgr.GetAnimationListData(sex);
    }

    /**
     * A sex's movement, read (`LoadAnimation`), asked of the catalogue (`CjsAvatarDataMgr.GetMovementData`): the states
     * its character can be in, in the order its controller's state variable numbers them, its sequences, the
     * controller's variable names, and the sequences a save and a load play. Null for a sex whose movement is not read.
     * @param {string} sex The sex's name.
     * @returns {import("./data/CjsAvatarDataMgr.js").CjsAvatarMovementData|null} A copy.
     */
    GetMovementData(sex)
    {
        return this._dataMgr.GetMovementData(sex);
    }

    /**
     * What a part's chosen palettes do when its option changes (`CjsAvatarDataPartType.optionPalette`), whether its
     * part type has a secondary palette, and the secondary palette it takes then (`secondaryPaletteFallback`), for the
     * controller's option edit.
     * @param {string} partTypeName The part type's name.
     * @returns {{ optionPalette: string, secondaryPalettes: boolean, secondaryPaletteFallback: string }}
     */
    GetOptionPaletteData(partTypeName)
    {
        const partType = this._dataMgr.GetPartTypeData(partTypeName);
        return { optionPalette: partType.optionPalette, secondaryPalettes: partType.secondaryPalettes, secondaryPaletteFallback: partType.secondaryPaletteFallback };
    }

    /**
     * Reads a `.prs` recipe into a new definition. The sex is the recipe's, else the one given; the catalogue's default
     * DNA keys are the sexes it knows. A recipe holds no scale, so the definition takes the generic's `defaultScale`. Each entry is resolved through the catalogue (`_ReadRecipeEntry`): the part type
     * whose category holds its path, and the option it selects. A part type takes the last entry for it. Then each
     * part type the sex's default DNA or the recipe names gets a part: its default's values with its entry's values
     * over them, unless the default is not overridable. An entry no part applies is kept in the definition's
     * `modifiers` and logged; the rest of the recipe reads. A kept entry below the utility-shape folder that names no utility shape is not
     * checked here: the fitting throws for it, as it does for a metadata entry (`CjsAvatarRules.fitting`).
     *
     * Modelled on: `EveSOF::CreateDna` (`EveSOF.cpp:576-589`), which reads a DNA against the data manager and logs what
     * it cannot find (`EveSOFDNA.cpp:235-302`).
     * @adapted the recipe and the records its entries name load through resMan, which answers a promise in the browser.
     * @param {string} path The recipe's `res:` path, read through resMan (`fetchRecipe`).
     * @param {string} [sex=""] The sex, for a recipe that names none.
     * @returns {Promise<CjsAvatarDefinition>}
     * @throws {Error} For a recipe and a call that name no sex the catalogue knows.
     */
    async ReadRecipe(path, sex = "")
    {
        const recipe = await CjsAvatarFactory.fetchRecipe(path);
        const generic = this._dataMgr.GetGenericData();
        const recipeSex = recipe.sex || sex;
        if (!Object.hasOwn(generic.defaults, recipeSex)) throw new Error("The recipe " + path + " names no sex the catalogue knows, and none was given");

        const definition = new CjsAvatarDefinition();
        definition.sex = recipeSex;
        definition.scale = generic.defaultScale;
        const root = generic.sexes.find(value => value.name === recipeSex).root;

        // Each entry over its part type; the last for a part type applies, and an earlier one is kept.
        const edits = new Map(), options = new Map();
        for (const entry of recipe.modifiers)
        {
            const edit = await this._ReadRecipeEntry(path, root, recipeSex, entry, generic.defaultVariation, options);
            if (edit === null)
            {
                definition.modifiers.push(entry);
                continue;
            }

            const previous = edits.get(edit.partType);
            if (previous !== undefined)
            {
                CcpLog.CCP_LOGWARN("Avatar recipe %s: a later entry for %s replaces %s; kept", path, edit.partType, previous.entry.path);
                definition.modifiers.push(previous.entry);
            }
            edits.set(edit.partType, { entry, values: edit.values });
        }

        // The sex's default DNA first, then each part type's entry over its default.
        const defaults = generic.defaults[recipeSex].parts;
        for (const name of new Set([ ...Object.keys(defaults), ...edits.keys() ]))
        {
            const base = defaults[name] ?? {}, edit = edits.get(name);
            let values = base;
            if (edit !== undefined && base.overridable === false)
            {
                CcpLog.CCP_LOGWARN("Avatar recipe %s: %s is not overridable; %s kept", path, name, edit.entry.path);
                definition.modifiers.push(edit.entry);
            }
            else if (edit !== undefined) values = { ...base, ...edit.values };

            definition.SetPart(name, CjsAvatarPart.from(values));
        }
        return definition;
    }

    /**
     * Resolves one recipe entry through the catalogue. Its part type is the one whose category holds its folder. Its
     * option: for the archetype, its folder below the root, when that is a foundation the sex is offered
     * (`CjsAvatarDataMgr.HasOptionData`, as `SetOption` checks one), so an archetype
     * the foundation refuses is kept and the sex's default archetype stays; otherwise among the part type's options
     * (`CjsAvatarDataMgr.GetOptionData`): for a part type whose options are `.type`s, the first (by path) that names
     * the entry's folder and variation and, where it names a colour variant, the entry's colour variation; otherwise
     * the item that is its folder. With no option: an entry
     * naming its part type's bare state turns the part off, and an entry of a part type that takes a recipe option
     * names its folder and variation when the catalogue has that folder. The entry's folder, variation and colour
     * variation are read in lower case once, as the catalogue decodes res paths and options, and compared as they are.
     * The entry's weight, when above zero, its own three colours and their specular colours, or else its colour
     * variation, go with it. Null, logged, for an entry with no part type or no option.
     * @adapted the catalogue's records load through resMan, which answers a promise in the browser.
     * @param {string} path The recipe's `res:` path, for the log.
     * @param {string} root The sex's paper doll root.
     * @param {string} sex The sex's name.
     * @param {CjsCharacterRecipeModifier} entry The entry.
     * @param {string} defaultVariation The variation an empty one stands for.
     * @param {Map<string, CjsAvatarOption[]>} options Each part type's options read so far by this recipe.
     * @returns {Promise<CjsAvatarRecipeEdit|null>}
     */
    async _ReadRecipeEntry(path, root, sex, entry, defaultVariation, options)
    {
        // The entry decoded once, as it is read: its folder, variation and colour variation in lower case, as the
        // catalogue decodes res paths and its options (`CjsAvatarDataMgr.decodeType`).
        const lower = entry.path.toLowerCase(), variation = entry.variation.toLowerCase(), colorVariation = entry.colorVariation.toLowerCase();
        const name = root + lower;
        const partTypeName = this._dataMgr.GetPartTypeName(name);
        if (partTypeName === "")
        {
            CcpLog.CCP_LOGWARN("Avatar recipe %s: %s is in no part type; kept", path, entry.path);
            return null;
        }
        const partType = this._dataMgr.GetPartTypeData(partTypeName);

        let option = null;
        if (partType.archetype)
        {
            // A foundation the sex is offered, as `SetOption` takes one (`HasOptionData`). The bloodline heads say which,
            // so they load first, as `LoadOptionData` loads them.
            await this._dataMgr.LoadPartData(this._dataMgr.ListFolderNames(root + this._dataMgr.GetGenericData().bloodlineHeadFolder));
            if (this._dataMgr.HasOptionData(sex, partTypeName, lower)) option = lower;
        }
        else
        {
            const listed = await this._GetOptions(sex, partTypeName, partType, options), wanted = variation || defaultVariation;
            const found = partType.options === CjsAvatarDataPartType.Options.type
                ? listed.find(value => value.part === lower && (value.variation || defaultVariation) === wanted
                    && (!value.colorVariant || value.colorVariant === colorVariation))
                : listed.find(value => value.part === lower);
            if (found !== undefined) option = found.name;
        }

        if (partType.archetype && option !== null) return { partType: partTypeName, values: CjsAvatarFactory._EntryValues(entry, { option }) };

        if (option === null && partType.nudeSuffix !== "" && lower.endsWith(partType.nudeSuffix)) return { partType: partTypeName, values: { enabled: false } };

        if (option === null && !(partType.recipeOption && await this._dataMgr.LoadPartData([ name ])))
        {
            CcpLog.CCP_LOGWARN("Avatar recipe %s: no %s option presets %s (variation '%s', colour variation '%s'); kept",
                path, partTypeName, entry.path, entry.variation, entry.colorVariation);
            return null;
        }

        const values = option === null
            ? { enabled: true, option: "", recipePath: lower, recipeVariation: variation }
            : { enabled: true, option };
        return { partType: partTypeName, values: CjsAvatarFactory._EntryValues(entry, values) };
    }

    /**
     * Adds an entry's weight and colours to its part values: its weight when above zero; its own three colours and
     * their specular colours, which then win over a palette; or else its colour variation. A pattern's own colours and
     * a colour list of another length are logged and not carried.
     * @param {CjsCharacterRecipeModifier} entry The entry.
     * @param {Object<string, *>} values The part values so far.
     * @returns {Object<string, *>} The same values.
     */
    static _EntryValues(entry, values)
    {
        if (entry.weight > 0) values.weight = entry.weight;

        if (entry.pattern !== "") CcpLog.CCP_LOGNOTICE("Avatar recipe entry %s: the pattern %s's own colours are not carried", entry.path, entry.pattern);
        if (entry.colors.length === 3)
        {
            values.customColors = true;
            values.color1 = Array.from(entry.colors[0]);
            values.color2 = Array.from(entry.colors[1]);
            values.color3 = Array.from(entry.colors[2]);
            values.specularColor1 = Array.from(entry.specularColor1);
            values.specularColor2 = Array.from(entry.specularColor2);
            values.specularColor3 = Array.from(entry.specularColor3);
        }
        else
        {
            if (entry.colors.length !== 0) CcpLog.CCP_LOGNOTICE("Avatar recipe entry %s: %d colours, not one per area; not carried", entry.path, entry.colors.length);
            values.colorVariation = entry.colorVariation;
        }
        return values;
    }

    /**
     * One part type's options for a sex (`CjsAvatarDataMgr.GetOptionData`); a part type whose options are `.type`s has
     * its `.type`s loaded through the catalogue first (`LoadOptionTypeData`). Read once per recipe.
     * @adapted the catalogue's records load through resMan, which answers a promise in the browser.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {Map<string, CjsAvatarOption[]>} options The options read so far, by part type.
     * @returns {Promise<CjsAvatarOption[]>}
     */
    async _GetOptions(sex, partTypeName, partType, options)
    {
        if (!options.has(partTypeName))
        {
            if (partType.options === CjsAvatarDataPartType.Options.type) await this._dataMgr.LoadOptionTypeData(sex, partTypeName);
            options.set(partTypeName, this._dataMgr.GetOptionData(sex, partTypeName));
        }
        return options.get(partTypeName);
    }

    /**
     * Where each part's option is (`CjsAvatarDataMgr.GetOptionFolderData`), for every part that names one
     * (`CjsAvatarRules.hasOption`) except the archetype, which is the foundation. The `.type`s must be loaded.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Map<string, ?CjsAvatarOptionFolder>} By part type name, in the definition's order; null for a `.type`
     *   option the catalogue holds no `.type` for.
     */
    _GetOptionFolders(definition)
    {
        const folders = new Map();
        for (const partTypeName of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(partTypeName);
            if (this._dataMgr.GetPartTypeData(partTypeName).archetype || !CjsAvatarRules.hasOption(part)) continue;
            folders.set(partTypeName, this._dataMgr.GetOptionFolderData(definition.sex, partTypeName, part.option, part.recipePath, part.recipeVariation));
        }
        return folders;
    }

    /**
     * The records the paper doll rules read beyond a definition's items, each with the variation its dependants are
     * read for: each part's option folder and, where the catalogue lists one, its variation's folder; each nude body
     * carrier's folder; and each body piece's folder.
     * @param {string} root The sex's paper doll root.
     * @param {Map<string, ?CjsAvatarOptionFolder>} options Where each part's option is (`_GetOptionFolders`).
     * @returns {Array<{ name: string, variation: string }>}
     */
    _GetRuleFolders(root, options)
    {
        const folders = [];
        for (const where of options.values())
        {
            if (where === null) continue;
            folders.push({ name: where.base, variation: where.variation });
            const own = where.base + "/" + where.variation;
            if (where.variation !== "" && this._dataMgr.HasFolderData(own)) folders.push({ name: own, variation: where.variation });
        }

        const generic = this._dataMgr.GetGenericData();
        for (const carrier of generic.bodyCarriers) folders.push({ name: root + carrier.path, variation: "" });
        for (const name of this._GetBodyPieces(generic, root)) folders.push({ name, variation: "" });
        return folders;
    }

    /**
     * The dependant folders the records of `_GetRuleFolders` name in their metadata (`dependantModifiers`, decoded by the
     * catalogue, `CjsAvatarDataMgr.GetPartMetadataData`), and each one's folder for the owner's variation, where the
     * catalogue lists them. The rule folders must be loaded.
     * @param {string} root The sex's paper doll root.
     * @param {Array<{ name: string, variation: string }>} folders The rule folders.
     * @returns {string[]} The dependant folders' names.
     */
    _GetDependantFolders(root, folders)
    {
        const names = new Set();
        for (const { name, variation } of folders)
        {
            const metadata = this._dataMgr.HasPartData(name) ? this._dataMgr.GetPartMetadataData(name) : null;
            if (metadata === null) continue;
            for (const modifier of metadata.dependantModifiers)
            {
                const folder = root + modifier.path;
                if (!this._dataMgr.HasFolderData(folder)) continue;
                names.add(folder);
                if (variation !== "" && this._dataMgr.HasFolderData(folder + "/" + variation)) names.add(folder + "/" + variation);
            }
        }
        return Array.from(names);
    }

    /**
     * The body pieces a garment can ask for: the model folders of each of the generic's garment dependant categories,
     * in category order.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @param {string} root The sex's paper doll root.
     * @returns {string[]} The folders' names.
     */
    _GetBodyPieces(generic, root)
    {
        return generic.bodyCarrierGarmentDependants.flatMap(category => this._dataMgr.ListModelFolderNames(root + category.str));
    }

    /**
     * Reads what the paper doll rules apply to a definition from the catalogue, its records loaded (`LoadRecords`):
     * the generic, every part type's rules in the catalogue's order, where each option is, the decoded metadata of
     * every folder the rules read that the catalogue holds, the sex's body carriers, the definition's kept recipe
     * entries that are utility shapes (`GetRecipeShapeData`), how much each part's model copies each nude carrier's
     * (`_GetMeshCopies`), and the foundation's brow carrier's folder (`GetBrowCarrierData`). The records are the
     * catalogue's own, which the rules read and never change. The covers are empty: the static data that held each
     * item's covers is not read, as only tables the SDE publishes get a reader.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {CjsAvatarRulesData}
     * @throws {Error} For a body carrier's metadata entry no rule reads (`GetBodyCarrierData`).
     */
    ReadRulesData(definition)
    {
        const generic = this._dataMgr.GetGenericData();
        const root = generic.sexes.find(value => value.name === definition.sex).root;

        const partTypes = new Map();
        for (const name of this._dataMgr.ListPartTypeNames()) partTypes.set(name, this._dataMgr.GetPartTypeData(name));

        const options = this._GetOptionFolders(definition);
        const folders = this._GetRuleFolders(root, options);
        const metadata = new Map();
        for (const name of [ ...folders.map(folder => folder.name), ...this._GetDependantFolders(root, folders) ])
        {
            if (this._dataMgr.HasPartData(name)) metadata.set(name, this._dataMgr.GetPartMetadataData(name));
        }
        const carriers = this._dataMgr.GetBodyCarrierData(definition.sex);
        return {
            generic, partTypes, options, metadata, carriers,
            covers: new Map(),
            recipeShapes: this._dataMgr.GetRecipeShapeData(definition.modifiers),
            copies: this._GetMeshCopies(options, carriers, root).filter(copy => copy.share !== null),
            browCarrier: this._dataMgr.GetBrowCarrierData(this._GetFoundation(definition)).part
        };
    }

    /**
     * Each pair of a model and a nude body carrier's model a build can draw together, with how much the first copies
     * the carrier's (`CjsAvatarDataMgr.GetMeshCopyData`; null until `LoadModels` measured it): every part whose step
     * draws its model (`partModels`) and has one, and every garment's own body piece (a carrier with `garment`),
     * against every carrier that is not a garment's own body piece.
     * @param {Map<string, ?CjsAvatarOptionFolder>} options Where each part's option is (`_GetOptionFolders`).
     * @param {CjsAvatarBodyCarrier[]} carriers The sex's body carriers.
     * @param {string} root The sex's paper doll root.
     * @returns {Array<{ owner: string, carrier: string, model: string, carrierModel: string, share: ?number }>} The
     *   part type or the body piece's path, the carrier's path, both models' `res:` paths and the share.
     */
    _GetMeshCopies(options, carriers, root)
    {
        const owners = [], nude = carriers.filter(carrier => !carrier.garment);
        for (const step of this._dataMgr.GetGenericData().buildOrder)
        {
            if (!step.partModels) continue;
            for (const owner of step.partTypes)
            {
                const where = options.get(owner);
                if (where !== undefined && where !== null) owners.push({ owner, model: this._dataMgr.GetPartModelData(where.base, where.variation) });
            }
        }
        for (const piece of carriers) if (piece.garment) owners.push({ owner: piece.path, model: this._dataMgr.GetPartModelData(root + piece.path, "") });

        const copies = [];
        for (const { owner, model } of owners)
        {
            if (model === "" || !this._dataMgr.HasModelData(model)) continue;
            for (const carrier of nude)
            {
                const carrierModel = this._dataMgr.GetPartModelData(root + carrier.path, "");
                if (!this._dataMgr.HasModelData(carrierModel)) continue;
                copies.push({ owner, carrier: carrier.path, model, carrierModel, share: this._dataMgr.GetMeshCopyData(model, carrierModel) });
            }
        }
        return copies;
    }

    /**
     * Runs the paper doll rules over a definition whose records are loaded: reads what they apply from the catalogue
     * (`ReadRulesData`), then `CjsAvatarRules.apply`, leaving out the parts that failed to build. The definition is not
     * changed. The build runs it first.
     *
     * Modelled on: `EveSOF::BuildFromDNA` reading its data manager before its `Setup*` sections (`EveSOF.cpp:576-589`).
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string[]} [excluded] The part types whose parts failed to build (`_GetFailedParts`).
     * @returns {CjsAvatarRulesResult}
     */
    ApplyRules(definition, excluded = [])
    {
        return CjsAvatarRules.apply(definition, this.ReadRulesData(definition), excluded);
    }

    /**
     * A new definition of a sex's default DNA: each part type its defaults name, with their values, at the generic's
     * `defaultScale`. A character built from it is the sex's default character, as `ReadRecipe` lays a recipe over the
     * same defaults.
     *
     * Modelled on: `EveSOF::Build` (`EveSOF.cpp:596-603`), which makes a DNA from a hull's, faction's and race's names
     * and builds from it.
     * @param {string} sex The sex's name.
     * @returns {CjsAvatarDefinition}
     * @throws {Error} For a sex the catalogue has no default DNA for.
     */
    ReadDefault(sex)
    {
        const generic = this._dataMgr.GetGenericData();
        if (!Object.hasOwn(generic.defaults, sex)) throw new Error("The catalogue has no default DNA for the sex " + sex);

        const definition = new CjsAvatarDefinition();
        definition.sex = sex;
        definition.scale = generic.defaultScale;
        const defaults = generic.defaults[sex].parts;
        for (const name of Object.keys(defaults)) definition.SetPart(name, CjsAvatarPart.from(defaults[name]));
        return definition;
    }

    /**
     * Has the catalogue load every record a definition's parts name, so the build that follows is synchronous: the
     * `.type`s of each part type whose options are `.type`s (`LoadOptionTypeData`; its options are read from them), the
     * folder a part's recipe option names, and each chosen option's part folder (`GetOptionFolderData`); then the
     * folders each part's palettes are read from (`LoadPartPaletteData`); then what the paper doll rules read
     * (`_GetRuleFolders`, then `_GetDependantFolders`); then the foundation's records (`LoadFoundationData`) and the
     * archetype's sculpt limits (`LoadSculptLimitData`); then the sex's eyelash folder. The models follow (`LoadModels`).
     * @adapted the catalogue loads through resMan, which answers a promise in the browser.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Promise<boolean>} Whether every record loaded; one that did not is logged by the catalogue.
     */
    async LoadRecords(definition)
    {
        const generic = this._dataMgr.GetGenericData();
        const root = generic.sexes.find(value => value.name === definition.sex).root;

        // A `.type` part type's options are its `.type`s, which say which item offers each; only worn items load whole.
        const names = [], types = [];
        for (const partTypeName of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(partTypeName);
            if (this._dataMgr.GetPartTypeData(partTypeName).options === CjsAvatarDataPartType.Options.type)
            {
                types.push(this._dataMgr.LoadOptionTypeData(definition.sex, partTypeName));
            }
            if (part.recipePath !== "") names.push(root + part.recipePath);
        }
        let loaded = (await Promise.all([ this._dataMgr.LoadPartData(names), ...types ])).every(value => value);

        // Each chosen option's part folder; the one a `.type` names may lie outside its part type's items.
        const named = [];
        for (const partTypeName of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(partTypeName);
            if (part.option === "" || this._dataMgr.GetPartTypeData(partTypeName).archetype) continue;
            const where = this._dataMgr.GetOptionFolderData(definition.sex, partTypeName, part.option, "", "");
            if (where !== null) named.push(where.base);
        }
        if (!await this._dataMgr.LoadPartData(named)) loaded = false;

        // The folders each part's palettes are read from: an accessory's metadata, a category's shared colours.
        const options = this._GetOptionFolders(definition);
        for (const where of options.values())
        {
            if (where !== null && !await this._dataMgr.LoadPartPaletteData(where.base, root + where.path, where.variation)) loaded = false;
        }

        // What the paper doll rules read: the option and carrier folders, then the dependants their metadata names.
        const folders = this._GetRuleFolders(root, options);
        if (!await this._dataMgr.LoadPartData(folders.map(folder => folder.name))) loaded = false;
        if (!await this._dataMgr.LoadPartData(this._GetDependantFolders(root, folders))) loaded = false;

        const archetype = this._GetArchetypePath(definition, root);
        if (!await this._dataMgr.LoadFoundationData(definition.sex, archetype)) loaded = false;
        if (!await this._dataMgr.LoadSculptLimitData(definition.sex, archetype)) loaded = false;

        const lashes = this._dataMgr.GetEyelashData(definition.sex);
        if (!await this._dataMgr.LoadPartData([ lashes.partName ])) loaded = false;
        return loaded;
    }

    /**
     * Has the catalogue load every model a build of a definition draws (`_GetModelPaths`), its records loaded
     * (`LoadRecords`), so the build is synchronous. A part whose model fails is left out of the rules' outfit, which can
     * show what it occluded, so the models are read again for the outfit without it, until no worn part fails. Then the
     * catalogue measures how much each part's model and each garment body piece's copies each nude carrier's
     * (`CjsAvatarDataMgr.LoadMeshCopyData`), which the rules read as they read the failures (`_GetMeshCopies`).
     * @adapted the catalogue loads through resMan, which answers a promise in the browser.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Promise<boolean>} Whether every model loaded; one that did not is logged by resMan.
     * @throws {Error} For an archetype the catalogue does not offer (`GetFoundationData`).
     */
    async LoadModels(definition)
    {
        let loaded = true, rules;
        const excluded = [];
        for (;;)
        {
            rules = this.ApplyRules(definition, excluded);
            if (!await this._dataMgr.LoadModelData(this._GetModelPaths(definition, rules))) loaded = false;
            const failed = this._GetFailedParts(definition, rules);
            if (failed.length === 0) break;
            for (const failure of failed) excluded.push(failure.name);
        }

        // How much each part's model and body piece copies each nude carrier's, which the rules read
        // (`CjsAvatarRules.carrierCopied`, `carrierReplaced`).
        // Every carrier's model is loaded, shown or not, so what the copies hide needs no further model.
        const generic = this._dataMgr.GetGenericData(), root = generic.sexes.find(value => value.name === definition.sex).root;
        const copies = this._GetMeshCopies(this._GetOptionFolders(definition), this._dataMgr.GetBodyCarrierData(definition.sex), root);
        await this._dataMgr.LoadMeshCopyData(copies.filter(copy => copy.share === null).map(copy => ({ model: copy.model, carrier: copy.carrierModel })));
        return loaded;
    }

    /**
     * Builds a definition into an empty doll, its records and models loaded (`LoadRecords`, `LoadModels`): runs the paper doll rules
     * without the parts whose models failed (`_GetFailedParts`, until none is left in the outfit), reads what the build
     * steps apply from the catalogue (`ReadBuildData`), then runs each build step of the generic's `buildOrder` through
     * its registered build class, hands the parts' bake layers to the compositor (`CjsAvatarBuildLayer.compose`) and
     * binds the composed outputs to the areas that sample them (`CjsAvatarBuildLayer.bind`), and hands the doll the
     * generic its debug draw reads (`CjsAvatarDoll.SetDebugData`). The doll keeps what it was
     * built from (`CjsAvatarDoll.build`, with the read record its steps' `reads` name, `_GetReads`), so every later edit
     * but a sex change updates it in place (`UpdateSlots`).
     * Every resource is named by path on the objects built; the doll and those objects request them through resMan.
     *
     * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-308)
     * Its data read, its object's class chosen by the hull's `buildClass` (`EveSOF.cpp:639-680`) and its `Setup*`
     * sections in order. Ours: the steps and the class of each are data (`CjsAvatarDataBuildStep`).
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDoll} doll The doll to fill.
     * @param {number} [sceneInputs] The scene inputs the character's holder supplies (`CjsAvatar.SceneInputs`); the
     *   interior scene's by default, which keeps the shipped effects.
     * @returns {void}
     */
    BuildFromDefinition(definition, doll, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        const archetype = this.GetArchetypeName();
        const { rules, failures } = this._ApplyBuildRules(definition, [], worn => worn.parts.filter(name => name !== archetype));
        const data = this.ReadBuildData(definition, rules, failures, sceneInputs), options = this._GetOptionFolders(definition);
        this.BuildPrepared(definition, doll, data, options, this._GetArchetypePath(definition, data.sex.root));
    }

    /**
     * Runs the declared build steps over prepared catalogue reads, then composes and binds the handed doll.
     * Both catalogue paths supply the same rules, failures and option records; this entry does no catalogue reads.
     * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-308).
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDoll} doll The doll to fill.
     * @param {CjsAvatarBuildData} data The prepared rules, parts, models and composition inputs.
     * @param {Map<string, ?CjsAvatarOptionFolder>} options The resolved option folders.
     * @param {string} archetypeResPath The selected archetype's resource folder.
     * @returns {void}
     */
    BuildPrepared(definition, doll, data, options, archetypeResPath)
    {
        const { rules, failures } = data;
        for (const step of data.generic.buildOrder) getRegisteredConstructor(step.buildClass).setup(data, step, doll);
        doll.MoveMeshesFirst(CjsAvatarFactory.meshOrder(data, doll, true));
        doll.AddConsumers(data.consumers);
        CjsAvatarBuildLayer.compose(data, doll);
        CjsAvatarBuildLayer.bind(data, doll);
        doll.SetDebugData(data.generic);
        doll.build = { rules, failures, options, archetype: archetypeResPath, reads: this._GetReads(definition, data, options) };
    }

    /**
     * Runs the paper doll rules for a build or an update without the parts that cannot build, until none is left in the
     * outfit: those handed (`failures`), those whose models failed (`_GetFailedParts`), and each part the build will
     * read (`read`) whose content cannot be read (`_ReadPartSource` throws; logged once, `_ReadPartSafely`). A part
     * left out is not drawn, and what the rules derive from it (carriers, dependants, fitting) follows,
     * so a part that fails leaves the rest of the character shown.
     * @param {CjsAvatarDefinition} definition The definition, its records and models loaded.
     * @param {CjsAvatarBuildFailure[]} [failures=[]] The parts already left out.
     * @param {?function(CjsAvatarRulesResult): string[]} [read=null] The parts a build of a rules' result reads; null to
     *   read none.
     * @returns {{ rules: CjsAvatarRulesResult, failures: CjsAvatarBuildFailure[] }}
     */
    _ApplyBuildRules(definition, failures = [], read = null)
    {
        const left = Array.from(failures), checked = new Set(), generic = this._dataMgr.GetGenericData();
        const root = generic.sexes.find(value => value.name === definition.sex).root, options = this._GetOptionFolders(definition);
        for (;;)
        {
            let rules = this.ApplyRules(definition, left.map(failure => failure.name));
            for (let failed = this._GetFailedParts(definition, rules); failed.length > 0; failed = this._GetFailedParts(definition, rules))
            {
                for (const failure of failed) left.push(failure);
                rules = this.ApplyRules(definition, left.map(failure => failure.name));
            }
            if (read === null) return { rules, failures: left };

            let unread = false;
            for (const name of read(rules))
            {
                if (checked.has(name) || left.some(failure => failure.name === name)) continue;
                checked.add(name);
                if (this._ReadPartSafely(definition, name, () => this._ReadPartSource(definition, name, generic, options, null)) !== null) continue;
                left.push({ name, path: root + options.get(name).path, read: true });
                unread = true;
            }
            if (!unread) return { rules, failures: left };
        }
    }

    /**
     * Has the catalogue read the sex's animation layers and movement (`CjsAvatarDataMgr.LoadAnimationData`,
     * `LoadMovementData`), then loads through resMan what `SetupAnimation` plays: the foundation's skeleton, each layer's
     * default clip and its additive base but those of a row whose clip loads on weight, which the avatar asks for once
     * its weight rises (`CjsAvatar.loadsClipOnWeight`), and each movement clip, on the route the
     * updater requests its resources on (`animationRoute`), so the build that follows finds them good and names its
     * clips. The records must be loaded (`LoadRecords`). A movement that cannot be read is logged by the catalogue and
     * left out, and the character animates without it.
     *
     * Ours: loaded ahead of the synchronous build, as `LoadModels` loads the models.
     * @adapted resMan answers a promise in the browser, so this does too.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Promise<boolean>} Whether the layers were read and each resource loaded; one that did not is logged.
     */
    async LoadAnimation(definition)
    {
        if (!await this._dataMgr.LoadAnimationData(definition.sex)) return false;
        await this._dataMgr.LoadMovementData(definition.sex);

        const data = this._dataMgr.GetAnimationData(definition.sex), movement = this._dataMgr.GetMovementData(definition.sex);
        const paths = [ this._GetFoundation(definition).skeleton ];
        for (const layer of data.layers)
        {
            if (CjsAvatar.loadsClipOnWeight(layer)) continue;
            paths.push(CjsAvatarFactory._getDefaultClip(layer).path);
            if (layer.base !== null && !paths.includes(layer.base.path)) paths.push(layer.base.path);
        }
        if (movement !== null) for (const row of movement.clips) if (!paths.includes(row.clip.path)) paths.push(row.clip.path);
        const results = await Promise.allSettled(paths.map(path => blue.resMan.Ready(blue.resMan.GetResource(path, { ex: CjsAvatarFactory.animationRoute }))));

        let loaded = true;
        for (let i = 0; i < paths.length; i++)
        {
            if (results[i].status === "fulfilled") continue;
            CcpLog.CCP_LOGERR("Avatar animation: %s could not be loaded: %s", paths[i], results[i].reason.message);
            loaded = false;
        }
        return loaded;
    }

    /**
     * Loads one of a layer's clip choices through resMan, its file on the route the updater requests its clips on
     * (`animationRoute`), so the avatar can play it (`CjsAvatar.SetAnimationLayerClip`) as `LoadAnimation` loads the
     * default clips. The layer and clip are the catalogue's (`GetAnimationData`), its layers read (`LoadAnimation`). A
     * file that does not load is logged.
     * @adapted resMan answers a promise in the browser, so this does too.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} layerName The layer's name ("" for the base layer).
     * @param {string} clipName The clip's name among the layer's choices.
     * @returns {Promise<boolean>} Whether it loaded.
     * @throws {Error} For a layer the sex does not have, or a clip that is not one of its choices.
     */
    async LoadAnimationClip(definition, layerName, clipName)
    {
        const layer = this._dataMgr.GetAnimationData(definition.sex).layers.find(value => value.layer === layerName);
        if (layer === undefined) throw new Error("Avatar animation: no layer '" + layerName + "'");
        const clip = layer.clips.find(value => value.name === clipName);
        if (clip === undefined) throw new Error("Avatar animation: " + clipName + " is not one of layer '" + layerName + "''s clips");

        const path = clip.path;
        try
        {
            await blue.resMan.Ready(blue.resMan.GetResource(path, { ex: CjsAvatarFactory.animationRoute }));
            return true;
        }
        catch (error)
        {
            CcpLog.CCP_LOGERR("Avatar animation: %s could not be loaded: %s", path, error.message);
            return false;
        }
    }

    /**
     * Gives an avatar its animation updater, set up from the catalogue (`GetAnimationData`), its resources loaded
     * (`LoadAnimation`): a `Tr2GrannyAnimation` on the foundation's skeleton (`resPath`), the sex's additive mode, and
     * each layer's default clip and additive base as secondary resources, but a row's whose clip loads on weight
     * (`CjsAvatar.loadsClipOnWeight`), which the avatar adds once its weight rises. It makes one `Tr2GStateAnimation` per graph
     * the sex's rows name, on that graph's path (`gStateResPath`), its parameter objects made from the graph's
     * parameters nodes (`InstantiateCharacter`), at the graph's defaults, which are the layers' weights. The avatar
     * takes the updater as `animationUpdater`, the graph instances as `gStateAnimations`, and the layer rows
     * (`CjsAvatar.SetAnimationLayers`), which pair each row that names a parameter with its object, add the named layers
     * and their masks, play each clip and set each control parameter and base (`SetLayerBaseAnimation`), now and after
     * every rebuild of the updater's rig. It also gives the avatar a `CjsAvatarPoseModifier` as `poseModifier`, not
     * hooked until a producer joins, and, where the sex's movement was read (`GetMovementData`), its movement on
     * Carbon's controllers (`CjsAvatarBuildMovement`).
     *
     * Ours: one updater with Carbon's layer doors (`Tr2GrannyAnimation.h:85-95`), no sampler per clip or blending
     * pose modifier.
     * Carbon's own factory creates an updater for an animated hull the same way, with no clips
     * (`EveSOF.cpp:403-405`). The graph instances beside the updater, handed their parameters nodes by the catalogue,
     * are ours too, as is the pose modifier the avatar holds.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatar} avatar The avatar, before it shows a doll (`SetFrontDoll`), so the doll is posed by it.
     * @returns {void}
     */
    SetupAnimation(definition, avatar)
    {
        const data = this._dataMgr.GetAnimationData(definition.sex);
        const updater = new Tr2GrannyAnimation();
        updater.resPath = this._GetFoundation(definition).skeleton;
        updater.SetAdditiveBlendMode(data.additiveBlendMode);

        for (const layer of data.layers)
        {
            if (CjsAvatar.loadsClipOnWeight(layer)) continue;
            updater.AddSecondaryResPath(CjsAvatarFactory._getDefaultClip(layer).path);
            if (layer.base !== null) updater.AddSecondaryResPath(layer.base.path);
        }

        // One graph instance per graph, its parameter objects at the graph's defaults.
        for (const graph of data.graphs)
        {
            const animation = new Tr2GStateAnimation();
            animation.gStateResPath = graph.path;
            animation.InstantiateCharacter(graph.parameterNodes);
            avatar.gStateAnimations.Append(animation);
        }

        avatar.animationUpdater = updater;
        avatar.poseModifier = new CjsAvatarPoseModifier();
        avatar.SetAnimationLayers(data.layers);

        const movement = this._dataMgr.GetMovementData(definition.sex);
        if (movement !== null) CjsAvatarBuildMovement.setup(avatar, movement);
    }

    /**
     * A layer's default clip among its choices.
     * @param {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationLayer} layer The layer (`GetAnimationData`).
     * @returns {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationClip}
     */
    static _getDefaultClip(layer)
    {
        return layer.clips.find(clip => clip.name === layer.clip);
    }

    /**
     * A definition's foundation (`GetFoundationData`), its records loaded.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {CjsAvatarFoundation}
     */
    _GetFoundation(definition)
    {
        const root = this._dataMgr.GetGenericData().sexes.find(value => value.name === definition.sex).root;
        return this._dataMgr.GetFoundationData(definition.sex, this._GetArchetypePath(definition, root));
    }

    /**
     * Updates a doll this factory built to its changed definition, in place, for any edit but a sex change, whatever is
     * flagged: one door, with no path per kind of edit. The records and models the definition names must be loaded
     * (`LoadRecords`, `LoadModels`). The rules run again (`_ApplyBuildRules`) and are compared with what the doll was
     * built from (`CjsAvatarDoll.build`), and so is the read record the build steps' `reads` name (`_GetReads`,
     * `_GetChangedReads`):
     * - a part type worn now whose item changed, or that was not worn, or whose step's reads changed, is read again and
     *   built again by its step's class into a new slot; one whose model newly failed is logged (a failure the doll was
     *   built with, on the same item, is not again). A part whose content cannot be read is left out, logged once, and
     *   the rules run without it (`_ApplyBuildRules`); it stays out, unread, until it is edited or its item changes;
     * - a part type worn before and now whose part is flagged (`partTypes`) on the same item is read without its model
     *   and takes new layers in the slot it has (a colour, palette, weight or tattoo edit);
     * - a body carrier whose rule entry changed, and the generic head and brow carrier where their reads changed, are
     *   built again (`_ReadBody`, `CjsAvatarBuildBody.update`); the archetype's slot takes its base layers again, so a
     *   foundation (another archetype of the sex) changes only the outputs whose layers its maps change;
     * - a mesh dependant whose rule entry (shown, version) or step's reads changed is built again when shown;
     * - the morph step sets up a slot for each new source (`CjsAvatarBuildMorph.update`);
     * - a slot no step names any more is taken out (`_TakeOutUnnamed`): a part no longer worn, a hidden dependant,
     *   another foundation's brow carrier, a source no mesh draws, or one an earlier pending update set up.
     * Every new slot is built beside the drawn one, between `CjsAvatarDoll.StartUpdate` and `EndUpdate`: it replaces the
     * drawn one once it is good (`CjsAvatar.SetLOD`, `CjsAvatarDoll.CommitUpdate`), at once where the update holds none
     * (a colour or sculpt edit, a switch on a part that wears nothing), and then the steps' commits run (`commitUpdate`:
     * the morph bake) and the meshes are ordered as a build orders them. A second update before the first is in
     * compares with what the first was built from (`CjsAvatarDoll.GetUpdateBuild`). The doll's
     * layers are handed to the compositor again, which composes only the outputs whose layers changed
     * (`CjsAvatarBuildLayer.compose`), held back until the new slots are good (`CjsAvatarDoll.Update`), and the areas
     * built again are bound (`bind`) to the composed targets the doll keeps. An unchanged part type's slot is the same
     * object after.
     *
     * Ours: no Carbon class updates a paper doll (the client's is Python). Carbon's per-part edit of a built object is
     * `EveModularObjectModifier` (`EveModularObjectModifier.cpp:94-176`), the slot standing for its part tag.
     * @param {CjsAvatarDefinition} definition The character's definition, changed.
     * @param {CjsAvatarDoll} doll The doll to update, built by this factory.
     * @param {string[]} partTypes The part types whose parts changed (their flags, `CjsAvatarPart.IsDirty`).
     * @param {number} [sceneInputs] The scene inputs the character's holder supplies (`CjsAvatar.SceneInputs`); the
     *   interior scene's by default, which keeps the shipped effects.
     * @returns {void}
     */
    UpdateSlots(definition, doll, partTypes, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        const previous = doll.GetUpdateBuild(), options = this._GetOptionFolders(definition), archetype = this.GetArchetypeName();
        const sameItem = name => CjsAvatarFactory._SameOption(previous.options.get(name) ?? null, options.get(name) ?? null);

        // The parts whose content could not be read stay out until edited; the parts this update reads are read first.
        const unread = previous.failures.filter(failure => failure.read && !partTypes.includes(failure.name) && sameItem(failure.name));
        const reads = worn => worn.parts.filter(name => name !== archetype && (partTypes.includes(name) || !previous.rules.parts.includes(name) || !sameItem(name)));
        const { rules, failures } = this._ApplyBuildRules(definition, unread, reads);
        const data = this._ReadCommonData(definition, rules, failures, sceneInputs), { generic } = data, record = this._GetReads(definition, data, options);
        data.changed = CjsAvatarFactory._GetChangedReads(generic.buildOrder, previous.reads, record);
        doll.StartUpdate();

        // Each part type worn: built again, or given new layers; one whose model newly failed is read to be logged.
        const rebuilt = [];
        for (const step of generic.buildOrder)
        {
            const stepRead = data.changed.get(step).has("");
            for (const name of step.partTypes)
            {
                if (name === archetype) continue;
                const was = previous.rules.parts.includes(name), is = rules.parts.includes(name), failure = failures.find(value => value.name === name);
                const failedBefore = failure !== undefined && previous.failures.some(value => value.name === name && value.path === failure.path);
                if ((failure !== undefined && !failure.read && !failedBefore) || (is && (!was || !sameItem(name) || stepRead))) rebuilt.push(name);
                else if (is && partTypes.includes(name)) data.layered.set(name, this._ReadPartSource(definition, name, generic, options, null));
            }
        }
        this._ReadParts(definition, data, options, [ archetype, ...rebuilt ]);

        // Each dependant shown again, in another version or whose step's reads changed: built again.
        const dependants = this._GetDependants(data.sex.name, rules), dependantRead = CjsAvatarFactory._HasChangedRead(data, CjsAvatarBuildDrape.roles.dependants, generic.buildOrder);
        for (let i = 0; i < dependants.length; i++)
        {
            const before = previous.rules.dependants[i], now = rules.dependants[i];
            const build = now.shown && (dependantRead || before.shown !== now.shown || before.state !== now.state);
            data.dependants.push(build ? this._CreateDependant(dependants[i]) : { entry: dependants[i].entry, shown: now.shown, path: "", model: null, build: false });
        }
        data.body = this._ReadBody(definition, data, previous);

        for (const step of generic.buildOrder) getRegisteredConstructor(step.buildClass).update(data, step, doll);
        const order = CjsAvatarFactory._TakeOutUnnamed(data, doll);
        doll.AddConsumers(data.consumers);
        CjsAvatarBuildLayer.compose(data, doll);
        CjsAvatarBuildLayer.bind(data, doll);
        doll.EndUpdate(CjsAvatarFactory.commitUpdate, data, { rules, failures, options, archetype: this._GetArchetypePath(definition, data.sex.root), reads: record }, order);
    }

    /**
     * Updates a built doll for parts whose values changed and nothing else (`CjsAvatarPart.IsValuesDirty`: a colour or
     * a weight): each part's layers are read again (`_ReadPartSource`) into the slot it has (`CjsAvatarDoll.SetSlotLayers`,
     * the pending one while an update is in flight), and the doll's layers are handed to the compositor
     * (`CjsAvatarBuildLayer.compose`), which writes the new values into the effects of the outputs they draw into and
     * marks those to compose (`CjsAvatarCompositor.sameDrawing`). No rule, read, step or commit runs, and every slot,
     * mesh, effect and job stays. A part type with no slot (one the build left out, or one not worn) is updated as any
     * edit updates it (`UpdateSlots`), which reads it again; the archetype's layers are the body's and read none of its
     * values.
     *
     * Ours: the layers half of `UpdateSlots`, for an edit that changes no read; a value edit's handler applies the value
     * where it is drawn, as `EveBoosterSet2::OnModified` regenerates only its glows (`EveBoosterSet2.cpp:660-686`).
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDoll} doll The doll to update, built by this factory.
     * @param {string[]} partTypes The part types whose values changed.
     * @param {number} [sceneInputs] The scene inputs the character's holder supplies (`CjsAvatar.SceneInputs`); the
     *   interior scene's by default, which keeps the shipped effects.
     * @returns {void}
     */
    UpdateValues(definition, doll, partTypes, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        // A part the build left out, or the rules do not wear, holds no slot: an edit reads it again (`UpdateSlots`).
        const generic = this._dataMgr.GetGenericData(), archetype = this.GetArchetypeName();
        for (const name of partTypes)
        {
            if (name !== archetype && doll.GetUpdateSlot(name) === null) return this.UpdateSlots(definition, doll, partTypes, sceneInputs);
        }

        const options = this._GetOptionFolders(definition);
        for (const name of partTypes)
        {
            if (name !== archetype) doll.SetSlotLayers(name, this._ReadPartSource(definition, name, generic, options, null).layers);
        }

        // Outside an update: a value edit changes no output's layers being there or not, so compose sets and takes out
        // no slot here (`CjsAvatarBuildLayer.compose`), and the pending slots took their layers above.
        CjsAvatarBuildLayer.compose({ generic, sex: generic.sexes.find(value => value.name === definition.sex), archetype }, doll);
    }

    /**
     * What runs once an update's slots are in the doll (`CjsAvatarDoll.EndUpdate`, `CommitUpdate`): the slots no step
     * names any more are taken out (`_TakeOutUnnamed`), each build step's class's `commit` runs in the generic's
     * `buildOrder` (the morph step bakes there). The update's meshes joined the model in build order, each step's slots
     * in its class's order (`slotNames`, handed to `CjsAvatarDoll.EndUpdate`): the order of the steps is the model's
     * draw order within the character. Then the layers are handed to the compositor once more
     * (`CjsAvatarBuildLayer.compose`): the slots the update ended left their consumer groups, so an output only they
     * sampled is released now, having been drawn until they were; every other output keeps its job.
     * @param {CjsAvatarDoll} doll The doll, its update in.
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @returns {void}
     */
    static commitUpdate(doll, data)
    {
        CjsAvatarFactory._TakeOutUnnamed(data, doll);
        for (const step of data.generic.buildOrder) getRegisteredConstructor(step.buildClass).commit(data, step, doll);

        // The slots that left took their effects out of the consumer groups: an output nothing samples now is released.
        CjsAvatarBuildLayer.compose(data, doll);
    }

    /**
     * The steps' slot names in mesh order: those of the steps marked `meshesFirst` (the hair, the accessories), then the
     * rest, each in build order, so the interior's reversal of a character's transparent areas draws the first ones last
     * (`CjsAvatarDataBuildStep.meshesFirst`).
     * Ours: Carbon ships no paper doll; this is Carbon known defect CE-501's fix.
     * @param {CjsAvatarBuildData} data What the factory read.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {boolean} [firstOnly=false] Only the first steps' names.
     * @returns {string[]}
     */
    static meshOrder(data, doll, firstOnly = false)
    {
        const names = [];
        for (const first of firstOnly ? [ true ] : [ true, false ])
        {
            for (const step of data.generic.buildOrder)
            {
                if (step.meshesFirst !== first) continue;
                for (const name of getRegisteredConstructor(step.buildClass).slotNames(data, step, doll)) names.push(name);
            }
        }
        return names;
    }

    /**
     * Takes out every slot of the doll, drawn or pending, that no build step names once the update is in (each class's
     * `slotNames`, and the compositor's output slots, `CjsAvatarBuildLayer.composedSlotNames`): one rule for a part no
     * longer worn or left out, a hidden dependant, another foundation's brow carrier, and a source no mesh draws or that
     * a superseded update set up. During an update a drawn slot goes when the update is in, and a pending one at once.
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {string[]} The steps' slot names, in mesh order (`meshOrder`, `CjsAvatarDoll.EndUpdate`).
     */
    static _TakeOutUnnamed(data, doll)
    {
        const names = CjsAvatarFactory.meshOrder(data, doll);
        const named = new Set(names);
        for (const name of CjsAvatarBuildLayer.composedSlotNames(data)) named.add(name);
        for (const name of doll.GetUpdateSlotNames()) if (!named.has(name)) doll.RemoveSlot(name);
        return names;
    }

    /**
     * What the build steps' `reads` read (`CjsAvatarDataBuildStep.reads`), a plain record a doll keeps with what it was
     * built from (`CjsAvatarDoll.build`): the rules' fitting (`rules.fitting`), the foundation (`foundation.<member>`, its
     * maps, support maps, models), the archetype's morph target (`morphTarget`) and its strength and sculpt
     * (`archetype`), each part type's worn item (`parts.<part type>`: its option folder, null when the rules do not
     * wear it), and the scene inputs the build draws for (`sceneInputs`), so a step that names them builds again for others.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarBuildData} data What the factory read: the rules, the foundation and the morph target.
     * @param {Map<string, ?CjsAvatarOptionFolder>} options Where each part's option is (`_GetOptionFolders`).
     * @returns {Object<string, *>}
     */
    _GetReads(definition, data, options)
    {
        const part = definition.GetPart(data.archetype), parts = {};
        for (const name of definition.GetPartTypeNames()) parts[name] = data.rules.parts.includes(name) ? options.get(name) ?? null : null;
        return {
            rules: { fitting: data.rules.fitting },
            foundation: data.foundation,
            morphTarget: data.morphTarget,
            archetype: { strength: part.strength, sculpt: Object.fromEntries(part.sculpt.map(row => [ row.name, row.value ])) },
            parts,
            sceneInputs: data.sceneInputs
        };
    }

    /**
     * Each build step's slot roles whose reads changed: for each step, the `name` of each of its `reads` rows whose
     * path reads another value now than in the record the doll was built with (`_readValue`, compared by value).
     * @param {CjsAvatarDataBuildStep[]} steps The generic's `buildOrder`.
     * @param {Object<string, *>} before The read record the doll was built with.
     * @param {Object<string, *>} after The read record now.
     * @returns {Map<CjsAvatarDataBuildStep, Set<string>>}
     */
    static _GetChangedReads(steps, before, after)
    {
        const changed = new Map();
        for (const step of steps)
        {
            const roles = new Set();
            for (const row of step.reads)
            {
                if (roles.has(row.name)) continue;
                if (!CjsAvatarCompositor.sameValue(CjsAvatarFactory._readValue(before, row.value), CjsAvatarFactory._readValue(after, row.value))) roles.add(row.name);
            }
            changed.set(step, roles);
        }
        return changed;
    }

    /**
     * Whether a slot role's reads changed in an update, on any of the steps (`CjsAvatarBuildData.changed`); false in a
     * build.
     * @param {CjsAvatarBuildData} data What the factory read.
     * @param {string} role The role (`CjsAvatarDataBuildStep.reads` names).
     * @param {CjsAvatarDataBuildStep[]} steps The steps to ask.
     * @returns {boolean}
     */
    static _HasChangedRead(data, role, steps)
    {
        for (const step of steps)
        {
            const roles = data.changed.get(step);
            if (roles !== undefined && roles.has(role)) return true;
        }
        return false;
    }

    /**
     * The value a read path names in a read record (`_GetReads`): each `.`-separated key in turn; undefined where one is
     * missing.
     * @param {Object<string, *>} record The record.
     * @param {string} path The path (`foundation.supportBindings`, `parts.beard`).
     * @returns {*}
     */
    static _readValue(record, path)
    {
        let value = record;
        for (const key of path.split("."))
        {
            if (value === null || value === undefined) return undefined;
            value = value[key];
        }
        return value;
    }

    /**
     * Whether two of a part's option folders name the same item: the same part folder, item folder and variation. A
     * colour variant is the palette's, not the item's.
     * @param {?CjsAvatarOptionFolder} a One, or null for none.
     * @param {?CjsAvatarOptionFolder} b Another, or null for none.
     * @returns {boolean}
     */
    static _SameOption(a, b)
    {
        if (a === null || b === null) return a === b;
        return a.base === b.base && a.path === b.path && a.variation === b.variation;
    }

    /**
     * What the build steps apply to one definition, read from the catalogue and made real: the generic, the sex, the
     * rules' result, the foundation and its support maps the fitted parts take (the generic's `garmentSupportMaps`); the
     * body (`_ReadBody`); each part a step builds (`_ReadPart`), the archetype's included, and each part that failed;
     * each mesh dependant (`_ReadDependants`); the sex's eyelash maps and colours; and no consumer group yet.
     *
     * Modelled on: EveSOFDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA.h:24-80)
     * The temporary the SOF reads each build's data through (`EveSOF::CreateDna`, `EveSOF.cpp:576-589`). Ours: a
     * plain record the factory fills, so no build class reads the catalogue.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarRulesResult} rules The rules' result, failed parts left out.
     * @param {CjsAvatarBuildFailure[]} failures The parts left out because their models failed.
     * @param {number} [sceneInputs] The scene inputs the character's holder supplies (`CjsAvatar.SceneInputs`); the
     *   interior scene's by default, which keeps the shipped effects.
     * @returns {CjsAvatarBuildData}
     */
    ReadBuildData(definition, rules, failures, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        const data = this._ReadCommonData(definition, rules, failures, sceneInputs);
        const names = data.generic.buildOrder.flatMap(step => step.partTypes)
            .filter(name => name === data.archetype || rules.parts.includes(name) || failures.some(failure => failure.name === name && !failure.read));
        this._ReadParts(definition, data, this._GetOptionFolders(definition), names);
        data.body = this._ReadBody(definition, data, null);
        data.dependants = this._ReadDependants(data.sex, data.foundation, rules);
        return data;
    }

    /**
     * What every build and update reads alike (`ReadBuildData`, `UpdateSlots`): the generic, the sex, the rules' result,
     * the archetype, the foundation and its support maps the fitted parts take (the generic's `garmentSupportMaps`), the
     * morph target, default morphs and corrections and the lashes; with no part, body or dependant read yet and no
     * consumer group.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarRulesResult} rules The rules' result, failed parts left out.
     * @param {CjsAvatarBuildFailure[]} failures The parts left out because their models failed.
     * @param {number} sceneInputs The scene inputs the build draws for (`CjsAvatar.SceneInputs`).
     * @returns {CjsAvatarBuildData}
     */
    _ReadCommonData(definition, rules, failures, sceneInputs)
    {
        const generic = this._dataMgr.GetGenericData();
        const sex = generic.sexes.find(value => value.name === definition.sex);
        const archetypePath = this._GetArchetypePath(definition, sex.root);
        const foundation = this._dataMgr.GetFoundationData(sex.name, archetypePath);
        return {
            generic, sex, rules, archetype: this.GetArchetypeName(), foundation, sceneInputs,
            supportMaps: Object.fromEntries(generic.garmentSupportMaps.map(name => [ name, foundation.supportBindings[name] ])),
            parts: new Map(), layered: new Map(), changed: new Map(generic.buildOrder.map(step => [ step, new Set() ])), failures, body: null, dependants: [],
            morphTarget: this._dataMgr.GetArchetypeMorphName(sex.name, archetypePath),
            defaultMorphs: this._dataMgr.GetDefaultMorphData(sex.name),
            morphCorrections: this._dataMgr.GetMorphCorrectionData(),
            weightCorrections: this._dataMgr.GetWeightCorrectionData(),
            lashes: { maps: this._dataMgr.GetEyelashData(sex.name).maps, colors: this._dataMgr.GetEyelashColorData(sex.name) },
            consumers: new Map()
        };
    }

    /**
     * Reads the named part types' parts into a build's data (`_ReadPart`), each with its step and its failure, in the
     * build order; a part whose read throws is left out (`_ReadPartSafely`).
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarBuildData} data The build's data: its `parts`.
     * @param {Map<string, ?CjsAvatarOptionFolder>} options Where each part's option is (`_GetOptionFolders`).
     * @param {string[]} names The part types to read.
     * @returns {void}
     */
    _ReadParts(definition, data, options, names)
    {
        for (const step of data.generic.buildOrder)
        {
            for (const name of step.partTypes)
            {
                if (!names.includes(name)) continue;
                const failure = data.failures.find(value => value.name === name), failed = failure === undefined ? null : failure;
                const read = name === data.archetype
                    ? this._ReadPart(definition, name, step, data.generic, options, failed)
                    : this._ReadPartSafely(definition, name, () => this._ReadPart(definition, name, step, data.generic, options, failed));
                if (read !== null) data.parts.set(name, read);
            }
        }
    }

    /**
     * Reads one part for a build (`_ReadPart`, `_ReadPartSource`: its records, maps, palettes, bake layers, model and
     * effect), on its own, before any build class touches the doll: a part whose read throws (its records hold what no
     * rule reads) is logged (`CcpLog`, its part type, option and the error) and left out, and the rest of the character
     * builds; in an update, a part whose new read throws keeps what it drew. This is
     * the one place a part's content may fail; the build classes only apply what was read. The archetype is the
     * character, so its read is not taken here.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} partTypeName The part type's name.
     * @param {function(): CjsAvatarBuildPart} read The read.
     * @returns {?CjsAvatarBuildPart} The part read, or null when its read threw.
     */
    _ReadPartSafely(definition, partTypeName, read)
    {
        try
        {
            return read();
        }
        catch (error)
        {
            CcpLog.CCP_LOGERR("Avatar build: %s's option %s could not be read and is not drawn: %s", partTypeName, definition.GetPart(partTypeName).option, error.message);
            return null;
        }
    }

    /**
     * The body a build draws, made real: the foundation body's model with no meshes, on the foundation's skeleton; every
     * body carrier's meshes, shown or not (`_CreateModel`, set up for its category), each named by
     * its model's path; the generic head's, shown or not (the rules' `head`), and the eye-wet borrow (`GetEyeWetData`)
     * with the reference area's effect; the foundation's brow carrier's (`GetBrowCarrierData`), shown or not (the rules'
     * `brow`), with the worn carrier part read for its maps.
     *
     * In an update (`previous` given) nothing of the body's own model is read, and only what is built again is made real
     * (`build`): a carrier whose rule entry changed; the generic head and the brow carrier where they are shown or hidden
     * now, or their step's `reads` changed (`CjsAvatarBuildBody.roles`), or the brow carrier's path did (another
     * foundation's carrier, a slot of another name; the old one is named no more, `_TakeOutUnnamed`).
     *
     * Ours: read from the catalogue.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarBuildData} data What the factory read: the sex, generic, foundation, rules, parts and changed reads.
     * @param {?CjsAvatarDollBuild} previous What the doll was built from, in an update; null in a build.
     * @returns {CjsAvatarBuildBodyData}
     */
    _ReadBody(definition, data, previous)
    {
        const { sex, generic, foundation, rules } = data, steps = generic.buildOrder, roles = CjsAvatarBuildBody.roles;
        const modelPath = part => foundation.models.find(value => value.part === part).path;
        const skeleton = foundation.skeleton, headPath = modelPath(foundation.genericHead);

        // The body's own model takes the skeleton; its meshes give way to the carriers'. An update keeps the doll's.
        let model = null;
        const bodyPath = modelPath(foundation.body);
        if (previous === null)
        {
            const source = this._dataMgr.GetModelData(bodyPath);
            if (source !== null)
            {
                source.geometryResPath = skeleton;
                source.meshes.DestructAllItems();
                model = blue.classes.CloneTo(source);
            }
        }

        const carriers = rules.carriers.map((carrier, i) =>
        {
            const path = this._dataMgr.GetPartModelData(sex.root + carrier.path, "");
            const build = previous === null || !CjsAvatarCompositor.sameValue(carrier, previous.rules.carriers[i]) || CjsAvatarFactory._HasChangedRead(data, roles.carriers, steps);
            return { carrier, path, model: build ? this._CreateModel(path, carrier.category) : null, build };
        });

        // The head, and the eye-wet borrow it takes: the reference's area's effect, made real on its own.
        const head = previous === null || previous.rules.head.shown !== rules.head.shown || CjsAvatarFactory._HasChangedRead(data, roles.head, steps);
        let eyeWet = null;
        const headSource = head ? this._dataMgr.GetModelData(headPath) : null, reference = head ? this._dataMgr.GetModelData(sex.eyeWetReference) : null;
        if (headSource !== null && reference !== null)
        {
            const borrow = this._dataMgr.GetEyeWetData(sex.name, headSource, reference), from = borrow.reference;
            const area = reference.visualModel.meshes.find(mesh => mesh.name === from.mesh).GetAreas(from.batchType)[from.area];
            eyeWet = { borrow, effect: blue.classes.CloneTo(area.effect) };
        }

        // The brow carrier: another foundation's is another slot.
        const brow = this._dataMgr.GetBrowCarrierData(foundation);
        const browBuild = previous === null || previous.rules.brow.shown !== rules.brow.shown || CjsAvatarFactory._HasChangedRead(data, roles.brow, steps)
            || this._dataMgr.GetBrowCarrierData(previous.reads.foundation).modelPath !== brow.modelPath;

        return {
            skeleton, path: bodyPath, model, carriers,
            head: { path: headPath, model: head ? this._CreateModel(headPath, foundation.genericHeadCategory) : null, shown: rules.head.shown, build: head },
            eyeWet,
            brow: {
                path: brow.modelPath, model: browBuild ? this._CreateModel(brow.modelPath, brow.category) : null, supportBindings: brow.supportBindings,
                part: browBuild ? this._ReadBrowPart(definition, data) : null, shown: rules.brow.shown, build: browBuild
            }
        };
    }

    /**
     * The worn part the brow carrier takes its maps from (`CjsAvatarBuildBody.browMaps`): the first part the rules wear
     * whose part type is the brow carrier's (`carrier`), as the build read it, else read for its maps now
     * (`_ReadPartSource`, `_ReadPartSafely`); null where none is worn or its read throws.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarBuildData} data What the factory read: the rules and the parts.
     * @returns {?CjsAvatarBuildPart}
     */
    _ReadBrowPart(definition, data)
    {
        const name = data.rules.parts.find(value => this._dataMgr.GetPartTypeData(value).carrier);
        if (name === undefined) return null;
        const read = data.parts.get(name);
        if (read !== undefined) return read;
        return this._ReadPartSafely(definition, name, () => this._ReadPartSource(definition, name, data.generic, this._GetOptionFolders(definition), null));
    }

    /**
     * The model paths of a doll's body slots (`CjsAvatarBuildBody`): each body carrier's the rules give, the generic
     * head's and the brow carrier's.
     * @param {CjsAvatarDefinition} definition The definition the doll was built from.
     * @param {CjsAvatarRulesResult} rules The rules' result it was built from.
     * @returns {string[]}
     */
    _GetBodySlotNames(definition, rules)
    {
        const sex = this._dataMgr.GetGenericData().sexes.find(value => value.name === definition.sex), foundation = this._GetFoundation(definition);
        const names = rules.carriers.map(carrier => this._dataMgr.GetPartModelData(sex.root + carrier.path, ""));
        names.push(foundation.models.find(value => value.part === foundation.genericHead).path, this._dataMgr.GetBrowCarrierData(foundation).modelPath);
        return names;
    }

    /**
     * The meshes among what a slot built (`CjsAvatarDollSlot.built`).
     * @param {Array<*>} built What the slot built.
     * @returns {Tr2Mesh[]}
     */
    static _MeshesOf(built)
    {
        const meshes = [];
        for (const item of built)
        {
            const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
            if (mesh !== null) meshes.push(mesh);
        }
        return meshes;
    }

    /**
     * One part a build step builds, read from the catalogue: its rules, its settings, where its item is
     * (`CjsAvatarDataMgr.GetOptionFolderData`), what the sources read for it (its maps, its palettes, the generic's
     * targets and coverage clears), and, where its step says so, its model (`GetPartModelData`, made real by `_CreateModel` for its
     * part type's category, each area with the batch type its part type draws it in while `characterAreaBatches` is on,
     * `GetAreaBatchData`) and its effect (`GetBeardEffectData`, set up as the generic's `beardEffectBatch`). The
     * archetype's is its settings and the targets: the body build adds the foundation's maps. A failed part's is where
     * its item is and its failure.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} name The part type's name.
     * @param {CjsAvatarDataBuildStep} step The step that builds it.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @param {Map<string, ?CjsAvatarOptionFolder>} options Where each part's option is (`_GetOptionFolders`).
     * @param {?CjsAvatarBuildFailure} failure Its failure, where its model failed, else null.
     * @returns {CjsAvatarBuildPart}
     */
    _ReadPart(definition, name, step, generic, options, failure)
    {
        const read = this._ReadPartSource(definition, name, generic, options, failure);
        if (read.partType.archetype || read.failure !== null) return read;

        if (step.partModels) read.model = this._CreateModel(this._dataMgr.GetPartModelData(read.partName, read.variation), read.partType.category);
        if (read.model !== null && CjsAvatarFactory.characterAreaBatches)
        {
            const drawn = this._dataMgr.GetAreaBatchData(name, read.model.areas.map(entry => entry.record));
            for (let i = 0; i < drawn.length; i++) read.model.areas[i].drawBatchType = drawn[i];
        }
        if (step.partEffects) read.effect = this._CreateEffect(this._dataMgr.GetBeardEffectData(read.partName, read.variation), read.partType.category,
            TriBatchType[generic.beardEffectBatch]);
        return read;
    }

    /**
     * One part as `_ReadPart` reads it, without its model and effect (both null): what an update reads for a part whose
     * item stayed, which takes new layers only (`UpdateSlots`). Its bake layers are read here
     * (`CjsAvatarSources.getLayers`), with its maps and palettes, so a build class only applies them; the archetype's are
     * the body build's, over the foundation's maps.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} name The part type's name.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @param {Map<string, ?CjsAvatarOptionFolder>} options Where each part's option is (`_GetOptionFolders`).
     * @param {?CjsAvatarBuildFailure} failure Its failure, where its model failed, else null.
     * @returns {CjsAvatarBuildPart}
     */
    _ReadPartSource(definition, name, generic, options, failure)
    {
        const root = generic.sexes.find(value => value.name === definition.sex).root;
        const partType = this._dataMgr.GetPartTypeData(name), part = definition.GetPart(name);
        const read = {
            name, partType, part, partName: "", option: "", variation: "", model: null, effect: null, layers: [],
            effects: generic.garmentEffects,
            source: {
                maps: null, palettes: null, targets: generic.targetOrder, coverageClears: generic.coverageClears,
                coverageClearOperation: generic.coverageClearOperation, coverageChannel: generic.coverageChannel,
                colorizedOperation: generic.colorizedOperation, colorizedPlainOperation: generic.colorizedPlainOperation,
                patternOperation: generic.patternOperation, foundation: null
            },
            failure
        };
        if (partType.archetype) return read;

        const where = options.get(name);
        read.partName = where.base;
        read.option = root + where.path;
        read.variation = where.variation;
        if (read.failure !== null) return read;

        read.source.maps = this._dataMgr.GetPartMapData(read.partName, read.option, read.variation);
        read.source.palettes = this._dataMgr.GetPartPaletteData(read.partName, read.option, read.variation, part.palette, part.colorVariation,
            where.colorVariant, part.secondaryPalette);
        read.layers = CjsAvatarSources.getLayers(part, partType, read.source);
        return read;
    }

    /**
     * Each mesh dependant the build draws, in the generic's order: its entry (`GetMeshDependantData`), whether the
     * rules show it, and the shown one's version for its state, made real for its category (`_CreateModel`).
     *
     * Ours: read from the catalogue.
     * @param {CjsCharacterDataSex} sex The sex's facts.
     * @param {CjsAvatarFoundation} foundation The foundation.
     * @param {CjsAvatarRulesResult} rules The rules' result.
     * @returns {CjsAvatarBuildDependant[]}
     */
    _ReadDependants(sex, foundation, rules)
    {
        return this._GetDependants(sex.name, rules).map(dependant => this._CreateDependant(dependant));
    }

    /**
     * One mesh dependant a build draws, its shown version made real for its category (`_CreateModel`), to build.
     * @param {object} dependant The dependant, with its state (`_GetDependants`).
     * @param {CjsAvatarMeshDependant} dependant.entry Its catalogue entry.
     * @param {boolean} dependant.shown Whether the rules show it.
     * @param {?{ index: number, name: string, model: string }} dependant.version The version its state picks; null when
     *   hidden.
     * @returns {CjsAvatarBuildDependant} The dependant to build: its path and model "" and null when hidden.
     */
    _CreateDependant({ entry, shown, version })
    {
        return { entry, shown, path: version === null ? "" : version.model, model: version === null ? null : this._CreateModel(version.model, entry.category), build: true };
    }

    /**
     * Each mesh dependant with whether the rules show it and the version its state picks: the dependants
     * (`GetMeshDependantData`) and the rules' states are both in the generic's `meshDependants` order.
     * @param {string} sex The sex's name.
     * @param {CjsAvatarRulesResult} rules The rules' result.
     * @returns {Array<{ entry: CjsAvatarMeshDependant, shown: boolean, version: ?{ index: number, name: string, model: string } }>}
     */
    _GetDependants(sex, rules)
    {
        return this._dataMgr.GetMeshDependantData(sex).map((entry, index) =>
        {
            const state = rules.dependants[index];
            return { entry, shown: state.shown, version: state.shown ? entry.versions[state.state] : null };
        });
    }

    /**
     * Every model a build of a definition's outfit draws, by `res:` path: the foundation's body and generic head, the
     * eye-wet reference, the brow carrier, every body carrier's (each is built, shown or not), each shown mesh dependant's
     * version, and each part's model and effect a step draws (`_GetPartPaths`).
     * @param {CjsAvatarDefinition} definition The definition, its records and foundation loaded.
     * @param {CjsAvatarRulesResult} rules The rules' result.
     * @returns {string[]}
     */
    _GetModelPaths(definition, rules)
    {
        const sex = this._dataMgr.GetGenericData().sexes.find(value => value.name === definition.sex), root = sex.root;
        const foundation = this._dataMgr.GetFoundationData(sex.name, this._GetArchetypePath(definition, root));

        const paths = foundation.models.filter(value => value.part === foundation.body || value.part === foundation.genericHead).map(value => value.path);
        paths.push(sex.eyeWetReference, this._dataMgr.GetBrowCarrierData(foundation).modelPath);
        for (const carrier of rules.carriers) paths.push(this._dataMgr.GetPartModelData(root + carrier.path, ""));
        for (const { version } of this._GetDependants(sex.name, rules)) if (version !== null) paths.push(version.model);
        for (const read of this._GetPartPaths(definition, rules)) paths.push(read.model, read.effect);
        return paths.filter(path => path !== "");
    }

    /**
     * The model and effect paths of each part in the rules' outfit whose step draws its models (`partModels`) or its
     * effect (`partEffects`); "" for none.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarRulesResult} rules The rules' result.
     * @returns {Array<{ name: string, step: CjsAvatarDataBuildStep, model: string, effect: string }>}
     */
    _GetPartPaths(definition, rules)
    {
        const generic = this._dataMgr.GetGenericData();
        const options = this._GetOptionFolders(definition), reads = [];
        for (const step of generic.buildOrder)
        {
            if (!step.partModels && !step.partEffects) continue;
            for (const name of step.partTypes)
            {
                if (!rules.parts.includes(name)) continue;
                const { base, variation } = options.get(name);
                reads.push({
                    name, step,
                    model: step.partModels ? this._dataMgr.GetPartModelData(base, variation) : "",
                    effect: step.partEffects ? this._dataMgr.GetBeardEffectData(base, variation) : ""
                });
            }
        }
        return reads;
    }

    /**
     * The parts in the rules' outfit that cannot build, with what failed: a model or effect the catalogue could not
     * load, or no model for a part whose step requires one (`partModelRequired`; its path "").
     *
     * Ours: found before the build, as the build is synchronous.
     * @param {CjsAvatarDefinition} definition The definition, its models loaded.
     * @param {CjsAvatarRulesResult} rules The rules' result.
     * @returns {CjsAvatarBuildFailure[]}
     */
    _GetFailedParts(definition, rules)
    {
        const failed = [];
        for (const { name, step, model, effect } of this._GetPartPaths(definition, rules))
        {
            if (model === "" && step.partModels && step.partModelRequired) failed.push({ name, path: "", read: false });
            else if (model !== "" && !this._dataMgr.HasModelData(model)) failed.push({ name, path: model, read: false });
            else if (effect !== "" && !this._dataMgr.HasModelData(effect)) failed.push({ name, path: effect, read: false });
        }
        return failed;
    }

    /**
     * A loaded model's meshes, made real: each area with a shader gets the setup the catalogue resolves for the part
     * category (`GetModelAreaData`), written into the model's authored fields (`setupEffect`), then each mesh is
     * copied, which initializes it, its areas and their effects, so each requests what it names through resMan. The
     * model itself stays the catalogue's copy: its meshes join a doll's. Null for a path "" or a model that did not load.
     * @param {string} path The model's `res:` path, or "".
     * @param {string} category The category path of the part it belongs to.
     * @returns {?CjsAvatarBuildModel}
     */
    _CreateModel(path, category)
    {
        const source = this._dataMgr.GetModelData(path);
        if (source === null) return null;

        const records = this._dataMgr.GetModelAreaData(path, source, category).meshes;
        return CjsAvatarFactory.createModel(path, source, records);
    }

    /**
     * Realizes a detached native model using prepared area records, shared by both catalogue paths.
     * Modelled on: EveSOF::FillMeshAreaVector (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:816-883).
     * @param {string} path The model resource path.
     * @param {object} source The caller's detached, uninitialized model.
     * @param {CjsAvatarModelMesh[]} records The prepared records for its meshes.
     * @returns {CjsAvatarBuildModel} Initialized meshes and their area records.
     */
    static createModel(path, source, records)
    {
        for (let i = 0; i < records.length; i++)
        {
            for (const { area, record } of CjsAvatarFactory.pairAreas(source.meshes[i], records[i])) if (record.shader !== "") CjsAvatarFactory.setupEffect(area.effect, record.setup);
        }

        const meshes = Array.from(source.meshes, mesh => blue.classes.CloneTo(mesh)), areas = [];
        for (let i = 0; i < records.length; i++)
        {
            for (const pair of CjsAvatarFactory.pairAreas(meshes[i], records[i])) areas.push({ mesh: meshes[i], ...pair, drawBatchType: pair.record.batchType });
        }
        return { path, meshes, areas };
    }

    /**
     * A loaded bare effect, made real: the setup the catalogue resolves for its part category and batch type
     * (`GetEffectSetup`) written into its fields, then copied, which initializes it. Null for a path "" or an effect that
     * did not load.
     *
     * Ours: its loads are resMan's.
     * @param {string} path The effect's `res:` path, or "".
     * @param {string} category The category path of the part it belongs to.
     * @param {number} batchType The `TriBatchType` it draws in.
     * @returns {?Tr2Effect}
     */
    _CreateEffect(path, category, batchType)
    {
        const source = this._dataMgr.GetModelData(path);
        if (source === null) return null;
        CjsAvatarFactory.setupEffect(source, this._dataMgr.GetEffectSetup(source, category, batchType).setup);
        return blue.classes.CloneTo(source);
    }

    /**
     * The name of the part type that is the archetype (`archetype`): the foundation's, whose part holds the sculpt (the
     * controller's `SetSculpt`), as the catalogue found it (`CjsAvatarDataMgr.GetArchetypeName`).
     * @returns {string}
     */
    GetArchetypeName()
    {
        return this._dataMgr.GetArchetypeName();
    }

    /**
     * The `res:` path of a definition's archetype: its part's option, a folder below the sex's root.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} root The sex's paper doll root.
     * @returns {string}
     */
    _GetArchetypePath(definition, root)
    {
        return root + definition.GetPart(this.GetArchetypeName()).option;
    }

    /** The resMan route a `Tr2GrannyAnimation` requests its skeleton and clips on (`Tr2GrannyAnimation.cpp:333, 354`). */
    static animationRoute = "raw";

    /**
     * A mesh's areas paired with the catalogue's records of them (`GetModelAreaData`): each record is the next area of
     * its batch type.
     * @param {Tr2Mesh} mesh The mesh.
     * @param {CjsAvatarModelMesh} records The mesh's records.
     * @returns {Array<{ area: Tr2MeshArea, record: CjsAvatarModelArea }>}
     */
    static pairAreas(mesh, records)
    {
        const counts = new Map(), pairs = [];
        for (const record of records.areas)
        {
            const ordinal = counts.has(record.batchType) ? counts.get(record.batchType) : 0;
            counts.set(record.batchType, ordinal + 1);
            pairs.push({ area: mesh.GetAreas(record.batchType)[ordinal], record });
        }
        return pairs;
    }

    /**
     * Writes an area's setup into an effect not yet initialized: each texture's path on its `TriTextureParameter`, and
     * each parameter's value on its `Tr2Vector4Parameter`, adding either where the effect has none. Nothing is requested:
     * the copy that makes the effect real does that.
     *
     * Modelled on: the per-area half of EveSOF::FillMeshAreaVector (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:816-883)
     * @adapted a parameter is a dynamic Vector4 that replaces the authored one: Carbon adds a constant parameter
     *   (`AddParameterVector4`, Tr2Effect.cpp:484-497) beside an authored dynamic one, and a paper doll area's `.black`
     *   authors its `TransformUV0`, which must take the area's placement.
     * @param {Tr2Effect} effect The effect, built without initializing.
     * @param {CjsAvatarAreaValues} setup Its textures and parameters.
     * @returns {void}
     * @throws {TypeError} For a texture or parameter the effect authors as another type.
     */
    static setupEffect(effect, setup)
    {
        const resources = effect.resources, parameters = effect.parameters;
        effect.StartUpdate();
        for (const [ name, path ] of Object.entries(setup.textures))
        {
            const existing = resources.find(parameter => parameter.name === name);
            let parameter = existing === undefined ? null : BeClasses.DynamicCast(existing, TriTextureParameter);
            if (existing !== undefined && parameter === null) throw new TypeError("Character area texture is not a TriTextureParameter: " + name);
            if (parameter === null)
            {
                parameter = new TriTextureParameter();
                parameter.name = name;
                resources.Append(parameter);
            }
            parameter.resourcePath = path;
        }
        for (const [ name, value ] of Object.entries(setup.parameters))
        {
            const existing = parameters.find(parameter => parameter.name === name);
            let parameter = existing === undefined ? null : BeClasses.DynamicCast(existing, Tr2Vector4Parameter);
            if (existing !== undefined && parameter === null) throw new TypeError("Character area parameter is not a Tr2Vector4Parameter: " + name);
            if (parameter === null)
            {
                parameter = new Tr2Vector4Parameter();
                parameter.name = name;
                parameters.Append(parameter);
            }
            parameter.value.set(value);
        }
        effect.EndUpdate();
    }

}
