import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { blue, EnumRegistrationType, BlueList } from "#blue";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { EveSOFDataHullBuildFilter } from "./enums.js";
import { EveSOFDataHullAnimation } from "./EveSOFDataHullAnimation.js";
import { EveSOFDataHullArea } from "./EveSOFDataHullArea.js";
import { EveSOFDataHullBannerSet } from "./EveSOFDataHullBannerSet.js";
import { EveSOFDataHullBanner } from "./EveSOFDataHullBanner.js";
import { EveSOFDataHullChildSet } from "./EveSOFDataHullChildSet.js";
import { EveSOFDataHullChild } from "./EveSOFDataHullChild.js";
import { EveSOFDataHullController } from "./EveSOFDataHullController.js";
import { EveSOFDataHullDecalSet } from "./EveSOFDataHullDecalSet.js";
import { EveSOFDataHullHazeSet } from "./EveSOFDataHullHazeSet.js";
import { EveSOFDataHullLightSet } from "./EveSOFDataHullLightSet.js";
import { EveSOFDataHullLocator } from "./EveSOFDataHullLocator.js";
import { EveSOFDataHullPlaneSet } from "./EveSOFDataHullPlaneSet.js";
import { EveSOFDataHullSoundEmitter } from "./EveSOFDataHullSoundEmitter.js";
import { EveSOFDataHullSpotlightSet } from "./EveSOFDataHullSpotlightSet.js";
import { EveSOFDataHullSpriteLineSet } from "./EveSOFDataHullSpriteLineSet.js";
import { EveSOFDataHullSpriteSet } from "./EveSOFDataHullSpriteSet.js";
import { EveSOFDataInstancedMesh } from "../shared/EveSOFDataInstancedMesh.js";
import { IEveSOFDataHullLocatorSet } from "./IEveSOFDataHullLocatorSet.js";
import { EveSOFDataHullLocatorSet } from "./EveSOFDataHullLocatorSet.js";
import { EveSOFDataHullLocatorSetGroup } from "./EveSOFDataHullLocatorSetGroup.js";
import { BeClasses } from "#exposure/registry";
import { ccpHashFnv1 } from "#utils";
import { EveSOFDataHullBooster } from "./EveSOFDataHullBooster.js";
import { EveSOFUtils } from "../shared/EveSOFUtils.js";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";

// Each hull record's locator sets, built on their first request (getLocatorSets).
const locatorSetsByRecord = new WeakMap();

/**
 * One locator as Carbon's data manager keeps it: the fields LoadLocatorData fills
 * (EveSOFDataMgr::LocatorDirectionData, EveSOFDataMgr.h:34-41, EveSOFDataMgr.cpp:1213-1219).
 *
 * @typedef {object} LocatorDirectionData
 * @property {number[]} position The locator's position.
 * @property {number[]} rotation The locator's rotation quaternion.
 * @property {number[]} scaling The locator's scale.
 * @property {number} boneIndex The bone it follows, or -1.
 * @property {number} uniqueID Its number across the hull's sets.
 */

