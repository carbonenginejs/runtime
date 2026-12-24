import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA.cpp
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA_Blue.cpp
import { type } from "#schema";
import * as CcpLog from "#logging";
import { ReflectionMode, TriBatchType } from "#consts/graphics";
import { TelemetryZone } from "../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../global/statistics/trinityTelemetryCategory.js";
import { EveSOFDataMgr } from "./EveSOFDataMgr.js";
import { StringUtils } from "./StringUtils.js";
import { EveSOFDataHull } from "./hull/EveSOFDataHull.js";
import { EveSOFDataFaction } from "./faction/EveSOFDataFaction.js";
import { EveSOFDataGeneric } from "./generic/EveSOFDataGeneric.js";
import { EveSOFDataPattern } from "./pattern/EveSOFDataPattern.js";
import { EveSOFDataLayout } from "./layout/EveSOFDataLayout.js";
import { EveSOFDataArea } from "./shared/EveSOFDataArea.js";
import { EveSOFDataTexture } from "./shared/EveSOFDataTexture.js";
import { EveSOFDataInstancedMesh } from "./shared/EveSOFDataInstancedMesh.js";
import { EveSOFUtilsParameterName } from "./shared/EveSOFUtilsParameterName.js";


const COMMAND_NAMES = Object.freeze([
  "invalid",
  "material",
  "mesh",
  "respathinsert",
  "variant",
  "class",
  "pattern",
  "layout"
]);

/** What Setup logs for each parse error EveSOFDNA.parse answers (EveSOFDNA.cpp:235, :246, :263). */
const PARSE_ERROR_MESSAGES = {
  "not-enough-parts": "Invalid SOF DNA, not enough subparts: %s",
  "malformed-command": "Invalid SOF DNA, incorrect command and args: %s",
  "missing-hull": "Couldn't find at least one hull name: %s"
};

/**
 * What a DNA string holds, as `EveSOFDNA.parse` reads it.
 *
 * @typedef {object} EveSOFDNAParse
 * @property {string} dna The string, lowercased.
 * @property {string[]} hullNames The hull names, as given.
 * @property {string} factionName The faction's name, or "" when the parse stopped before it.
 * @property {string} raceName The race's name, or "" when the parse stopped before it.
 * @property {Map<string, string[]>} commands Each command's arguments.
 * @property {?string} parseError "not-enough-parts", "malformed-command" or "missing-hull"; null when it parsed.
 */

const BUILD_CLASSES = Object.freeze([
  "ship",
  "mobile",
  "stationary",
  "swarm",
  "extension"
]);

/** Resolves a SOF DNA string against an EveSOFDataMgr. */
@be.define({
  notOwned: [
    "dataMgr"
  ],
  name: "EveSOFDNA",
  // EveSOFDNA.h:20-21: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFDNA_Blue.cpp:10-11, in Carbon's order.
  members: []
})

export class EveSOFDNA extends IRoot
{

  /** @carbon */
  static DnaCommand = Object.freeze({
    CMD_INVALID: 0,
    CMD_MATERIAL: 1,
    CMD_MESH: 2,
    CMD_RESPATHINSERT: 3,
    CMD_VARIANT: 4,
    CMD_CLASS: 5,
    CMD_PATTERN: 6,
    CMD_LAYOUT: 7,
    CMD_MAX: 8
  });

  /** @carbon */
  @type.string
  dna = "";

  /** @carbon */
  @type.object.ref("EveSOFDataMgr")
  dataMgr = null;

  /** @carbon */
  hullDatas = [];

  /** @carbon */
  factionData = null;

  /** @carbon */
  raceData = null;

  /**
   * Ours: the generic record's GenericData, generated at setup; Carbon's DNA points at the one its data manager
   * generated at load.
   * @type {import("./generic/EveSOFDataGeneric.js").GenericData|null}
   * @carbon
   */
  genericData = null;

  /** @carbon */
  patternData = null;

  /** @carbon */
  layoutData = [];

  /** @carbon */
  @type.array("EveSOFDataMgr::HullData")
  customHullData = [];

  /** @carbon */
  @type.string.array()
  hullNames = [];

  /** @carbon */
  @type.string
  factionName = "";

  /** @carbon */
  @type.string
  raceName = "";

  /** @carbon */
  @type.rawStruct("CcpMath::Sphere")
  parentBoundingSphere = null;

  /** @carbon */
  @type.rawStruct("CcpMath::AxisAlignedEllipsoid")
  parentHullShapeEllipsoid = null;

  /** @carbon */
  @type.boolean
  isSkinned = false;

  /** @carbon */
  _commands = new Map();

  /** Ours: why the DNA string failed to parse, or null; read through GetParseError. */
  _parseError = null;

  /**
   * Ours: the log line a descriptor Setup failed with (EveSOFDNA.cpp:349-380), as format and arguments, or null. The
   * layout planner runs twice in a build (resource collection, then assembly), so EveSOF.SetupLayout writes it once.
   * @type {?Array<string>}
   */
  _setupError = null;

  /**
   * Ours: each material's MaterialData, generated on its first lookup in this DNA's build (_GetMaterialData). Carbon's
   * data manager keeps it from load; ours generates it on request, so a DNA, which lives for one build, keeps what it
   * generated rather than generating it again for every parameter.
   * @type {Map<string, ?object>}
   */
  _materialData = new Map();

  /**
   * Ours: each pattern's PatternData, generated on its first lookup in this DNA's build (_GetPatternData), for the same
   * reason as _materialData.
   * @type {Map<string, ?object>}
   */
  _patternDataByName = new Map();

  /**
   * Ours: each hull's locator sets (EveSOFDataHull.getLocatorSets), generated on their first lookup in this DNA's
   * build (_GetLocatorSets), for the same reason as _materialData. Carbon's data manager builds them once, when it
   * generates the hull data (EveSOFDataMgr.cpp:1062-1069).
   * @type {Map<import("./hull/EveSOFDataHull.js").EveSOFDataHull, Map<string, Array<object>>>}
   */
  _locatorSets = new Map();

