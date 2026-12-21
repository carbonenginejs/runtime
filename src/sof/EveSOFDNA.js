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
import { EveSOFDataArea } from "./shared/EveSOFDataArea.js";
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

  /** @carbon */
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
   * @carbon
   */
  IsValid()
  {
    return this.hullDatas.length > 0 && this.factionData !== null && this.raceData !== null;
  }

  /** Returns the stable parse failure used by non-rendering adapters. */
  GetParseError()
  {
    return this._parseError;
  }

  /**
   * Performs Carbon's slow command validation with unsafe C++ cases guarded.
   *
   * @implemented
   * @carbon
   */
  ValidateContent()
  {
    if (!this.IsValid() || this._parseError) return false;

    for (const [name, args] of this._commands)
    {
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
          if (args.length !== 1 || !this.genericData.variants.has(args[0])) return false;
          break;
        case "class":
          if (args.length !== 1 || !BUILD_CLASSES.includes(args[0])) return false;
          break;
        case "pattern":
          if (args.length !== 3 || !this.dataMgr.HasPatternData(args[0])) return false;
          if (args[1] !== "none" && !this.dataMgr.HasMaterialData(args[1])) return false;
          if (args[2] !== "none" && !this.dataMgr.HasMaterialData(args[2])) return false;
          break;
        case "layout":
          if (args.length === 0 || args.some(value => !this.dataMgr.HasLayoutData(value))) return false;
          break;
        default:
          return false;
      }
    }
    return true;
  }

  /**
   * Returns the normalized DNA text stored for the resolved selection.
   *
   * @implemented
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
   * Returns the selected hull record's live decal-set list, or an empty list
   * when that hull is unavailable.
   *
   * @implemented
   * @carbon
   */
  GetHullDecalSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].hullDecalSets;
  }

  /**
   * Returns the selected hull record's live light-set list, or an empty list
   * when that hull is unavailable.
   *
   * @implemented
   * @carbon
   */
  GetHullLightSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].hullLightSets;
  }

  /**
   * Returns the selected hull record's live sprite-set list, or an empty list
   * when that hull is unavailable.
   *
   * @implemented
   * @carbon
   */
  GetHullSpriteSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].spriteSets;
  }

  /**
   * Returns the selected hull record's live spotlight-set list, or an empty list
   * when that hull is unavailable.
   *
   * @implemented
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
   * @carbon
   */
  GetFactionSpotlightSetData(groupIndex)
  {
    if (Number(groupIndex) === -1) return null;
    return this.factionData.spotlightSetsColors.get(Number(groupIndex)) ?? null;
  }

  /**
   * Returns the selected hull record's live plane-set list, or an empty list
   * when that hull is unavailable.
   *
   * @implemented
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
   * @carbon
   */
  GetFactionPlaneSetData(groupIndex)
  {
    if (Number(groupIndex) === -1) return null;
    return this.factionData.planeSetsColors.get(Number(groupIndex)) ?? null;
  }

  /**
   * Returns the selected hull record's live sprite-line-set list, or an empty
   * list when that hull is unavailable.
   *
   * @implemented
   * @carbon
   */
  GetHullSpriteLineSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].spriteLineSets;
  }

  /**
   * Returns the selected hull record's live haze-set list, or an empty list when
   * that hull is unavailable.
   *
   * @implemented
   * @carbon
   */
  GetHullHazeSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].hazeSets;
  }

  /**
   * Returns the selected hull record's live banner list, or an empty list when
   * that hull is unavailable.
   *
   * @implemented
   * @carbon
   */
  GetHullBanners(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].banners;
  }

  /**
   * Returns the selected hull record's live banner-set list, or an empty list
   * when that hull is unavailable.
   *
   * @implemented
   * @carbon
   */
  GetHullBannerSets(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].bannerSets;
  }

  /**
   * Returns legacy hull children from Carbon's first-hull-only path.
   *
   * @implemented
   * @carbon
   */
  GetHullChildren()
  {
    return this.hullDatas[0].children;
  }

  /**
   * Returns SOF6 child sets from Carbon's first-hull-only path.
   *
   * @implemented
   * @carbon
   */
  GetHullChildSets()
  {
    return this.hullDatas[0].childSets;
  }

  /**
   * Returns instanced attachments from Carbon's first-hull-only path.
   *
   * @implemented
   * @carbon
   */
  GetHullInstancedMeshes()
  {
    return this.hullDatas[0].instancedMeshes;
  }

  /**
   * Returns legacy animation declarations from Carbon's first hull.
   *
   * @implemented
   * @carbon
   */
  GetHullAnimations()
  {
    return this.hullDatas[0].animations;
  }

  /**
   * Returns the first hull record's live sound-emitter declarations, or an empty
   * list.
   *
   * @implemented
   * @carbon
   */
  GetHullSoundEmitters()
  {
    return this.hullDatas[0].soundEmitters;
  }

  /**
   * Returns the first hull record's live controller declarations, or an empty
   * list.
   *
   * @implemented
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
   * @carbon
   */
  GetFactionChildData(groupIndex)
  {
    const index = Number(groupIndex);
    if (index === -1) return null;
    return this.factionData.factionChildren.get(index) ?? null;
  }

  /**
   * Returns the resolved generic catalog's banner-shader data, or null.
   *
   * @implemented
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
   * @carbon
   */
  GetDecalMinScreenSize(usage)
  {
    return this.genericData.decalMinScreenSize[Number(usage)];
  }

  /**
   * Returns the greatest opaque area index for the selected hull, using zero for
   * non-opaque batches or an empty area list.
   *
   * @implemented
   * @carbon
   */
  GetHighestMeshAreaIndex(batchType, hullIndex = 0)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_OPAQUE) return 0;
    let highest = 0;
    for (const area of this.GetHullMeshAreas(batchType, hullIndex) ?? [])
    {
      highest = Math.max(highest, area.index);
    }
    return highest;
  }

  /**
   * Returns the selected hull record's live turret-locator list, or an empty
   * list.
   *
   * @implemented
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
   * @carbon
   */
  GetHullLocatorSetNames(hullIndex = 0)
  {
    const locatorSets = this.hullDatas[hullIndex].locatorSets;
    return locatorSets instanceof Map ? [...locatorSets.keys()].sort() : [];
  }

  /**
   * Returns the selected hull record's live locator list for a named set, or
   * null.
   *
   * @implemented
   * @carbon
   */
  GetHullLocators(setName, hullIndex = 0)
  {
    const locatorSets = this.hullDatas[hullIndex].locatorSets;
    return locatorSets instanceof Map ? locatorSets.get(String(setName)) ?? null : null;
  }

  /**
   * Returns the live locator list used to place a named layout set on the
   * selected hull, or null.
   *
   * @implemented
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
   * @carbon
   */
  GetAreaShaderLocationResPath()
  {
    return this.genericData.areaShaderLocation ?? "";
  }

  /**
   * Returns the generic catalog's base resource path for decal shaders, or an
   * empty string.
   *
   * @implemented
   * @carbon
   */
  GetDecalShaderLocationResPath()
  {
    return this.genericData.decalShaderLocation ?? "";
  }

  /**
   * Carbon returns constant decal shader 0.
   *
   * @implemented
   * @carbon
   */
  GetDecalShader()
  {
    return 0;
  }

  /**
   * Reports whether the first selected hull explicitly enables decal sets.
   *
   * @implemented
   * @carbon
   */
  IsHullUsingDecalSets()
  {
    return this.hullDatas[0].isUsingDecalSets === true;
  }

  /**
   * Returns the generic animated or static shader prefix requested by the
   * caller.
   *
   * @implemented
   * @carbon
   */
  GetShaderPrefix(isAnimated)
  {
    return (isAnimated ? this.genericData.shaderPrefixAnimated : this.genericData.shaderPrefix) ?? "";
  }

  /**
   * Builds an area-shader resource path from the generic base path, the current
   * hull animation prefix, and the supplied suffix.
   *
   * @implemented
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
   * @carbon
   */
  GetGenericAreaShaderData(shaderName)
  {
    return this.genericData.areaShaderData.get(String(shaderName)) ?? null;
  }

  /**
   * Returns the generic catalog's decal-shader definition with the requested
   * name, or null.
   *
   * @implemented
   * @carbon
   */
  GetGenericDecalShaderData(shaderName)
  {
    return this.genericData.decalShaderData.get(String(shaderName)) ?? null;
  }

  /**
   * Returns a hull-local texture path for a projected opaque mesh index.
   *
   * @adapted
   * @carbon
   */
  GetHullTextureWithMeshIndex(textureName, meshIndex, hullIndex = 0, resourceExists = null, cache = null)
  {
    const hull = this.hullDatas[hullIndex];
    const areaIndex = hull.meshIndexToOpaqueAreaLookup.get(Number(meshIndex));
    if (areaIndex === undefined) return null;
    const texture = hull.opaqueAreas[areaIndex].textures.get(String(textureName));
    if (!texture) return null;
    return this.ModifyTextureResPath(texture.resFilePath, resourceExists, cache);
  }

  /**
   * Returns the resolved generic catalog's damage settings, or null.
   *
   * @implemented
   * @carbon
   */
  GetGenericDamageData()
  {
    return this.genericData.damage;
  }

  /**
   * Returns the resolved generic catalog's hull-damage settings, or null.
   *
   * @implemented
   * @carbon
   */
  GetGenericHullDamageData()
  {
    return this.genericData.hullDamage;
  }

  /**
   * Returns the resolved generic catalog's swarm behavior properties, or null.
   *
   * @implemented
   * @carbon
   */
  GetGenericSwarmProperties()
  {
    return this.genericData.swarmBehavior;
  }

  /**
   * Returns the resolved race catalog's damage settings, or null.
   *
   * @implemented
   * @carbon
   */
  GetRaceDamageData()
  {
    return this.raceData.damage;
  }

  /**
   * Returns the resolved race catalog's booster settings, or null.
   *
   * @implemented
   * @carbon
   */
  GetRaceBoosterData()
  {
    return this.raceData.boosters;
  }

  /**
   * Returns the selected hull record's live booster settings, or null.
   *
   * @implemented
   * @carbon
   */
  GetHullBoosterData(hullIndex = 0)
  {
    return this.hullDatas[hullIndex].boosters;
  }

  /**
   * Returns the combined number of authored booster items across all selected
   * hulls.
   *
   * @implemented
   * @carbon
   */
  GetHullBoosterCount()
  {
    return this.hullDatas.reduce((count, hull) => count + hull.boosters.items.length, 0);
  }

  /**
   * Returns the first hull's numeric impact-effect type, defaulting to no impact
   * effect.
   *
   * @implemented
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
   * @implemented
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
   * Returns the resolved faction's catalog-owned color array, or an empty list.
   *
   * @implemented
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
            value = findMaterialParameter(this.dataMgr, materialArgs[materialIndex], info.GetShortName());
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
          value = findMaterialParameter(this.dataMgr, patternArgs[1 + materialIndex], info.GetShortName());
          if (value) return value;
        }
      }

      info = new EveSOFUtilsParameterName(this.genericData.patternMaterialPrefixes, parameterName);
      if (info.GetMaterialIdx() === 0)
      {
        value = findMaterialParameter(
          this.dataMgr,
          this.factionData.defaultPatternLayer1MaterialName,
          info.GetShortName()
        );
        if (value) return value;
      }
      else if (info.GetMaterialIdx() === 1 && this.UsingSof6())
      {
        value = findMaterialParameter(
          this.dataMgr,
          this.factionData.defaultPatternLayer2MaterialName,
          info.GetShortName()
        );
        if (value) return value;
      }

      info = new EveSOFUtilsParameterName(this.genericData.materialPrefixes, parameterName);
      if (areaType === EveSOFDataArea.AreaType.TYPE_WRECK)
      {
        value = findAreaMaterialParameter(this.dataMgr, this.GetColorSet(), this.genericData.genericWreckMaterialData, areaType, info);
        if (value) return value;
      }
      if (areaType === EveSOFDataArea.AreaType.TYPE_PRIMARY || areaType === EveSOFDataArea.AreaType.TYPE_REACTOR)
      {
        value = findAreaMaterialParameter(this.dataMgr, this.GetColorSet(), this.raceData.areaMaterials, areaType, info);
        if (value) return value;
      }
      value = findAreaMaterialParameter(this.dataMgr, this.GetColorSet(), this.factionData.areaMaterials, areaType, info);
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
      const materialIndex = info.GetMaterialIdx();
      const usageIndex = Number(
        this.factionData.materialUsageList[materialIndex] ?? materialIndex
      );
      info.ChangeMaterialIdx(this.genericData, usageIndex);
    }
    return this.GetMeshAreaParameter(
      Number(this.genericData.turretAreaType ?? EveSOFDataArea.AreaType.TYPE_PRIMARY),
      info.GetFullName()
    );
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
    return this.hullDatas[0].defaultPattern.enabled ? 1 : 0;
  }

  /**
   * Returns the faction-default pattern's catalog-owned application for the
   * first hull, or null.
   *
   * @implemented
   * @carbon
   */
  GetFactionalPatternApplicationData()
  {
    const pattern = this.dataMgr.GetPatternData(this.factionData.defaultPatternName);
    return pattern !== null ? pattern.applicationData.get(this.hullNames[0]) ?? null : null;
  }

  /**
   * Returns the selected pattern's SOF6 or legacy catalog application for the
   * first hull, or null.
   *
   * @implemented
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
   * @adapted
   * @carbon
   */
  GetPatternApplicationData()
  {
    if (!this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_PATTERN))
    {
      if (this.UsingSof6()) return this.GetFactionalPatternApplicationData();
      return { layerAndProjection: [{ layer: this.factionData.defaultPatternInfo, projection: this.hullDatas[0].defaultPattern }] };
    }
    return this.GetHullPatternApplicationData();
  }

  /**
   * Returns the catalog-owned projection for a valid active pattern layer, or
   * null.
   *
   * @implemented
   * @carbon
   */
  GetPatternProjectionData(application, layer)
  {
    if (!application || !Number.isInteger(layer) || layer < 0) return null;
    if (!this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_PATTERN) && !this.UsingSof6() && layer > 0) return null;
    const entry = application.layerAndProjection[layer];
    return entry ? entry.projection : null;
  }

  /**
   * Returns the catalog-owned settings for a valid active pattern layer, or
   * null.
   *
   * @implemented
   * @carbon
   */
  GetPatternLayerData(application, layer)
  {
    if (!application || !Number.isInteger(layer) || layer < 0) return null;
    if (!this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_PATTERN) && !this.UsingSof6() && layer > 0) return null;
    const entry = application.layerAndProjection[layer];
    return entry ? entry.layer : null;
  }

  /**
   * Returns a shallow copy of the pattern layer's material-target array, or
   * null.
   *
   * @implemented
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
   * applying chained next-subsystem offsets, or null.
   *
   * @implemented
   * @carbon
   */
  GetHullBoundingSphere()
  {
    let result = null;
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < this.hullDatas.length; hullIndex++)
    {
      const source = this.hullDatas[hullIndex].boundingSphere;
      if (source.length >= 4)
      {
        result = includeSphere(result, [
          Number(source[0] ?? 0) + hullOffset[0],
          Number(source[1] ?? 0) + hullOffset[1],
          Number(source[2] ?? 0) + hullOffset[2],
          Number(source[3] ?? -1)
        ]);
      }
      const next = this.GetHullNextSubsystemOffset(hullIndex);
      if (next)
      {
        hullOffset[0] += Number(next[0] ?? 0);
        hullOffset[1] += Number(next[1] ?? 0);
        hullOffset[2] += Number(next[2] ?? 0);
      }
    }
    return result;
  }

  /**
   * Returns a fresh descriptor referencing the first resolved hull's live
   * ellipsoid vectors, or null.
   *
   * @implemented
   * @carbon
   */
  GetHullShapeEllipsoid()
  {
    const hull = this.hullDatas[0];
    if (!hull) return null;
    return {
      center: hull.shapeEllipsoidCenter ?? null,
      radius: hull.shapeEllipsoidRadius ?? null
    };
  }

  /**
   * Returns a defensive copy of the resolver-owned parent bounding sphere, or
   * null.
   *
   * @implemented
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
   * @carbon
   */
  SetParentShapeEllipsoidInfo(ellipsoid)
  {
    this.parentHullShapeEllipsoid = EveSOFDNA._CopyEllipsoid(ellipsoid);
  }

  /**
   * Creates a detached coordinate array from a sphere-like value, preserving
   * null.
   */
  static _CopySphere(sphere)
  {
    return sphere ? Array.from(sphere) : null;
  }

  /**
   * Creates a detached ellipsoid descriptor with copied center and radius
   * arrays, preserving null components.
   */
  static _CopyEllipsoid(ellipsoid)
  {
    if (!ellipsoid) return null;
    return {
      center: ellipsoid.center ? Array.from(ellipsoid.center) : null,
      radius: ellipsoid.radius ? Array.from(ellipsoid.radius) : null
    };
  }

  /**
   * Reports the resolver's current skinned-animation flag, which layouts may
   * disable independently of catalog data.
   *
   * @implemented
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

    for (const name of this.hullNames)
    {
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
    // part that was not found.
    this.factionData = dataMgr.GetFactionData(this.factionName);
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
    if (pattern !== null && pattern.length) this.patternData = dataMgr.GetPatternData(pattern[0]);
    const layouts = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_LAYOUT);
    if (layouts) this.layoutData = dataMgr.GetLayoutData__Vector(layouts);
    this.genericData = dataMgr.GetGenericData();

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
    for (const name of this.hullNames)
    {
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
    this.factionData = dataMgr.GetFactionData(this.factionName);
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
      this.patternData = dataMgr.GetPatternData(patterns[0]);
    }

    const pattern = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN);
    if (pattern) this.patternData = dataMgr.GetPatternData(pattern[0]);
    const layouts = this.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_LAYOUT);
    if (layouts) this.layoutData = dataMgr.GetLayoutData__Vector(layouts);
    this.genericData = dataMgr.GetGenericData();
    if (this.HasDnaCommand(EveSOFDNA.DnaCommand.CMD_VARIANT)) this._SetupCustomData();

    this.dna = `${descriptor.hull}:${this.factionName}:${this.raceName}`;
    for (const name of [...this._commands.keys()].sort())
    {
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
  }

}

function createCustomHullData(source, variant)
{
  const shapeCenter = copyArrayValue(
    source.shapeEllipsoid.center,
    [0, 0, 0]
  );
  const shapeRadius = copyArrayValue(
    source.shapeEllipsoid.radius,
    [-1, -1, -1]
  );
  const result = {
    buildClass: Number(source.buildClass ?? 0),
    geometryResFilePath: String(source.geometryResFilePath ?? ""),
    boundingSphere: copyArrayValue(source.boundingSphere, [0, 0, 0, 0]),
    shapeEllipsoidCenter: shapeCenter.slice(),
    shapeEllipsoidRadius: shapeRadius.slice(),
    shapeEllipsoid: {
      center: shapeCenter,
      radius: shapeRadius
    },
    isSkinned: source.isSkinned === true,
    isUsingDecalSets: false,
    enableDynamicBoundingSphere: source.enableDynamicBoundingSphere === true,
    castShadow: source.castShadow !== false,
    sof6: false,
    audioPosition: copyArrayValue(source.audioPosition, [0, 0, 0]),
    spriteSets: [],
    spotlightSets: [],
    planeSets: [],
    spriteLineSets: [],
    hazeSets: [],
    banners: [],
    bannerSets: [],
    hullDecalSets: [],
    hullLightSets: [],
    childSets: [],
    defaultPattern: {
      enabled: false,
      position: [0, 0, 0],
      scaling: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      isMirrored: false
    },
    impactEffectType: EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_NONE,
    opaqueAreas: [],
    decalAreas: [],
    transparentAreas: [],
    additiveAreas: [],
    distortionAreas: [],
    boosters: {
      alwaysOn: false,
      hasTrails: false,
      items: []
    },
    locatorTurrets: [],
    locatorSets: new Map(),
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
    for (const sourceArea of source.opaqueAreas)
    {
      target.push(cloneVariantHullArea(variant.hullAreaData, sourceArea));
    }
  }
  return result;
}

function cloneVariantHullArea(value, sourceArea)
{
  const textures = new Map();
  if (value.textures instanceof Map)
  {
    for (const [name, texture] of value.textures)
    {
      textures.set(name, { resFilePath: String(texture.resFilePath ?? "") });
    }
  }

  const parameters = new Map();
  if (value.parameters instanceof Map)
  {
    for (const [name, parameter] of value.parameters)
    {
      parameters.set(name, copyArrayValue(parameter, [0, 0, 0, 0]));
    }
  }

  return {
    index: Number(sourceArea.index ?? 0),
    count: Number(sourceArea.count ?? 1),
    blockedMaterials: Number(value.blockedMaterials ?? 0),
    shader: String(value.shader ?? ""),
    areaType: Number(value.areaType ?? 0),
    textures,
    parameters
  };
}

function copyArrayValue(value, fallback)
{
  return value && typeof value.length === "number" ? Array.from(value) : fallback.slice();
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

function includeSphere(current, next)
{
  if (!next || next[3] < 0) return current;
  if (!current || current[3] < 0) return next.slice();
  const dx = next[0] - current[0];
  const dy = next[1] - current[1];
  const dz = next[2] - current[2];
  const distance = Math.hypot(dx, dy, dz);
  if (current[3] >= distance + next[3]) return current;
  if (next[3] >= distance + current[3]) return next.slice();
  const radius = (distance + current[3] + next[3]) * 0.5;
  if (distance === 0) return [current[0], current[1], current[2], radius];
  const factor = (radius - current[3]) / distance;
  return [
    current[0] + dx * factor,
    current[1] + dy * factor,
    current[2] + dz * factor,
    radius
  ];
}

function findMaterialParameter(dataMgr, materialName, parameterName)
{
  const material = dataMgr.GetMaterialData(materialName);
  return material !== null ? material.parameters.get(parameterName) ?? null : null;
}

function findAreaMaterialParameter(dataMgr, colors, areaMaterials, areaType, info)
{
  if (!areaMaterials) return null;
  let value = null;
  if (info.IsMaterialIdxValid())
  {
    const materialName = areaMaterials.materialNames.get(
      `${areaType}:${info.GetMaterialIdx()}`
    );
    if (materialName) value = findMaterialParameter(dataMgr, materialName, info.GetShortName());
  }
  else
  {
    const colorType = areaMaterials.glowColor.get(`${areaType}:${info.GetFullName()}`);
    if (colorType !== undefined) value = colors[colorType] ?? null;
  }
  if (value) return value;
  return areaType === EveSOFDataArea.AreaType.TYPE_PRIMARY
    ? null
    : findAreaMaterialParameter(dataMgr, colors, areaMaterials, EveSOFDataArea.AreaType.TYPE_PRIMARY, info);
}

// Native service exposure has no lifecycle interfaces or exposure parent.