/** Carbon-authored hull record. */
@be.define({
  name: "EveSOFDataHull",
  // EveSOFData.h:1531-1532: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:956-1010, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sof6", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "description", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "category", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "buildClass", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataHull.BuildClass" ],
    [ be.ATTR, "geometryResFilePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boundingSphere", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shapeEllipsoidCenter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shapeEllipsoidRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isSkinned", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "enableDynamicBoundingSphere", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "castShadow", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "opaqueAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "decalAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "transparentAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "additiveAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "distortionAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "defaultPattern", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spriteSets", be.READ | be.PERSIST ],
    [ be.ATTR, "spotlightSets", be.READ | be.PERSIST ],
    [ be.ATTR, "planeSets", be.READ | be.PERSIST ],
    [ be.ATTR, "spriteLineSets", be.READ | be.PERSIST ],
    [ be.ATTR, "hazeSets", be.READ | be.PERSIST ],
    [ be.ATTR, "banners", be.READ | be.PERSIST ],
    [ be.ATTR, "bannerSets", be.READ | be.PERSIST ],
    [ be.ATTR, "decalSets", be.READ | be.PERSIST ],
    [ be.ATTR, "lightSets", be.READ | be.PERSIST ],
    [ be.ATTR_CHOOSER, "impactEffectType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataHull.ImpactEffectType" ],
    [ be.ATTR, "booster", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "audioPosition", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "children", be.READ | be.PERSIST ],
    [ be.ATTR, "childSets", be.READ | be.PERSIST ],
    [ be.ATTR, "soundEmitters", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.ATTR, "animations", be.READ | be.PERSIST ],
    [ be.ATTR, "instancedMeshes", be.READ | be.PERSIST ],
    [ be.ATTR, "locatorTurrets", be.READ | be.PERSIST ],
    [ be.ATTR, "locatorSets", be.READ | be.PERSIST ],
    [ be.ATTR, "modelRotationCurvePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "modelTranslationCurvePath", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataHull extends IRoot
{

  /** @carbon */
  static BuildClass = {
    BUILDCLASS_SHIP: 0,
    BUILDCLASS_MOBILE: 1,
    BUILDCLASS_STATIONARY: 2,
    BUILDCLASS_SWARM: 3,
    BUILDCLASS_EXTENSION: 4,
    BUILDCLASS_COUNT: 5
  };

  /** @carbon */
  static ImpactEffectType = {
    IMPACTEFFECT_NONE: 0,
    IMPACTEFFECT_ELLIPSOID: 1,
    IMPACTEFFECT_HULL: 2
  };

  /** EveSOFDataHullBuildFilter (EveSOFData.h:1183), the bits of m_buildFilter. */
  static BuildFilter = EveSOFDataHullBuildFilter;

  /**
   * m_buildClass (BuildClass - enum BuildClass) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:966); chooser EveSOFBuildClassChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:937).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataHull.BuildClass")
  buildClass = 0;

  /**
   * m_impactEffectType (ImpactEffectType - enum ImpactEffectType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:992); chooser EveSOFImpactEffectTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:947).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataHull.ImpactEffectType")
  impactEffectType = 0;

  /** m_banners (PEveSOFDataHullBannerVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullBanner")
  banners = new BlueList();

  /** m_soundEmitters (PEveSOFDataHullSoundEmitterVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullSoundEmitter")
  soundEmitters = new BlueList();

  /** m_category (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  @meta.ui({
    widget: "hullcategory"
  })
  category = "";

  /** m_description (std::string) [READWRITE, PERSIST] */
  @type.string
  description = "";

  /** m_locatorSets (PIEveSOFDataHullLocatorSetVector) [READ, PERSIST] */
  @type.list("IEveSOFDataHullLocatorSet")
  locatorSets = new BlueList();

  /** m_isSkinned (bool) [READWRITE, PERSIST] */
  @type.boolean
  isSkinned = false;

  /** m_animations (PEveSOFDataHullAnimationVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullAnimation")
  animations = new BlueList();

  /** m_children (PEveSOFDataHullChildVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullChild")
  children = new BlueList();

  /** m_controllers (PEveSOFDataHullControllerVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullController")
  controllers = new BlueList();

  /** m_instancedMeshes (PEveSOFDataInstancedMeshVector) [READ, PERSIST] */
  @type.list("EveSOFDataInstancedMesh")
  instancedMeshes = new BlueList();

  /** m_modelRotationCurvePath (std::string) [READWRITE, PERSIST] */
  @type.path
  modelRotationCurvePath = "";

  /** m_modelTranslationCurvePath (std::string) [READWRITE, PERSIST] */
  @type.path
  modelTranslationCurvePath = "";

  /** m_childSets (PEveSOFDataHullChildSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullChildSet")
  childSets = new BlueList();

  /** m_boundingSphere (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  boundingSphere = vec4.create();

  /** m_additiveAreas (PEveSOFDataHullAreaVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullArea")
  additiveAreas = new BlueList();

  /** m_audioPosition (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  audioPosition = vec3.create();

  /** m_bannerSets (PEveSOFDataHullBannerSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullBannerSet")
  bannerSets = new BlueList();

  /** m_booster (EveSOFDataHullBoosterPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataHullBooster")
  booster = null;

  /** m_decalAreas (PEveSOFDataHullAreaVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullArea")
  decalAreas = new BlueList();

  /** m_decalSets (PEveSOFDataHullDecalSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullDecalSet")
  decalSets = new BlueList();

  /** m_defaultPattern (EveSOFDataPatternPerHullPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternPerHull")
  defaultPattern = null;

  /** m_distortionAreas (PEveSOFDataHullAreaVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullArea")
  distortionAreas = new BlueList();

  /** m_shapeEllipsoidCenter (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  shapeEllipsoidCenter = vec3.create();

  /** m_shapeEllipsoidRadius (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  shapeEllipsoidRadius = vec3.fromValues(-1, -1, -1);

  /** m_hazeSets (PEveSOFDataHullHazeSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullHazeSet")
  hazeSets = new BlueList();

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_lightSets (PEveSOFDataHullLightSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullLightSet")
  lightSets = new BlueList();

  /** m_opaqueAreas (PEveSOFDataHullAreaVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullArea")
  opaqueAreas = new BlueList();

  /** m_planeSets (PEveSOFDataHullPlaneSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullPlaneSet")
  planeSets = new BlueList();

  /** m_geometryResFilePath (std::string) [READWRITE, PERSIST] */
  @type.path("TriGeometryRes")
  geometryResFilePath = "";

  /** m_spotlightSets (PEveSOFDataHullSpotlightSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullSpotlightSet")
  spotlightSets = new BlueList();

  /** m_spriteLineSets (PEveSOFDataHullSpriteLineSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullSpriteLineSet")
  spriteLineSets = new BlueList();

  /** m_spriteSets (PEveSOFDataHullSpriteSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullSpriteSet")
  spriteSets = new BlueList();

  /** m_transparentAreas (PEveSOFDataHullAreaVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullArea")
  transparentAreas = new BlueList();

  /** m_locatorTurrets (PEveSOFDataHullLocatorVector) [READ, PERSIST] */
  @type.list("EveSOFDataHullLocator")
  locatorTurrets = new BlueList();

  /** m_sof6 (bool) [READWRITE, PERSIST] */
  @type.boolean
  sof6 = false;

  /** m_enableDynamicBoundingSphere (bool) [READWRITE, PERSIST] */
  @type.boolean
  enableDynamicBoundingSphere = false;

  /** m_castShadow (bool) [READWRITE, PERSIST] */
  @type.boolean
  castShadow = true;

  /**
   * The hull's default pattern projection, as Carbon's data manager generates it from the default pattern's first
   * layer transform (EveSOFDataMgr.cpp:940-943); EveSOFDNA reads it (EveSOFDNA.cpp:1506, :1581).
   *
   * Ours: Carbon's data manager stores this in its prepared copy; ours generates it from the hull's own record.
   * @param {EveSOFDataHull} hull The hull.
   * @returns {import("../shared/EveSOFUtils.js").PatternProjectionData} The projection; disabled when the hull has no
   *   default pattern.
   */
  static getDefaultPattern(hull)
  {
    return EveSOFUtils.generatePatternProjectionData(hull.defaultPattern !== null ? hull.defaultPattern.transformLayer1 : null);
  }

  /**
   * Each opaque area's mesh index mapped to its place in the hull's opaque area list, as Carbon's data manager keys
   * it (`meshIndexToOpaqueAreaLookup[index] = i`, EveSOFDataMgr.cpp:1043-1048); EveSOFDNA reads it
   * (EveSOFDNA.cpp:822-823).
   *
   * Ours: Carbon's data manager stores this in its prepared copy; ours reads the hull's own areas.
   * @param {EveSOFDataHull} hull The hull.
   * @returns {Map<number, number>} Opaque area position by mesh index.
   */
  static getMeshIndexToOpaqueAreaLookup(hull)
  {
    const result = new Map();
    for (let index = 0; index < hull.opaqueAreas.length; index++) result.set(hull.opaqueAreas[index].index, index);
    return result;
  }

  /**
   * The hull's locator sets by name, each locator as Carbon's LocatorDirectionData, numbered across the sets in the
   * order they are walked (EveSOFDataMgr.cpp:1062-1069); EveSOFDNA reads it (EveSOFDNA.cpp:795-848).
   *
   * Ours: Carbon's data manager builds this when it generates the hull data and looks it up after; ours builds it on the
   * first request for a hull record and keeps it, keyed by the record; a record given to UpdateHull is built again.
   * Callers read it and never change it.
   * @param {EveSOFDataHull} hull The hull.
   * @returns {Map<string, Array<LocatorDirectionData>>} The locators of each set that has any.
   */
  static getLocatorSets(hull)
  {
    let result = locatorSetsByRecord.get(hull);
    if (result === undefined)
    {
      result = new Map();
      let uniqueID = 0;
      for (let index = 0; index < hull.locatorSets.length; index++)
      {
        uniqueID = EveSOFDataHull.loadLocatorData(result, hull.locatorSets[index], uniqueID);
      }
      locatorSetsByRecord.set(hull, result);
    }
    return result;
  }

  /**
   * Ours: drops the locator sets kept for a hull record, so the next request builds them again. EveSOFDataMgr.UpdateHull
   * calls it, as Carbon's UpdateHull generates the hull data again from the record it is given
   * (EveSOFDataMgr.cpp:365-380).
   *
   * @param {EveSOFDataHull} hull The hull.
   */
  static clearLocatorSets(hull)
  {
    locatorSetsByRecord.delete(hull);
  }

  /**
   * The hull's banners grouped by usage, in the order each usage first appears, each banner numbered across the hull
   * and tested by its own visibility hash (HullBannerData, EveSOFDataMgr.cpp:860-902). A group's own visibility
   * group is never written, as in Carbon.
   *
   * Ours: Carbon's data manager stores this in its prepared copy; ours reads the hull's own banners.
   * @param {EveSOFDataHull} hull The hull.
   * @returns {Array<{items: Array<object>, usage: number}>} The groups, each with its banners' item, banner light and
   *   visibility hash.
   */
  static getBanners(hull)
  {
    const result = [];
    const setIndices = new Map();
    let bannerIndex = 0;
    for (let index = 0; index < hull.banners.length; index++)
    {
      const sourceBanner = hull.banners[index];
      let set = setIndices.get(sourceBanner.usage);
      if (set === undefined)
      {
        // Bug (EveSOFDataMgr.h:382, EveSOFDataMgr.cpp:860-902; Carbon known defect CE-367): HullBannerData declares a
        // visibilityGroup that GenerateHullData never writes, so it is indeterminate; nothing reads it, and ours leaves
        // it out. Each banner item carries its own (cpp:891).
        set = { items: [], usage: sourceBanner.usage };
        setIndices.set(sourceBanner.usage, set);
        result.push(set);
      }

      const light = sourceBanner.lightOverride;
      set.items.push({
        item: EveSOFDataHull.getBannerItem(sourceBanner, bannerIndex++),
        bannerLight: {
          radiusMultiplier: light.radiusMultiplier,
          brightness: light.brightness,
          innerRadiusMultiplier: light.innerRadiusMultiplier,
          noiseAmplitude: light.noiseAmplitude,
          noiseFrequency: light.noiseFrequency,
          noiseOctaves: light.noiceOctaves,
          saturation: light.saturation
        },
        visibilityGroup: ccpHashFnv1(sourceBanner.visibilityGroup)
      });
    }
    return result;
  }

  /**
   * The hull's banner sets, each with its banners keyed by usage in ascending order and numbered across the hull
   * (HullBannerSetData, EveSOFDataMgr.cpp:904-938).
   *
   * Ours: Carbon's data manager stores this in its prepared copy; ours reads the hull's own sets, and a banner's
   * light is its record where Carbon copies it.
   * @param {EveSOFDataHull} hull The hull.
   * @returns {Array<{bannerTypes: Map<number, Array<object>>, visibilityGroup: number}>} The sets.
   */
  static getBannerSets(hull)
  {
    const result = [];
    let bannerIndex = 0;
    for (let index = 0; index < hull.bannerSets.length; index++)
    {
      const sourceBannerSet = hull.bannerSets[index];
      const bannerTypes = new Map();
      for (let item = 0; item < sourceBannerSet.banners.length; item++)
      {
        const bannerItem = sourceBannerSet.banners[item];
        if (!bannerTypes.has(bannerItem.usage)) bannerTypes.set(bannerItem.usage, []);
        bannerTypes.get(bannerItem.usage).push({
          item: EveSOFDataHull.getBannerItem(bannerItem, bannerIndex++),
          light: bannerItem.light
        });
      }
      result.push({
        bannerTypes: new Map([ ...bannerTypes ].sort(([ left ], [ right ]) => left - right)),
        visibilityGroup: ccpHashFnv1(sourceBannerSet.visibilityGroup)
      });
    }
    return result;
  }

  /**
   * The hull's booster data as Carbon's data manager keeps it (HullBoosterData, EveSOFDataMgr.cpp:690-728): its flags,
   * overrides, parameters and textures by name, and its items.
   *
   * Ours: Carbon's data manager stores this in its prepared copy; ours reads the hull's own booster record.
   * @param {EveSOFDataHull} hull The hull.
   * @returns {object} The hull's alwaysOn, hasTrails, driveName, effectPath, parameters, textures and items.
   */
  static getBoosters(hull)
  {
    // Fix (EveSOFDataMgr.h:207-215; Carbon known defect CE-374): Carbon gives a hull with no booster a default
    // HullBoosterData whose alwaysOn and hasTrails are never initialized; ours takes the booster record's defaults.
    const booster = hull.booster !== null ? hull.booster : new EveSOFDataHullBooster();
    const items = [];
    for (let index = 0; index < booster.items.length; index++)
    {
      const item = booster.items[index];
      items.push({
        transform: Array.from(item.transform),
        functionality: Array.from(item.functionality),
        hasTrail: item.hasTrail,
        atlasIndex0: item.atlasIndex0,
        atlasIndex1: item.atlasIndex1,
        lightScale: item.lightScale
      });
    }
    return {
      alwaysOn: booster.alwaysOn,
      hasTrails: booster.hasTrails,
      driveName: booster.driveName,
      effectPath: booster.effectPath,
      parameters: EveSOFDataParameter.getMapByName(booster.parameters),
      textures: EveSOFDataTexture.getTextureDataByName(booster.textures),
      items
    };
  }

  /**
   * A banner's EveBannerItem as Carbon's data manager fills it (EveSOFDataMgr.cpp:884-890, :922-928).
   *
   * @param {object} banner An EveSOFDataHullBanner or EveSOFDataHullBannerSetItem.
   * @param {number} reference Its number across the hull.
   * @returns {object} The item.
   */
  static getBannerItem(banner, reference)
  {
    return {
      position: Array.from(banner.position),
      scaling: Array.from(banner.scaling),
      rotation: Array.from(banner.rotation),
      angleX: banner.angleX,
      angleY: banner.angleY,
      bone: banner.boneIndex,
      reference
    };
  }

  /**
   * Carbon: EveSOFDataMgr::LoadLocatorData (EveSOFDataMgr.cpp:1205-1229). Adds a set's locators under its name, or
   * walks a group's sets; a set with no locators adds no entry.
   *
   * @adapted Carbon advances `uniqueID` through a reference; JavaScript has none, so the next value is returned.
   * @param {Map<string, Array<LocatorDirectionData>>} locatorSets The sets being filled.
   * @param {IEveSOFDataHullLocatorSet} locatorSetOrGroup A locator set or a group of them.
   * @param {number} uniqueID The next locator's number.
   * @returns {number} The number after the last locator added.
   */
  static loadLocatorData(locatorSets, locatorSetOrGroup, uniqueID)
  {
    const locatorSet = BeClasses.DynamicCast(locatorSetOrGroup, EveSOFDataHullLocatorSet);
    if (locatorSet !== null)
    {
      for (let index = 0; index < locatorSet.locators.length; index++)
      {
        const locator = locatorSet.locators[index];
        if (!locatorSets.has(locatorSet.name)) locatorSets.set(locatorSet.name, []);
        locatorSets.get(locatorSet.name).push({
          position: Array.from(locator.position),
          rotation: Array.from(locator.rotation),
          scaling: Array.from(locator.scaling),
          boneIndex: locator.boneIndex,
          uniqueID: uniqueID++,
          // EveSOFDataMgr.h:41: EveSpaceObjectChild::NO_PART_TAG; SetupLocatorSets gives a part's locators its tag.
          partTag: 0
        });
      }
      return uniqueID;
    }

    const group = BeClasses.DynamicCast(locatorSetOrGroup, EveSOFDataHullLocatorSetGroup);
    if (group !== null)
    {
      for (let index = 0; index < group.locatorSets.length; index++)
      {
        uniqueID = EveSOFDataHull.loadLocatorData(locatorSets, group.locatorSets[index], uniqueID);
      }
    }
    return uniqueID;
  }

}

// Native chooser labels and selection; the enum object retains all C++ members.
blue.enums.Create("trinity.EveSOFDataHull.BuildClass", EveSOFDataHull.BuildClass, {
  exposedName: "BuildClass", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "EveShip2", value: EveSOFDataHull.BuildClass.BUILDCLASS_SHIP, description: "Build an EveShip2" },
    { name: "EveMobile", value: EveSOFDataHull.BuildClass.BUILDCLASS_MOBILE, description: "Build an EveMobile" },
    { name: "EveStation2", value: EveSOFDataHull.BuildClass.BUILDCLASS_STATIONARY, description: "Build an EveStation2" },
    { name: "EveSwarm", value: EveSOFDataHull.BuildClass.BUILDCLASS_SWARM, description: "Build an EveSwarm" },
    { name: "Extension", value: EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION, description: "Build an EveEffectRoot with a child" }
  ]
});

// Native chooser labels and selection; the enum object retains all C++ members.
blue.enums.Create("trinity.EveSOFDataHull.ImpactEffectType", EveSOFDataHull.ImpactEffectType, {
  exposedName: "ImpactEffectType", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Nothing", value: EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_NONE, description: "No impact effects" },
    { name: "Ellipsoid", value: EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_ELLIPSOID, description: "Use ellipsoid for shield" },
    { name: "Hull", value: EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_HULL, description: "Use ellipsoid for hull" }
  ]
});