  /**
   * Carbon's Setup( dnaString, dataMgr ) (EveSOFDNA.cpp:216): resolves a
   * complete DNA string.
   *
   * @implemented
   * @param {string} dnaString
   * @param {EveSOFDataMgr} dataMgr
   * @carbon
   */
  Setup(dnaString, dataMgr)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOFDNA::Setup");
    this._setupFromString(String(dnaString ?? ""), dataMgr);
    TelemetryZone.end(zone);
  }

  /**
   * Carbon's Setup( layoutName, descriptor, parent, dataMgr ) (EveSOFDNA.cpp:339):
   * resolves a layout descriptor in its parent's context. All four parameters
   * differ from the string form; it is named after descriptor, the one that
   * carries the meaning (docs 22d1237).
   *
   * @implemented
   * @param {string} layoutName
   * @param {object} descriptor DNADescriptorData
   * @param {EveSOFDNA|null} parent
   * @param {EveSOFDataMgr} dataMgr
   * @carbon
   */
  Setup__Descriptor(layoutName, descriptor, parent, dataMgr)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOFDNA::Setup");
    this._setupFromDescriptor(String(layoutName ?? ""), descriptor, parent, dataMgr);
    TelemetryZone.end(zone);
  }

  /**
   * Returns whether the three required catalog selections resolved.
   *
   * @implemented
   * @returns {boolean} True when at least one hull, the faction and the race resolved.
   * @carbon
   */
  IsValid()
  {
    return this.hullDatas.length > 0 && this.factionData !== null && this.raceData !== null;
  }

  /**
   * Returns the stable parse failure used by non-rendering adapters.
   *
   * @returns {?string} Why Setup failed ("not-enough-parts", "malformed-command", "missing-hull", "unknown-hull",
   *   "unknown-faction", "unknown-race" or "invalid-descriptor-context"), or null when it did not.
   */
  GetParseError()
  {
    return this._parseError;
  }

  /**
   * Performs Carbon's slow command validation with unsafe C++ cases guarded.
   *
   * @implemented
   * @returns {boolean} True when the DNA is valid and parsed, and every command is known and has valid arguments;
   *   false otherwise.
   * @carbon
   */
  ValidateContent()
  {
    if (!this.IsValid() || this._parseError) return false;

    // Carbon's commands are a std::map, walked in name order.
    const commandNames = [...this._commands.keys()].sort();
    for (let i = 0; i < commandNames.length; i++)
    {
      const name = commandNames[i];
      const args = this._commands.get(name);
      switch (name)
      {
        case "material":
          if (args.length !== this.genericData.materialPrefixes.length) return false;
          if (args.some(value => value !== "none" && !this.dataMgr.HasMaterialData(value))) return false;
          break;
        // CMD_MESH has one argument (EveSOFDNA.cpp:136-142); nothing else reads it.
        case "mesh":
          if (args.length !== 1) return false;
          break;
        case "respathinsert":
          if (args.length !== 1) return false;
          break;
        case "variant":
          // Bug (EveSOFDNA.cpp:150-160; Carbon known defect CE-362): the variant is looked up only when the argument
          // count is not 1, reading the first argument even of an empty list, so a one-argument variant always passes.
          if (args.length !== 1 && !this.genericData.variants.has(args[0])) return false;
          break;
        case "class":
          if (args.length !== 1 || !BUILD_CLASSES.includes(args[0])) return false;
          break;
        case "pattern":
          if (args.length !== 3 || !this.dataMgr.HasPatternData(args[0])) return false;
          // Quirk (EveSOFDNA.cpp:172-186; Carbon known defect CE-461): when either material is "none" the other is not
          // checked.
          if (args[1] === "none" || args[2] === "none") break;
          if (!this.dataMgr.HasMaterialData(args[1]) || !this.dataMgr.HasMaterialData(args[2])) return false;
          break;
        case "layout":
          if (args.length === 0 || args.some(value => !this.dataMgr.HasLayoutData(value))) return false;
          // Bug (EveSOFDNA.cpp:191-204; Carbon known defect CE-363): a valid layout command returns at once, so the
          // commands after it in name order (material, mesh, pattern, respathinsert, variant) go unchecked.
          return true;
        default:
          CcpLog.CCP_LOGERR("Invalid command found: %s", name);
          return false;
      }
    }
    return true;
  }

  /**
   * Returns the normalized DNA text stored for the resolved selection.
   *
   * @implemented
   * @returns {string} The DNA string: the lowercased input, or the string a descriptor Setup builds.
   * @carbon
   */
  GetDnaString()
  {
    return this.dna;
  }

  /**
   * Returns the number of hull records composing this selection.
   *
   * @implemented
   * @returns {number} The number of resolved hulls.
   * @carbon
   */
  GetMultiHullCount()
  {
    return this.hullDatas.length;
  }

  /**
   * Returns the resolver's live hull-name array in composition order.
   *
   * @implemented
   * @returns {Array<string>} The hull names in DNA order; the stored array, not a copy.
   * @carbon
   */
  GetHullNames()
  {
    return this.hullNames;
  }

  /**
   * Returns the explicit DNA build-class index when valid, otherwise the first
   * hull's default.
   *
   * @implemented
   * @returns {number} An EveSOFDataHull.BuildClass value: the class command's class when it names a known one,
   *   otherwise the first hull's build class.
   * @carbon
   */
  GetBuildClass()
  {
    const args = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_CLASS);
    if (args !== null && args.length)
    {
      const index = BUILD_CLASSES.indexOf(args[0]);
      if (index !== -1) return index;
    }
    return this.hullDatas[0].buildClass;
  }

  /**
   * Returns the first hull's geometry path, rewritten to Carbon's combined path
   * convention for a multi-hull selection.
   *
   * @implemented
   * @returns {string} The geometry res path, or "" when no hull resolved.
   * @carbon
   */
  GetHullGeometryResPath()
  {
    if (this.hullDatas.length === 0) return "";
    if (this.hullDatas.length === 1) return this.hullDatas[0].geometryResFilePath ?? "";

    let result = this.hullDatas[0].geometryResFilePath ?? "";
    const variantNumber = this.hullNames.map(name => name.slice(-1)).join("");
    const nameParts = this.hullNames[0].split("_");
    const variant = nameParts[nameParts.length - 1];
    if (variant)
    {
      result = result.replace(`${variant}.gr2`, `${variantNumber}.gr2`);
      result = result.replace(`${variant}/`, "all/");
    }
    return result;
  }

  /**
   * Returns the selected hull record's live mesh-area list for a supported batch
   * type, or null.
   *
   * @implemented
   * @param {number} batchType A TriBatchType value.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>|null} The hull's areas for that batch type, the stored array; null when the hull is missing
   *   or the batch type has no area list.
   * @carbon
   */
  GetHullMeshAreas(batchType, hullIndex = 0)
  {
    const hull = this.hullDatas[hullIndex];
    if (!hull) return null;
    switch (batchType)
    {
      case TriBatchType.TRIBATCHTYPE_OPAQUE: return hull.opaqueAreas;
      case TriBatchType.TRIBATCHTYPE_DECAL: return hull.decalAreas;
      case TriBatchType.TRIBATCHTYPE_TRANSPARENT: return hull.transparentAreas;
      case TriBatchType.TRIBATCHTYPE_ADDITIVE: return hull.additiveAreas;
      case TriBatchType.TRIBATCHTYPE_DISTORTION: return hull.distortionAreas;
      default: return null;
    }
  }

  /**
   * Returns the selected hull's decal sets.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullDecalSetData, EveSOFDataMgr.cpp:945-993); ours
   *   returns the hull's own records, whose readers take the visibility hash through
   *   EveSOFDataMgr.getVisibilityGroupHash.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<import("./hull/EveSOFDataHullDecalSet.js").EveSOFDataHullDecalSet>} The hull's decal sets; the
   *   stored list, not a copy.
   * @carbon
   */
  GetHullDecalSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].decalSets;
  }

  /**
   * Returns the selected hull's light sets.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullLightSetData, EveSOFDataMgr.cpp:994-1009); ours
   *   returns the hull's own records, whose readers take each item's data through EveSOFDataHullLightSetItem.getData.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<import("./hull/EveSOFDataHullLightSet.js").EveSOFDataHullLightSet>} The hull's light sets; the
   *   stored list, not a copy.
   * @carbon
   */
  GetHullLightSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].lightSets;
  }

  /**
   * Returns the selected hull's sprite sets.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullSpriteSetData); ours returns the hull's own
   *   records.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's sprite sets; the stored list, not a copy.
   * @carbon
   */
  GetHullSpriteSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].spriteSets;
  }

  /**
   * Returns the selected hull's spotlight sets.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullSpotlightSetData); ours returns the hull's own
   *   records.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's spotlight sets; the stored list, not a copy.
   * @carbon
   */
  GetHullSpotlightSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].spotlightSets;
  }

  /**
   * Returns the faction's catalog-owned spotlight colors for the numeric group,
   * treating -1 or a missing group as absent.
   *
   * @implemented
   * @param {number} groupIndex The spotlight set's group index; -1 means none.
   * @returns {object|null} The faction's cone, flare and sprite colors for the group, or null for -1 or a group the
   *   faction does not list.
   * @carbon
   */
  GetFactionSpotlightSetData(groupIndex)
  {
    if (Number(groupIndex) === -1) return null;
    return this.factionData.spotlightSetsColors.get(Number(groupIndex)) ?? null;
  }

  /**
   * Returns the selected hull's plane sets.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullPlaneSetData); ours returns the hull's own
   *   records.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's plane sets; the stored list, not a copy.
   * @carbon
   */
  GetHullPlaneSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].planeSets;
  }

  /**
   * Returns the faction's catalog-owned plane-set colors for the numeric group,
   * treating -1 or a missing group as absent.
   *
   * @implemented
   * @param {number} groupIndex The plane set's group index; -1 means none.
   * @returns {object|null} The faction's color for the group, or null for -1 or a group the faction does not list.
   * @carbon
   */
  GetFactionPlaneSetData(groupIndex)
  {
    if (Number(groupIndex) === -1) return null;
    return this.factionData.planeSetsColors.get(Number(groupIndex)) ?? null;
  }

  /**
   * Returns the selected hull's sprite-line sets.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullSpriteLineSetData); ours returns the hull's own
   *   records.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's sprite-line sets; the stored list, not a copy.
   * @carbon
   */
  GetHullSpriteLineSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].spriteLineSets;
  }

  /**
   * Returns the selected hull's haze sets.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullHazeSetData); ours returns the hull's own
   *   records.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's haze sets; the stored list, not a copy.
   * @carbon
   */
  GetHullHazeSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].hazeSets;
  }

  /**
   * Returns the selected hull's banners grouped by usage.
   *
   * @adapted Carbon returns the data manager's stored groups; ours builds them from the hull's own banners on each
   *   call (EveSOFDataHull.getBanners).
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's banner groups (HullBannerData).
   * @carbon
   */
  GetHullBanners(hullIndex = 0)
  {
    return EveSOFDataHull.getBanners(this.hullDatas[hullIndex]);
  }

  /**
   * Returns the selected hull's banner sets.
   *
   * @adapted Carbon returns the data manager's stored sets; ours builds them from the hull's own sets on each call
   *   (EveSOFDataHull.getBannerSets).
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's banner sets (HullBannerSetData).
   * @carbon
   */
  GetHullBannerSets(hullIndex = 0)
  {
    return EveSOFDataHull.getBannerSets(this.hullDatas[hullIndex]);
  }

  /**
   * Returns legacy hull children from Carbon's first-hull-only path.
   *
   * @adapted Carbon returns the data manager's copy of each child (HullChild, EveSOFDataMgr.cpp:1070-1086); ours
   *   returns the first hull's own records.
   * @returns {Array<object>} The first hull's children; the stored list, not a copy.
   * @carbon
   */
  GetHullChildren()
  {
    return this.hullDatas[0].children;
  }

  /**
   * Returns SOF6 child sets from Carbon's first-hull-only path.
   *
   * @adapted Carbon returns the data manager's copy of each set (HullChildSetData, EveSOFDataMgr.cpp:1088-1109); ours
   *   returns the first hull's own records, whose readers take the visibility hash through
   *   EveSOFDataMgr.getVisibilityGroupHash.
   * @returns {Array<object>} The first hull's child sets; the stored list, not a copy.
   * @carbon
   */
  GetHullChildSets()
  {
    return this.hullDatas[0].childSets;
  }

  /**
   * Returns instanced attachments from Carbon's first-hull-only path.
   *
   * @adapted Carbon returns the data manager's stored meshes; ours builds each from the first hull's own record on
   *   every call (EveSOFDataInstancedMesh.getData).
   * @returns {Array<object>} The first hull's instanced meshes (HullInstancedMesh).
   * @carbon
   */
  GetHullInstancedMeshes()
  {
    const meshes = this.hullDatas[0].instancedMeshes;
    const result = [];
    for (let index = 0; index < meshes.length; index++) result.push(EveSOFDataInstancedMesh.getData(meshes[index]));
    return result;
  }

  /**
   * Returns legacy animation declarations from Carbon's first hull.
   *
   * @adapted Carbon returns the data manager's copy of each animation (HullAnimation,
   *   EveSOFDataMgr.cpp:1153-1177); ours returns the first hull's own records.
   * @returns {Array<object>} The first hull's animations; the stored list, not a copy.
   * @carbon
   */
  GetHullAnimations()
  {
    return this.hullDatas[0].animations;
  }

  /**
   * Returns the first hull's sound-emitter declarations.
   *
   * @adapted Carbon returns the data manager's copy of each emitter (HullSoundEmitter,
   *   EveSOFDataMgr.cpp:1179-1189); ours returns the first hull's own records.
   * @returns {Array<object>} The first hull's sound emitters; the stored list, not a copy.
   * @carbon
   */
  GetHullSoundEmitters()
  {
    return this.hullDatas[0].soundEmitters;
  }

  /**
   * Returns the first hull's controller declarations.
   *
   * @adapted Carbon returns the data manager's copy of each controller (HullController, EveSOFDataMgr.cpp:1191-1197);
   *   ours returns the first hull's own records, whose readers hash the group through
   *   EveSOFDataMgr.getVisibilityGroupHash.
   * @returns {Array<object>} The first hull's controllers; the stored list, not a copy.
   * @carbon
   */
  GetHullControllers()
  {
    return this.hullDatas[0].controllers;
  }

  /**
   * Returns the first hull's non-empty model-rotation curve path, or null.
   *
   * @implemented
   * @returns {string|null} The curve's res path, or null when the first hull has none.
   * @carbon
   */
  GetModelRotationCurvePath()
  {
    return this.hullDatas[0].modelRotationCurvePath || null;
  }

  /**
   * Returns the first hull's non-empty model-translation curve path, or null.
   *
   * @implemented
   * @returns {string|null} The curve's res path, or null when the first hull has none.
   * @carbon
   */
  GetModelTranslationCurvePath()
  {
    return this.hullDatas[0].modelTranslationCurvePath || null;
  }

  /**
   * Gets the faction visibility override for one legacy child group.
   *
   * @implemented
   * @param {number} groupIndex The child's group index; -1 means none.
   * @returns {{isVisible: boolean}|null} The faction's visibility for the child, or null for -1 or a group the faction
   *   does not list.
   * @carbon
   */
  GetFactionChildData(groupIndex)
  {
    const index = Number(groupIndex);
    if (index === -1) return null;
    return this.factionData.childData.get(index) ?? null;
  }

  /**
   * Returns the resolved generic catalog's banner-shader data.
   *
   * @implemented
   * @returns {import("./generic/EveSOFDataGeneric.js").GenericBannerShaderData} The banner shader data.
   * @carbon
   */
  GetGenericBannerShaderData()
  {
    return this.genericData.bannerShader;
  }

  /**
   * Returns Carbon's decal minimum screen size for one HullDecalSetItem Usage.
   *
   * @implemented
   * @param {number} usage An EveSOFDataHullDecalSetItem.Usage value.
   * @returns {number} The minimum screen size for decals of that usage.
   * @carbon
   */
  GetDecalMinScreenSize(usage)
  {
    return this.genericData.decalMinScreenSize[usage];
  }

  /**
   * Returns the greatest opaque area index for the selected hull, using zero for
   * non-opaque batches or an empty area list.
   *
   * @implemented
   * @param {number} batchType A TriBatchType value.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {number} The highest opaque area index; 0 for any other batch type, a missing hull or no opaque areas.
   * @carbon
   */
  GetHighestMeshAreaIndex(batchType, hullIndex = 0)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_OPAQUE) return 0;
    let highest = 0;
    const meshAreas = this.GetHullMeshAreas(batchType, hullIndex) ?? [];
    for (let i = 0; i < meshAreas.length; i++)
    {
      const area = meshAreas[i];
      highest = Math.max(highest, area.index);
    }
    return highest;
  }

  /**
   * Returns the selected hull record's live turret-locator list, or an empty
   * list.
   *
   * @implemented
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<object>} The hull's turret locators, each a name and a transform; the stored array, not a copy.
   * @carbon
   */
  GetHullTurretLocators(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].locatorTurrets;
  }

  /**
   * Returns a new sorted snapshot of the selected hull's locator-set names.
   *
   * @implemented
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<string>} A new array of the hull's locator-set names, sorted.
   * @carbon
   */
  GetHullLocatorSetNames(hullIndex = 0)
  {
    return [...this._GetLocatorSets(hullIndex).keys()].sort();
  }

  /**
   * Returns the selected hull's locators for a named set, or null.
   *
   * @adapted Carbon returns the data manager's stored list; ours builds it from the hull's own sets on the first lookup
   *   in this DNA's build (_GetLocatorSets).
   * @param {string} setName The locator set's name.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {Array<import("./hull/EveSOFDataHull.js").LocatorDirectionData>|null} The set's locators; null when the
   *   hull has no such set.
   * @carbon
   */
  GetHullLocators(setName, hullIndex = 0)
  {
    return this._GetLocatorSets(hullIndex).get(String(setName)) ?? null;
  }

  /**
   * Returns the locators used to place a named layout set on the selected hull, or null.
   *
   * @implemented
   * @param {number} hullIndex The hull's index in the DNA.
   * @param {string} locatorSetName The locator set's name.
   * @returns {Array<import("./hull/EveSOFDataHull.js").LocatorDirectionData>|null} The set's locators; null when the
   *   hull has no such set.
   * @carbon
   */
  GetPlacementLocators(hullIndex, locatorSetName)
  {
    return this.GetHullLocators(locatorSetName, hullIndex);
  }

  /**
   * Returns the number of layout catalog records selected by the DNA.
   *
   * @implemented
   * @returns {number} The number of layouts the DNA's layout command selected.
   * @carbon
   */
  GetLayoutCount()
  {
    return this.layoutData.length;
  }

  /**
   * Returns the catalog-owned selected layout at the numeric index, or null.
   *
   * @implemented
   * @param {number} index The layout's position in the layout command.
   * @returns {object|null} The layout data, or null when there is none at that index.
   * @carbon
   */
  GetLayoutData(index)
  {
    return this.layoutData[Number(index)] ?? null;
  }

  /**
   * Returns the total number of locators in the named set across every selected
   * hull.
   *
   * @implemented
   * @param {string} setName The locator set's name.
   * @returns {number} The number of locators in that set, summed over every hull.
   * @carbon
   */
  GetLocatorCount(setName)
  {
    let count = 0;
    for (let hullIndex = 0; hullIndex < this.hullDatas.length; hullIndex++)
    {
      const locators = this.GetHullLocators(setName, hullIndex);
      if (locators !== null) count += locators.length;
    }
    return count;
  }

  /**
   * Returns the first next-subsystem locator position for the selected hull, or
   * null.
   *
   * @implemented
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {vec3|null} The position of the hull's first next_subsystem locator, or null when it has none.
   * @carbon
   */
  GetHullNextSubsystemOffset(hullIndex = 0)
  {
    const locators = this.GetHullLocators("next_subsystem", hullIndex);
    return locators !== null ? locators[0].position : null;
  }

  /**
   * Returns the selected hull record's live audio position only when it is the
   * final hull in the composition.
   *
   * @implemented
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {vec3|null} The hull's audio position when it is the last hull, otherwise null.
   * @carbon
   */
  GetHullAudioPosition(hullIndex = 0)
  {
    if (hullIndex + 1 !== this.hullDatas.length) return null;
    return this.hullDatas[hullIndex].audioPosition;
  }

  /**
   * Returns the generic catalog's base resource path for area shaders, or an
   * empty string.
   *
   * @implemented
   * @returns {string} The area shader folder's res path, or "".
   * @carbon
   */
  GetAreaShaderLocationResPath()
  {
    return this.genericData.areaShaderLocation;
  }

  /**
   * Returns the generic catalog's base resource path for decal shaders, or an
   * empty string.
   *
   * @implemented
   * @returns {string} The decal shader folder's res path, or "".
   * @carbon
   */
  GetDecalShaderLocationResPath()
  {
    return this.genericData.decalShaderLocation;
  }

  /**
   * Carbon returns constant decal shader 0.
   *
   * @implemented
   * @returns {number} Always 0.
   * @carbon
   */
  GetDecalShader()
  {
    return 0;
  }

  /**
   * Reports whether the first selected hull uses decal sets.
   *
   * @implemented
   * @returns {boolean} False: no hull record holds the member.
   * @carbon
   */
  IsHullUsingDecalSets()
  {
    // Bug (EveSOFDNA.cpp:1203-1206; Carbon known defect CE-361): Carbon reads isUsingDecalSets, which GenerateHullData
    // never writes (EveSOFDataMgr.h:544), so the answer is indeterminate; nothing in Carbon calls it. No hull record
    // holds the member, so ours answers false.
    return this.hullDatas[0].isUsingDecalSets === true;
  }

  /**
   * Returns the generic animated or static shader prefix requested by the
   * caller.
   *
   * @implemented
   * @param {boolean} isAnimated Whether to return the prefix for animated hulls.
   * @returns {string} The generic data's animated or static shader prefix, or "".
   * @carbon
   */
  GetShaderPrefix(isAnimated)
  {
    return isAnimated ? this.genericData.shaderPrefixAnimated : this.genericData.shaderPrefix;
  }

  /**
   * Builds an area-shader resource path from the generic base path, the current
   * hull animation prefix, and the supplied suffix.
   *
   * @implemented
   * @param {string} path The shader's path below the area shader folder, such as `quad/quadv5.fx`.
   * @returns {string} The area shader folder, then the path with the shader prefix inserted after its last slash.
   * @carbon
   */
  GetCompleteShaderPath(path)
  {
    // Carbon's StringInsertStubAfter inserts after the LAST slash, including
    // shader suffixes that contain subdirectories (quad/quadv5.fx).
    const shaderPath = `/${path}`,
        index = shaderPath.lastIndexOf("/") + 1;
    return `${this.GetAreaShaderLocationResPath()}${shaderPath.slice(0, index)}${this.GetShaderPrefix(this.IsHullAnimated())}${shaderPath.slice(index)}`;
  }

  /**
   * Returns the generic catalog's area-shader definition with the requested
   * name, or null.
   *
   * @implemented
   * @param {string} shaderName The area shader's name.
   * @returns {object|null} The generic data's entry for that shader, or null when it lists none.
   * @carbon
   */
  GetGenericAreaShaderData(shaderName)
  {
    return this.genericData.areaShaderData.get(shaderName) ?? null;
  }

  /**
   * Returns the generic catalog's decal-shader definition with the requested
   * name, or null.
   *
   * @implemented
   * @param {string} shaderName The decal shader's name.
   * @returns {object|null} The generic data's entry for that shader, or null when it lists none.
   * @carbon
   */
  GetGenericDecalShaderData(shaderName)
  {
    return this.genericData.decalShaderData.get(shaderName) ?? null;
  }

  /**
   * Returns a hull-local texture path for a projected opaque mesh index.
   *
   * @adapted returns the path, or null, where Carbon returns a bool and fills an out parameter (EveSOFDNA.cpp:819-836).
   * @param {string} textureName The texture's name.
   * @param {number} meshIndex The opaque area's mesh index.
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @param {((path: string) => boolean)|null} [resourceExists=null] Reports whether a res path exists; passed to
   *   ModifyTextureResPath.
   * @param {Map<string, boolean>|null} [cache=null] Existence results by path; passed to ModifyTextureResPath.
   * @returns {string|null} The texture's res path after ModifyTextureResPath, or null when no opaque area has that
   *   mesh index or the area has no such texture.
   * @carbon
   */
  GetHullTextureWithMeshIndex(textureName, meshIndex, hullIndex = 0, resourceExists = null, cache = null)
  {
    const hull = this.hullDatas[hullIndex];
    // Bug (EveSOFDNA.cpp:489-531; Carbon known defect CE-366): SetupCustomData never fills a variant's custom hull
    // lookup, so on a variant DNA this finds nothing.
    const lookup = this.customHullData.length
      ? hull.meshIndexToOpaqueAreaLookup : EveSOFDataHull.getMeshIndexToOpaqueAreaLookup(hull);
    const areaIndex = lookup.get(Number(meshIndex));
    if (areaIndex === undefined) return null;
    const texture = EveSOFDataTexture.getMapByName(hull.opaqueAreas[areaIndex].textures).get(String(textureName));
    if (!texture) return null;
    return this.ModifyTextureResPath(texture.resFilePath, resourceExists, cache);
  }

  /**
   * Returns the resolved generic catalog's damage settings.
   *
   * @implemented
   * @returns {object} The generic damage data.
   * @carbon
   */
  GetGenericDamageData()
  {
    return this.genericData.damage;
  }

  /**
   * Returns the resolved generic catalog's hull-damage settings.
   *
   * @implemented
   * @returns {object} The generic hull-damage data.
   * @carbon
   */
  GetGenericHullDamageData()
  {
    return this.genericData.hullDamage;
  }

  /**
   * Returns the resolved generic catalog's swarm behavior properties.
   *
   * @implemented
   * @returns {object} The generic swarm behavior properties.
   * @carbon
   */
  GetGenericSwarmProperties()
  {
    return this.genericData.swarmBehavior;
  }

  /**
   * Returns the resolved race catalog's damage settings.
   *
   * @implemented
   * @returns {object} The race's damage data.
   * @carbon
   */
  GetRaceDamageData()
  {
    return this.raceData.damage;
  }

  /**
   * Returns the resolved race catalog's booster settings.
   *
   * @implemented
   * @returns {object} The race's booster data.
   * @carbon
   */
  GetRaceBoosterData()
  {
    return this.raceData.boosters;
  }

  /**
   * Returns the selected hull's booster settings.
   *
   * @adapted Carbon returns the data manager's stored HullBoosterData; ours builds it from the hull's own booster
   *   record on each call (EveSOFDataHull.getBoosters).
   * @param {number} [hullIndex=0] The hull's index in the DNA.
   * @returns {object} The hull's booster data.
   * @carbon
   */
  GetHullBoosterData(hullIndex = 0)
  {
    return EveSOFDataHull.getBoosters(this.hullDatas[hullIndex]);
  }

  /**
   * Returns the combined number of authored booster items across all selected
   * hulls.
   *
   * @implemented
   * @returns {number} The number of booster items, summed over every hull.
   * @carbon
   */
  GetHullBoosterCount()
  {
    let count = 0;
    for (let index = 0; index < this.hullDatas.length; index++)
    {
      const booster = this.hullDatas[index].booster;
      if (booster !== null) count += booster.items.length;
    }
    return count;
  }

  /**
   * Returns the first hull's numeric impact-effect type, defaulting to no impact
   * effect.
   *
   * @implemented
   * @returns {number} The first hull's EveSOFDataHull.ImpactEffectType value.
   * @carbon
   */
  GetImpactEffectType()
  {
    return this.hullDatas[0].impactEffectType;
  }

  /**
   * Returns the generic shield-shader path selected by the hull's impact-effect
   * type, or null when no supported shield effect applies.
   *
   * @implemented
   * @returns {string|null} The generic damage data's ellipsoid or hull shield shader path for the first hull's impact
   *   effect type; null for any other type, or when there is no generic damage data.
   * @carbon
   */
  GetImpactShieldShader()
  {
    const damage = this.GetGenericDamageData();
    if (!damage) return null;
    switch (this.GetImpactEffectType())
    {
      case EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_ELLIPSOID: return damage.shieldShaderEllipsoid ?? "";
      case EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_HULL: return damage.shieldShaderHull ?? "";
      default: return null;
    }
  }

  /**
   * Applies Carbon's optional faction/DNA texture path insertion.
   *
   * @adapted a browser has no synchronous FileExists (EveSOFDNA.cpp:991-1014): the caller injects resourceExists.
   * @param {string} resourcePath The texture's res path.
   * @param {((path: string) => boolean)|null} [resourceExists=null] Reports whether a res path exists.
   * @param {Map<string, boolean>|null} [cache=null] Existence results by path; read first, and given each new result.
   * @returns {string} The path with the insert added to its folder and file name when that path exists; otherwise
   *   resourcePath, which is also what comes back with no insert or no resourceExists.
   * @carbon
   */
  ModifyTextureResPath(resourcePath, resourceExists = null, cache = null)
  {
    let insert = this.factionData.resPathInsert || null;
    const args = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_RESPATHINSERT);
    if (args !== null && args.length === 1) insert = args[0] === "none" ? null : args[0];
    if (!insert || typeof resourceExists !== "function") return resourcePath;

    // insert sub folder (EveSOFDNA.cpp:980-985); a path with no folder takes none
    const slash = resourcePath.lastIndexOf("/");
    const withFolder = slash === -1
      ? resourcePath
      : `${resourcePath.slice(0, slash + 1)}${insert}/${resourcePath.slice(slash + 1)}`;
    // insert part into filename (EveSOFDNA.cpp:987-989)
    const candidate = StringUtils.stringInsertStubBefore(withFolder, "_", `_${insert}`);
    if (candidate === null) return resourcePath;

    if (cache && cache.has(candidate)) return cache.get(candidate) ? candidate : resourcePath;
    const exists = resourceExists(candidate) === true;
    if (cache) cache.set(candidate, exists);
    return exists ? candidate : resourcePath;
  }

  /**
   * Returns the resolved faction's catalog-owned color array, one entry per faction color.
   *
   * @implemented
   * @returns {Array<vec4>} The faction's colors, indexed by color type; the stored array, not a copy.
   * @carbon
   */
  GetColorSet()
  {
    return this.factionData.colorData.colors;
  }

  /**
   * Returns the resolved faction's catalog-owned logo at the numeric index, or
   * null.
   *
   * @implemented
   * @param {number} index The logo's type index.
   * @returns {object|null} The faction's logo at that index, or null when there is none.
   * @carbon
   */
  GetLogo(index)
  {
    return this.factionData.logoSetData.logos[Number(index)] ?? null;
  }

  /**
   * Reports whether the indexed faction logo exists and declares at least one
   * texture.
   *
   * @implemented
   * @param {number} index The logo's type index.
   * @returns {boolean} True when the logo exists and has at least one texture.
   * @carbon
   */
  HasLogoSet(index)
  {
    const logo = this.GetLogo(index);
    return logo !== null && logo.textures.size > 0;
  }

  /**
   * Reports whether the faction visibility set contains the supplied value after
   * unsigned 32-bit normalization.
   *
   * @implemented
   * @param {number} hash A visibility group name's hash.
   * @returns {boolean} True when the faction's visibility set holds the hash.
   * @carbon
   */
  IsInVisibilityData(hash)
  {
    return this.factionData.visibilityData.has(Number(hash) >>> 0);
  }

  /**
   * Resolves one mesh parameter using Carbon's ordered material fallbacks.
   *
   * @implemented
   * @param {number} areaType An EveSOFDataArea.AreaType value.
   * @param {string} parameterName The parameter's name, which may start with a material prefix.
   * @param {Map<string, vec4>|null} [hullParameters=null] The hull area's own parameters, read last.
   * @param {number} [blockedMaterials=0] Bit mask of the material indices the material command may not supply.
   * @returns {vec4|null} The first value found in the material command, the pattern command, the faction's default
   *   pattern materials, the wreck, race and faction area materials, then hullParameters; null when none has it.
   * @carbon
   */
  GetMeshAreaParameter(areaType, parameterName, hullParameters = null, blockedMaterials = 0)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOFDNA::GetMeshAreaParameter");
    try
    {
      let info;
      let value;
      const materialArgs = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_MATERIAL);
      if (materialArgs)
      {
        info = new EveSOFUtilsParameterName(this.genericData.materialPrefixes, parameterName);
        const materialIndex = info.GetMaterialIdx();
        if (materialIndex !== -1 && materialIndex < materialArgs.length && materialIndex < 32)
        {
          const blocked = (blockedMaterials >>> 0) & (1 << materialIndex);
          if (!blocked)
          {
            value = findMaterialParameter(this, materialArgs[materialIndex], info.GetShortName());
            if (value) return value;
          }
        }
      }

      const patternArgs = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN);
      if (patternArgs)
      {
        info = new EveSOFUtilsParameterName(this.genericData.patternMaterialPrefixes, parameterName);
        const materialIndex = info.GetMaterialIdx();
        if (materialIndex !== -1 && 1 + materialIndex < patternArgs.length)
        {
          value = findMaterialParameter(this, patternArgs[1 + materialIndex], info.GetShortName());
          if (value) return value;
        }
      }

      info = new EveSOFUtilsParameterName(this.genericData.patternMaterialPrefixes, parameterName);
      if (info.GetMaterialIdx() === 0)
      {
        value = findMaterialParameter(
          this,
          this.factionData.defaultPatternLayer1MaterialName,
          info.GetShortName()
        );
        if (value) return value;
      }
      else if (info.GetMaterialIdx() === 1 && this.UsingSof6())
      {
        value = findMaterialParameter(
          this,
          this.factionData.defaultPatternLayer2MaterialName,
          info.GetShortName()
        );
        if (value) return value;
      }

      info = new EveSOFUtilsParameterName(this.genericData.materialPrefixes, parameterName);
      if (areaType === EveSOFDataArea.AreaType.TYPE_WRECK)
      {
        value = findAreaMaterialParameter(this, this.GetColorSet(), this.genericData.genericWreckMaterialData, areaType, info);
        if (value) return value;
      }
      if (areaType === EveSOFDataArea.AreaType.TYPE_PRIMARY || areaType === EveSOFDataArea.AreaType.TYPE_REACTOR)
      {
        value = findAreaMaterialParameter(this, this.GetColorSet(), this.raceData.areaMaterials, areaType, info);
        if (value) return value;
      }
      value = findAreaMaterialParameter(this, this.GetColorSet(), this.factionData.areaMaterials, areaType, info);
      if (value) return value;

      return hullParameters ? hullParameters.get(String(parameterName)) ?? null : null;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Resolves a turret shader parameter after applying the faction's material-usage remap.
   *
   * @implemented
   * @param {string} parameterName The parameter's name, which may start with a material prefix.
   * @returns {vec4|null} What GetMeshAreaParameter finds for the turret area type once the faction's material usage
   *   has remapped the prefix; null when nothing has it.
   * @carbon
   */
  GetFactionTurretParameters(parameterName)
  {
    const info = new EveSOFUtilsParameterName(
      this.genericData.materialPrefixes,
      parameterName
    );
    if (info.IsMaterialIdxValid())
    {
      // Fix (EveSOFDNA.cpp:1378; Carbon known defect CE-437): Carbon indexes the four-entry materialUsageList
      // (EveSOFDataMgr.h:628) with no bound test, so a material index past 3 reads past its end; ours keeps such an
      // index as it is.
      const materialIndex = info.GetMaterialIdx();
      info.ChangeMaterialIdx(this.genericData, this.factionData.materialUsageList[materialIndex] ?? materialIndex);
    }
    return this.GetMeshAreaParameter(this.genericData.turretAreaType, info.GetFullName());
  }

  /**
   * Returns the active pattern's layer count, selecting explicit, SOF6
   * faction-default, or legacy hull-default data as appropriate.
   *
   * Quirk (EveSOFDNA.cpp:1482-1511; Carbon known defect CE-348): a pattern command whose pattern does not exist
   * counts the faction's or hull's default layers, while GetPatternApplicationData answers null, so the PPT
   * stays enabled with no layers or masks.
   *
   * @implemented
   * @returns {number} The number of pattern layers.
   * @carbon
   */
  GetPatternLayerCount()
  {
    if (this.patternData)
    {
      const application = this.GetHullPatternApplicationData();
      return application !== null ? application.layerAndProjection.length : 0;
    }
    if (this.UsingSof6())
    {
      const application = this.GetFactionalPatternApplicationData();
      return application !== null ? application.layerAndProjection.length : 0;
    }
    return EveSOFDataHull.getDefaultPattern(this.hullDatas[0]).enabled ? 1 : 0;
  }

  /**
   * Returns the faction-default pattern's catalog-owned application for the
   * first hull, or null.
   *
   * @implemented
   * @returns {object|null} The faction's default pattern's application for the first hull, or null when that pattern
   *   or its entry for the hull is missing.
   * @carbon
   */
  GetFactionalPatternApplicationData()
  {
    const pattern = this._GetPatternData(this.factionData.defaultPatternName);
    return pattern !== null ? pattern.applicationData.get(this.hullNames[0]) ?? null : null;
  }

  /**
   * Returns the selected pattern's SOF6 or legacy catalog application for the
   * first hull, or null.
   *
   * @implemented
   * @returns {object|null} The selected pattern's SOF6 or legacy application for the first hull, or null when there
   *   is no pattern or no entry for the hull.
   * @carbon
   */
  GetHullPatternApplicationData()
  {
    if (!this.patternData) return null;
    const applications = this.patternData.sof6
      ? this.patternData.applicationData
      : this.patternData.oldApplicationData;
    return applications.get(this.hullNames[0]) ?? null;
  }

  /**
   * Resolves explicit or SOF6 faction pattern applications and otherwise
   * synthesizes a fresh legacy default wrapper.
   *
   * @adapted garbage collection: a fresh default application needs no delete flag, so Carbon's out-parameter goes.
   *   The default is a plain record whose one { layer, projection } entry refers to the faction's layer and the
   *   hull's projection, where Carbon copies both into a std::pair in a new PatternApplicationData.
   * @returns {object|null} The pattern command's application, the faction default's on SOF6, or otherwise a new
   *   application of the faction's default layer and the first hull's default projection; null when none is found.
   * @carbon
   */
  GetPatternApplicationData()
  {
    if (!this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_PATTERN))
    {
      if (this.UsingSof6()) return this.GetFactionalPatternApplicationData();
      const projection = EveSOFDataHull.getDefaultPattern(this.hullDatas[0]);
      return { layerAndProjection: [{ layer: this.factionData.defaultPatternInfo, projection }] };
    }
    return this.GetHullPatternApplicationData();
  }

  /**
   * Returns the catalog-owned projection for a valid active pattern layer, or
   * null.
   *
   * @implemented
   * @param {object|null} application The pattern application, as GetPatternApplicationData returns it.
   * @param {number} layer The layer's index.
   * @returns {object|null} The layer's projection, or null when application is null, the layer is past the count, or a
   *   legacy default pattern is asked for a layer past 0.
   * @carbon
   */
  GetPatternProjectionData(application, layer)
  {
    if (application === null) return null;
    if (!this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_PATTERN) && !this.UsingSof6())
    {
      // only 1 layer for default patterns
      if (layer > 0) return null;
      return application.layerAndProjection[0].projection;
    }
    // Bug (EveSOFDNA.cpp:1615-1619; Carbon known defect CE-365): the bound test is size < layer, so a layer equal to the
    // count reads one past the end; ours throws there. Carbon's callers ask only below the count.
    if (application.layerAndProjection.length < layer) return null;
    return application.layerAndProjection[layer].projection;
  }

  /**
   * Returns the catalog-owned settings for a valid active pattern layer, or
   * null.
   *
   * @implemented
   * @param {object|null} application The pattern application, as GetPatternApplicationData returns it.
   * @param {number} layer The layer's index.
   * @returns {object|null} The layer's settings, or null when application is null, the layer is past the count, or a
   *   legacy default pattern is asked for a layer past 0.
   * @carbon
   */
  GetPatternLayerData(application, layer)
  {
    if (application === null) return null;
    if (!this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_PATTERN) && !this.UsingSof6())
    {
      // only 1 layer for default patterns
      if (layer > 0) return null;
      return application.layerAndProjection[0].layer;
    }
    // Bug (EveSOFDNA.cpp:1644-1648; Carbon known defect CE-365): the bound test is size < layer, so a layer equal to the
    // count reads one past the end; ours throws there. Carbon's callers ask only below the count.
    if (application.layerAndProjection.length < layer) return null;
    return application.layerAndProjection[layer].layer;
  }

  /**
   * Returns a shallow copy of the pattern layer's material-target array, or
   * null.
   *
   * @implemented
   * @param {object|null} layerData The pattern layer, as GetPatternLayerData returns it.
   * @returns {Array<number>|null} A copy of the layer's four material-target flags, or null when layerData is null.
   * @carbon
   */
  GetMaterialTargets(layerData)
  {
    return layerData ? layerData.materialTargets.slice() : null;
  }

  /**
   * Reports whether the pattern layer explicitly enables the numeric hull-area
   * type.
   *
   * @implemented
   * @param {object|null} layerData The pattern layer, as GetPatternLayerData returns it.
   * @param {number} areaType An EveSOFDataArea.AreaType value.
   * @returns {boolean} True when the layer applies to that area type; false when layerData is null.
   * @carbon
   */
  IsPatternLayerApplicableToArea(layerData, areaType)
  {
    return layerData ? layerData.applicableAreas.get(Number(areaType)) === true : false;
  }

  /**
   * Returns the first hull category's configured reflection mode, falling back
   * to Carbon's built-in category rules.
   *
   * @implemented
   * @returns {number} A ReflectionMode value.
   * @carbon
   */
  GetReflectionMode()
  {
    const category = this.hullDatas[0].category ?? "";
    const categories = this.genericData.categoryData;
    if (categories.size)
    {
      return categories.get(category) ?? ReflectionMode.REFLECT_NEVER;
    }
    if (category === "hangar" || category === "hangar4k") return ReflectionMode.REFLECT_LOW_MEDIUM_HIGH;
    if (category.includes("station") || category.includes("structure") || category === "jumpgate")
    {
      return ReflectionMode.REFLECT_MEDIUM_AND_HIGH;
    }
    return ReflectionMode.REFLECT_NEVER;
  }

  /**
   * Returns a newly allocated sphere enclosing every selected hull after
   * applying chained next-subsystem offsets.
   *
   * @implemented
   * @returns {Array<number>} A new [x, y, z, radius] sphere; [0, 0, 0, -1], Carbon's uninitialized sphere
   *   (Sphere_inline.h:9-13), when no hull has a sphere with a non-negative radius.
   * @carbon
   */
  GetHullBoundingSphere()
  {
    let result = [0, 0, 0, -1];
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < this.hullDatas.length; hullIndex++)
    {
      const source = this.hullDatas[hullIndex].boundingSphere;
      result = includeSphere(result, [
        source[0] + hullOffset[0],
        source[1] + hullOffset[1],
        source[2] + hullOffset[2],
        source[3]
      ]);
      const next = this.GetHullNextSubsystemOffset(hullIndex);
      if (next)
      {
        hullOffset[0] += next[0];
        hullOffset[1] += next[1];
        hullOffset[2] += next[2];
      }
    }
    return result;
  }

  /**
   * Returns a fresh descriptor referencing the first resolved hull's live
   * ellipsoid vectors.
   *
   * @implemented
   * @returns {{center: vec3, radius: vec3}} A new object whose center and radius are the first hull's vectors.
   * @carbon
   */
  GetHullShapeEllipsoid()
  {
    const hull = this.hullDatas[0];
    return { center: hull.shapeEllipsoidCenter, radius: hull.shapeEllipsoidRadius };
  }

  /**
   * Returns a defensive copy of the resolver-owned parent bounding sphere, or
   * null.
   *
   * @implemented
   * @returns {Array<number>|null} A copy of the parent's [x, y, z, radius] sphere, or null when it is not set.
   * @carbon
   */
  GetParentBoundingSphere()
  {
    return EveSOFDNA._CopySphere(this.parentBoundingSphere);
  }

  /**
   * Returns the resolver-owned parent hull-shape ellipsoid descriptor, or null.
   *
   * @implemented
   * @returns {object|null} The parent's ellipsoid, with center and radius, the stored object; null when it is not set.
   * @carbon
   */
  GetParentHullShapeEllipsoid()
  {
    return this.parentHullShapeEllipsoid;
  }

  /**
   * Replaces the parent bounding sphere with a defensive copy of the supplied
   * coordinates.
   *
   * @implemented
   * @param {ArrayLike<number>|null} boundingSphere The [x, y, z, radius] sphere, or null.
   * @carbon
   */
  SetParentBoundingSphere(boundingSphere)
  {
    this.parentBoundingSphere = EveSOFDNA._CopySphere(boundingSphere);
  }

  /**
   * Replaces the parent hull-shape ellipsoid with a deep copy of the supplied
   * center and radius vectors.
   *
   * @implemented
   * @param {object|null} ellipsoid The ellipsoid, with center and radius vectors, or null.
   * @carbon
   */
  SetParentShapeEllipsoidInfo(ellipsoid)
  {
    this.parentHullShapeEllipsoid = EveSOFDNA._CopyEllipsoid(ellipsoid);
  }

  /**
   * Creates a detached coordinate array from a sphere-like value, preserving
   * null.
   *
   * @param {ArrayLike<number>|null} sphere The sphere, or null.
   * @returns {Array<number>|null} A new array of its values, or null.
   */
  static _CopySphere(sphere)
  {
    return sphere ? Array.from(sphere) : null;
  }

  /**
   * Creates a detached ellipsoid descriptor with copied center and radius
   * arrays, preserving null components.
   *
   * @param {object|null} ellipsoid The ellipsoid, with center and radius, or null.
   * @returns {object|null} A new ellipsoid with copied center and radius arrays, or null.
   */
  static _CopyEllipsoid(ellipsoid)
  {
    if (!ellipsoid) return null;
    return { center: Array.from(ellipsoid.center), radius: Array.from(ellipsoid.radius) };
  }

  /**
   * Reports the resolver's current skinned-animation flag, which layouts may
   * disable independently of catalog data.
   *
   * @implemented
   * @returns {boolean} True when the hull is skinned and animation has not been disabled.
   * @carbon
   */
  IsHullAnimated()
  {
    return this.isSkinned;
  }

  /**
   * Disables skinned animation for this resolved DNA without modifying the
   * source hull record.
   *
   * @implemented
   * @carbon
   */
  DisableAnimation()
  {
    this.isSkinned = false;
  }

  /**
   * Reports whether multi-hull composition or the first hull's flag requires
   * dynamic bounds.
   *
   * @implemented
   * @returns {boolean} True when there is more than one hull or the first hull enables a dynamic bounding sphere.
   * @carbon
   */
  DynamicBoundingSphereEnabled()
  {
    return this.hullDatas.length > 1 || this.hullDatas[0].enableDynamicBoundingSphere === true;
  }

  /**
   * Reports whether the first selected hull is authored to cast shadows.
   *
   * @implemented
   * @returns {boolean} False only when the first hull sets castShadow to false.
   * @carbon
   */
  CastShadow()
  {
    // EveSOFDataHull defaults m_castShadow to true (EveSOFData.cpp:347), and a
    // .black record omits a field at its default: absent means true.
    return this.hullDatas[0].castShadow !== false;
  }

  /**
   * Reports whether the parsed command map contains the supplied command name or
   * valid numeric command.
   *
   * @implemented
   * @param {number|string} command An EveSOFDNA.DnaCommand value, or a command name.
   * @returns {boolean} True when the DNA holds that command.
   * @carbon
   */
  HasDnaCommand(command)
  {
    const name = commandName(command);
    return name !== null && this._commands.has(name);
  }

  /**
   * Returns a defensive copy of the supplied DNA command's parsed arguments, or
   * null.
   *
   * @implemented
   * @param {number|string} command An EveSOFDNA.DnaCommand value, or a command name.
   * @returns {Array<string>|null} A copy of the command's arguments, or null when the DNA does not hold it.
   * @carbon
   */
  GetDnaCommandArgs(command)
  {
    const name = commandName(command);
    if (name === null || !this._commands.has(name)) return null;
    return this._commands.get(name).slice();
  }

  /**
   * Reports whether the first selected hull uses the SOF6 data model.
   *
   * @implemented
   * @returns {boolean} True when the first hull is SOF6 data; false with no hull.
   * @carbon
   */
  UsingSof6()
  {
    return this.hullDatas.length > 0 && this.hullDatas[0].sof6 === true;
  }

  /**
   * Returns the faction catalog name resolved for this DNA.
   *
   * @implemented
   * @returns {string} The faction's name.
   * @carbon
   */
  GetFactionName()
  {
    return this.factionName;
  }

  /**
   * Returns the race catalog name resolved for this DNA.
   *
   * @implemented
   * @returns {string} The race's name.
   * @carbon
   */
  GetRaceName()
  {
    return this.raceName;
  }

  /**
   * The names a DNA string holds, read without a data manager: the parse half of Carbon's
   * Setup( dnaString, dataMgr ) (EveSOFDNA.cpp:229-268), which `_setupFromString` runs before it resolves the
   * names, and which a caller that fetches the named records before a build runs too. One grammar, here.
   * Ours: Carbon parses only inside Setup. It logs nothing; `_setupFromString` logs a parse error as Setup does.
   *
   * @param {string} dnaString The DNA.
   * @returns {EveSOFDNAParse} What the string holds, as far as it parsed.
   */
  static parse(dnaString)
  {
    // A DNA string is lowercased before anything reads it. Every catalog name
    // it can contain — hull, faction, race, command, material, pattern, layout
    // — is canonically lowercase, so case carries no meaning and folding it
    // costs nothing.
    //
    // Carbon compares command names exactly
    // (`cit->first.compare( s_dnaCommands[i] )`) and looks catalog names up as
    // given. Authored EVE skins do not respect that: designs in the live feed
    // carry `MATERIAL?...`, and porting the exact comparison faithfully
    // rejected them with "Invalid SOF DNA content". Deliberate deviation.
    // It costs a record keyed in mixed case, which Carbon finds as given
    // (EveSOFDataMgr.cpp:191-210, no folding in EveSOFDNA::Setup, :216): the
    // shipped hull js4_controlT cannot be built from DNA here.
    const dna = String(dnaString).toLowerCase();
    const result = { dna, hullNames: [], factionName: "", raceName: "", commands: new Map(), parseError: null };

    const parts = splitCarbon(dna, ":");
    if (parts.length < 3)
    {
      result.parseError = "not-enough-parts";
      return result;
    }

    for (let index = 3; index < parts.length; index++)
    {
      const command = splitCarbon(parts[index], "?");
      if (command.length !== 2)
      {
        result.parseError = "malformed-command";
        return result;
      }
      result.commands.set(command[0], splitCarbon(command[1], ";"));
    }

    result.hullNames = splitCarbon(parts[0], ";");
    if (result.hullNames.length === 0)
    {
      result.parseError = "missing-hull";
      return result;
    }
    result.factionName = parts[1];
    result.raceName = parts[2];
    return result;
  }

  /**
   * Resets and repopulates this resolver from a lower-cased DNA string,
   * recording parse failures instead of throwing.
   *
   * @param {string} dnaString The DNA string.
   * @param {EveSOFDataMgr} dataMgr The data manager the names are looked up in.
   */
  _setupFromString(dnaString, dataMgr)
  {
    const parsed = EveSOFDNA.parse(dnaString);
    this._reset(parsed.dna, dataMgr);
    this._commands = parsed.commands;
    this.hullNames = parsed.hullNames;
    this.factionName = parsed.factionName;
    this.raceName = parsed.raceName;

    // Each failure logs as Carbon's Setup does (EveSOFDNA.cpp:233-300) and
    // leaves the DNA invalid, so EveSOF's builds return null (EveSOF.cpp:584-587).
    const channel = CcpLog.GetModuleChannel("trinity");
    if (parsed.parseError !== null)
    {
      CcpLog.CCP_LOGERR_CH(channel, PARSE_ERROR_MESSAGES[parsed.parseError], dnaString);
      this._parseError = parsed.parseError;
      return;
    }

    for (let i = 0; i < this.hullNames.length; i++)
    {
      const name = this.hullNames[i];
      const hull = dataMgr.GetHullData(name);
      if (!hull)
      {
        CcpLog.CCP_LOGERR_CH(channel, "Couldn't find the requested hull: %s", name);
        this._parseError = "unknown-hull";
        return;
      }
      this.hullDatas.push(hull);
    }

    // Carbon's faction and race messages give only the DNA; ours also name the
    // part that was not found. The manager gives the faction record, from which
    // the DNA keeps FactionData, as Carbon's does.
    const faction = dataMgr.GetFactionData(this.factionName);
    this.factionData = faction !== null ? EveSOFDataFaction.generateFactionData(faction) : null;
    if (!this.factionData)
    {
      CcpLog.CCP_LOGERR_CH(channel, "Couldn't find the requested faction %s: %s", this.factionName, dnaString);
      this._parseError = "unknown-faction";
      return;
    }
    this.raceData = dataMgr.GetRaceData(this.raceName);
    if (!this.raceData)
    {
      CcpLog.CCP_LOGERR_CH(channel, "Couldn't find the requested race %s: %s", this.raceName, dnaString);
      this._parseError = "unknown-race";
      return;
    }

    const pattern = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN);
    if (pattern !== null && pattern.length) this.patternData = this._GetPatternData(pattern[0]);
    const layouts = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_LAYOUT);
    // The manager gives the layout records, from which the DNA keeps their LayoutData, as Carbon's does.
    if (layouts)
    {
      const records = dataMgr.GetLayoutData__Vector(layouts);
      this.layoutData = records.map(layout => EveSOFDataLayout.generateLayoutData(layout));
    }
    this.genericData = EveSOFDataGeneric.generateGenericData(dataMgr.GetGenericData());

    if (this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_VARIANT)) this._SetupCustomData();
    this.parentBoundingSphere = this.GetHullBoundingSphere();
    this.parentHullShapeEllipsoid = EveSOFDNA._CopyEllipsoid(this.GetHullShapeEllipsoid());
    this.isSkinned = this.hullDatas[0].isSkinned === true;
  }

  /**
   * Resets and repopulates this nested resolver from a layout descriptor while
   * inheriting the parent's command and bounds context.
   *
   * @adapted browser async I/O: the build's resource collection pass runs the layout planner a second time, so a failure's log line is kept in `_setupError` for EveSOF.SetupLayout to write once.
   * @param {string} layoutName The layout's name, used in log lines.
   * @param {object} descriptor The layout descriptor (DNADescriptorData).
   * @param {EveSOFDNA|null} parent The DNA the layout is placed in.
   * @param {EveSOFDataMgr|null} dataMgr The data manager the names are looked up in.
   */
  _setupFromDescriptor(layoutName, descriptor, parent, dataMgr)
  {
    this._reset("", dataMgr);
    if (!descriptor || !parent || !dataMgr)
    {
      this._parseError = "invalid-descriptor-context";
      return;
    }

    // Carbon logs each failure here (EveSOFDNA.cpp:349-380); it is kept in _setupError for EveSOF.SetupLayout.
    this.hullNames = splitCarbon(String(descriptor.hull ?? ""), ";");
    for (let i = 0; i < this.hullNames.length; i++)
    {
      const name = this.hullNames[i];
      const hull = dataMgr.GetHullData(name);
      if (!hull)
      {
        this._setupError = ["Couldn't find the requested hull: %s for layout: %s", name, layoutName];
        this._parseError = "unknown-hull";
        return;
      }
      this.hullDatas.push(hull);
    }
    if (this.hullDatas.length === 0)
    {
      this._setupError = ["Couldn't find at least one hull name for layout: %s", layoutName];
      this._parseError = "missing-hull";
      return;
    }

    this.factionName = descriptor.faction || parent.factionName;
    this.raceName = descriptor.race || parent.raceName;
    // The manager gives the faction record, from which the DNA keeps FactionData, as Carbon's does.
    const faction = dataMgr.GetFactionData(this.factionName);
    this.factionData = faction !== null ? EveSOFDataFaction.generateFactionData(faction) : null;
    if (!this.factionData)
    {
      this._setupError = ["Couldn't find the requested faction: %s for layout: %s", this.factionName, layoutName];
      this._parseError = "unknown-faction";
      return;
    }
    this.raceData = dataMgr.GetRaceData(this.raceName);
    if (!this.raceData)
    {
      this._setupError = ["Couldn't find the requested race: %s for layout: %s", this.raceName, layoutName];
      this._parseError = "unknown-race";
      return;
    }

    // Fix (EveSOFDNA.cpp:384; Carbon known defect CE-364): Carbon starts the four material arguments as "None",
    // capital N, which names no material and fails ValidateContent, so a part whose descriptor sets only some materials
    // is dropped; ours starts them as "none", no material.
    const materialArgs = parent.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_MATERIAL) ?? ["none", "none", "none", "none"];
    for (let index = 0; index < 4; index++)
    {
      const value = descriptor[`material${index + 1}`];
      if (value) materialArgs[index] = value;
    }
    if (materialArgs.some(value => value !== "none")) this._commands.set("material", materialArgs);

    this._inheritCommand(parent, EveSOFDNA.DnaCommand.CMD_RESPATHINSERT);
    this._inheritCommand(parent, EveSOFDNA.DnaCommand.CMD_VARIANT);
    if (descriptor.layout) this._commands.set("layout", [descriptor.layout]);
    if (descriptor.pattern)
    {
      // Bug (EveSOFDNA.cpp:437-442; Carbon known defect CE-350): the pattern command is an empty argument list and
      // its first entry is read past the end, so a descriptor's pattern selects no pattern data.
      const patterns = [];
      this._commands.set("pattern", patterns);
      this.patternData = this._GetPatternData(patterns[0]);
    }

    const pattern = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN);
    if (pattern) this.patternData = this._GetPatternData(pattern[0]);
    const layouts = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_LAYOUT);
    // The manager gives the layout records, from which the DNA keeps their LayoutData, as Carbon's does.
    if (layouts)
    {
      const records = dataMgr.GetLayoutData__Vector(layouts);
      this.layoutData = records.map(layout => EveSOFDataLayout.generateLayoutData(layout));
    }
    this.genericData = EveSOFDataGeneric.generateGenericData(dataMgr.GetGenericData());
    if (this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_VARIANT)) this._SetupCustomData();

    this.dna = `${descriptor.hull}:${this.factionName}:${this.raceName}`;
    const commandNames = [...this._commands.keys()].sort();
    for (let i = 0; i < commandNames.length; i++)
    {
      const name = commandNames[i];
      // EveSOFDNA.cpp:450-465 pops the last separator, so a command with no arguments (CE-350) loses its `?`.
      const args = this._commands.get(name);
      this.dna += args.length ? `:${name}?${args.join(";")}` : `:${name}`;
    }
    this.parentBoundingSphere = parent.GetParentBoundingSphere();
    this.parentHullShapeEllipsoid = EveSOFDNA._CopyEllipsoid(parent.GetParentHullShapeEllipsoid());
    this.isSkinned = this.hullDatas[0].isSkinned === true;
  }

  /**
   * Copies one parsed command and its argument snapshot from the parent resolver
   * when present.
   *
   * @param {EveSOFDNA} parent The DNA to copy from.
   * @param {number} command An EveSOFDNA.DnaCommand value.
   */
  _inheritCommand(parent, command)
  {
    const args = parent.GetDnaCommandArgs(command);
    if (args) this._commands.set(commandName(command), args);
  }

  /**
   * Replaces the resolved hull references with resolver-owned variant hull
   * snapshots when a variant command is active.
   *
   * @carbon
   */
  _SetupCustomData()
  {
    const args = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_VARIANT);
    if (!args.length) return;
    const variant = this.genericData.variants.get(args[0]) ?? null;

    this.customHullData = this.hullDatas.map(hull => createCustomHullData(hull, variant));
    this.hullDatas = this.customHullData;
  }

  /**
   * Clears all prior resolution state, binds the supplied DNA text and data
   * manager, and removes any parse error.
   *
   * @param {string} dna The DNA string to store.
   * @param {EveSOFDataMgr|null} dataMgr The data manager to bind.
   */
  _reset(dna, dataMgr)
  {
    this.dna = dna;
    this.dataMgr = dataMgr;
    this.hullDatas = [];
    this.factionData = null;
    this.raceData = null;
    this.genericData = null;
    this.patternData = null;
    this.layoutData = [];
    this.customHullData = [];
    this.hullNames = [];
    this.factionName = "";
    this.raceName = "";
    this.parentBoundingSphere = null;
    this.parentHullShapeEllipsoid = null;
    this.isSkinned = false;
    this._commands.clear();
    this._parseError = null;
    this._setupError = null;
    this._materialData.clear();
    this._patternDataByName.clear();
    this._locatorSets.clear();
  }

  /**
   * Ours: a hull's locator sets, built from the hull's own sets on their first lookup in this DNA's build and kept after.
   *
   * @param {number} hullIndex The hull's index in the DNA.
   * @returns {Map<string, Array<object>>} The hull's locators by set name.
   */
  _GetLocatorSets(hullIndex)
  {
    const hull = this.hullDatas[hullIndex];
    let locatorSets = this._locatorSets.get(hull);
    if (locatorSets === undefined)
    {
      locatorSets = EveSOFDataHull.getLocatorSets(hull);
      this._locatorSets.set(hull, locatorSets);
    }
    return locatorSets;
  }

  /**
   * Ours: a material's MaterialData, from the data manager on its first lookup in this DNA's build and kept after.
   *
   * @param {string} name The material's name.
   * @returns {?object} Its MaterialData, or null when the data manager has no material of that name.
   */
  _GetMaterialData(name)
  {
    let material = this._materialData.get(name);
    if (material === undefined)
    {
      material = this.dataMgr.GetMaterialData(name);
      this._materialData.set(name, material);
    }
    return material;
  }

  /**
   * Ours: a pattern's PatternData, generated from the data manager's record on its first lookup in this DNA's build
   * and kept after (EveSOFDataPattern.generatePatternData).
   *
   * @param {string} name The pattern's name.
   * @returns {?object} Its PatternData, or null when the data manager has no pattern of that name.
   */
  _GetPatternData(name)
  {
    let pattern = this._patternDataByName.get(name);
    if (pattern === undefined)
    {
      const record = this.dataMgr.GetPatternData(name);
      pattern = record !== null ? EveSOFDataPattern.generatePatternData(record) : null;
      this._patternDataByName.set(name, pattern);
    }
    return pattern;
  }

}

// Bug (EveSOFDNA.cpp:489-531; Carbon known defect CE-366): Carbon's SetupCustomData copies only the build class,
// geometry, bounds, skinning, shadow and audio fields; the mesh-index lookup stays empty, the locator sets empty, and
// sof6, isUsingDecalSets, impactEffectType, defaultPattern and the booster flags are never written. Ours gives the
// first three their zero values, the hull no default pattern (a disabled projection, EveSOFDataHull.getDefaultPattern)
// and no booster, whose flags then read as the booster record's defaults (EveSOFDataHull.getBoosters). The variant
// hull has a hull record's fields, as the DNA's other hulls are records.
function createCustomHullData(source, variant)
{
  const result = {
    buildClass: source.buildClass,
    geometryResFilePath: source.geometryResFilePath,
    boundingSphere: Array.from(source.boundingSphere),
    shapeEllipsoidCenter: Array.from(source.shapeEllipsoidCenter),
    shapeEllipsoidRadius: Array.from(source.shapeEllipsoidRadius),
    isSkinned: source.isSkinned,
    isUsingDecalSets: false,
    enableDynamicBoundingSphere: source.enableDynamicBoundingSphere,
    castShadow: source.castShadow,
    sof6: false,
    audioPosition: Array.from(source.audioPosition),
    spriteSets: [],
    spotlightSets: [],
    planeSets: [],
    spriteLineSets: [],
    hazeSets: [],
    banners: [],
    bannerSets: [],
    decalSets: [],
    lightSets: [],
    childSets: [],
    defaultPattern: null,
    impactEffectType: EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_NONE,
    opaqueAreas: [],
    decalAreas: [],
    transparentAreas: [],
    additiveAreas: [],
    distortionAreas: [],
    booster: null,
    locatorTurrets: [],
    locatorSets: [],
    children: [],
    instancedMeshes: [],
    animations: [],
    soundEmitters: [],
    controllers: [],
    modelRotationCurvePath: "",
    modelTranslationCurvePath: "",
    meshIndexToOpaqueAreaLookup: new Map(),
    category: ""
  };

  if (variant !== null)
  {
    const target = variant.isTransparent ? result.transparentAreas : result.opaqueAreas;
    for (let i = 0; i < source.opaqueAreas.length; i++)
    {
      const sourceArea = source.opaqueAreas[i];
      target.push(cloneVariantHullArea(variant.hullAreaData, sourceArea));
    }
  }
  return result;
}

function cloneVariantHullArea(value, sourceArea)
{
  // Carbon copies the variant's area, then takes the source area's index and count (EveSOFDNA.cpp:521-525).
  return {
    index: sourceArea.index,
    count: sourceArea.count,
    blockedMaterials: value.blockedMaterials,
    shader: value.shader,
    areaType: value.areaType,
    textures: Array.from(value.textures),
    parameters: Array.from(value.parameters)
  };
}

function commandName(command)
{
  if (typeof command === "string") return command;
  if (!Number.isInteger(command) || command <= EveSOFDNA.DnaCommand.CMD_INVALID || command >= EveSOFDNA.DnaCommand.CMD_MAX)
  {
    return null;
  }

  return COMMAND_NAMES[command] ?? null;
}

function splitCarbon(value, separator)
{
  if (value === "") return [];
  const result = String(value).split(separator);
  if (result[result.length - 1] === "") result.pop();
  return result;
}

// Sphere::IncludeSphere (math/include/Sphere_inline.h:72-95).
function includeSphere(current, next)
{
  if (next[3] < 0) return current;
  if (current[3] < 0) return next.slice();
  const dx = next[0] - current[0];
  const dy = next[1] - current[1];
  const dz = next[2] - current[2];
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (current[3] >= distance + next[3]) return current;
  // Fix (math/include/Sphere_inline.h:83-87; Carbon known defect CE-385): Carbon also returns unchanged when the
  // current sphere lies inside the added one, keeping the smaller sphere; the port takes the added sphere, which holds
  // both.
  if (next[3] >= distance + current[3]) return next.slice();
  const radius = (distance + current[3] + next[3]) * 0.5;
  const factor = (radius - current[3]) / distance;
  return [
    current[0] + dx * factor,
    current[1] + dy * factor,
    current[2] + dz * factor,
    radius
  ];
}

function findMaterialParameter(dna, materialName, parameterName)
{
  const material = dna._GetMaterialData(materialName);
  return material !== null ? material.parameters.get(parameterName) ?? null : null;
}

function findAreaMaterialParameter(dna, colors, areaMaterials, areaType, info)
{
  if (!areaMaterials) return null;
  let value = null;
  if (info.IsMaterialIdxValid())
  {
    const materialName = areaMaterials.materialNames.get(
      `${areaType}:${info.GetMaterialIdx()}`
    );
    if (materialName) value = findMaterialParameter(dna, materialName, info.GetShortName());
  }
  else
  {
    const colorType = areaMaterials.glowColor.get(`${areaType}:${info.GetFullName()}`);
    if (colorType !== undefined) value = colors[colorType] ?? null;
  }
  if (value) return value;
  return areaType === EveSOFDataArea.AreaType.TYPE_PRIMARY
    ? null
    : findAreaMaterialParameter(dna, colors, areaMaterials, EveSOFDataArea.AreaType.TYPE_PRIMARY, info);
}

// Native service exposure has no lifecycle interfaces or exposure parent.
