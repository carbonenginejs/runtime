import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { BeClasses } from "#exposure/registry";
import { random as carbonRandom } from "#math/random";
import * as CcpLog from "#logging";
import { normalizeResourcePath } from "#utils/path";
import { GenerateBoosterLightPhase } from "#utils/boosterLightPhase";
import { CreateBoosterFlares } from "#utils/boosterFlares";

// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOF.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOF_Blue.cpp
import { type, SettingCategory, SettingApplies } from "#schema";
import { ClassInfo } from "#exposure/ClassInfo";
import { GRAPH_METADATA_KEY } from "#exposure/graphTraits";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { TriBatchType, TR2SHADERMODEL } from "#consts/graphics";
import { EveSOFDataHullDecalSetItem } from "./hull/EveSOFDataHullDecalSetItem.js";
import { EveSOFDataHullBanner } from "./hull/EveSOFDataHullBanner.js";
import { EveSOFDataHullBannerSetItem } from "./hull/EveSOFDataHullBannerSetItem.js";
import { EveSOFDataHullHazeSet } from "./hull/EveSOFDataHullHazeSet.js";
import { EveSOFDataHullLightSetItem } from "./hull/EveSOFDataHullLightSetItem.js";
import { EveSOFDataHullPlaneSet } from "./hull/EveSOFDataHullPlaneSet.js";
import { EveSOFDataHull } from "./hull/EveSOFDataHull.js";
import { EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings } from "./layout/EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings.js";
import { EveSOFDataFaction } from "./faction/EveSOFDataFaction.js";
import { EveSOFDataGeneric } from "./generic/EveSOFDataGeneric.js";
import { EveSOFDataArea } from "./shared/EveSOFDataArea.js";
import { EveSOFDataInstancedMesh } from "./shared/EveSOFDataInstancedMesh.js";
import { EveSOFDataParameter } from "./shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "./shared/EveSOFDataTexture.js";
import { EveSOFUtils } from "./shared/EveSOFUtils.js";
import { EveSOFUtilsParameterName } from "./shared/EveSOFUtilsParameterName.js";
import { blue } from "#blue";
import { LOADOBJECT_INIT_FLAG } from "#consts/blue";
import { TelemetryZone } from "../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../global/statistics/trinityTelemetryCategory.js";
import { EveSOFDNA } from "./EveSOFDNA.js";
import { EveSOFDataMgr } from "./EveSOFDataMgr.js";
import { CjsSofLibraryBuilder } from "./CjsSofLibraryBuilder.js";
import { EveSOFData } from "./EveSOFData.js";
import { isPlainObject } from "#exposure/type";
import { SofValuesBuilder } from "./SofValuesBuilder.js";
import { AddSharedMeshes, ApplyChildPartTags, ApplyInstanceData, IsModelValuesRoot, ResolveValuesIdentity, TakeInstanceData, WithoutChildPartTags } from "./sofValues.js";


const BUILD_CLASS_TYPES = Object.freeze({
  [EveSOFDataHull.BuildClass.BUILDCLASS_SHIP]: "EveShip2",
  [EveSOFDataHull.BuildClass.BUILDCLASS_MOBILE]: "EveMobile",
  [EveSOFDataHull.BuildClass.BUILDCLASS_STATIONARY]: "EveStation2",
  [EveSOFDataHull.BuildClass.BUILDCLASS_SWARM]: "EveSwarm",
  [EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION]: "EveMobile"
});

/** Carbon: EveSpaceObjectChild::NO_PART_TAG (EveSpaceObjectChild.h:76), the part tag of what belongs to no part. */
const NO_PART_TAG = 0;

const SPACE_OBJECT_ROOT_KINDS = new Set([
  "EveSpaceObject2",
  "EveShip2",
  "EveMobile",
  "EveStation2",
  "EveSwarm"
]);

const DECAL_EFFECT_NAMES = Object.freeze([
  "decalv5.fx",
  "decalcounterv5.fx",
  "decalholev5.fx",
  "decalcylindricv5.fx",
  "decalglowcylindricv5.fx",
  "decalglowv5.fx",
  "decalv5.fx"
]);

const BANNER_EXTERNAL_PARAMETER_NAMES = Object.freeze([
  "AllianceLogoResPath",
  "CorpLogoResPath",
  "CeoPortraitResPath",
  "VerticalBannerResPath",
  "HorizontalBannerResPath",
  "TargetSystemAllianceLogoResPath",
  "TargetSystemVerticalBannerResPath",
  "TargetSystemHorizontalBannerResPath",
  "TargetSystemInfo0ResPath",
  "TargetSystemInfo1ResPath",
  "TargetSystemInfo2ResPath",
  "TargetSystemInfo3ResPath",
  "TargetSystemInfo4ResPath",
  "TargetSystemStatusResPath",
  "CurrentSystemAllianceLogoResPath",
  "CurrentSystemVerticalBannerResPath",
  "CurrentSystemHorizontalBannerResPath",
  "PublicityPosterResPath",
  "PublicityPortraitResPath",
  "RecruitmentInformation0ResPath",
  "RecruitmentInformation1ResPath",
  "RecruitmentInformation2ResPath",
  "RecruitmentInformation3ResPath",
  "RecruitmentInformation4ResPath"
]);

const MIN_MESH_SCREEN_SIZE = 2.5;

// Carbon's MIN_DECAL_SCREEN_SIZE (EveSOF.cpp:71).
const MIN_DECAL_SCREEN_SIZE = 10;

// Carbon's PRIMARY_VISIBILITY_GROUP (EveSOFData.cpp:9), the group a hull item has unless it names its own.
const PRIMARY_VISIBILITY_GROUP = "primary";

// Tr2RenderContextEnum::TA_CLAMP, the texture address mode a clamped pattern layer has.
const TA_CLAMP = 3;

// CcpMath::Constants::SQRT_THREE and ONE_OVER_SQRT_THREE (math/include/NumConst.h:9-10).
const SQRT_THREE = Math.sqrt(3);
const ONE_OVER_SQRT_THREE = 1 / Math.sqrt(3);

// Tr2Lod value stamped on distortion areas after fill (EveSOF.cpp:2385);
// The SOF layer stays free of a Trinity-layer import, so the enum value from
// Tr2LodResource.h is mirrored here.
const TR2_LOD_HIGH = 2;

// Carbon validates every resolved resource root against the interface its
// role requires before attaching it: children must cast to EveTransform or
// IEveSpaceObjectChild (EveSOF.cpp:2070,2230), controllers load as
// ITr2Controller (2257-2264), and model curves load as ITriQuaternionFunction
// / ITriVectorFunction (1896-1919). The GPU-free builder has no class
// registry, so conformance comes from the descriptor's explicit `implements`
// claim or from these Carbon-source kind inventories.
const CHILD_TRANSFORM_KINDS = new Set([
  "EveTransform",
  "EveRootTransform",
  "EveMissileWarhead"
]);

// These children override EveSpaceObjectChild::Setup (EveSpaceObjectChild.h:171) directly or
// by inheritance and delegate to EveChildTransform.cpp:27-45. EveChildTurret.h:17 inherits
// EveChildMesh.cpp:1267-1274. EveChildAudio and EveChildSmartLightSet inherit the empty
// virtual Setup because their other base's Setup is nonvirtual (EveChildTransform.h:14).
const CHILD_TRANSFORM_SETUP_KINDS = new Set([
  "EveChildBehaviorSystem",
  "EveChildContainer",
  "EveChildEffectPropagator",
  "EveChildExplosion",
  "EveChildFogVolume",
  "EveChildInstanceContainer",
  "EveChildInstanceMeshRenderer",
  "EveChildLightingOverride",
  "EveChildLineSet",
  "EveChildLink",
  "EveChildMesh",
  "EveChildParticleSystem",
  "EveChildPostProcessVolume",
  "EveChildProceduralContainer",
  "EveChildQuad",
  "EveChildRef",
  "EveChildSocket",
  "EveChildSpherePin",
  "EveChildTurret",
  "EveEllipseSet"
]);

// These inherit EveSpaceObjectChild.cpp:60-62 or implement an empty Setup
// (EveChildPlug.cpp:355-357, EveChildParticleSphere.cpp:134-136, EveChildInstancedMeshes.cpp:487-489).
const EMPTY_CHILD_SETUP_KINDS = new Set([
  "EveChildAudio",
  "EveChildBulletStorm",
  "EveChildCloud",
  "EveChildCloud2",
  "EveChildInstancedMeshes",
  "EveChildParticleSphere",
  "EveChildPlug",
  "EveChildSmartLightSet"
]);

const OBJECT_RESOURCE_ROLE_GATES = {
  controller: {
    interfaceName: "ITr2Controller",
    kinds: new Set([
      "Tr2Controller",
      "Tr2ControllerReference",
      "Tr2TimelineController"
    ])
  },
  modelRotationCurve: {
    interfaceName: "ITriQuaternionFunction",
    kinds: new Set([
      "Tr2CurveConstant",
      "Tr2CurveEulerRotation",
      "Tr2CurveEulerRotationExpression",
      "Tr2CurveQuaternion",
      "Tr2CurveRandomAxisRotation",
      "Tr2QuaternionLerpCurve",
      "Tr2RotationAdapter",
      "TriRigidOrientation"
    ])
  },
  modelTranslationCurve: {
    interfaceName: "ITriVectorFunction",
    kinds: new Set([
      "EveLocalPositionCurve",
      "EveRemotePositionCurve",
      "Tr2CurveCombiner",
      "Tr2CurveConstant",
      "Tr2CurveVector3",
      "Tr2CurveVector3Expression",
      "Tr2CurveVector3Lerp",
      "Tr2FollowCurve",
      "Tr2TranslationAdapter",
      "Tr2VectorFunctionModifier",
      "TriVectorSequencer"
    ])
  }
};

// Sentinel returned when a resolved child root fails Carbon's type gate; the
// callers mirror Carbon's early return rather than skipping one item.
const WRONG_TYPE_CHILD = Symbol("wrong-type-child");

function descriptorClaimsInterface(descriptor, interfaceName)
{
  return Array.isArray(descriptor.implements) && descriptor.implements.includes(interfaceName);
}

const SWARM_BEHAVIOR_FIELD_NAMES = Object.freeze([
  "mass",
  "speedMultiplier",
  "speedMinimum",
  "maxDistance0",
  "maxDistance1",
  "maxTime",
  "agility",
  "speed0",
  "speed1",
  "weightFormation",
  "weightCohesion",
  "weightSeparation",
  "weightAlign",
  "weightWander",
  "weightAnchor",
  "anchorRadius0",
  "anchorRadius1",
  "maxDeceleration",
  "separationDistance",
  "formationDistance",
  "wanderFluctuation",
  "wanderDistance",
  "wanderRadius"
]);

const SOF_INSTANCE_LAYOUT = [
  { usage: "TEXCOORD", usageIndex: 0, type: "FLOAT32_4", name: "transform0" },
  { usage: "TEXCOORD", usageIndex: 1, type: "FLOAT32_4", name: "transform1" },
  { usage: "TEXCOORD", usageIndex: 2, type: "FLOAT32_4", name: "transform2" },
  { usage: "TEXCOORD", usageIndex: 3, type: "FLOAT32_4", name: "lastTransform0" },
  { usage: "TEXCOORD", usageIndex: 4, type: "FLOAT32_4", name: "lastTransform1" },
  { usage: "TEXCOORD", usageIndex: 5, type: "FLOAT32_4", name: "lastTransform2" },
  { usage: "TEXCOORD", usageIndex: 6, type: "BYTE_4", name: "boneIndex" }
];

/**
 * Carbon-first SOF builder whose sole supported public output is a GPU-free model-values graph.
 */
@be.define({
  name: "EveSOF",
  // EveSOF.h:37: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOF_Blue.cpp:13-50, in Carbon's order.
  members: [
    [ be.ATTR, "dataMgr", be.READ ],
    [ be.ATTR, "allowFileCaching", be.READWRITE ],
    [ be.ATTR, "editorMode", be.READWRITE ],
    [ be.METHOD, "Build", be.WRAP ],
    [ be.METHOD, "BuildFromDNA", be.WRAP ],
    [ be.METHOD, "ValidateDNA", be.WRAP ],
    [ be.METHOD, "SetupTurretMaterialFromDNA", be.WRAP ],
    [ be.METHOD, "SetupTurretMaterialFromFaction", be.WRAP ],
    [ be.METHOD, "SetupChildTurretMaterialFromFaction", be.WRAP ]
  ]
})

export class EveSOF extends IRoot
{

  /**
   * Enables caching of file-existence results used when selecting texture path inserts; native
   * m_allowFileCaching. Loaded objects are not cached by this flag.
   * @type {boolean}
   */
  @type.boolean
  allowFileCaching = true;

  // Carbon registers this as the global TRI setting "alphaCutoutShadowsEnabled"
  // (EveSOF.cpp:63-64, default false); decal (alpha-cutout) areas take their
  // castsShadows state from it. Injected here per builder instead of a global.
  /**
   * Whether generated decal and alpha-cutout mesh areas cast shadows. Custom per-builder
   * counterpart of the native global setting.
   * @type {boolean}
   */
  @type.boolean
  alphaCutoutShadowsEnabled = false;

  // Carbon registers this as the global TRI setting "volumetricTrailPath"
  // (EveSOF.cpp:66-67, default empty); the booster trail set takes its mesh
  // resource path from it. Injected here per builder instead of a global.
  /**
   * Geometry resource path assigned to generated volumetric booster trails. Custom per-builder
   * counterpart of the native global setting; empty by default.
   * @type {string}
   */
  @type.path("TriGeometryRes")
  volumetricTrailPath = "";

  // Carbon initializes each light's startTime from the current frame time,
  // phase-offsetting noise flicker by when the object was built. Injected
  // here per builder (default 0 keeps builds deterministic); the engine
  // passes its clock when it wants Carbon's de-synced flicker.
  /**
   * Injected light-clock timestamp copied unchanged into generated lights' startTime; no unit
   * conversion occurs here. Native startTime uses Be::Time ticks. The zero default keeps
   * construction deterministic.
   * @type {number}
   */
  @type.float64
  buildTime = 0;

  /**
   * Carbon's `TRI_REGISTER_SETTING( "alphaCutoutShadowsEnabled", g_alphaCutoutShadowsEnabled )` (EveSOF.cpp:63-64,
   * default false): whether decal and alpha-cutout areas cast shadows. Each factory reads its own
   * `alphaCutoutShadowsEnabled`, given through `Register`, not this setting.
   * @type {boolean}
   */
  @be.setting({
    name: "alphaCutoutShadowsEnabled",
    category: SettingCategory.LIGHTING,
    applies: SettingApplies.LOAD
  })
  static alphaCutoutShadowsEnabled = false;

  /**
   * Carbon's `TRI_REGISTER_SETTING( "volumetricTrailPath", g_volumetricTrailPath )` (EveSOF.cpp:66-67, default
   * empty): the booster trail mesh. Each factory reads its own `volumetricTrailPath`, given through `Register`, not
   * this setting.
   * @type {string}
   */
  @be.setting({
    name: "volumetricTrailPath",
    category: SettingCategory.TRAILS,
    applies: SettingApplies.LOAD
  })
  static volumetricTrailPath = "";

  /**
   * Catalog manager supplying resolved hull, faction, race, material and generic data for DNA and assembly.
   * Carbon: m_dataMgr (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.h:165); P-prefixed TYPEDEF_BLUECLASS storage is
   * embedded (BlueClass.h:250-254), not a pointer.
   * @type {EveSOFDataMgr}
   */
  @type.object.embed("EveSOFDataMgr")
  dataMgr = new EveSOFDataMgr();

  /**
   * Includes SOF authoring metadata such as source hull, DNA and locator identities in generated
   * objects; native m_editorMode.
   * @type {boolean}
   */
  @type.boolean
  editorMode = false;

  /**
   * Custom synchronous override for texture-path existence queries; null selects the configured
   * or global paths service.
   * @type {(function(string): boolean)|null}
   */
  _resourceExists = null;

  /**
   * Per-builder paths service for texture resPathInsert existence queries when no explicit
   * resolver is installed; null selects blue.paths. Custom: native uses global BePaths, while
   * tools-core can serve multiple builds with separate paths services.
   * @type {{FileExists: Function}|null}
   */
  _paths = null;

  /**
   * Custom synchronous loader of child values or compatibility descriptors; null loads each child
   * through resMan (`_ResolveResources`).
   * @type {Function|null}
   */
  _childResourceResolver = null;

  /**
   * Custom synchronous loader of controller and model-curve values; null loads each
   * through resMan (`_ResolveResources`).
   * @type {Function|null}
   */
  _objectResourceResolver = null;

  /**
   * Memoized file-existence results keyed by candidate inserted texture resource path; JavaScript
   * Map counterpart of native m_existingFilesCache.
   * @type {Map<string, boolean>}
   * @carbon
   */
  _existingFilesCache = new Map();

  /**
   * Ours: the values of each document a build inlines (`_LoadDocument`), by request key, kept so a later build reads
   * them instead of loading and writing the file again. A document resMan cannot load is not kept. Cleared when the
   * factory initializes and when its catalogue path changes.
   * @type {Map<string, object>}
   */
  _documentValues = new Map();

  /**
   * Custom promise-capable existence probe the asynchronous builds ask for texture inserts, and the lazy
   * builder for absent SOF data, or null. Catalogue files and the documents a build inlines load through resMan.
   * @type {Function|null}
   */
  _asyncExists = null;

  /**
   * Marks the custom asynchronous build dependency-collection pass, where child resolver null
   * results are expected rather than missing-resource errors.
   * @type {boolean}
   */
  _collectingResources = false;

  /**
   * Ours: the time a scrambled layout seed adds in the build being made, read once per build so both passes place
   * the same, or the time an update passes to repeat a build (SetupLayout).
   * @type {number}
   */
  _layoutTime = 0;

  /**
   * Ours: whether a scrambled layout added `_layoutTime` in the build being made, so `_layoutTimes` keeps it.
   * @type {boolean}
   */
  _layoutTimeUsed = false;

  /**
   * Ours: the time each build's scrambled layouts added, keyed by the root values the build returned and by the
   * object built or updated from them (`KeepLayoutTime`), so an update repeats the layouts. Gone with its root.
   * @type {WeakMap<object, number>}
   */
  _layoutTimes = new WeakMap();

  /**
   * Configured normalized monolithic catalog path; a nonempty path selects catalog loading during
   * Initialize. Custom configuration state.
   * @type {string}
   */
  _dataPath = "";

  /**
   * In-flight configured catalog loads keyed by normalized path; entries are removed after
   * completion or rejection. Custom load deduplication state.
   * @type {Map<string, Promise<boolean>>}
   */
  _dataLoadOperations = new Map();

  /** Last successfully installed monolithic path; initialization reuses it. */
  _loadedDataPath = "";

  /** Configured data-path revision rejects a superseded catalogue's publication. */
  _dataLoadRevision = 0;

  /** The last catalogue load, settled or not; the next waits for it. */
  _dataLoadTail = Promise.resolve();

  /**
   * Optional custom incremental catalog loader sharing this factory's data manager and ensuring
   * records needed by asynchronous DNA builds.
   * @type {CjsSofLibraryBuilder|null}
   */
  _sofLibraryBuilder = null;

  // Build-scope counterpart of Carbon's CCP_LOGERR sites: records of the shape { code, ...context }, reset by
  // BuildFromDNA and appended to by modular-child builds; readable through
  // GetBuildDiagnostics().
  /**
   * Accumulated diagnostic records containing a code and relevant context; reset by BuildFromDNA
   * and appended during assembly. Custom structured counterpart of native logging.
   * @type {Array<object>}
   */
  _buildDiagnostics = [];

  /**
   * Carbon: m_spriteSetEffect (EveSOF.h:169), the sprite and sprite-line sets' effect. Carbon makes it once in the
   * constructor (EveSOF.cpp:137-140); ours is made by each SetupAttachments call, as plain values.
   * @type {object|null}
   */
  _spriteSetEffect = null;

  /**
   * Carbon's EveSOF constructor (EveSOF.cpp:112-156).
   *
   * @adapted SOF may not import trinity's variable store (layers.json), so it does not pre-register "DepthMap" in the global store as Carbon does (EveSOF.cpp:128); EveSpaceScene registers it (EveSpaceScene.cpp:192).
   */
  constructor()
  {
    super();
  }

  /**
   * Add standalone SOF configuration or accept CjsLibrary topic forwarding.
   *
   * Only the options present are applied:
   * - `dataPath`: monolithic catalog path; when set, `Initialize` loads
   *   it through resMan instead of booting the lazy builder.
   * - `resources`: `{ exists }`, an async existence probe (or null) the async
   *   builds ask. Files load through `blue.resMan`; there is no loader option.
   * - `lazyData`: `true` installs a `CjsSofLibraryBuilder` reading each record
   *   file through resMan; an options object may supply its own `source`
   *   returning the objects resMan built (bytes are refused), for a host serving
   *   several builds. The builder uses resources.exists for absent SOF data unless
   *   lazyData supplies its own exists probe (or null to disable it). An existing
   *   `CjsSofLibraryBuilder` is installed as is (it must update this
   *   factory's data manager); `false`/`null` removes it.
   * - `resFileIndex`: TEMPORARY host adapter, overriding `paths`: an array
   *   of file names (case-insensitive), a predicate, a Set or Map (exact
   *   `has`), or null. It exists for tools-core, whose published runtime
   *   predates per-build BePaths, and goes when tools-core moves to `paths`.
   * - `allowFileCaching`, `alphaCutoutShadowsEnabled`, `volumetricTrailPath`,
   *   `buildTime`, `editorMode`: copied onto the matching fields.
   *
   * @adapted Configures the JavaScript values builder and asynchronous per-file catalog; Carbon loads a monolithic catalog synchronously.
   * @param {object} [options={}] The settings to apply, as listed above; an absent key leaves its setting unchanged.
   * @returns {Promise<EveSOF>} This factory.
   *
   * @throws {TypeError} for a malformed option value.
   */
  async Register(options = {})
  {
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
      throw new TypeError("EveSOF.Register options must be an object");
    }

    if (Object.prototype.hasOwnProperty.call(options, "dataPath"))
    {
      const path = normalizeResourcePath(options.dataPath);
      if (path !== this._dataPath)
      {
        this._loadedDataPath = "";
        this._dataLoadRevision++;
        this._dataLoadOperations.clear();
        this._documentValues.clear();
      }
      this._dataPath = path;
      this.dataMgr.SetSofLibraryBuilder(path ? null : this._sofLibraryBuilder);
    }
    if (Object.prototype.hasOwnProperty.call(options, "resources"))
    {
      const resources = options.resources ?? {};
      if (typeof resources !== "object" || Array.isArray(resources))
      {
        throw new TypeError("EveSOF resources must be an object or null");
      }
      if (Object.hasOwn(resources, "getObject"))
      {
        throw new TypeError("EveSOF resources.getObject was removed: EveSOF loads its catalogue and the documents a build inlines through blue.resMan");
      }
      if (resources.exists !== undefined && resources.exists !== null && typeof resources.exists !== "function")
      {
        throw new TypeError("EveSOF resources.exists must be a function or null");
      }
      const exists = Object.hasOwn(resources, "exists")
        ? resources.exists ?? null
        : this._asyncExists;
      if (exists !== this._asyncExists) this._existingFilesCache.clear();
      this._asyncExists = exists;
    }
    if (Object.prototype.hasOwnProperty.call(options, "lazyData"))
    {
      const lazyData = options.lazyData;
      if (lazyData === false || lazyData === null)
      {
        await this.SetSofLibraryBuilder(null);
      }
      else if (BeClasses.DynamicCast(lazyData, CjsSofLibraryBuilder) !== null)
      {
        await this.SetSofLibraryBuilder(lazyData);
      }
      else
      {
        if (lazyData !== true && (!lazyData || typeof lazyData !== "object" || Array.isArray(lazyData)))
        {
          throw new TypeError("EveSOF lazyData must be true, false, null, a CjsSofLibraryBuilder, or builder options.");
        }
        const builderOptions = lazyData === true ? {} : lazyData;
        await this.SetSofLibraryBuilder(new CjsSofLibraryBuilder({
          ...builderOptions,
          exists: Object.hasOwn(builderOptions, "exists") ? builderOptions.exists : this._asyncExists,
          paths: Object.hasOwn(builderOptions, "paths") ? builderOptions.paths : this._paths,
          dataMgr: this.dataMgr
        }));
      }
    }
    if (Object.prototype.hasOwnProperty.call(options, "allowFileCaching"))
    {
      this.allowFileCaching = Boolean(options.allowFileCaching);
    }
    if (Object.prototype.hasOwnProperty.call(options, "alphaCutoutShadowsEnabled"))
    {
      this.alphaCutoutShadowsEnabled = Boolean(options.alphaCutoutShadowsEnabled);
    }
    if (Object.prototype.hasOwnProperty.call(options, "volumetricTrailPath"))
    {
      this.volumetricTrailPath = String(options.volumetricTrailPath ?? "");
    }
    if (Object.prototype.hasOwnProperty.call(options, "buildTime"))
    {
      this.buildTime = Number(options.buildTime ?? 0);
    }
    if (Object.prototype.hasOwnProperty.call(options, "resFileIndex"))
    {
      // The resfileindex is the synchronous existence oracle Carbon gets from
      // its file system: authored res paths either appear in the index or do
      // not. Texture resPathInsert selection needs only this membership test,
      // so providing the index keeps the sync build pure while matching
      // Carbon's existence-driven path rewriting. Rich tool-owned indexes are
      // adapted to this list/predicate boundary by their composition layer.
      const index = options.resFileIndex;
      if (index === null) await this.SetResourceExistsResolver(null);
      else if (Array.isArray(index))
      {
        // The canonical shape: a plain list of res file names, from wherever
        // the caller got them. Existence is case-insensitive membership,
        // matching Carbon's file-system semantics.
        const names = new Set(index.map(name => String(name ?? "").toLowerCase()));
        await this.SetResourceExistsResolver(path => names.has(String(path ?? "").toLowerCase()));
      }
      else if (typeof index === "function") await this.SetResourceExistsResolver(index);
      else if (index instanceof Set || index instanceof Map) await this.SetResourceExistsResolver(path => index.has(path));
      else throw new TypeError("EveSOF resFileIndex must be an array of file names, a predicate, a Set, a Map, or null");
    }
    if (Object.prototype.hasOwnProperty.call(options, "editorMode"))
    {
      this.editorMode = Boolean(options.editorMode);
    }
    return this;
  }

  /**
   * The existence check texture resPathInsert selection uses: an explicit
   * resolver when one is set (`resFileIndex`, or a build's collected async
   * answers), otherwise the paths service's `FileExists`, as Carbon's
   * `FileExists` asks `BePaths` (EveSOFDNA.cpp:11-14).
   *
   * @returns {function(string): boolean} A check that answers whether a res path exists.
   */
  _GetResourceExists()
  {
    if (this._resourceExists !== null) return this._resourceExists;
    const paths = this._paths ?? blue.paths;
    return path => paths.FileExists(path) === true;
  }

  /**
   * Supplies the synchronous resource-existence probe used by texture inserts, and clears the cached
   * existence answers. The installed check counts only a `true` result as existing and throws when the
   * resolver returns a promise.
   *
   * @param {(function(string): boolean)|null} resolver The probe, given a res path; null returns to the
   *   paths service.
   * @returns {Promise<EveSOF>} This factory.
   * @throws {TypeError} If the resolver is neither a function nor null.
   */
  async SetResourceExistsResolver(resolver)
  {
    if (resolver !== null && typeof resolver !== "function")
    {
      throw new TypeError("EveSOF resource existence resolver must be a function or null");
    }
    this._resourceExists = resolver === null ? null : path =>
    {
      const result = resolver(path);
      if (result && typeof result.then === "function")
      {
        throw new TypeError("EveSOF resource existence resolver must be synchronous");
      }
      return result === true;
    };
    this._existingFilesCache.clear();
    return this;
  }

  /**
   * Supplies Carbon's synchronous `.red` child-object compatibility boundary.
   *
   * The resolver receives `(redFilePath, context)` and returns either null, a
   * self-describing model-values root, `{ values, target?, implements?, raw? }`,
   * or a local `{ kind, target, fields, raw }` descriptor.
   *
   * Values fragments require `_type` on every model because the SOF layer does
   * not import the class library needed to infer an untagged nested model's
   * schema.
   * Target is `children` for an EveTransform root or `effectChildren` for an
   * IEveSpaceObjectChild root.
   *
   * @param {Function|null} resolver The child loader; null loads each child through resMan.
   * @returns {Promise<EveSOF>} This factory.
   * @throws {TypeError} If the resolver is neither a function nor null.
   */
  async SetChildResourceResolver(resolver)
  {
    if (resolver !== null && typeof resolver !== "function")
    {
      throw new TypeError("EveSOF child resource resolver must be a function or null");
    }
    this._childResourceResolver = resolver;
    return this;
  }

  /**
   * Supplies synchronous controller and model-curve values. The resolver receives `(path, { role })`, where
   * role is `controller`, `modelRotationCurve` or `modelTranslationCurve`, and returns null, a self-describing
   * model-values root, `{ values, implements?, raw? }`, or a local `{ kind, fields, raw }` descriptor.
   *
   * @param {Function|null} resolver The object loader; null loads each document through resMan.
   * @returns {Promise<EveSOF>} This factory.
   * @throws {TypeError} If the resolver is neither a function nor null.
   */
  async SetObjectResourceResolver(resolver)
  {
    if (resolver !== null && typeof resolver !== "function")
    {
      throw new TypeError("EveSOF object resource resolver must be a function or null");
    }
    this._objectResourceResolver = resolver;
    return this;
  }

  /**
   * Installs the nominal partial-catalog builder used by asynchronous DNA builds, and gives it to the data
   * manager, whose List*DataNames then also name the builder's record files. With a monolithic data path the
   * catalogue is whole, so the manager is given none.
   *
   * @param {CjsSofLibraryBuilder|null} builder The builder, which must update this factory's data manager; null
   *   removes it.
   * @returns {Promise<EveSOF>} This factory.
   * @throws {TypeError} If the builder updates another data manager.
   */
  async SetSofLibraryBuilder(builder)
  {
    if (builder && builder.GetDataManager() !== this.dataMgr)
    {
      throw new TypeError("EveSOF library builder must update this factory's data manager.");
    }
    this._sofLibraryBuilder = builder;
    this.dataMgr.SetSofLibraryBuilder(this._dataPath ? null : builder);
    return this;
  }

  /**
   * Returns the installed partial-catalog builder, or null.
   *
   * @returns {Promise<CjsSofLibraryBuilder|null>} The builder, or null when none is installed.
   */
  async GetSofLibraryBuilder()
  {
    return this._sofLibraryBuilder;
  }

  /**
   * Acquires a space object through BuildFromDNA; BuildValuesFromDNA gives values.
   * @adapted JavaScript provides asynchronous DNA acquisition through this service door; Carbon has no Fetch method.
   * @param {string} dna The DNA string.
   * @param {object} [options={}] Build options, as `BuildFromDNA` takes them.
   * @returns {Promise<object|null>} The space object, or null when the DNA builds nothing.
   */
  async Fetch(dna, options = {})
  {
    return this.BuildFromDNA(dna, options);
  }

  /**
   * Receives Blue's paths service and acquires the configured startup catalog.
   * @adapted JavaScript acquires the catalog asynchronously and receives its paths service at startup.
   * @param {object} blue The Blue service holder.
   * @returns {Promise<EveSOF>} This factory after catalog readiness.
   */
  async Initialize(blue)
  {
    this._paths = blue.paths;
    this._existingFilesCache.clear();
    this._documentValues.clear();
    await this._EnsureCatalogReady();
    return this;
  }

  /**
   * Ensures configured catalog readiness. Successful monolithic initialization
   * is reused; LoadData remains the explicit reload operation. Failed
   * loads can be retried and never count as initialized.
   * @adapted Carbon loads the catalog synchronously; JavaScript joins asynchronous resource acquisition.
   * @param {object} [options] Acquisition options, including per-query catalog options.
   * @returns {Promise<EveSOF>} This factory after catalog readiness.
   */
  async _EnsureCatalogReady(options = {})
  {
    if (this._dataPath)
    {
      if (this._loadedDataPath !== this._dataPath && !await this.LoadData(this._dataPath))
      {
        throw new Error(`SOF catalog could not be loaded: ${this._dataPath}`);
      }
    }
    else if (this._sofLibraryBuilder)
    {
      await this._sofLibraryBuilder.InitializeAsync(options.catalog ?? {});
    }
    return this;
  }

  /**
   * Reloads SOF data through the data manager's LoadData, as Carbon's EveSOF::LoadData
   * forwards to it (EveSOF.cpp:170-172), which reads the EveSOFData resMan builds.
   * @adapted Carbon loads synchronously; JavaScript joins concurrent reads and retains readiness for later builds.
   * @param {string} [filePath] Catalog resource path, defaulting to the configured data path.
   * @returns {Promise<boolean>} Whether the data manager installed the catalog.
   * @carbon
   */
  async LoadData(filePath = this._dataPath)
  {
    const path = normalizeResourcePath(filePath);
    if (!path) throw new TypeError("EveSOF.LoadData requires a data path");
    const revision = this._dataLoadRevision;
    const existing = this._dataLoadOperations.get(path);
    if (existing) return existing;
    this._loadedDataPath = "";
    // Loads run one after another, so a superseded load publishes before its replacement, never after it.
    const operation = this._dataLoadTail.then(() => ResolveSofDependency(
      () => this.dataMgr.LoadData(path),
      path,
      "sofData",
      new Map()
    )).then(loaded =>
      {
        if (revision !== this._dataLoadRevision)
        {
          throw new Error(`SOF catalog configuration changed while loading: ${path}`);
        }
        if (loaded) this._loadedDataPath = path;
        return loaded;
      });
    this._dataLoadTail = operation.then(() => {}, () => {});
    this._dataLoadOperations.set(path, operation);
    const clear = () =>
    {
      if (this._dataLoadOperations.get(path) === operation) this._dataLoadOperations.delete(path);
    };
    operation.then(clear, clear);
    return operation;
  }

  /**
   * Creates a DNA selection after acquiring its catalog closure.
   *
   * @adapted Carbon starts with a monolithic catalog; JS callers await readiness.
   * @param {string} dnaString The DNA string.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<EveSOFDNA|null>} The resolved DNA, or null when its syntax is malformed or it does not resolve
   *   to a hull, faction and race.
   * @carbon
   */
  async CreateDna(dnaString, options = {})
  {
    if (!await this._EnsureDnaData(dnaString, options)) return null;
    return this._CreateDna(dnaString);
  }

  /**
   * Resolves Carbon's DNA against prepared data during synchronous assembly.
   *
   * @implemented
   * @param {string} dnaString The DNA string.
   * @returns {EveSOFDNA|null} The resolved DNA, or null when it does not resolve to a hull, faction and race.
   * @carbon
   */
  _CreateDna(dnaString)
  {
    const dna = new EveSOFDNA();
    dna.Setup(dnaString, this.dataMgr);
    return dna.IsValid() ? dna : null;
  }

  /**
   * Reports the visibility groups one DNA resolves, without building a graph.
   *
   * Visibility groups are how a faction turns hull attachment sets on and off,
   * so this answers which groups the selected hulls author, which the faction
   * declares, and which sets pass the visibility-group test. Carbon keeps only the
   * FNV1 hashes at runtime (GetVisibilityGroupHash, EveSOFDataMgr.cpp:10-13) and has no equivalent
   * query; the names come from the hull records.
   *
   * Custom: Reports authored group names and faction membership from the catalog.
   * Carbon exposes no equivalent query. Other build filters can still exclude sets
   * whose visibility group is enabled.
   *
   * @param {string} dnaString The DNA string.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<object|null>} A record of the DNA, its hull, faction and race names, the faction's
   *   `declared` groups, the sorted `authored` groups with their `visible` and `hidden` split, and one `sets`
   *   entry per gated hull record; null for invalid DNA.
   */
  async GetDnaVisibilityGroups(dnaString, options = {})
  {
    const dna = await this.CreateDna(dnaString, options);
    if (dna === null) return null;

    // The faction record names its groups; the DNA's FactionData keeps only their hashes.
    const { visibilityGroupSet } = this.dataMgr.GetFactionData(dna.factionName);
    const declared = visibilityGroupSet !== null
      ? [...new Set(Array.from(visibilityGroupSet.visibilityGroups, group => group.str))]
      : [];
    const declaredSet = new Set(declared);
    const sets = [];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const hull = dna.hullDatas[hullIndex];
      // The sets read as the hull's own records, reported under Carbon's HullData names (EveSOFDataMgr.h:549-557).
      const visibilitySets = [
        [ "spriteSets", dna.GetHullSpriteSets(hullIndex) ],
        [ "spotlightSets", dna.GetHullSpotlightSets(hullIndex) ],
        [ "planeSets", dna.GetHullPlaneSets(hullIndex) ],
        [ "spriteLineSets", dna.GetHullSpriteLineSets(hullIndex) ],
        [ "hazeSets", dna.GetHullHazeSets(hullIndex) ],
        [ "bannerSets", hull.bannerSets ],
        [ "hullDecalSets", dna.GetHullDecalSets(hullIndex) ],
        [ "hullLightSets", dna.GetHullLightSets(hullIndex) ],
        [ "childSets", hull.childSets ]
      ];
      for (let i = 0; i < visibilitySets.length; i++)
      {
        const entry = visibilitySets[i];
        const kind = entry[0], records = entry[1];
        for (let j = 0; j < records.length; j++)
        {
          const value = records[j];
          sets.push({
            kind,
            // Banner and child sets have no name.
            name: value.name ?? "",
            hullIndex,
            visibilityGroup: value.visibilityGroup,
            visible: declaredSet.has(value.visibilityGroup)
          });
        }
      }
    }

    const authored = [...new Set(sets.map(item => item.visibilityGroup))].sort();
    return {
      dna: String(dnaString),
      hulls: [...(dna.hullNames ?? [])],
      faction: String(dna.factionName ?? ""),
      race: String(dna.raceName ?? ""),
      declared: declared,
      authored: authored,
      visible: authored.filter(name => declaredSet.has(name)),
      hidden: authored.filter(name => !declaredSet.has(name)),
      sets: sets.map(item => item)
    };
  }

  /**
   * Inspects a DNA selection after awaiting its catalog, without building a graph.
   *
   * @param {string} dnaString The DNA string.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<{buildable: boolean, valid: boolean, error: string|null}>} Whether the DNA resolves, whether
   *   its content also validates, and the parse error, `"invalid-content"` when only validation failed, or null.
   */
  async InspectDna(dnaString, options = {})
  {
    await this._EnsureDnaData(dnaString, options);
    const dna = new EveSOFDNA();
    dna.Setup(dnaString, this.dataMgr);
    const buildable = dna.IsValid();
    const valid = buildable && dna.ValidateContent();
    return {
      buildable,
      valid,
      error: dna.GetParseError() ?? (valid ? null : "invalid-content")
    };
  }

  /**
   * Performs Carbon's separate slow/offline DNA validation after data acquisition.
   *
   * @adapted asynchronous catalogs must be ready before native validation runs.
   * @param {string} dnaString The DNA string.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<boolean>} Whether the DNA resolves and its content validates.
   */
  async ValidateDNA(dnaString, options = {})
  {
    const dna = await this.CreateDna(dnaString, options);
    return dna !== null && dna.ValidateContent();
  }

  /**
   * Carbon's three-name build: delegates to BuildFromDNA with the joined DNA, so it returns the space
   * object and needs Blue composed as BuildFromDNA does. `BuildValues` gives the values.
   *
   * @adapted async with an options bag, because the catalogs load asynchronously and BuildFromDNA is async.
   * @param {string} hullName The hull's name.
   * @param {string} factionName The faction's name.
   * @param {string} raceName The race's name.
   * @param {object} [options={}] Build options, as `BuildFromDNA` takes them.
   * @returns {Promise<object|null>} The space object, or null when the DNA builds nothing.
   */
  async Build(hullName, factionName, raceName, options = {})
  {
    return this.BuildFromDNA(`${hullName}:${factionName}:${raceName}`, options);
  }

  /**
   * Returns shallow copies of accumulated build diagnostics.
   * BuildFromDNA resets the collection; modular-child builds can append to it.
   *
   * @returns {Promise<object[]>} Diagnostic records with nested values retained.
   */
  async GetBuildDiagnostics()
  {
    return this._buildDiagnostics.map(entry => ({ ...entry }));
  }

  /**
   * Builds the supported public model-values graph from three selections, joined into
   * `hull:faction:race` DNA for `BuildValuesFromDNA`.
   *
   * @param {string} hullName The hull's name.
   * @param {string} factionName The faction's name.
   * @param {string} raceName The race's name.
   * @param {object} [options={}] Build options, as `BuildValuesFromDNA` takes them.
   * @returns {Promise<object|null>} The model-values root, or null when the DNA builds nothing.
   */
  async BuildValues(hullName, factionName, raceName, options = {})
  {
    return this.BuildValuesFromDNA(`${hullName}:${factionName}:${raceName}`, options);
  }

  /**
   * Builds the supported public model-values graph for a DNA string.
   *
   * The result is one nested, JSON-serializable root value carrying `_type` on
   * polymorphic nodes and `_id`/`_ref` only where topology demands shared
   * identity. There is no node table, `kind`/`fields` record, or `raw` payload.
   *
   * **No class registry is required, and none should be passed.** The SOF layer
   * must remain independent of Trinity classes, and JSON does not need the
   * classes it names. Building this used to hydrate
   * a document into live runtime objects and re-export them, which made a
   * registry mandatory and relocated a Trinity-layer dependency onto every
   * caller rather than removing it. Anything that takes a registry here is the
   * round trip growing back.
   *
   * The SOF must always be able to return these values, because it is used as
   * a service; that does not bar it from building objects. An object build is its own path and leaves this one
   * class-free. A caller holding values constructs with
   * `RootClass.from(values)` against whatever classes it has.
   *
   * The output is sparse by default: it carries what SOF set, and class
   * defaults belong to whoever constructs. Pass `populateDefaults: true` to
   * build them into the class families the caller has registered and write them
   * back in full; SOF still does not import those families. The audio emitter is
   * ordinary declared data, an `AudEmitter` node in
   * `TriObserverLocal.observer`, so either form is a complete rebuild source.
   *
   * @param {string} dnaString The DNA string.
   * @param {object} [options={}] Build options: catalog readiness, `layoutTime` (the time a scrambled layout seed
   *   adds; an update passes the one the object kept, `GetLayoutTime`) and values-projection options.
   * @returns {Promise<object|null>} The model-values root, or null when the DNA is invalid or its hull's build
   *   class maps to no space-object type.
   */
  async BuildValuesFromDNA(dnaString, options = {})
  {
    if (!await this._EnsureDnaData(dnaString, options)) return null;
    const layoutTime = options.layoutTime ?? (blue.os.GetActualTime() >>> 0);
    return this._ResolveResources(() => this._BuildFromDNA(dnaString, options, layoutTime));
  }

  /**
   * Resolves only texture inserts through the factory's configured file service.
   * Custom: a batch query for in-place editors, with no graph construction or
   * child-object acquisition. Carbon performs these probes during mesh assembly.
   * @param {string} dnaString Requested selection.
   * @param {string[]} paths Authored paths, before any insertion.
   * @param {object} [options] Catalog readiness options.
   * @returns {Promise<string[]|null>} Index-aligned paths, or null for invalid DNA.
   */
  async ModifyTextureResPaths(dnaString, paths, options = {})
  {
    const dna = await this.CreateDna(dnaString, options);
    if (!dna) return null;
    return this._ResolveResources(() => paths.map(path => dna.ModifyTextureResPath(
      path, this._GetResourceExists(), this.allowFileCaching ? this._existingFilesCache : null
    )));
  }

  /**
   * Builds a modular hull into an existing space-object values graph or model.
   *
   * @adapted Carbon mutates a live EveSpaceObject2 and accepts an armor-damage
   *   effect cache. This method composes model values without importing Trinity.
   *   A registered owner is read with GetValues and written back with SetValues; an
   *   object values root has its enumerable fields replaced. The owner object is
   *   retained; its list items keep their identity through their `_guid`. Invalid DNA
   *   returns false before applying the composed graph. Errors during the write or
   *   replacement can leave the owner partially updated.
   * @param {object} owner Supported self-describing space-object root.
   * @param {string} dnaString Modular hull DNA.
   * @param {number} partTag Value coerced and validated as a uint32 part tag.
   * @param {ArrayLike<number>} scale The part's scale; a negative axis mirrors it.
   * @param {ArrayLike<number>} rotation The part's rotation quaternion.
   * @param {ArrayLike<number>} translation The part's position.
   * @param {object} [options={}] Layout and values-projection options.
   * @returns {Promise<boolean>} Whether the composed values were applied.
   * @throws {TypeError|RangeError} If the owner or part tag is invalid; downstream build and SetValues errors also propagate.
   * @carbon
   */
  async BuildChild(owner, dnaString, partTag, scale, rotation, translation, options = {})
  {
    const placement = createPartPlacement(scale, rotation, translation);
    if (!await this._EnsureDnaData(dnaString, options)) return false;
    const layoutTime = options.layoutTime ?? (blue.os.GetActualTime() >>> 0);
    return this._ResolveResources(
      () => this._BuildChildInto(owner, dnaString, partTag, placement, options, layoutTime),
      () => this._BuildChildInto(owner, dnaString, partTag, placement, options, layoutTime, true)
    );
  }

  /**
   * Composes against the current owner only after acquisition. The collection
   * pass computes dependencies without publishing values or mutating the owner.
   *
   * @adapted JS values composition replaces native in-place object assembly.
   * @param {object} owner A registered space object, or a space-object values root.
   * @param {string} dnaString Modular hull DNA.
   * @param {number} partTag The part tag, validated as a uint32.
   * @param {{scale: number[], rotation: number[], translation: number[]}} placement The part's scale, rotation and
   *   translation.
   * @param {object} options Build and values-projection options.
   * @param {number} layoutTime The time a scrambled layout seed adds in this build.
   * @param {boolean} [collectOnly=false] When true, composes the values and leaves the owner unchanged.
   * @returns {boolean} False for invalid DNA; otherwise true, after applying the values unless collectOnly.
   */
  _BuildChildInto(owner, dnaString, partTag, placement, options, layoutTime, collectOnly = false)
  {
    // A live object has its class's record; a values graph is a plain object, which has none.
    const isModel = owner != null && ClassInfo.getData(owner.constructor) !== null;
    const source = isModel ? owner.GetValues() : owner;
    const values = this._BuildChildValues(source, dnaString, partTag, placement, options, layoutTime);
    if (!values) return false;
    if (collectOnly) return true;

    if (isModel)
    {
      // Interim, until values can force a write through a setter, as in BuildObjectFromValues.
      const overlay = owner.impactOverlay;
      const firstChild = owner.effectChildren.length;
      const { values: built, taken } = TakeInstanceData(WithoutChildPartTags(values));
      for (let i = firstChild; i < built.effectChildren.length; i++)
      {
        omitSofEmitterScaling(built.effectChildren[i]);
      }
      owner.SetValues(built);
      ApplyChildPartTags(values, owner);
      ApplyInstanceData(owner, taken);
      AddSharedMeshes(values, owner, source);
      // SetupAudio runs for this part only (EveSOF.cpp:500,2309-2310). Keep older emitters in place.
      const container = blue.classes.GetClassRegistration("EveChildContainer").type;
      for (let i = firstChild; i < owner.effectChildren.length; i++)
      {
        const child = owner.effectChildren.GetAt(i);
        if (blue.classes.DynamicCast(child, container) !== null) initializeSofEmitters(child, values.effectChildren[i]);
      }
      if (overlay === null && owner.impactOverlay !== null)
      {
        const dna = this._CreateDna(dnaString);
        owner.impactOverlay.SetDamageLocatorCount(dna.GetLocatorCount("damage"));
        setImpactOverlayShape(owner.impactOverlay, dna);
      }
    }
    else
    {
      replacePlainValues(owner, values);
    }
    return true;
  }

  /**
   * Returns a new space-object values graph with one modular hull contribution.
   * Invalid DNA returns null without changing the input graph.
   *
   * Custom: Imports the self-describing owner graph, adds the child contribution,
   * and projects new mutable values for composition before hydration. It does
   * not construct Trinity objects or freeze the result. Emitted placement children
   * and shared instanced meshes carry part tags; a zero-area nonanimated mesh
   * need not emit a mesh. Bounds are set from the part hull under the placement.
   *
   * @param {object} ownerValues Self-describing space-object values root.
   * @param {string} dnaString Modular hull DNA.
   * @param {number} partTag Value coerced and validated as a uint32 part tag.
   * @param {ArrayLike<number>} scale The part's scale; a negative axis mirrors it.
   * @param {ArrayLike<number>} rotation The part's rotation quaternion.
   * @param {ArrayLike<number>} translation The part's position.
   * @param {object} [options={}] Layout and values-projection options.
   * @returns {Promise<object|null>} New mutable values, or null for invalid DNA.
   * @throws {TypeError|RangeError} If the owner or part tag is invalid; downstream build errors also propagate.
   */
  async BuildChildValues(ownerValues, dnaString, partTag, scale, rotation, translation, options = {})
  {
    const placement = createPartPlacement(scale, rotation, translation);
    if (!await this._EnsureDnaData(dnaString, options)) return null;
    const layoutTime = options.layoutTime ?? (blue.os.GetActualTime() >>> 0);
    // A later child may need a document. Collect separately so a retry cannot spend booster draws.
    const build = () => this._BuildChildValues(ownerValues, dnaString, partTag, placement, options, layoutTime);
    return this._ResolveResources(build, () => build());
  }

  /**
   * Composes prepared modular hull values synchronously for both resolver passes: imports the owner graph,
   * builds the part into it and projects the result.
   *
   * @param {object} ownerValues Self-describing space-object values root.
   * @param {string} dnaString Modular hull DNA.
   * @param {number} partTag The part tag, validated as a uint32.
   * @param {{scale: number[], rotation: number[], translation: number[]}} placement The part's scale, rotation and
   *   translation.
   * @param {object} options Build and values-projection options.
   * @param {number} layoutTime The time a scrambled layout seed adds in this build.
   * @returns {object|null} New values, or null for invalid DNA.
   * @throws {TypeError|RangeError} A TypeError if the owner is not a space-object values root; a RangeError if the
   *   part tag is not a uint32.
   */
  _BuildChildValues(ownerValues, dnaString, partTag, placement, options, layoutTime)
  {
    this._layoutTime = layoutTime;
    if (!ownerValues || typeof ownerValues !== "object" || Array.isArray(ownerValues))
    {
      throw new TypeError("EveSOF.BuildChildValues requires a self-describing space-object values root");
    }
    const tag = normalizePartTag(partTag);
    // A copy of the owner's values, sharing by identity where its `_id`/`_ref` labels share.
    const newObj = ResolveValuesIdentity(ownerValues);
    if (!SPACE_OBJECT_ROOT_KINDS.has(newObj._type))
    {
      throw new TypeError(`EveSOF.BuildChildValues requires an EveSpaceObject2 values root, received ${newObj._type}`);
    }
    ensureSpaceObjectBuildFields(newObj);
    // The parts' armor damage effects, shared within this part's build (EveSOF.h:56).
    const built = this._BuildChild(newObj, dnaString, tag, placement.scale, placement.rotation, placement.translation,
      new Map());
    if (!built) return null;
    // The collection pass only gathers requests, and _ResolveResources discards its result.
    if (this._collectingResources) return null;
    const document = new SofValuesBuilder();
    document.AddRoot("default", document.AddNode(newObj._type, newObj));
    return document.ToValues(options);
  }

  /**
   * Canonical pure-data instantiation: the sof catalog, as resMan built it from
   * data.black (an EveSOFData), plus, optionally, a plain list of res file names.
   * Carbon's EveSOFDataMgr::LoadData takes the same object from
   * BeResMan->LoadObject (EveSOFDataMgr.cpp:592-610); SOF never decodes bytes.
   *
   * The catalog is mandatory - a factory without its data is useless.
   * resPathInsert existence asks the global BePaths, as Carbon does; a file
   * list overrides that through the temporary `resFileIndex` host adapter
   * (see Register).
   * The factory never fetches, never parses index or file formats, and never
   * touches the network.
   *
   * (`Create`, not `from`: `from` is the graph root's construction door.)
   *
   * @param {object} [source={}] The factory's inputs.
   * @param {object} source.data The EveSOFData catalog object resMan loaded from data.black, or its plain values,
   *   which are built through EveSOFData so the fields they leave out keep their class defaults.
   * @param {Array<string>|Function|Set<string>|Map<string, *>|null} [source.resFileIndex] An optional res file list,
   *   given to `Register` as `resFileIndex`.
   * @returns {Promise<EveSOF>} A new factory holding the catalog.
   * @throws {TypeError} If the catalog is missing, is bytes, or cannot be ingested.
   */
  static async Create({ data, resFileIndex } = {})
  {
    if (data === undefined || data === null)
    {
      throw new TypeError("EveSOF.Create requires the sof catalog: the EveSOFData resMan loaded from data.black");
    }
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data))
    {
      throw new TypeError("EveSOF.Create takes the catalog object, not bytes: load data.black through resMan (LoadObject)");
    }
    const sof = new EveSOF();
    if (!sof.dataMgr.SetData(isPlainObject(data) ? EveSOFData.from(data) : data))
    {
      throw new TypeError("EveSOF.Create could not ingest the sof catalog");
    }
    // Without a file list, resPathInsert existence asks the global BePaths, as
    // Carbon does. `resFileIndex` is the temporary host adapter (see Register).
    if (resFileIndex !== undefined && resFileIndex !== null)
    {
      await sof.Register({ resFileIndex });
    }
    return sof;
  }

  /**
   * Acquires data before public DNA operations. Malformed syntax retains native
   * invalid results without fetching nonsensical resource names.
   * @adapted JavaScript acquires per-file data in place of Carbon's synchronous startup catalog.
   * @param {string} dnaString The DNA string.
   * @param {object} options Catalog readiness options; `catalog` goes to the library builder.
   * @returns {Promise<boolean>} False when the library builder finds the DNA syntax malformed; otherwise true once
   *   the data is ready.
   */
  async _EnsureDnaData(dnaString, options)
  {
    if (this._dataPath) await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      try
      {
        CjsSofLibraryBuilder.ParseDnaRequirements(dnaString);
      }
      catch (error)
      {
        if (error instanceof TypeError) return false;
        throw error;
      }
      await this._sofLibraryBuilder.EnsureFromDNA(dnaString, options.catalog ?? {});
    }
    return true;
  }

  /**
   * Runs synchronous collection and assembly around awaited dependencies: the
   * documents a build inlines (children, controllers, model curves) load through
   * resMan (`_LoadDocument`), as Carbon's EveSOF loads each with
   * BeResMan->LoadObject (EveSOF.cpp:1904, 1914, 2006, 2169, 2257). A configured
   * synchronous resolver (SetChildResourceResolver, SetObjectResourceResolver)
   * answers its documents instead.
   * Custom: callbacks let ordinary and modular builds share request-local
   * resolver state; neither callback may suspend while those bindings are set.
   *
   * Ours: a document loaded once is kept (`_documentValues`). When resMan answers every document, nothing asks for
   * existence and one callback both collects and builds, the build first runs over the documents kept; the first
   * document it lacks turns that run into the collection pass, and the build runs again once the documents are loaded.
   *
   * @param {function(): *} build The synchronous build, run once the documents and existence answers it asked
   *   for are loaded.
   * @param {function(): *} [collect=build] The synchronous pass that gathers those requests; its result is unused.
   * @returns {Promise<*>} The build's result.
   */
  async _ResolveResources(build, collect = build)
  {
    const loadChildren = this._childResourceResolver === null;
    const loadObjects = this._objectResourceResolver === null;
    const exists = this._asyncExists;
    if (!loadChildren && !loadObjects && !exists) return build();

    const documentRequests = new Map();
    const existenceRequests = new Map();
    if (loadChildren && loadObjects && !exists && collect === build)
    {
      const held = (path, role, context) =>
      {
        const values = this._documentValues.get(SofRequestKey(path, "values"));
        if (values !== undefined) return values;
        if (CollectSofRequest(documentRequests, path, "values", role, context) !== null) this._collectingResources = true;
        return null;
      };
      let result;
      try
      {
        this._childResourceResolver = (path, context) => held(path, "child", context);
        this._objectResourceResolver = (path, context) => held(path, context.role || "object", context);
        result = build();
      }
      finally
      {
        this._collectingResources = false;
        this._childResourceResolver = null;
        this._objectResourceResolver = null;
      }
      if (documentRequests.size === 0) return result;
    }
    else this._CollectResources(collect, loadChildren, loadObjects, exists, documentRequests, existenceRequests);

    const existenceResults = new Map();
    await Promise.all([
      ...[ ...documentRequests.values() ].map(request => this._HoldDocument(request)),
      ...[ ...existenceRequests.values() ].map(request => ResolveSofDependency(
        () => exists(request.path, { role: request.role, output: request.output }),
        request.path,
        request.role,
        existenceResults,
        request.key
      ))
    ]);

    const projectionPrevious = {
      child: this._childResourceResolver,
      object: this._objectResourceResolver,
      exists: this._resourceExists,
      allowFileCaching: this.allowFileCaching
    };
    try
    {
      if (loadChildren)
      {
        this._childResourceResolver = path => this._documentValues.get(SofRequestKey(path, "values")) ?? null;
      }
      if (loadObjects)
      {
        this._objectResourceResolver = path => this._documentValues.get(SofRequestKey(path, "values")) ?? null;
      }
      if (exists)
      {
        this.allowFileCaching = false;
        this._resourceExists = path => existenceResults.get(SofRequestKey(path, "boolean")) === true;
      }
      return build();
    }
    finally
    {
      this._childResourceResolver = projectionPrevious.child;
      this._objectResourceResolver = projectionPrevious.object;
      this._resourceExists = projectionPrevious.exists;
      this.allowFileCaching = projectionPrevious.allowFileCaching;
    }
  }

  /**
   * The collection pass: runs `collect` with resolvers that gather the documents and existence answers it asks for
   * and answer null and false. A configured resolver is not asked in it.
   *
   * @param {function(): *} collect The synchronous pass; its result is unused.
   * @param {boolean} loadChildren Whether resMan loads the children (no child resolver is configured).
   * @param {boolean} loadObjects Whether resMan loads the other documents (no object resolver is configured).
   * @param {Function|null} exists The asynchronous existence probe, or null.
   * @param {Map<string, object>} documentRequests Takes the documents asked for, by request key.
   * @param {Map<string, object>} existenceRequests Takes the existence questions asked, by request key.
   */
  _CollectResources(collect, loadChildren, loadObjects, exists, documentRequests, existenceRequests)
  {
    const collectionPrevious = {
      child: this._childResourceResolver,
      object: this._objectResourceResolver,
      exists: this._resourceExists,
      allowFileCaching: this.allowFileCaching
    };

    try
    {
      // The collection pass only gathers requests, so a configured resolver is not asked in it.
      this._collectingResources = true;
      this._childResourceResolver = loadChildren
        ? (path, context) =>
        {
          CollectSofRequest(documentRequests, path, "values", "child", context);
          return null;
        }
        : () => null;
      this._objectResourceResolver = loadObjects
        ? (path, context) =>
        {
          CollectSofRequest(documentRequests, path, "values", context.role || "object", context);
          return null;
        }
        : () => null;
      if (exists)
      {
        this.allowFileCaching = false;
        this._resourceExists = path =>
        {
          CollectSofRequest(existenceRequests, path, "boolean", "exists");
          return false;
        };
      }
      collect();
    }
    finally
    {
      this._collectingResources = false;
      this._childResourceResolver = collectionPrevious.child;
      this._objectResourceResolver = collectionPrevious.object;
      this._resourceExists = collectionPrevious.exists;
      this.allowFileCaching = collectionPrevious.allowFileCaching;
    }
  }

  /**
   * Loads a document a build asked for and keeps its values (`_documentValues`), unless they are kept already or
   * resMan cannot load it.
   *
   * @param {{key: string, path: string}} request The document's request.
   * @returns {Promise<void>} Settles once the document is kept or found missing.
   */
  async _HoldDocument(request)
  {
    if (this._documentValues.has(request.key)) return;
    const values = await this._LoadDocument(request.path);
    if (values !== null) this._documentValues.set(request.key, values);
  }

  /**
   * One document a build inlines, as model values: the object resMan builds from the file, as Carbon's EveSOF
   * loads it with BeResMan->LoadObject (EveSOF.cpp:2006, 2169), written with `GetValues`: `_type` on every object
   * and the members that differ from their class defaults, without session guids. Null for a file resMan cannot load.
   *
   * @adapted the build assembles model values, so the object is built uninitialized and written as values; Carbon's initializes and attaches it.
   * @param {string} path The document's res path.
   * @returns {Promise<object|null>} The document's values, or null.
   */
  async _LoadDocument(path)
  {
    const object = await blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
    return object === null ? null : object.GetValues({ skipDefaults: true, skipGUIDs: true });
  }

  /**
   * Carbon's DNA build: the space object, with the layout options passed directly. `BuildValuesFromDNA` gives the
   * values.
   *
   * The object build needs the whole of Blue: every class the values name registered, and resMan, as
   * CjsLibrary composes them. A standalone SOF gives values only; an unregistered class throws here, and a
   * caller that wants values calls `BuildValuesFromDNA`.
   *
   * @adapted Carbon reads its catalog synchronously; JavaScript loads it lazily, fetches remote resources and hydrates the resulting values.
   * @param {string} dnaString The DNA.
   * @param {object} [options] Build options.
   * @returns {Promise<?object>} The space object, or null when the DNA builds nothing.
   */
  async BuildFromDNA(dnaString, options = {})
  {
    const values = await this.BuildValuesFromDNA(dnaString, options);
    return values === null ? null : this.BuildObjectFromValues(values, options);
  }

  /**
   * The one door from SOF values to an object, until the SOF builds its graph again: builds the root from the
   * values, then makes the calls Carbon's SOF makes on what it builds, with inputs from the SOF data for the values'
   * DNA: the children's part tags, the instance data's layout and rows, the shared meshes, the inherited colours, a swarm's behaviour,
   * the impact overlay's shield shape and each audio emitter's `Initialize(name, prefix, position)`.
   *
   * @adapted Carbon's SOF makes these calls as it builds (EveSOF.cpp:240, :266, :303, :370, :396, :2306-2310,
   *   :2334-2339, :2781);
   *   ours builds from values first, so they come after, and a built emitter is initialized twice.
   * @param {object} values SOF values, as `BuildValuesFromDNA` gives them.
   * @param {object} [options] Catalog readiness options.
   * @returns {Promise<?object>} The space object, or null when the values' DNA is invalid.
   */
  async BuildObjectFromValues(values, options = {})
  {
    const dna = await this.CreateDna(values.dna, options);
    if (!dna) return null;

    // Interim, until values can force a write through a setter: the children's
    // part tags and the instance data's layout and rows leave the values, which no reader takes them from, and are
    // set by Carbon's calls once the object exists.
    // Carbon's SOF merges each locator set into the object by call (MergeToLocatorSet, EveSOF.cpp:3057, :3394),
    // which invalidates the object's merged locators: the object is built without the sets the values hold and merges
    // them.
    const locatorSets = Object.hasOwn(values, "locatorSets") ? values.locatorSets : [];
    const withoutSets = locatorSets.length === 0 ? values : { ...values, locatorSets: [] };
    const { values: built, taken } = TakeInstanceData(WithoutChildPartTags(withoutSets));
    omitSofEmitterScaling(built);
    const object = blue.classes.GetClassRegistration(values._type).type.from(built);
    ApplyChildPartTags(values, object);
    ApplyInstanceData(object, taken);
    AddSharedMeshes(values, object);
    const locatorSetsType = blue.classes.GetClassRegistration("EveLocatorSets").type;
    for (let i = 0; i < locatorSets.length; i++)
    {
      const locatorSet = locatorSets[i];
      object.MergeToLocatorSet(locatorSetsType.from(locatorSet));
    }

    object.SetInheritProperties(dna.GetColorSet());
    if (BUILD_CLASS_TYPES[dna.GetBuildClass()] === "EveSwarm") object.SetBehavior(dna.GetGenericSwarmProperties());
    if (object.impactOverlay !== null)
    {
      // Carbon sets these on the overlay it creates (EveSOF.cpp:2668, :2781).
      object.impactOverlay.SetDamageLocatorCount(dna.GetLocatorCount("damage"));
      setImpactOverlayShape(object.impactOverlay, dna);
    }
    initializeSofEmitters(object, values);
    this.KeepLayoutTime(values, object);
    return object;
  }

  /**
   * Ours: the time a scrambled layout added when this root was built (SetupLayout), for a rebuild to repeat.
   * @param {object} root Root values, as `BuildValuesFromDNA` gives them, or the object built or updated from them.
   * @returns {?number} The time, or null when the root's build drew no scrambled layout.
   */
  GetLayoutTime(root)
  {
    const time = this._layoutTimes.get(root);
    return time === undefined ? null : time;
  }

  /**
   * Ours: hands the time a build of these values kept to the object built or updated from them, or forgets the
   * object's time when that build drew no scrambled layout.
   * @param {object} values Root values, as `BuildValuesFromDNA` gives them.
   * @param {object} object The object built or updated from them.
   */
  KeepLayoutTime(values, object)
  {
    const time = this._layoutTimes.get(values);
    if (time === undefined) this._layoutTimes.delete(object);
    else this._layoutTimes.set(object, time);
  }

  /**
   * Executes prepared native assembly without suspension. Adapted: assembles
   * model values instead of constructing Trinity objects.
   *
   * @adapted Ours: builds the model values SOF's values output carries, where Carbon constructs the Trinity objects.
   *   Takes an options argument for the values projection, and clears the build diagnostics.
   *   SetupConsts's and SetupMesh's setters and the swarm behaviour are written as root fields; SetInheritProperties,
   *   SetBehavior and Initialize are not called.
   * @param {string} dnaString The DNA string.
   * @param {object} options Values-projection options.
   * @param {number} layoutTime The time a scrambled layout seed adds in this build.
   * @returns {object|null} The model-values root, or null when the DNA is invalid, its build class maps to no
   *   space-object type, or the extension build fails.
   * @carbon
   */
  _BuildFromDNA(dnaString, options, layoutTime)
  {
    this._buildDiagnostics = [];
    this._layoutTime = layoutTime;
    this._layoutTimeUsed = false;
    const dna = this._CreateDna(dnaString);
    if (!dna) return null;

    const buildClass = dna.GetBuildClass();
    const typeName = BUILD_CLASS_TYPES[buildClass];
    if (!typeName) return null;
    const document = new SofValuesBuilder();
    const isExtension = buildClass === EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION;
    const hasShipInterface = typeName === "EveShip2" || typeName === "EveSwarm";
    const swarmBehavior = typeName === "EveSwarm"
      ? createSwarmBehaviorFields(dna.GetGenericSwarmProperties())
      : null;
    // The space object's fields, which SetupConsts, SetupMesh and the other steps write; an extension keeps these
    // values but its bounding sphere and mesh.
    const rootFields = {
      dna: "",
      boundingSphereCenter: [0, 0, 0],
      boundingSphereRadius: -1,
      shapeEllipsoidCenter: [0, 0, 0],
      shapeEllipsoidRadius: [-1, -1, -1],
      dynamicBoundingSphereEnabled: false,
      castShadow: false,
      isAnimated: false,
      reflectionMode: 3,
      mesh: null,
      effectChildren: [],
      children: [],
      curveSets: [],
      modelRotationCurve: null,
      modelTranslationCurve: null,
      attachments: [],
      decals: [],
      impactOverlay: null,
      customMasks: [],
      lights: [],
      externalParameters: [],
      controllers: [],
      observers: [],
      locators: [],
      locatorSets: []
    };
    if (hasShipInterface) rootFields.boosters = null;
    if (swarmBehavior) Object.assign(rootFields, swarmBehavior);
    // we start at 1 because NO_PART_TAG is 0 (EveSOF.cpp:201)
    const partTag = { value: 1 };
    // The build's armor damage effects, one per race and animation (EveSOF.cpp:202).
    const armorDamageEffectCache = new Map();

    // set all easy consts
    this.SetupConsts(rootFields, dna);
    if (isExtension)
    {
      // for extension we do things differently, since it is an EveChildMesh (EveSOF.cpp:204-237)
      const sphere = dna.GetHullBoundingSphere();
      rootFields.boundingSphereCenter = sphere.slice(0, 3);
      rootFields.boundingSphereRadius = sphere[3];
      const center = { boneIndex: -1, position: [ 0, 0, 0 ], rotation: [ 0, 0, 0, 1 ], scaling: [ 1, 1, 1 ] };
      // Create a fake placement (EveSOF.cpp:213-220): CreatePlacement reads only these of a placement that is not
      // instanced, and the empty locator set name a default ExtensionPlacementData holds.
      const fakePlacement = {
        isInstanced: false,
        name: "Solo Placement",
        offset: [ 0, 0, 0 ],
        hasDistribution: false,
        extendsBoundingSphere: false,
        extendsShieldEllipsoid: false,
        locatorSetName: ""
      };
      const extensionContainer = {
        _type: "EveChildContainer",
        ...createLayoutContainerFields("Extension Container"),
        alwaysOn: true,
        origin: 1,
        isPlacementRoot: true
      };
      this.CreatePlacement(rootFields, { value: null }, armorDamageEffectCache, dna, dna, fakePlacement, [ center ],
        [ identityMatrix() ], [ identityMatrix() ], extensionContainer, partTag, true);
      rootFields.effectChildren.push(extensionContainer);
      // create an empty mesh...
      rootFields.mesh = { _type: "Tr2Mesh" };
      const root = document.AddNode(typeName, rootFields);
      document.AddRoot("default", root);
      // The collection pass only gathers requests, and _ResolveResources discards its result.
      if (this._collectingResources) return null;
      const values = document.ToValues(options);
      // The SOF keeps the time the scrambled layouts added, for an update to repeat them (SetupLayout).
      if (this._layoutTimeUsed) this._layoutTimes.set(values, layoutTime);
      return values;
    }

    // get us the base geometry
    this.SetupMesh(rootFields, dna);
    this.SetupCustomMask(rootFields, dna);

    // decals
    this.SetupDecalSets(rootFields, dna);
    this.SetupLocators(rootFields, dna);
    this.SetupLocatorSets(rootFields, dna, [identityMatrix()]);
    this.SetupAttachments(rootFields, dna, [identityMatrix()], EveSOFDataHull.BuildFilter.STANDALONE);
    this.SetupImpactEffects(rootFields, dna, armorDamageEffectCache);
    this.SetupEffects(rootFields, rootFields, dna, [identityMatrix()], [identityMatrix()], EveSOFDataHull.BuildFilter.STANDALONE);
    this.SetupAudio(rootFields, dna, identityMatrix());
    this.SetupControllers(rootFields, dna, EveSOFDataHull.BuildFilter.STANDALONE);
    this.SetupModelCurves(rootFields, dna);
    this.SetupInstancedMeshes(rootFields, dna, [identityMatrix()]);
    // layout
    const sharedMeshes = { value: null };
    const layoutContainer = {
      _type: "EveChildContainer",
      ...createLayoutContainerFields("layouts"),
      alwaysOn: true,
      origin: 1,
      isPlacementRoot: true
    };
    this.SetupLayout(rootFields, layoutContainer, sharedMeshes, armorDamageEffectCache, dna, [ identityMatrix() ],
      [ identityMatrix() ], partTag, true);
    if (layoutContainer.objects.length !== 0) rootFields.effectChildren.push(layoutContainer);
    if (hasShipInterface) this.SetupBoosters(rootFields, dna);
    const root = document.AddNode(typeName, rootFields);
    document.AddRoot("default", root);
    // The collection pass only gathers requests, and _ResolveResources discards its result.
    if (this._collectingResources) return null;
    const values = document.ToValues(options);
    // The SOF keeps the time the scrambled layouts added, for an update to repeat them (SetupLayout).
    if (this._layoutTimeUsed) this._layoutTimes.set(values, layoutTime);
    return values;
  }

  /**
   * Carbon: EveSOF::BuildChild (EveSOF.cpp:312-523)
   *
   * Builds one modular part into a space object: a placement container when the part needs one, the part's mesh
   * (an animated child mesh, or a mesh in the object's shared instanced meshes), the object's bounds from the part,
   * controllers, audio, boosters, effect children, impact effects and the part's layouts.
   *
   * @adapted Writes the part into the space object's plain values, where Carbon builds into the live object; the
   *   async BuildChild door applies them. Values have no child registration, so `stampChildPartTag` writes the part
   *   tag the container's RegisterChild gives each child that joins it (EveSpaceObjectChild.cpp:182-192).
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} newObj The space object's values.
   * @param {string} dnaString The part's DNA.
   * @param {number} partTag The part tag, already validated as a uint32.
   * @param {number[]} scale The part's scale.
   * @param {number[]} rotation The part's rotation quaternion.
   * @param {number[]} translation The part's position.
   * @param {Map<string, object>} armorDamageEffectCache The build's armor damage effects (EveSOF.h:45).
   * @returns {boolean} False when the DNA is invalid.
   */
  _BuildChild(newObj, dnaString, partTag, scale, rotation, translation, armorDamageEffectCache)
  {
    const dna = this._CreateDna(dnaString);
    if (dna === null)
    {
      return false;
    }
    dna.SetParentBoundingSphere(null);
    dna.SetParentShapeEllipsoidInfo(null);

    const sharedMeshes = { value: null };
    for (let i = 0; i < newObj.effectChildren.length; i++)
    {
      const child = newObj.effectChildren[i];
      if (child._type === "EveChildInstancedMeshes")
      {
        sharedMeshes.value = child;
        break;
      }
    }

    const hasChildEffects = (dna.GetHullChildSets().length !== 0 && dna.UsingSof6()) ||
      (dna.GetHullChildren().length !== 0 && !dna.UsingSof6());
    const hasControllers = dna.GetHullControllers().length !== 0;
    const hasAnimation = dna.IsHullAnimated();
    const hasEmitters = dna.GetHullSoundEmitters().length !== 0;
    const hasLayouts = dna.GetLayoutCount() > 0;
    const hasBoosters = dna.GetHullBoosterCount() > 0;
    let hasAttachments = false;
    for (let hullIdx = 0; hullIdx < dna.GetMultiHullCount(); ++hullIdx)
    {
      if (dna.GetHullSpriteSets(hullIdx).length !== 0 ||
        dna.GetHullSpotlightSets(hullIdx).length !== 0 ||
        dna.GetHullPlaneSets(hullIdx).length !== 0 ||
        dna.GetHullSpriteLineSets(hullIdx).length !== 0 ||
        dna.GetHullHazeSets(hullIdx).length !== 0 ||
        dna.GetHullBanners(hullIdx).length !== 0 ||
        dna.GetHullBannerSets(hullIdx).length !== 0 ||
        dna.GetHullLightSets(hullIdx).length !== 0)
      {
        hasAttachments = true;
        break;
      }
    }

    // Carbon (row-vector): TransformationMatrix( scale, rotation, translation ).
    const transform = Array.from(mat4.fromRotationTranslationScale(scratch.mat4_0, rotation, translation, scale));
    const placementOffsets = [ transform ];

    const needsPlacementContainer = hasControllers || hasAnimation || hasEmitters || hasChildEffects || hasLayouts ||
      hasAttachments || hasBoosters;
    const buildFlags = !hasAnimation
      ? EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT
      : EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT;

    let placementContainer = null;
    if (needsPlacementContainer)
    {
      placementContainer = {
        _type: "EveChildContainer",
        ...createLayoutContainerFields(dna.GetHullNames()[0]),
        partTag,
        // SetupWithStaticTransform( &scale, &rotation, &translation, TR2_LOD_LOW ) (EveChildTransform.cpp:27-57).
        staticTransform: true,
        scaling: Array.from(scale),
        rotation: Array.from(rotation),
        translation: Array.from(translation),
        localTransform: transform.slice()
      };
      newObj.effectChildren.push(placementContainer);
    }

    if (hasAnimation)
    {
      // create the child normally
      // create the non instanced extension mesh
      const child = {
        _type: "EveChildMesh",
        mesh: this.CreateMesh(dna),
        reflectionMode: dna.GetReflectionMode(),
        castShadow: dna.CastShadow(),
        minScreenSize: MIN_MESH_SCREEN_SIZE,
        name: dna.GetHullNames()[0],
        lowestLodVisible: 0,
        decals: [],
        attachments: [],
        lights: [],
        animationUpdater: null
      };
      if (placementContainer === null)
      {
        child.staticTransform = true;
        child.scaling = Array.from(scale);
        child.rotation = Array.from(rotation);
        child.translation = Array.from(translation);
      }
      child.ownedLocatorSets = this.BuildHullLocalLocatorSets(dna);
      child.armorDamageShader = dna.GetLocatorCount("damage") > 0
        ? this.GetOrCreateArmorDamageEffect(armorDamageEffectCache, dna)
        : null;
      child.partTag = partTag;

      if (this.editorMode)
      {
        child[GRAPH_METADATA_KEY] = { SofDna: dna.GetDnaString() };
      }
      child.animationUpdater = { _type: "Tr2GrannyAnimation" };
      // This will set the child as the animation owner of the parent, don't think this will be a problem...
      placementContainer.animationOwner = child;

      this.SetupDecalSets(child, dna);
      this.SetupAttachments(child, dna, [ identityMatrix() ], buildFlags);
      placementContainer.objects.push(child);
    }
    else
    {
      if (sharedMeshes.value === null)
      {
        sharedMeshes.value = { _type: "EveChildInstancedMeshes", name: "SharedInstancedMeshes", meshes: [] };
        newObj.effectChildren.push(sharedMeshes.value);
      }

      const types = [
        TriBatchType.TRIBATCHTYPE_OPAQUE, TriBatchType.TRIBATCHTYPE_DECAL, TriBatchType.TRIBATCHTYPE_TRANSPARENT,
        TriBatchType.TRIBATCHTYPE_ADDITIVE, TriBatchType.TRIBATCHTYPE_DISTORTION
      ];
      const areas = [];
      for (let t = 0; t < types.length; t++)
      {
        const type = types[t];
        const meshAreas = [];
        // We are purposely ignoring multi-hull logic assuming shared instanced meshes are single hull only
        this.FillMeshAreaVector(meshAreas, type, dna, 0, 0);
        for (let i = 0; i < meshAreas.length; i++)
        {
          const area = meshAreas[i];
          setEffectOption(area.effect, "SPACE_OBJECT_INSTANCED_ATTACHMENT", "SOIA_SHARED");
          areas.push({
            _type: "EveChildInstancedMeshes::MeshArea",
            effect: area.effect,
            batchType: type === TriBatchType.TRIBATCHTYPE_DECAL ? TriBatchType.TRIBATCHTYPE_OPAQUE : type,
            areaIndex: area.index,
            areaCount: area.count,
            alphaCutout: area.alphaCutout,
            reversed: area.reversed
          });
        }
      }

      const partLocatorSets = this.BuildHullLocalLocatorSets(dna);
      let partArmorDamageShader = null;
      if (dna.GetLocatorCount("damage") > 0)
      {
        partArmorDamageShader = this.GetOrCreateArmorDamageEffect(armorDamageEffectCache, dna);
      }

      // Carbon AddMesh (EveChildInstancedMeshes.cpp:510-565), which adds nothing for a mesh without areas: one
      // instance for the part's transform.
      if (areas.length !== 0)
      {
        sharedMeshes.value.meshes.push({
          _type: "EveChildInstancedMeshes::Mesh",
          geometryPath: dna.GetHullGeometryResPath(),
          castsShadow: dna.CastShadow(),
          reflectionMode: dna.GetReflectionMode(),
          meshIndex: 0,
          areas,
          instances: [ {
            _type: "EveInstancedMeshManager::StaticPerInstanceData",
            transform: placementOffsets[0],
            sphereIndex: 0,
            mirrored: mat4.determinant(placementOffsets[0]) < 0,
            pickingMeshIndex: sharedMeshes.value.meshes.length,
            pickingInstanceIndex: 0
          } ],
          partTags: [ partTag ],
          sofHullName: this.editorMode ? dna.GetHullNames()[0] : "",
          sofLocatorSetName: "",
          ownedLocatorSets: partLocatorSets,
          armorDamageShader: partArmorDamageShader,
          display: true
        });
      }

      this.SetupAttachments(placementContainer, dna, [ identityMatrix() ], buildFlags);
    }

    // Bug (EveSOF.cpp:471-490; Carbon known defect CE-369): the owner's sphere and ellipsoid become the part's, so
    // each part replaces the bounds the earlier parts gave instead of widening them.
    const instanceSphere = transformLayoutSphere(dna.GetHullBoundingSphere(), transform);
    if (instanceSphere)
    {
      // update the bounding sphere of the parent
      newObj.boundingSphereCenter = instanceSphere.slice(0, 3);
      newObj.boundingSphereRadius = instanceSphere[3];
    }
    // update the shield ellipsoid of the parent
    const instanceBox = transformLayoutEllipsoid(dna.GetHullShapeEllipsoid(), instanceSphere, transform);
    if (instanceBox)
    {
      // Bug (AxisAlignedEllipsoid_inline.h:12-15,77-93; Carbon known defect CE-517):
      // The fresh ellipsoid in EveSOF.cpp:487-490 includes the local origin as a point,
      // so an offset instance grows the shield towards the origin.
      const updatedEllipsoid = { center: [ 0, 0, 0 ], radius: [ 0, 0, 0 ] };
      includeBoxInEllipsoid(updatedEllipsoid, instanceBox);
      newObj.shapeEllipsoidCenter = updatedEllipsoid.center;
      newObj.shapeEllipsoidRadius = updatedEllipsoid.radius;
      dna.SetParentShapeEllipsoidInfo(updatedEllipsoid);
    }

    if (hasControllers)
    {
      // Controllers!
      this.SetupControllers(placementContainer, dna, buildFlags);
    }

    // And last but not least! AUDIO!
    this.SetupAudio(placementContainer, dna, identityMatrix());

    if (hasBoosters && !this._collectingResources)
    {
      this.SetupChildBoosters(placementContainer, dna);
    }

    // Old style instanced meshes are not supported here
    if (hasChildEffects)
    {
      // The container's effect children list is its `objects`.
      this.SetupEffects(newObj, { effectChildren: placementContainer.objects }, dna, placementOffsets,
        [ identityMatrix() ], buildFlags);
    }

    if (!newObj.impactOverlay)
    {
      this.SetupImpactEffects(newObj, dna, armorDamageEffectCache);
    }

    // setup nested layout
    const layoutPartTag = { value: partTag };
    this.SetupLayout(newObj, placementContainer, sharedMeshes, armorDamageEffectCache, dna, placementOffsets,
      [ identityMatrix() ], layoutPartTag, false);
    if (placementContainer !== null)
    {
      stampChildPartTag(placementContainer, partTag);
    }
    return true;
  }

  /**
   * Carbon: EveSOF::SetupConsts (EveSOF.cpp:686-692). The space object's DNA string.
   *
   * @adapted Writes the space object's plain values, where Carbon calls its setter.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  SetupConsts(obj, dna)
  {
    // dna dirt
    obj.dna = dna.GetDnaString();
  }

  /**
   * Carbon: EveSOF::SetupMesh (EveSOF.cpp:698-715). The space object's bounding sphere and shape ellipsoid from the
   * hull, its dynamic bounding sphere, shadow and animation flags, its mesh (CreateMesh) and its reflection mode.
   *
   * @adapted Writes the space object's plain values, where Carbon calls its setters.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  SetupMesh(obj, dna)
  {
    // bounding sphere comes from data, is faster
    const sphere = dna.GetHullBoundingSphere();
    obj.boundingSphereCenter = sphere.slice(0, 3);
    obj.boundingSphereRadius = sphere[3];
    const ellipsoid = dna.GetHullShapeEllipsoid();
    obj.shapeEllipsoidCenter = Array.from(ellipsoid.center);
    obj.shapeEllipsoidRadius = Array.from(ellipsoid.radius);
    obj.dynamicBoundingSphereEnabled = dna.DynamicBoundingSphereEnabled();

    obj.castShadow = dna.CastShadow();
    obj.isAnimated = dna.IsHullAnimated();

    // assign mesh to ship
    obj.mesh = this.CreateMesh(dna);

    // Set the reflectionMode based on the category
    obj.reflectionMode = dna.GetReflectionMode();
  }

  /**
   * Carbon: EveSOF::CreateMesh (EveSOF.cpp:722-738). The hull's mesh: its geometry, the shaders of every hull area
   * (SetupShaders), then the depth areas its transparent areas ask for (GenerateDepthFromAreaVector).
   *
   * @adapted Makes the mesh as plain values, where Carbon creates a Tr2Mesh.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @returns {object} The Tr2Mesh values.
   * @carbon
   */
  CreateMesh(dna)
  {
    // need a mesh
    const mesh = {
      _type: "Tr2Mesh",
      geometryResPath: dna.GetHullGeometryResPath(),
      opaqueAreas: [],
      transparentAreas: [],
      additiveAreas: [],
      distortionAreas: [],
      depthAreas: []
    };
    this.SetupShaders(dna, mesh);

    // some areas need an accompanying depth area
    this.GenerateDepthFromAreaVector(mesh, mesh.transparentAreas, dna);
    return mesh;
  }

  /**
   * Carbon: EveSOF::SetupShaders (EveSOF.cpp:2364-2389). Fills the mesh's areas from each hull of the DNA in turn:
   * opaque, decal (into the opaque list), transparent, additive and distortion, each hull's mesh indices offset by the
   * areas of the hulls before it; distortion areas draw from the high LOD only.
   *
   * @adapted Fills the mesh's plain values, where Carbon fills a Tr2MeshBase.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {?object} mesh The Tr2Mesh values; null does nothing.
   * @carbon
   */
  SetupShaders(dna, mesh)
  {
    if (mesh === null) return;
    // multi-hull! so mesh index must be tracked
    let meshIndexOffset = 0;
    // cycle over all hulls in the multi-hull list
    for (let hullIdx = 0; hullIdx < dna.GetMultiHullCount(); hullIdx++)
    {
      let cntr = 0;
      cntr += this.FillMeshAreaVector(mesh.opaqueAreas, TriBatchType.TRIBATCHTYPE_OPAQUE, dna, hullIdx, meshIndexOffset);
      cntr += this.FillMeshAreaVector(mesh.opaqueAreas, TriBatchType.TRIBATCHTYPE_DECAL, dna, hullIdx, meshIndexOffset);
      cntr += this.FillMeshAreaVector(mesh.transparentAreas, TriBatchType.TRIBATCHTYPE_TRANSPARENT, dna, hullIdx, meshIndexOffset);
      cntr += this.FillMeshAreaVector(mesh.additiveAreas, TriBatchType.TRIBATCHTYPE_ADDITIVE, dna, hullIdx, meshIndexOffset);
      cntr += this.FillMeshAreaVector(mesh.distortionAreas, TriBatchType.TRIBATCHTYPE_DISTORTION, dna, hullIdx, meshIndexOffset);

      for (let i = 0; i < mesh.distortionAreas.length; i++)
      {
        const area = mesh.distortionAreas[i];
        area.minLod = TR2_LOD_HIGH;
      }
      meshIndexOffset += cntr;
    }
  }

  /**
   * Carbon: EveSOF::FillMeshAreaVector (EveSOF.cpp:778-901). One Tr2MeshArea per hull area of the batch, each with
   * its own effect, appended to the area list as it is made.
   *
   * @adapted Makes the areas as plain values, where Carbon creates the objects; a shader with no generic data also
   *   records a build diagnostic, and the collection pass does not log.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {Array<object>} meshAreaVector The area list that takes the areas.
   * @param {number} areaType The `TriBatchType` of the hull areas.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {number} hullIdx The hull within a multi-hull DNA.
   * @param {number} meshIndexOffset Added to each area's index: the area count of the earlier hulls.
   * @returns {number} The hull's area count for the batch, or 0 when a shader has no generic data; the areas made
   *   before it stay.
   * @carbon
   */
  FillMeshAreaVector(meshAreaVector, areaType, dna, hullIdx, meshIndexOffset)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::FillMeshAreaVector");
    try
    {
      const hullAreas = dna.GetHullMeshAreas(areaType, hullIdx);
      for (let i = 0; i < hullAreas.length; i++)
      {
        const area = hullAreas[i];
        // find data on this shader from generics, we need it!
        const shaderData = dna.GetGenericAreaShaderData(area.shader);
        if (shaderData === null)
        {
          if (!this._collectingResources)
          {
            CcpLog.CCP_LOGERR("EveSOF::FillMeshAreaVector: couldn't find generic info for shader %s", area.shader);
          }
          this._buildDiagnostics.push({
            code: "missing-generic-shader",
            batchType: areaType,
            hullIndex: hullIdx,
            shader: area.shader,
            area: area.name
          });
          return 0;
        }
        meshAreaVector.push(buildMeshArea(
          dna,
          area,
          shaderData,
          areaType,
          meshIndexOffset,
          path => dna.ModifyTextureResPath(
            path,
            this._GetResourceExists(),
            this.allowFileCaching ? this._existingFilesCache : null,
          ),
          this.alphaCutoutShadowsEnabled,
        ));
      }
      return hullAreas.length;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon: EveSOF::GenerateDepthFromAreaVector (EveSOF.cpp:741-772). A depth area for each area that asks for one:
   * a copy of the area whose effect, when the generic data has the depth-only shader, is that shader with no
   * parameters and the one resource it reads, the source effect's own transparency texture parameter.
   *
   * @adapted Copies the plain values (structuredClone) where Carbon copies the objects through its class system
   *   (BeClasses->CopyTo); the transparency parameter is the source's own object, so the two effects share it.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} mesh The Tr2Mesh values, whose depth area list takes the copies.
   * @param {Array<object>} meshAreaVector The areas to copy from.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  GenerateDepthFromAreaVector(mesh, meshAreaVector, dna)
  {
    const depthAreas = mesh.depthAreas;
    for (let i = 0; i < meshAreaVector.length; i++)
    {
      const srcMeshArea = meshAreaVector[i];
      if (!srcMeshArea.generateDepthArea) continue;
      const destMeshArea = structuredClone(srcMeshArea);
      const destShader = destMeshArea.effect;
      const srcShader = srcMeshArea.effect;
      const depthOnlyShaderData = dna.GetGenericAreaShaderData("depthonlyv5.fx");
      if (depthOnlyShaderData !== null)
      {
        destShader.effectFilePath = dna.GetCompleteShaderPath("depthonlyv5.fx");
        // ClearAllParameters (Tr2Effect.cpp:532-539) and ClearAllResources (:542-545)
        destShader.constParameters = [];
        destShader.parameters = [];
        destShader.resources = [];

        const p = getEffectResourceByName(srcShader, depthOnlyShaderData.transparencyTextureName);
        destShader.resources.push(p);
      }
      depthAreas.push(destMeshArea);
    }
  }

  /**
   * Carbon: EveSOF::SetupCustomMask (EveSOF.cpp:2555-2595). An EveCustomMask for each enabled pattern projection that
   * has a layer: the projection's transform and mirroring, the layer's clamping, material source and target materials.
   *
   * @adapted Pushes each mask as plain values, the members EveCustomMask::Setup assigns, where Carbon creates the mask
   *   and calls Setup.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values, whose `customMasks` take the masks.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  SetupCustomMask(obj, dna)
  {
    const data = dna.GetPatternApplicationData();
    if (data)
    {
      const layerCount = dna.GetPatternLayerCount();
      for (let i = 0; i < layerCount; i++)
      {
        const patternProjectionData = dna.GetPatternProjectionData(data, i);
        if (patternProjectionData && patternProjectionData.enabled)
        {
          const patternLayerData = dna.GetPatternLayerData(data, i);
          if (patternLayerData)
          {
            const materialTargets = dna.GetMaterialTargets(patternLayerData);
            obj.customMasks.push({
              _type: "EveCustomMask",
              position: vec3Values(patternProjectionData.position),
              scaling: vec3Values(patternProjectionData.scaling),
              rotation: vec4Values(patternProjectionData.rotation),
              isMirrored: patternProjectionData.isMirrored,
              clampU: patternLayerData.projectionAddressModeU === TA_CLAMP,
              clampV: patternLayerData.projectionAddressModeV === TA_CLAMP,
              materialIndex: patternLayerData.materialSourceID,
              targetMaterials: vec4Values(materialTargets)
            });
          }
        }
      }
    }
  }

  /**
   * Carbon: EveSOF::SetupDecalSets (EveSOF.cpp:3160-3297). An EveSpaceObjectDecal for each item of each decal set the
   * faction shows, on every hull in turn: its transform offset by the hulls before it, the minimum screen size, the
   * index buffer for the DNA's hulls, and its own effect with the glow colour, the item's parameters and textures, the
   * generic shader's default and parent hull textures and, for a logo, the faction's logo textures. A logo decal whose
   * logo the faction lacks is skipped.
   *
   * @adapted Pushes each decal as plain values, where Carbon creates the decal and calls Initialize, which hydration
   *   does.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The decal owner's values, whose `decals` take the decals.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  SetupDecalSets(obj, dna)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupDecalSets");
    // cycle over all hulls in the multi-hull list
    const hullOffset = [0, 0, 0];
    for (let hullIdx = 0; hullIdx < dna.GetMultiHullCount(); hullIdx++)
    {
      const decalSets = dna.GetHullDecalSets(hullIdx);
      for (let i = 0; i < decalSets.length; i++)
      {
        const hullDecalSet = decalSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(hullDecalSet.visibilityGroup))) continue;
        for (let j = 0; j < hullDecalSet.items.length; j++)
        {
          const itemData = hullDecalSet.items[j];
          // a logo decal whose logo the faction's logo set lacks is skipped
          if (itemData.usage === EveSOFDataHullDecalSetItem.Usage.USAGE_LOGO && !dna.HasLogoSet(itemData.logoType)) continue;

          const position = vec3Values(itemData.position);
          addOffset(position, hullOffset);

          // pre-calculated index buffer is only valid for first multi-hull
          const staticIndexBuffers = dna.GetMultiHullCount() > 1
            ? findMultiHullDecalIndices(itemData, dna.GetHullGeometryResPath().toLowerCase())
            : decalIndices(itemData.indexBuffers);

          // the decal effect
          const effectName = DECAL_EFFECT_NAMES[itemData.usage];
          const constParameters = [];
          const parameterNames = new Set();
          // Set the glow color based on the colors in the colorset
          if (itemData.usage !== EveSOFDataHullDecalSetItem.Usage.USAGE_LOGO
            && itemData.usage !== EveSOFDataHullDecalSetItem.Usage.USAGE_STANDARD)
          {
            constParameters.push({
              _type: "Tr2ConstantEffectParameter",
              name: "DecalGlowColor",
              value: Array.from(dna.GetColorSet()[itemData.glowColorType])
            });
            parameterNames.add("DecalGlowColor");
          }

          // always set hull parameters & textures for this decal; a name already added stays
          const itemParameters = EveSOFDataParameter.getMapByName(itemData.parameters);
          const itemParameterNames = sortedKeys(itemParameters);
          for (let k = 0; k < itemParameterNames.length; k++)
          {
            const name = itemParameterNames[k];
            if (parameterNames.has(name)) continue;
            parameterNames.add(name);
            constParameters.push({ _type: "Tr2ConstantEffectParameter", name, value: Array.from(itemParameters.get(name)) });
          }
          const resources = [];
          const resourceNames = new Set();
          const addResource = (name, resourcePath) =>
          {
            if (resourceNames.has(name)) return;
            resourceNames.add(name);
            resources.push({ _type: "TriTextureParameter", name, resourcePath });
          };
          const itemTextures = EveSOFDataTexture.getMapByName(itemData.textures);
          const textureNames = sortedKeys(itemTextures);
          for (let k = 0; k < textureNames.length; k++)
          {
            const name = textureNames[k];
            addResource(name, itemTextures.get(name).resFilePath);
          }

          // find data on this shader from generics, we need it!
          const shaderData = dna.GetGenericDecalShaderData(effectName);
          if (shaderData)
          {
            // default shader textures from the generic data
            const defaultTextureNames = sortedKeys(shaderData.defaultTextures);
            for (let k = 0; k < defaultTextureNames.length; k++)
            {
              const name = defaultTextureNames[k];
              addResource(name, shaderData.defaultTextures.get(name).resFilePath);
            }

            // parent hull textures
            for (let k = 0; k < shaderData.parentTextures.length; k++)
            {
              const name = shaderData.parentTextures[k];
              if (itemData.meshIndex !== -1)
              {
                const resourcePath = dna.GetHullTextureWithMeshIndex(
                  name,
                  itemData.meshIndex,
                  hullIdx,
                  this._GetResourceExists(),
                  this.allowFileCaching ? this._existingFilesCache : null
                );
                if (resourcePath !== null) addResource(name, resourcePath);
              }
            }
          }

          // Set the logo from the logoset
          if (itemData.usage === EveSOFDataHullDecalSetItem.Usage.USAGE_LOGO)
          {
            const logo = dna.GetLogo(itemData.logoType);
            if (logo)
            {
              const logoTextureNames = sortedKeys(logo.textures);
              for (let k = 0; k < logoTextureNames.length; k++)
              {
                const name = logoTextureNames[k];
                addResource(name, logo.textures.get(name).resFilePath);
              }
            }
          }

          obj.decals.push({
            _type: "EveSpaceObjectDecal",
            position,
            rotation: vec4Values(itemData.rotation),
            scaling: vec3Values(itemData.scaling),
            parentBoneIndex: itemData.boneIndex,
            // Quirk (EveSOF.cpp:71, :3195, EveSOFDNA.cpp:568-570; Carbon known defect CE-07): every decal takes
            // MIN_DECAL_SCREEN_SIZE; the generic data's per-usage sizes (GetDecalMinScreenSize) are read nowhere.
            minScreenSize: MIN_DECAL_SCREEN_SIZE,
            decalEffect: {
              _type: "Tr2Effect",
              effectFilePath: `${dna.GetDecalShaderLocationResPath()}/${dna.GetShaderPrefix(false)}${effectName}`,
              constParameters,
              parameters: [],
              resources
            },
            staticIndexBuffers
          });
        }
      }

      // next hull needs offset update from hull's locator
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIdx));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon's CPU-side armor, hull, flicker, and shield impact graph.
   *
   * @adapted Pushes plain effect, emitter and overlay values instead of creating Trinity objects or preparing GPU
   *   resources. The overlay's damage locator count and shield shape are set after the object build
   *   (BuildObjectFromValues), where Carbon sets them on the overlay it creates (EveSOF.cpp:2668, :2781).
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values, whose `impactOverlay` takes the overlay.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Map<string, object>} armorDamageEffectCache The build's armor damage effects (EveSOF.h:45).
   * @carbon
   */
  SetupImpactEffects(obj, dna, armorDamageEffectCache)
  {
    const impactType = dna.GetImpactEffectType();
    if (impactType === EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_NONE) return;
    const damage = dna.GetGenericDamageData();
    const hullDamage = dna.GetGenericHullDamageData();
    const raceDamage = dna.GetRaceDamageData();
    if (!damage || !raceDamage) return;

    // Quirk (EveSOF.cpp:2673-2712; Carbon known defect CE-351): Carbon tests IMPACTEFFECT_HULL inside the ELLIPSOID
    // branch, so it cannot be reached and a HULL-type hull gets no shield mesh.
    let shieldMesh = null;
    if (impactType === EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_ELLIPSOID)
    {
      const shieldEffect = {
        _type: "Tr2Effect",
        effectFilePath: `${dna.GetAreaShaderLocationResPath()}/${dna.GetImpactShieldShader()}`,
        constParameters: effectParameters(raceDamage.shieldDamageParameters),
        parameters: [],
        resources: effectResources(raceDamage.shieldDamageTextures)
      };
      const shieldArea = { _type: "Tr2MeshArea", effect: shieldEffect };
      shieldMesh = {
        _type: "Tr2Mesh",
        geometryResPath: damage.shieldGeometryResFilePath,
        additiveAreas: [shieldArea]
      };
    }

    const armorDamageShader = this.GetOrCreateArmorDamageEffect(armorDamageEffectCache, dna);
    const armorImpactEmitter = createImpactEmitter({
      rate: damage.armorParticleRate,
      angle: damage.armorParticleAngle,
      innerAngle: 0,
      minMaxSpeed: damage.armorParticleMinMaxSpeed,
      minMaxLifeTime: damage.armorParticleMinMaxLifeTime,
      sizes: damage.armorParticleSizes,
      colors: damage.armorParticleColors,
      textureIndex: damage.armorParticleTextureIndex,
      velocityStretchRotation: damage.armorParticleVelocityStretchRotation,
      drag: damage.armorParticleDrag,
      turbulenceAmplitude: damage.armorParticleTurbulenceAmplitude,
      turbulenceFrequency: damage.armorParticleTurbulenceFrequency,
      colorMidpoint: damage.armorParticleColorMidPoint
    });
    const hullImpactEmitter = hullDamage ? createImpactEmitter({
      rate: hullDamage.hullParticleRate,
      angle: hullDamage.hullParticleAngle,
      innerAngle: hullDamage.hullParticleInnerAngle,
      minMaxSpeed: hullDamage.hullParticleMinMaxSpeed,
      minMaxLifeTime: hullDamage.hullParticleMinMaxLifeTime,
      sizes: hullDamage.hullParticleSizes,
      colors: hullDamage.hullParticleColors,
      textureIndex: hullDamage.hullParticleTextureIndex,
      velocityStretchRotation: hullDamage.hullParticleVelocityStretchRotation,
      drag: hullDamage.hullParticleDrag,
      turbulenceAmplitude: hullDamage.hullParticleTurbulenceAmplitude,
      turbulenceFrequency: hullDamage.hullParticleTurbulenceFrequency,
      colorMidpoint: hullDamage.hullParticleColorMidpoint
    }) : null;
    const flickerCurve = {
      _type: "TriPerlinCurve",
      alpha: damage.flickerPerlinAlpha,
      beta: damage.flickerPerlinBeta,
      N: damage.flickerPerlinN,
      speed: damage.flickerPerlinSpeed,
      offset: 1,
      scale: 0
    };
    obj.impactOverlay = {
      _type: "EveImpactOverlay",
      mesh: shieldMesh,
      armorDamageShader,
      armorImpactEmitter,
      hullDamageFlickerCurve: flickerCurve,
      hullImpactEmitter
    };
  }

  /**
   * Selects Carbon's legacy or SOF6 effect-child path.
   *
   * @adapted Takes the owners' plain values where Carbon takes the space object and its effect-children owner.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values, which take the EveTransform children.
   * @param {object} childOwner The values that take the effect children.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements in the space object.
   * @param {Array<ArrayLike<number>>} containerOffsets The same placements in the effect children's owner.
   * @param {number} buildFlags An `EveSOFDataHull.BuildFilter` mask.
   * @returns {void}
   * @carbon
   */
  SetupEffects(obj, childOwner, dna, offsets, containerOffsets, buildFlags)
  {
    if (dna.UsingSof6())
    {
      this.SetupEffectChildren(obj, childOwner, dna, offsets, containerOffsets, buildFlags);
    }
    else
    {
      this.SetupChildrenAndAnimations(obj, childOwner, dna, offsets, containerOffsets, buildFlags);
    }
  }

  /**
   * Emits legacy path-resolved children and Carbon's authored animation graph.
   *
   * @adapted Takes each child's values from the synchronous resource adapter instead of blocking BeResMan loads,
   *   and pushes plain values; curves and bindings are data for later initialization.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values, which take the EveTransform children, the curve sets and the
   *   model rotation curve.
   * @param {object} childOwner The values that take the effect children.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements in the space object.
   * @param {Array<ArrayLike<number>>} containerOffsets The same placements in the effect children's owner.
   * @param {number} buildFlags An `EveSOFDataHull.BuildFilter` mask.
   * @carbon
   */
  SetupChildrenAndAnimations(obj, childOwner, dna, offsets, containerOffsets, buildFlags)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupChildrenAndAnimations");
    try
    {
      const childrenToBindTo = new Map();
      const soChildrenToBindTo = new Map();
      const hullChildren = dna.GetHullChildren();
      for (let i = 0; i < hullChildren.length; i++)
      {
        const child = hullChildren[i];
        if ((child.buildFilter & buildFlags) === 0) continue;
        const factionChild = dna.GetFactionChildData(child.groupIndex);
        if (factionChild && !factionChild.isVisible) continue;
        const descriptor = this._resolveChildResource(child.redFilePath, child, false);
        // Fix (EveSOF.cpp:2068-2072; Carbon known defect CE-354): Carbon returns on a child of the wrong type,
        // skipping the children after it and every hull animation; ours skips that child, as for an unreadable one.
        if (descriptor === WRONG_TYPE_CHILD || !descriptor) continue;

        // EveTransform children join the space object; effect children join their owner (EveSOF.cpp:2016, :2039).
        const toBindTo = descriptor.target === "children" ? childrenToBindTo : soChildrenToBindTo;
        const placements = descriptor.target === "children" ? offsets : containerOffsets;
        for (let j = 0; j < placements.length; j++)
        {
          const offset = placements[j];
          const transformedChild = this._addResolvedChild(obj, childOwner, descriptor, child, offset);
          if (child.id !== -1)
          {
            if (!toBindTo.has(child.id)) toBindTo.set(child.id, []);
            toBindTo.get(child.id).push(transformedChild);
          }
        }
      }

      const animations = dna.GetHullAnimations();
      for (let i = 0; i < animations.length; i++)
      {
        const animation = animations[i];
        const curveSet = { _type: "TriCurveSet", name: animation.name, curves: [], bindings: [] };

        if (animation.id !== -1 && animation.startRate !== -1)
        {
          const scalarCurve = {
            _type: "Tr2CurveScalar",
            keys: [
              scalarKey(0, animation.startRate),
              scalarKey(1, animation.endRate)
            ]
          };
          // Every EveTransform target, then every effect-child target (EveSOF.cpp:2092-2101).
          const boundTransforms = childrenToBindTo.get(animation.id) ?? [];
          for (let j = 0; j < boundTransforms.length; j++)
          {
            const transform = boundTransforms[j];
            RecursiveBindParticleEmitters_EveTransform(transform, curveSet, scalarCurve);
          }
          const boundChildren = soChildrenToBindTo.get(animation.id) ?? [];
          for (let j = 0; j < boundChildren.length; j++)
          {
            const child = boundChildren[j];
            RecursiveBindParticleEmitters_EveSpaceObjectChild(child, curveSet, scalarCurve);
          }
          curveSet.curves.push(scalarCurve);
        }

        if (animation.startRotationTime !== -1)
        {
          const curve = {
            _type: "Tr2CurveQuaternion",
            keys: [
              quaternionKey(animation.startRotationTime, animation.startRotationValue),
              quaternionKey(animation.endRotationTime, animation.endRotationValue)
            ]
          };
          curveSet.curves.push(curve);
          if (!obj.modelRotationCurve) obj.modelRotationCurve = { _type: "Tr2RotationAdapter" };
          curveSet.bindings.push({
            _type: "TriValueBinding",
            sourceAttribute: "currentValue",
            sourceObject: curve,
            destinationAttribute: "value",
            destinationObject: obj.modelRotationCurve
          });
        }

        obj.curveSets.push(curveSet);
        // Carbon also leaves authored translation animation as a TODO.
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Emits SOF6 child sets after visibility and build-filter selection.
   *
   * @adapted Imports resolved child graphs as model values instead of attaching live
   *   objects. Placement is stored in node fields; visibility/build filtering and
   *   wrong-type early termination follow Carbon.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} newObj The space object's values, which take the EveTransform children.
   * @param {object} childOwner The values that take the effect children.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements in the space object.
   * @param {Array<ArrayLike<number>>} containerOffsets The same placements in the effect children's owner.
   * @param {number} buildFlags An `EveSOFDataHull.BuildFilter` mask.
   * @carbon
   */
  SetupEffectChildren(newObj, childOwner, dna, offsets, containerOffsets, buildFlags)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupEffectChildren");
    try
    {
      const childSets = dna.GetHullChildSets();
      for (let i = 0; i < childSets.length; i++)
      {
        const childSet = childSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(childSet.visibilityGroup))) continue;
        for (let j = 0; j < childSet.items.length; j++)
        {
          const child = childSet.items[j];
          if ((child.buildFilter & buildFlags) === 0) continue;
          const descriptor = this._resolveChildResource(child.redFilePath, child, true);
          // Fix (EveSOF.cpp:2228-2232; Carbon known defect CE-354): Carbon returns on a child of the wrong type,
          // skipping the rest of the child sets; ours skips that child, as for an unreadable one.
          if (descriptor === WRONG_TYPE_CHILD || !descriptor) continue;
          // As SetupChildrenAndAnimations (EveSOF.cpp:2179, :2204).
          const placements = descriptor.target === "children" ? offsets : containerOffsets;
          for (let k = 0; k < placements.length; k++)
          {
            const offset = placements[k];
            this._addResolvedChild(newObj, childOwner, descriptor, child, offset);
          }
        }
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Normalizes a synchronous child-resource result into an import descriptor:
   * the document resMan loaded (`_ResolveResources`) or a configured resolver's.
   * Unresolved resources return null; roots outside the required child
   * interfaces return the WRONG_TYPE_CHILD sentinel. Malformed descriptors and
   * Promises throw.
   *
   * @param {string} redFilePath The child's `.red` res path.
   * @param {object} child The hull child record, passed to the resolver.
   * @param {boolean} sof6 Whether the child comes from a SOF6 child set, passed to the resolver.
   * @returns {object|null|symbol} A `{ kind, target, fields, raw, values }` descriptor, null when unresolved,
   *   or WRONG_TYPE_CHILD.
   * @throws {TypeError} If the resolver returns a promise or a malformed descriptor.
   */
  _resolveChildResource(redFilePath, child, sof6)
  {
    let descriptor = this._childResourceResolver(String(redFilePath ?? ""), { child, sof6 });
    if (descriptor && typeof descriptor.then === "function")
    {
      throw new TypeError("EveSOF child resource resolver must be synchronous");
    }
    if (descriptor === null || descriptor === undefined)
    {
      // The collection pass only gathers paths; its null is not "unresolved".
      // Only the projection pass's null is Carbon's failed LoadObject, which
      // logs (EveSOF.cpp:2009, 2172).
      if (this._collectingResources) return null;
      // Preserve build diagnostics as well as Carbon's log (EveSOF.cpp:2009,2172).
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "resource file %s is invalid!", String(redFilePath ?? ""));
      this._buildDiagnostics.push({
        code: "unresolved-child-resource",
        reason: "not-resolved",
        path: String(redFilePath ?? "")
      });
      return null;
    }
    if (!descriptor || typeof descriptor !== "object")
    {
      throw new TypeError("EveSOF child resource resolver must return a child descriptor or null");
    }
    if (IsModelValuesRoot(descriptor)) descriptor = { values: descriptor };
    let kind = descriptor.kind;
    let values = null;
    if (descriptor.values !== undefined)
    {
      if (!IsModelValuesRoot(descriptor.values))
      {
        throw new TypeError("EveSOF child values descriptor requires a self-describing root with _type");
      }
      values = descriptor.values;
      kind = values._type;
    }
    if (typeof kind !== "string" || kind.length === 0)
    {
      throw new TypeError("EveSOF child resource descriptor requires a root kind");
    }
    const isTransform = CHILD_TRANSFORM_KINDS.has(kind)
      || descriptorClaimsInterface(descriptor, "EveTransform");
    const isSpaceObjectChild = CHILD_TRANSFORM_SETUP_KINDS.has(kind) || EMPTY_CHILD_SETUP_KINDS.has(kind)
      || descriptorClaimsInterface(descriptor, "IEveSpaceObjectChild");
    const target = descriptor.target ?? (isTransform ? "children" : "effectChildren");
    if (target !== "children" && target !== "effectChildren")
    {
      throw new TypeError("EveSOF child resource target must be children or effectChildren");
    }
    // Carbon casts the loaded root: EveTransform joins the children list,
    // IEveSpaceObjectChild joins the effect children, and anything else logs
    // "not of correct type" and aborts the surrounding setup pass
    // (EveSOF.cpp:2070,2230).
    if (target === "children" ? !isTransform : !isSpaceObjectChild)
    {
      // Carbon's log (EveSOF.cpp:2070, :2230), once per build: the collection pass does not log.
      if (!this._collectingResources)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "resource file %s is not of correct type!", String(redFilePath ?? ""));
      }
      this._buildDiagnostics.push({
        code: "child-resource-wrong-type",
        path: String(redFilePath ?? ""),
        kind,
        target
      });
      return WRONG_TYPE_CHILD;
    }
    return {
      kind,
      target,
      fields: descriptor.fields && typeof descriptor.fields === "object" ? descriptor.fields : {},
      raw: descriptor.raw && typeof descriptor.raw === "object" ? descriptor.raw : {},
      values
    };
  }

  /**
   * Composes the child's placement into a new copy of the resolved child's values and adds it to the owner's list.
   *
   * @param {object} obj The space object's values, used for a `children` target.
   * @param {object} childOwner The effect children's owner values, used for an `effectChildren` target.
   * @param {object} descriptor The descriptor `_resolveChildResource` returned.
   * @param {object} child The hull child record, whose placement is composed with the offset.
   * @param {ArrayLike<number>} offset The placement matrix.
   * @returns {object} The child's values.
   */
  _addResolvedChild(obj, childOwner, descriptor, child, offset)
  {
    const placement = composeChildPlacement(child, offset);
    // "children"-target hosts accept only the SRT placement; effect children
    // additionally receive Carbon's LOD gate and placement origin.
    const placementFields = descriptor.target === "children"
      ? {
        scaling: placement.scaling,
        rotation: placement.rotation,
        translation: placement.translation
      }
      : placement;
    let transformedChild;
    if (descriptor.values)
    {
      transformedChild = ResolveValuesIdentity(descriptor.values);
      Object.assign(transformedChild, cloneValue(DeclaredPlacement(transformedChild._type, transformedChild, placementFields)));
    }
    else
    {
      transformedChild = {
        _type: descriptor.kind,
        ...cloneFields(descriptor.fields),
        ...cloneValue(DeclaredPlacement(descriptor.kind, descriptor.fields, placementFields))
      };
    }
    Object.assign(transformedChild, cloneValue(descriptor.raw));

    // EveSOF.cpp:2055-2061,2219-2225 calls Setup after placement. EveChildTransform.cpp:27-45
    // composes the local SRT immediately, before UpdateTransform applies the parent.
    if (CHILD_TRANSFORM_SETUP_KINDS.has(descriptor.kind) && transformedChild.useSRT !== false)
    {
      transformedChild.localTransform = Array.from(mat4.fromRotationTranslationScale(
        scratch.mat4_0, transformedChild.rotation, transformedChild.translation, transformedChild.scaling
      ));
    }

    const owner = descriptor.target === "children" ? obj : childOwner;
    owner[descriptor.target].push(transformedChild);
    return transformedChild;
  }

  /**
   * Adds a local observer holding an audio emitter for each hull sound emitter, placed by the offset.
   *
   * @adapted Pushes plain TriObserverLocal and AudEmitter values where Carbon creates them and initializes the
   *   emitter; the emitter's Initialize and attenuation scaling run after the object build (initializeSofEmitters).
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} newObj The emitter owner's values, whose `observers` take the observers.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {ArrayLike<number>} [parentOffset] The placement matrix applied to each emitter; identity by default
   *   (EveSOF.h:112).
   * @carbon
   */
  SetupAudio(newObj, dna, parentOffset = identityMatrix())
  {
    const ignoredScale = vec3.create();
    const parentRotation = quat.create();
    const ignoredTranslation = vec3.create();
    mat4.decomposeMirrorAware(parentOffset, parentRotation, ignoredTranslation, ignoredScale);
    const soundEmitters = dna.GetHullSoundEmitters();
    for (let i = 0; i < soundEmitters.length; i++)
    {
      const emitter = soundEmitters[i];
      const position = vec3.transformMat4(vec3.create(), emitter.position, parentOffset);
      // EveSOF.cpp:2287-2294 applies the emitter rotation first (row vectors, operands reversed here).
      const rotation = quat.multiply(quat.create(), parentRotation, emitter.rotation);
      // TriMath.cpp:29-55 uses q * v * conjugate(q), scaling the front by the squared quaternion length.
      const front = vec3.applyQuaternion(vec3.create(), [0, 0, 1], rotation);
      // The emitter is a declared node in the observer's own `observer` slot,
      // not a descriptor hidden beside it. TriObserverLocal exists to hold "an
      // audio or placement observer" and forwards placement to it through
      // `observer.UpdatePlacement`, so this is the field the class was written
      // for; leaving it null and stashing a class name in `raw` described the
      // graph instead of being it.
      //
      // This emits a declarative identity and constructs nothing. Building the
      // live emitter remains src/audio's alone, which is what the runtime
      // architecture permits a producer to carry. The node also keeps the SOF
      // layer independent: no audio import is needed
      // to name a node any more than to name a Trinity one.
      newObj.observers.push({
        _type: "TriObserverLocal",
        name: emitter.name,
        position: Array.from(position),
        front: Array.from(front),
        observer: {
          _type: "AudEmitter",
          name: emitter.name,
          eventPrefix: emitter.prefix,
          scalingFactor: emitter.attenuationScalingFactor
        }
      });
    }
  }

  /**
   * Loads filtered controller graph resources through the CPU document seam.
   *
   * @adapted Takes each controller's values from the synchronous resolver, which answers the document resMan loaded,
   *   and pushes them as plain values. Unresolved or incompatible roots are logged, as Carbon does, and diagnosed.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} owner The controller owner's values, whose `controllers` take the controllers.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {number} buildFlags An `EveSOFDataHull.BuildFilter` mask.
   * @carbon
   */
  SetupControllers(owner, dna, buildFlags)
  {
    const hullControllers = dna.GetHullControllers();
    for (let i = 0; i < hullControllers.length; i++)
    {
      const controller = hullControllers[i];
      if ((controller.buildFilter & buildFlags) === 0) continue;

      // Fix (EveSOF.cpp:2252, EveSOFDNA.cpp:1473-1476; Carbon known defect CE-397): Carbon tests every controller
      // against the faction's visibility groups, and a controller's group defaults to "primary"
      // (EveSOFData.cpp:300-302), so a skin whose faction doesn't list "primary" loses its controllers. Skins must keep
      // them: ours keeps a controller left at the default group and filters only one with a group of its own.
      if (controller.visibilityGroup !== PRIMARY_VISIBILITY_GROUP
        && !dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(controller.visibilityGroup))) continue;

      const descriptor = this._resolveObjectResource(controller.path, "controller");
      if (descriptor)
      {
        owner.controllers.push(this._addObjectResource(descriptor));
      }
      else if (!this._collectingResources)
      {
        // Carbon's log (EveSOF.cpp:2263), once per build: the collection pass does not log.
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "controller resource file %s is invalid!", controller.path);
      }
    }
  }

  /**
   * Loads authored model curve resources after legacy animation bindings.
   *
   * @adapted Takes each curve's values from the resolver, which answers the document resMan loaded, as plain values.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values, whose `modelRotationCurve` and `modelTranslationCurve` take the
   *   curves.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  SetupModelCurves(obj, dna)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupModelCurves");
    const rotationPath = dna.GetModelRotationCurvePath();
    if (rotationPath)
    {
      const descriptor = this._resolveObjectResource(rotationPath, "modelRotationCurve");
      if (descriptor) obj.modelRotationCurve = this._addObjectResource(descriptor);
    }
    const translationPath = dna.GetModelTranslationCurvePath();
    if (translationPath)
    {
      const descriptor = this._resolveObjectResource(translationPath, "modelTranslationCurve");
      if (descriptor) obj.modelTranslationCurve = this._addObjectResource(descriptor);
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon: EveSOF::SetupInstancedMeshes (EveSOF.cpp:2395-2554). The hull's instanced meshes, each an EveChildMesh in
   * the object's "Instanced Meshes" container, made when the object has none, and repeated under each offset. A mesh
   * whose display modifier is not SHADER_ALL sits in a "Shader Quality Controlled Instanced Mesh" container of its own.
   *
   * @adapted writes plain values: instance rows and bounds as Tr2RuntimeInstanceData values and each area's shader as
   *   Tr2Effect values, where Carbon fills runtime instance buffers and prepares effects.
   * @param {object} newObj The space object's values, whose `effectChildren` take the container.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each instance is repeated under.
   * @carbon
   */
  SetupInstancedMeshes(newObj, dna, offsets)
  {
    const hullInstanced = dna.GetHullInstancedMeshes();
    if (hullInstanced.length === 0) return;

    // GetEffectChildByName( "Instanced Meshes" ) (EveSOF.cpp:2406).
    let meshContainer = null;
    for (let i = 0; i < newObj.effectChildren.length; i++)
    {
      const child = newObj.effectChildren[i];
      if (child._type === "EveChildContainer" && child.name === "Instanced Meshes")
      {
        meshContainer = child;
        break;
      }
    }
    if (meshContainer === null)
    {
      meshContainer = { _type: "EveChildContainer", name: "Instanced Meshes", objects: [] };
      newObj.effectChildren.push(meshContainer);
    }

    for (let i = 0; i < hullInstanced.length; i++)
    {
      const him = hullInstanced[i];
      if (him.instances.length === 0) continue;
      const propagated = propagateInstancedMeshInstances(him.instances, offsets);
      const instancedMesh = this.CreateInstancedMesh(propagated.instances, him.geometryResPath);
      const shaderData = dna.GetGenericAreaShaderData(him.shader);
      if (shaderData)
      {
        instancedMesh.opaqueAreas.push(createInstancedMeshArea(
          dna,
          him,
          shaderData,
          path => dna.ModifyTextureResPath(
            path,
            this._GetResourceExists(),
            this.allowFileCaching ? this._existingFilesCache : null,
          ),
        ));
      }
      const childMesh = {
        _type: "EveChildMesh",
        name: "",
        mesh: instancedMesh,
        castShadow: dna.CastShadow(),
        minScreenSize: MIN_MESH_SCREEN_SIZE,
        lowestLodVisible: Number(him.lowestLodVisible ?? 0),
        instanceTransforms: propagated.instanceTransforms
      };
      if (Number(him.displayModifier) !== EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_ALL)
      {
        meshContainer.objects.push({
          _type: "EveChildContainer",
          name: "Shader Quality Controlled Instanced Mesh",
          displayFilter: Number(him.displayModifier ?? 0),
          objects: [ childMesh ]
        });
      }
      else
      {
        meshContainer.objects.push(childMesh);
      }
    }
  }

  /**
   * Carbon: EveSOF::CreateInstancedMesh (EveSOF.cpp:2320-2363). A Tr2InstancedMesh over the geometry, its instance data
   * holding the rows, and its bounds and largest scale taken from them.
   *
   * @adapted returns plain values, the instance layout and rows on Tr2RuntimeInstanceData values, where Carbon copies
   *   the records into a runtime instance buffer.
   * @param {Array<object>} instances The packed instance rows (`transform0`-`2`, `lastTransform0`-`2`, `boneIndex`).
   * @param {string} resPath The instanced geometry's res path.
   * @returns {object} The Tr2InstancedMesh values.
   * @carbon
   */
  CreateInstancedMesh(instances, resPath)
  {
    const bounds = translationBounds(instances);
    const instanceData = {
      _type: "Tr2RuntimeInstanceData",
      name: "",
      particleSystem: null,
      layout: SOF_INSTANCE_LAYOUT.map(value => ({ ...value })),
      rows: cloneValue(instances),
      explicitBoundingBox: true,
      aabbMin: bounds.min,
      aabbMax: bounds.max
    };
    return {
      _type: "Tr2InstancedMesh",
      geometryResPath: String(resPath ?? ""),
      opaqueAreas: [],
      boundsMethod: 2,
      // Carbon binds CPU rows and sets only the base mesh path (EveSOF.cpp:2353-2354).
      instanceGeometryResource: instanceData,
      instanceMeshIndex: 0,
      minBounds: [0, 0, 0],
      maxBounds: [0, 0, 0],
      maxInstanceSize: maximumInstanceScale(instances)
    };
  }

  /**
   * Carbon: EveSOF::SetupLayout (EveSOF.cpp:3457-3520). Places the DNA's layouts: every hull locator set is gathered as
   * the locators the layouts may still take, then each layout's placements run with the random generator seeded from
   * the layout's seed.
   *
   * @adapted a scrambled seed adds the build's time (`_layoutTime`), read once per build and kept for the built root (`_layoutTimes`), where Carbon reads BeOS->GetActualTime() at each layout: our build runs two passes, and an update compares a rebuild with the live object.
   *   Writes plain values. Carbon draws on the one TriRand stream (TriMath.cpp:970-1009); so does ours.
   * @param {object} obj The space object's values.
   * @param {object} layoutContainer The EveChildContainer values the placements go into.
   * @param {{value: ?object}} sharedMeshes The build's shared instanced meshes, made by the first shared placement:
   *   Carbon's EveChildInstancedMeshesPtr&.
   * @param {Map<string, object>} armorDamageEffectCache The build's armor damage effects (EveSOF.h:45).
   * @param {EveSOFDNA} dna The DNA whose layouts are placed.
   * @param {Array<ArrayLike<number>>} offsets The transforms the placements are repeated under.
   * @param {Array<ArrayLike<number>>} containerOffsets The same placements inside the layout container.
   * @param {{value: number}} partTag The next part tag: Carbon's int&.
   * @param {boolean} perPlacementTags Whether each placement takes the next part tag.
   * @param {number} [seedOverwrite=0] Added to each layout's seed.
   * @carbon
   */
  SetupLayout(obj, layoutContainer, sharedMeshes, armorDamageEffectCache, dna, offsets, containerOffsets, partTag,
    perPlacementTags, seedOverwrite = 0)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupLayout");
    try
    {
      // map out all possible locators that the layouts can utilize
      const locatorSets = new Map();
      for (let hullIdx = 0; hullIdx < dna.GetMultiHullCount(); hullIdx++)
      {
        const locatorSetNames = dna.GetHullLocatorSetNames(hullIdx);
        for (let i = 0; i < locatorSetNames.length; i++)
        {
          const locatorSetName = locatorSetNames[i];
          const locators = dna.GetHullLocators(locatorSetName, hullIdx);
          let existingSet = locatorSets.get(locatorSetName);
          if (existingSet === undefined)
          {
            existingSet = [];
            locatorSets.set(locatorSetName, existingSet);
          }
          for (let j = 0; j < locators.length; j++) existingSet.push(copyLocator(locators[j], ZERO_OFFSET));
        }
      }

      if (dna.GetLayoutCount() === 0) return;

      // dna can have multiple layouts
      for (let layoutIdx = 0; layoutIdx < dna.GetLayoutCount(); layoutIdx++)
      {
        const layout = dna.GetLayoutData(layoutIdx);
        const placementIdx = { value: 0 };

        const oldSeed = carbonRandom.triRandGetSeed();
        let trinitySeed = layout.seed >>> 0;
        if (layout.scrambleSeed)
        {
          // uint32_t( BeOS->GetActualTime() ) (EveSOF.cpp:3501-3504), read once per build.
          trinitySeed = (trinitySeed + this._layoutTime) >>> 0;
          this._layoutTimeUsed = true;
        }
        trinitySeed = (trinitySeed + seedOverwrite) >>> 0;
        carbonRandom.triSrand(trinitySeed);

        // Go over all the placements (each layout can have multiple mesh attachments)
        for (let i = 0; i < layout.placements.length; i++)
        {
          this.ProcessPlacementDistributionOrGroup(layout.placements[i], obj, sharedMeshes, armorDamageEffectCache, dna,
            locatorSets, { value: layoutIdx }, placementIdx, offsets, containerOffsets, layoutContainer, partTag,
            perPlacementTags);
        }

        if (layout.scrambleSeed)
        {
          // restore seed if scrambled for parent proceduralness
          carbonRandom.triSrand((oldSeed + seedOverwrite) >>> 0);
        }
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon: EveSOF::ProcessPlacementDistributionOrGroup (EveSOF.cpp:3521-3667). A group runs its placements when it
   * is enabled and its conditions pass. A placement takes the locators of its set that the layouts have not used,
   * across the hulls and moved by their subsystem offsets; when there are any and its conditions pass, it distributes
   * them and creates the placement, once per locator when its descriptor names a layout of its own.
   *
   * @param {object} placement The placement or group data (EveSOFDataMgr::ExtensionPlacementData).
   * @param {object} obj The space object's values.
   * @param {{value: ?object}} sharedMeshes The build's shared instanced meshes.
   * @param {Map<string, object>} armorDamageEffectCache The build's armor damage effects.
   * @param {EveSOFDNA} dna The DNA whose layout this is.
   * @param {Map<string, Array<object>>} managedLocatorSets The locators each set still offers.
   * @param {{value: number}} layoutIdx The layout's index in the DNA.
   * @param {{value: number}} placementIdx The placement count, advanced for each placement visited.
   * @param {Array<ArrayLike<number>>} offsets The transforms the placements are repeated under.
   * @param {Array<ArrayLike<number>>} containerOffsets The same placements inside the layout container.
   * @param {object} layoutContainer The EveChildContainer values the placements go into.
   * @param {{value: number}} partTag The next part tag.
   * @param {boolean} perPlacementTags Whether each placement takes the next part tag.
   * @carbon
   */
  ProcessPlacementDistributionOrGroup(placement, obj, sharedMeshes, armorDamageEffectCache, dna, managedLocatorSets,
    layoutIdx, placementIdx, offsets, containerOffsets, layoutContainer, partTag, perPlacementTags)
  {
    if (placement.isAGroup)
    {
      if (!placement.enabled)
      {
        placementIdx.value += placement.placements.length;
        return;
      }
      if (!this.ProcessLayoutDistributionConditions(placement, dna))
      {
        placementIdx.value += placement.placements.length;
        return;
      }
      // Go over all the placements (each layout can have multiple mesh attachments)
      for (let i = 0; i < placement.placements.length; i++)
      {
        this.ProcessPlacementDistributionOrGroup(placement.placements[i], obj, sharedMeshes, armorDamageEffectCache, dna,
          managedLocatorSets, layoutIdx, placementIdx, offsets, containerOffsets, layoutContainer, partTag,
          perPlacementTags);
      }
      return;
    }

    if (!placement.enabled)
    {
      placementIdx.value++;
      return;
    }

    const locators = [];
    const hullOffset = [ 0, 0, 0 ];
    // Need to go over all the hulls
    for (let hullIdx = 0; hullIdx < dna.GetMultiHullCount(); hullIdx++)
    {
      const hullLocators = dna.GetPlacementLocators(hullIdx, placement.locatorSetName);
      if (hullLocators !== null && hullLocators.length !== 0)
      {
        const managed = managedLocatorSets.get(placement.locatorSetName);
        const placementLocators = [];
        for (let i = 0; i < hullLocators.length; i++) placementLocators.push(copyLocator(hullLocators[i], hullOffset));
        for (let index = 0; index < placementLocators.length; index++)
        {
          let inBoth = false;
          const pID = placementLocators[index].uniqueID;
          for (let i = 0; i < managed.length; i++)
          {
            if (managed[i].uniqueID === pID)
            {
              inBoth = true;
              break;
            }
          }
          if (!inBoth)
          {
            // std::swap with the back, then pop_back (EveSOF.cpp:3590-3591).
            placementLocators[index] = placementLocators[placementLocators.length - 1];
            placementLocators.pop();
            index--;
          }
        }
        for (let i = 0; i < placementLocators.length; i++) locators.push(placementLocators[i]);
      }

      const nextSubsystemOffset = dna.GetHullNextSubsystemOffset(hullIdx);
      if (nextSubsystemOffset !== null)
      {
        hullOffset[0] = Math.fround(hullOffset[0] + nextSubsystemOffset[0]);
        hullOffset[1] = Math.fround(hullOffset[1] + nextSubsystemOffset[1]);
        hullOffset[2] = Math.fround(hullOffset[2] + nextSubsystemOffset[2]);
      }
    }

    if (locators.length === 0)
    {
      placementIdx.value++;
      return;
    }

    if (!this.ProcessLayoutDistributionConditions(placement, dna))
    {
      placementIdx.value++;
      return;
    }

    if (placement.hasDistribution)
    {
      this.ProcessLayoutDistributionDistribute(placement.distribution, dna, locators,
        managedLocatorSets.get(placement.locatorSetName));
    }

    const placementDna = new EveSOFDNA();
    const layout = dna.GetLayoutData(layoutIdx.value);
    placementDna.Setup__Descriptor(layout.name, placement.descriptor, dna, this.dataMgr);
    // EveSOFDNA::Setup logs its own failure (EveSOFDNA.cpp:349-380); ours keeps it for the build pass to log.
    if (!placementDna.IsValid() && placementDna._setupError !== null && !this._collectingResources)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), ...placementDna._setupError);
    }
    if (placement.isInstanced)
    {
      placementDna.DisableAnimation();
    }

    if (locators.length !== 0)
    {
      if (placement.descriptor.layout !== "")
      {
        // for sub-layouts to have their own random generation instead of sharing the same
        const singleLocator = [ null ];
        for (let i = 0; i < locators.length; i++)
        {
          singleLocator[0] = locators[i];
          this.CreatePlacement(obj, sharedMeshes, armorDamageEffectCache, placementDna, dna, placement, singleLocator,
            offsets, containerOffsets, layoutContainer, partTag, perPlacementTags);
        }
      }
      else
      {
        this.CreatePlacement(obj, sharedMeshes, armorDamageEffectCache, placementDna, dna, placement, locators, offsets,
          containerOffsets, layoutContainer, partTag, perPlacementTags);
      }
    }

    placementIdx.value++;
  }

  /**
   * Carbon: EveSOF::ProcessLayoutDistributionConditions (EveSOF.cpp:3669-3750). Whether every condition of a placement
   * passes: a random inclusion draws against its chance, a parent match compares the faction and race, a graphics
   * setting compares the shader model, and a depletion counter passes.
   *
   * @adapted SOF may not import Trinity, so the shader model is Tr2Renderer's default, TR2SM_3_0_HI, where Carbon asks
   *   Tr2Renderer::GetShaderModel.
   * @param {object} placement The placement or group data.
   * @param {EveSOFDNA} dna The DNA whose layout this is.
   * @returns {boolean} Whether the placement may be created.
   * @carbon
   */
  ProcessLayoutDistributionConditions(placement, dna)
  {
    const distributionMethod = EveSOFDataMgr.DistributionMethod;
    const modifier = EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings.DisplayQualityModifier;
    let distributionSuccessful = true;
    for (let i = 0; i < placement.placementConditions.length; i++)
    {
      const condition = placement.placementConditions[i];
      switch (condition.distributionType)
      {
        case distributionMethod.RANDOM_INCLUCION:
          distributionSuccessful = distributionSuccessful && condition.triggerChance > carbonRandom.triRand();
          break;

        case distributionMethod.PARENT_MATCH:
        {
          // Carbon compares only the faction and race; the hull, pattern, materials and layout are its TODOs, true.
          const descriptor = condition.spaceObjectParentDescriptor;
          const faction = descriptor.faction === "" ? true : descriptor.faction === dna.GetFactionName();
          const race = descriptor.race === "" ? true : descriptor.race === dna.GetRaceName();
          distributionSuccessful = distributionSuccessful && faction && race;
          break;
        }

        case distributionMethod.DEPLETION_COUNTER:
          break;

        case distributionMethod.GRAPHIC_SETTING_MAP:
          switch (condition.displayModifier)
          {
            case modifier.SHADER_LOW:
              distributionSuccessful = distributionSuccessful && SHADER_MODEL === TR2SHADERMODEL.TR2SM_3_0_LO;
              break;
            case modifier.SHADER_LOWMID:
              distributionSuccessful = distributionSuccessful && SHADER_MODEL <= TR2SHADERMODEL.TR2SM_3_0_HI;
              break;
            case modifier.SHADER_MED:
              distributionSuccessful = distributionSuccessful && SHADER_MODEL === TR2SHADERMODEL.TR2SM_3_0_HI;
              break;
            case modifier.SHADER_HIGHMID:
              distributionSuccessful = distributionSuccessful && SHADER_MODEL >= TR2SHADERMODEL.TR2SM_3_0_HI;
              break;
            case modifier.SHADER_HIGH:
              distributionSuccessful = distributionSuccessful && SHADER_MODEL === TR2SHADERMODEL.TR2SM_3_0_DEPTH;
              break;
            case modifier.SHADER_ALL:
              break;
            default:
              distributionSuccessful = false;
              break;
          }
          break;

        default:
          break;
      }

      if (!distributionSuccessful)
      {
        return false;
      }
    }
    return true;
  }

  /**
   * Carbon: EveSOF::ProcessLayoutDistributionDistribute (EveSOF.cpp:3755-3877). Drops the share of the placement's
   * locators its completeness leaves out, at most down to its cap, ranking them by its placement and centre biases
   * and a random draw; gives each kept locator its random rotation steps; and, when the placement occupies its
   * locators, takes them from the set the layouts may still use.
   *
   * @adapted JavaScript's sort is stable. Carbon's std::sort leaves the order of equal keys unspecified; MSVC sorts
   *   up to 32 elements by insertion, which is stable.
   * @param {object} distributionData The placement's distribution (EveSOFDataMgr::ExtensionPlacementDistribution).
   * @param {EveSOFDNA} dna The DNA whose layout this is.
   * @param {Array<object>} placementSet The placement's locators, changed in place.
   * @param {Array<object>} managedLocatorSet The locators the set still offers, changed in place.
   * @carbon
   */
  ProcessLayoutDistributionDistribute(distributionData, dna, placementSet, managedLocatorSet)
  {
    const size = placementSet.length;
    const preCount = Math.fround(size * Math.fround(1 - distributionData.completeness));
    const remainder = Math.fround(preCount % 1);
    let count = Math.trunc(preCount) + Math.trunc(Math.fround(remainder + carbonRandom.triRand()));

    if (distributionData.cap > 0)
    {
      count = Math.max(count, size - distributionData.cap);
    }

    if (count > 0)
    {
      // uniqueID, sorted rankings where =Vector4(Xaxis, Yaxis, Zaxis, distFromCenter)
      const rankedLocators = new Map();
      for (let i = 0; i < placementSet.length; i++)
      {
        if (!rankedLocators.has(placementSet[i].uniqueID)) rankedLocators.set(placementSet[i].uniqueID, [ 0, 0, 0, 0 ]);
      }

      const bias = distributionData.placementBias;
      for (let axis = 0; axis < 3; axis++)
      {
        if (bias[axis] === 0) continue;
        placementSet.sort((a, b) => a.position[axis] - b.position[axis]);
        for (let i = 0; i < placementSet.length; i++) rankedLocators.get(placementSet[i].uniqueID)[axis] = i;
      }
      if (distributionData.centerBias !== 0)
      {
        placementSet.sort((a, b) => lengthSq(a.position) - lengthSq(b.position));
        for (let i = 0; i < placementSet.length; i++) rankedLocators.get(placementSet[i].uniqueID)[3] = i;
      }

      const biasLength = Math.fround(Math.sqrt(Math.fround(Math.fround(Math.fround(bias[0] * bias[0])
        + Math.fround(bias[1] * bias[1])) + Math.fround(bias[2] * bias[2]))));
      const biasAmmount = Math.fround(biasLength + Math.abs(distributionData.centerBias));
      const randomFactor = Math.max(Math.fround(1 - biasAmmount), 0); // BiasAmmount -> [0-2]

      for (let i = 0; i < placementSet.length; i++)
      {
        const rank = rankedLocators.get(placementSet[i].uniqueID);
        let powerRank = Math.fround(rank[0] * bias[0]);
        powerRank = Math.fround(powerRank + Math.fround(Math.fround(rank[1] * bias[1]) + Math.fround(rank[2] * bias[2])));
        powerRank = -powerRank;
        powerRank = Math.fround(powerRank
          + Math.fround(Math.fround(Math.fround(size * carbonRandom.triRand()) * randomFactor) * 4));
        let cb = distributionData.centerBias;
        cb = cb < 0 ? Math.fround(Math.fround(size - rank[3]) * Math.abs(cb)) : Math.fround(rank[3] * cb);
        powerRank = Math.fround(powerRank + cb);

        // reuse the map vector for sorting as we no longer need it
        rank[0] = powerRank;
      }

      placementSet.sort((a, b) => rankedLocators.get(a.uniqueID)[0] - rankedLocators.get(b.uniqueID)[0]);
    }

    while (count > 0)
    {
      placementSet.pop();
      count--;
    }

    const maxSteps = distributionData.randomRotationMaxSteps;
    if (lengthSq(maxSteps) > 0)
    {
      // handle rotation randomness
      const step = triQuaternionToYawPitchRoll(distributionData.randomRotationStepSizeYPR);
      for (let i = 0; i < placementSet.length; i++)
      {
        const locator = placementSet[i];
        const yaw = Math.fround(step[0] * Math.floor(Math.fround(Math.fround(maxSteps[0] * carbonRandom.triRand()) + 0.5)));
        const pitch = Math.fround(step[1] * Math.floor(Math.fround(Math.fround(maxSteps[1] * carbonRandom.triRand()) + 0.5)));
        const roll = Math.fround(step[2] * Math.floor(Math.fround(Math.fround(maxSteps[2] * carbonRandom.triRand()) + 0.5)));
        // quat_0 is the random rotation, quat_1 the product.
        const { quat_0, quat_1 } = scratch;
        quat.fromYawPitchRollCarbon(quat_0, yaw, pitch, roll);
        // Carbon (row-vector): rotation * randomRotation, rotation first.
        locator.rotation = Array.from(quat.multiply(quat_1, quat_0, locator.rotation));
      }
    }

    if (!distributionData.occupyLocators)
    {
      return;
    }

    // remove remaining locators that are about to be utilized from the spaceObj locator map
    for (let i = 0; i < placementSet.length; i++)
    {
      const uniqueID = placementSet[i].uniqueID;
      for (let index = 0; index < managedLocatorSet.length; index++)
      {
        if (managedLocatorSet[index].uniqueID === uniqueID)
        {
          managedLocatorSet[index] = managedLocatorSet[managedLocatorSet.length - 1];
          managedLocatorSet.pop();
          break;
        }
      }
    }
  }

  /**
   * Carbon: EveSOF::CreatePlacement (EveSOF.cpp:3878-4216). Creates a placement at each of its locators under each
   * offset: a child mesh for each non-instanced placement, one instanced mesh for an instanced one, or meshes in the
   * shared instanced meshes for a shared one; then the placement's bounds, controllers, audio, instanced meshes and
   * effects, its locator sets when instanced, and the extension's own layouts.
   *
   * @adapted writes plain values.
   * @param {object} parent The space object's values.
   * @param {{value: ?object}} sharedMeshes The build's shared instanced meshes.
   * @param {Map<string, object>} armorDamageEffectCache The build's armor damage effects.
   * @param {EveSOFDNA} extensionDna The placed extension's DNA.
   * @param {EveSOFDNA} parentDna The DNA whose layout this is.
   * @param {object} placement The placement data.
   * @param {Array<object>} locators The locators it is placed at.
   * @param {Array<ArrayLike<number>>} nestedOffsets The transforms it is repeated under.
   * @param {Array<ArrayLike<number>>} nestedContainerOffsets The same inside the layout container.
   * @param {object} layoutContainer The EveChildContainer values the placement goes into.
   * @param {{value: number}} partTag The next part tag.
   * @param {boolean} perPlacementTags Whether each placement takes the next part tag.
   * @carbon
   */
  CreatePlacement(parent, sharedMeshes, armorDamageEffectCache, extensionDna, parentDna, placement, locators, nestedOffsets,
    nestedContainerOffsets, layoutContainer, partTag, perPlacementTags)
  {
    // mat4_0 is the placement offset, mat4_1 the local transform, mat4_2 the transform, mat4_3 the container transform;
    // quat_0 the locator's rotation, quat_1, vec3_1 and vec3_2 the container transform decomposed.
    const { mat4_0, mat4_1, mat4_2, mat4_3, quat_0, quat_1, vec3_1, vec3_2 } = scratch;
    mat4.fromTranslation(mat4_0, placement.offset);

    if (!extensionDna.IsValid())
    {
      if (!this._collectingResources)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"),
          "Creating layout placement failed because extentionDNA is invalid (probably missing assets): %s",
          extensionDna.GetDnaString());
      }
      return;
    }

    const placementOffsets = [];
    const containerPlacementOffsets = [];

    // Fix (EveSOFDNA.cpp:328, :469, EveSOF.cpp:3907-3908, :4163-4171; Carbon known defect CE-349): each of Carbon's
    // placements starts from the hull's sphere and ellipsoid and writes its result over the object's, so the last
    // placement wins; ours starts from the object's, which holds every earlier placement's.
    let updatedBoundingSphere = [ ...parent.boundingSphereCenter, parent.boundingSphereRadius ];
    const updatedEllipsoid = {
      center: Array.from(parent.shapeEllipsoidCenter),
      radius: Array.from(parent.shapeEllipsoidRadius)
    };

    // Stuff for instanced placements
    const instances = [];

    const buildFlags = placement.isInstanced
      ? EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT
      : EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT;

    // Placement Containers - used for non instanced meshes, controllers, effects and audio
    const placementContainers = [];

    const extensionName = placement.name;

    const hasChildEffects = (extensionDna.GetHullChildSets().length > 0 && extensionDna.UsingSof6())
      || (extensionDna.GetHullChildren().length > 0 && !extensionDna.UsingSof6());
    const hasControllers = extensionDna.GetHullControllers().length > 0;
    const hasAnimation = extensionDna.IsHullAnimated();

    const needsPlacementContainer = hasControllers || hasAnimation;

    let childLocatorSets = [];
    let partArmorDamageShader = null;
    if (!placement.isInstanced)
    {
      childLocatorSets = this.BuildHullLocalLocatorSets(extensionDna);
      // Carbon's DAMAGE_LOCATOR_SET_NAME.
      if (extensionDna.GetLocatorCount("damage") > 0)
      {
        partArmorDamageShader = this.GetOrCreateArmorDamageEffect(armorDamageEffectCache, extensionDna);
      }
    }

    const sourceSphere = extensionDna.GetHullBoundingSphere();
    const sourceEllipsoid = extensionDna.GetHullShapeEllipsoid();
    for (let offsetIndex = 0; offsetIndex < nestedOffsets.length; offsetIndex++)
    {
      const offset = nestedOffsets[offsetIndex];
      const containerOffset = nestedContainerOffsets[offsetIndex];
      for (let locatorIndex = 0; locatorIndex < locators.length; locatorIndex++)
      {
        const loc = locators[locatorIndex];
        const randomScale = Array.from(loc.scaling);
        if (placement.hasDistribution)
        {
          const distribution = placement.distribution;
          if (distribution.uniformScaling)
          {
            // One draw for the three axes: Lerp( randomScaleMin, randomScaleMax, TriRand() ) (EveSOF.cpp:3949).
            const amount = carbonRandom.triRand();
            randomScale[0] = Math.fround(randomScale[0]
              * lerpScalar(distribution.randomScaleMin[0], distribution.randomScaleMax[0], amount));
            randomScale[1] = Math.fround(randomScale[1]
              * lerpScalar(distribution.randomScaleMin[1], distribution.randomScaleMax[1], amount));
            randomScale[2] = Math.fround(randomScale[2]
              * lerpScalar(distribution.randomScaleMin[2], distribution.randomScaleMax[2], amount));
          }
          else
          {
            randomScale[0] = Math.fround(randomScale[0]
              * lerpScalar(distribution.randomScaleMin[0], distribution.randomScaleMax[0], carbonRandom.triRand()));
            randomScale[1] = Math.fround(randomScale[1]
              * lerpScalar(distribution.randomScaleMin[1], distribution.randomScaleMax[1], carbonRandom.triRand()));
            randomScale[2] = Math.fround(randomScale[2]
              * lerpScalar(distribution.randomScaleMin[2], distribution.randomScaleMax[2], carbonRandom.triRand()));
          }
        }
        // Carbon (row-vector): placementOffset * TransformationMatrix( randomScale, rotation, position ), the offset
        // first; then * offset, and * containerOffset (EveSOF.cpp:3958-3962).
        mat4.fromRotationTranslationScale(mat4_1, quat.normalize(quat_0, loc.rotation), loc.position, randomScale);
        mat4.multiply(mat4_1, mat4_1, mat4_0);
        mat4.multiply(mat4_2, offset, mat4_1);
        placementOffsets.push(Array.from(mat4_2));
        mat4.multiply(mat4_3, containerOffset, mat4_1);
        containerPlacementOffsets.push(Array.from(mat4_3));

        const placementContainer = { _type: "EveChildContainer", ...createLayoutContainerFields(extensionName) };
        placementContainers.push(placementContainer);

        if (placement.isInstanced)
        {
          if (!placement.isShared)
          {
            // add to the instance "buffer"
            instances.push(packInstanceMatrix(mat4_3, loc.boneIndex));
          }
        }
        else
        {
          // create the child normally
          mat4.decomposeMirrorAware(mat4_3, quat_1, vec3_1, vec3_2);

          // create the non instanced extension mesh
          const child = {
            _type: "EveChildMesh",
            name: "Hull",
            partTag: perPlacementTags ? partTag.value++ : partTag.value,
            ownedLocatorSets: childLocatorSets,
            armorDamageShader: partArmorDamageShader,
            mesh: this.CreateMesh(extensionDna),
            castShadow: extensionDna.CastShadow(),
            reflectionMode: extensionDna.GetReflectionMode(),
            minScreenSize: MIN_MESH_SCREEN_SIZE,
            lowestLodVisible: 0,
            staticTransform: true,
            decals: [],
            attachments: [],
            lights: [],
            animationUpdater: null
          };
          if (this.editorMode)
          {
            child[GRAPH_METADATA_KEY] = {
              SofDna: extensionDna.GetDnaString(),
              SofParentHullName: parentDna.GetHullNames()[0],
              SofLocatorSetName: placement.locatorSetName,
              SofLocatorIndex: String(locatorIndex)
            };
          }
          if (hasAnimation)
          {
            child.animationUpdater = { _type: "Tr2GrannyAnimation" };
            if (needsPlacementContainer)
            {
              // This will set the child as the animation owner of the parent, don't think this will be a problem...
              placementContainer.animationOwner = child;
            }
          }
          this.SetupDecalSets(child, extensionDna);
          this.SetupAttachments(child, extensionDna, [ identityMatrix() ], buildFlags);
          // SetupWithStaticTransform( &randomScale, &rotation, &translation, TR2_LOD_LOW ) (EveSOF.cpp:4003).
          child.scaling = randomScale;
          child.rotation = Array.from(quat_1);
          child.translation = Array.from(vec3_1);
          if (needsPlacementContainer)
          {
            placementContainer.objects.push(child);
          }
          else
          {
            layoutContainer.objects.push(child);
          }
        }

        const instanceSphere = transformLayoutSphere(sourceSphere, mat4_2);

        if (placement.extendsBoundingSphere)
        {
          // update the bounding sphere of the parent
          updatedBoundingSphere = includeLayoutSphere(updatedBoundingSphere, instanceSphere);
        }

        // update the shield ellipsoid of the parent
        if (placement.extendsShieldEllipsoid)
        {
          const instanceBox = transformLayoutEllipsoid(sourceEllipsoid, instanceSphere, mat4_2);
          // include the instance box in the ellipsoid
          if (instanceBox) includeBoxInEllipsoid(updatedEllipsoid, instanceBox);
        }

        if (hasControllers)
        {
          // Controllers!
          this.SetupControllers(placementContainer, extensionDna, buildFlags);
        }

        const audioContainer = needsPlacementContainer ? placementContainer : layoutContainer;
        // And last but not least! AUDIO!
        this.SetupAudio(audioContainer, extensionDna, mat4_3);
      }
    }

    if (placement.isInstanced)
    {
      if (placement.isShared)
      {
        if (sharedMeshes.value === null)
        {
          sharedMeshes.value = { _type: "EveChildInstancedMeshes", name: "SharedInstancedMeshes", meshes: [] };
          parent.effectChildren.push(sharedMeshes.value);
        }

        const types = [
          TriBatchType.TRIBATCHTYPE_OPAQUE, TriBatchType.TRIBATCHTYPE_DECAL, TriBatchType.TRIBATCHTYPE_TRANSPARENT,
          TriBatchType.TRIBATCHTYPE_ADDITIVE, TriBatchType.TRIBATCHTYPE_DISTORTION
        ];
        const areas = [];
        for (let t = 0; t < types.length; t++)
        {
          const type = types[t];
          const meshAreas = [];
          // We are purposely ignoring multi-hull logic assuming shared instanced meshes are single hull only
          this.FillMeshAreaVector(meshAreas, type, extensionDna, 0, 0);
          for (let i = 0; i < meshAreas.length; i++)
          {
            const area = meshAreas[i];
            setEffectOption(area.effect, "SPACE_OBJECT_INSTANCED_ATTACHMENT", "SOIA_SHARED");
            areas.push({
              _type: "EveChildInstancedMeshes::MeshArea",
              effect: area.effect,
              batchType: type === TriBatchType.TRIBATCHTYPE_DECAL ? TriBatchType.TRIBATCHTYPE_OPAQUE : type,
              areaIndex: area.index,
              areaCount: area.count,
              alphaCutout: area.alphaCutout,
              reversed: area.reversed
            });
          }
        }
        // Carbon AddMesh (EveChildInstancedMeshes.cpp:510-565): one instance per placement offset, all with the
        // placement's part tag.
        const meshTag = perPlacementTags ? partTag.value++ : partTag.value;
        const pickingMeshIndex = sharedMeshes.value.meshes.length;
        const sharedInstances = [];
        for (let i = 0; i < placementOffsets.length; i++)
        {
          sharedInstances.push({
            _type: "EveInstancedMeshManager::StaticPerInstanceData",
            transform: placementOffsets[i],
            sphereIndex: i,
            mirrored: mat4.determinant(placementOffsets[i]) < 0,
            pickingMeshIndex,
            pickingInstanceIndex: i
          });
        }
        sharedMeshes.value.meshes.push({
          _type: "EveChildInstancedMeshes::Mesh",
          geometryPath: extensionDna.GetHullGeometryResPath(),
          castsShadow: extensionDna.CastShadow(),
          reflectionMode: extensionDna.GetReflectionMode(),
          meshIndex: 0,
          areas,
          instances: sharedInstances,
          partTags: placementOffsets.map(() => meshTag),
          sofHullName: this.editorMode ? parentDna.GetHullNames()[0] : "",
          sofLocatorSetName: this.editorMode ? placement.locatorSetName : "",
          display: true
        });
      }
      else
      {
        const instancedMesh = this.CreateInstancedMesh(instances, extensionDna.GetHullGeometryResPath());
        // A Tr2InstancedMesh starts with every area list empty; SetupShaders fills them.
        instancedMesh.transparentAreas = [];
        instancedMesh.additiveAreas = [];
        instancedMesh.distortionAreas = [];
        instancedMesh.depthAreas = [];
        this.SetupShaders(extensionDna, instancedMesh);

        const child = {
          _type: "EveChildMesh",
          name: "Instanced Hull",
          mesh: instancedMesh,
          castShadow: extensionDna.CastShadow(),
          // Set the reflectionMode based on the category
          reflectionMode: extensionDna.GetReflectionMode(),
          minScreenSize: MIN_MESH_SCREEN_SIZE,
          decals: [],
          attachments: [],
          lights: []
        };
        this.SetupDecalSets(child, extensionDna);
        // do this last so it sets all the needed shaders as instanced
        addChildMeshShaderOption(child, "SPACE_OBJECT_INSTANCED_ATTACHMENT", "SOIA_ENABLED");
        child.instanceTransforms = containerPlacementOffsets;
        if (this.editorMode)
        {
          child[GRAPH_METADATA_KEY] = {
            SofDna: extensionDna.GetDnaString(),
            SofParentHullName: parentDna.GetHullNames()[0],
            SofLocatorSetName: placement.locatorSetName
          };
        }
        layoutContainer.objects.push(child);
      }

      this.SetupAttachments(layoutContainer, extensionDna, containerPlacementOffsets, buildFlags);
    }

    if (placement.extendsBoundingSphere)
    {
      // change the bounding sphere of the parent, so clipping spheres etc will still be correct
      parent.boundingSphereCenter = updatedBoundingSphere.slice(0, 3);
      parent.boundingSphereRadius = updatedBoundingSphere[3];
      // also store the parentBounds in the dna if we have nested layouts
      extensionDna.SetParentBoundingSphere(updatedBoundingSphere);
    }
    if (placement.extendsShieldEllipsoid)
    {
      // update the space object and the dna
      parent.shapeEllipsoidCenter = updatedEllipsoid.center;
      parent.shapeEllipsoidRadius = updatedEllipsoid.radius;
      extensionDna.SetParentShapeEllipsoidInfo(updatedEllipsoid);
    }
    this.SetupInstancedMeshes(parent, extensionDna, placementOffsets);

    if (hasChildEffects)
    {
      // Finish up setting up the common data
      // Need to move the effects into the correct placement containers
      const fakeContainer = { effectChildren: [] };
      this.SetupEffects(parent, fakeContainer, extensionDna, placementOffsets, containerPlacementOffsets, buildFlags);
      // We need to place the effects under the correct containers
      for (let index = 0; index < fakeContainer.effectChildren.length; index++)
      {
        placementContainers[index % placementContainers.length].objects.push(fakeContainer.effectChildren[index]);
      }
    }

    for (let i = 0; i < placementContainers.length; i++)
    {
      if (!layoutContainerIsEmpty(placementContainers[i]))
      {
        layoutContainer.objects.push(placementContainers[i]);
      }
    }

    if (placement.isInstanced)
    {
      this.SetupLocatorSets(parent, extensionDna, placementOffsets);
    }
    // setup nested layout
    this.SetupLayout(parent, layoutContainer, sharedMeshes, armorDamageEffectCache, extensionDna, placementOffsets,
      containerPlacementOffsets, partTag, perPlacementTags);

    CcpLog.CCP_LOGNOTICE("Creating %s extensions on %d places", placement.isInstanced ? " instanced" : "", locators.length);
  }

  /**
   * Emits Carbon's ship-only booster graph and booster locator records.
   *
   * @adapted Pushes plain booster effects, trails, locators and the booster and trail records Carbon's Add calls
   *   derive (EveBoosterSet2.cpp:770-814) instead of populating live sets and preparing resources. Multi-hull offsets
   *   accumulate; the last hull supplies alwaysOn, and any hull can enable trails.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} ship The ship's values, which take the booster locators, the `boosters` locator set and the
   *   booster set.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  SetupBoosters(ship, dna)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupBoosters");
    try
    {
      if (dna.GetHullBoosterCount() === 0) return;
      const race = dna.GetRaceBoosterData();

      let alwaysOn = false;
      let hasTrails = false;
      let locatorIndex = 0;
      const lightOffset = race.lightOffset;
      const singleBoosters = [];
      const trailData = [];
      const boosterLocators = [];
      const hullOffset = [0, 0, 0];
      // Fix (EveSOF.cpp:2974-3013, EveBoosterSet2.cpp:770-801; Carbon known defect CE-373): Carbon sets the set's data,
      // effects, glow and trail again for each hull, so only the last booster hull keeps its flares and trails; ours
      // builds one set whose flares and trails cover every booster locator.
      for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
      {
        const hull = dna.GetHullBoosterData(hullIndex);
        alwaysOn = hull.alwaysOn;
        hasTrails ||= hull.hasTrails;
        for (let i = 0; i < hull.items.length; i++)
        {
          const item = hull.items[i];
          // TriMatrixTranslate (EveSOF.cpp:3037): the hull offset is added to the translation.
          const transform = Array.from(item.transform);
          transform[12] += hullOffset[0];
          transform[13] += hullOffset[1];
          transform[14] += hullOffset[2];
          ship.locators.push({ _type: "EveLocator2", name: `locator_booster_${++locatorIndex}`, transform });

          const scaling = vec3.create();
          const rotation = quat.create();
          const position = vec3.create();
          mat4.decomposeCarbon(item.transform, rotation, position, scaling);
          position[0] += hullOffset[0];
          position[1] += hullOffset[1];
          position[2] += hullOffset[2];
          boosterLocators.push({
            _type: "Locator",
            position: Array.from(position),
            direction: Array.from(rotation),
            // Fix (EveSOF.cpp:3036-3040; Carbon known defect CE-372): Carbon decomposes the booster's scaling and
            // never gives it to the locator, so every "boosters" locator has scale (0, 0, 0); ours takes the scaling.
            scale: Array.from(scaling),
            boneIndex: -1,
            partTag: NO_PART_TAG
          });
          const scale = boosterScale(transform);
          singleBoosters.push({
            _type: "EveBoosterSet2::SingleBoosterData",
            transform,
            functionality: Array.from(item.functionality),
            lightPosition: boosterLightPosition(transform, lightOffset),
            lightRadius: scale * item.lightScale,
            lightPhase: GenerateBoosterLightPhase(),
            atlasIndex0: item.atlasIndex0 >>> 0,
            atlasIndex1: item.atlasIndex1 >>> 0
          });
          // Add takes the item's hasTrail (EveSOF.cpp:3038, EveBoosterSet2.cpp:792-800).
          if (item.hasTrail)
          {
            // EveBoosterSet2.cpp:797-800: the trail starts half a unit back along the booster axis.
            const offset = transform.slice();
            offset[12] -= offset[8] * 0.5;
            offset[13] -= offset[9] * 0.5;
            offset[14] -= offset[10] * 0.5;
            trailData.push({ _type: "EveTrailsSet::SingleTrailData", transform: offset, size: scale });
          }
        }
        addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
      }
      mergeToLocatorSet(ship, { _type: "EveLocatorSets", name: "boosters", locators: boosterLocators });

      ship.boosters = {
        _type: "EveBoosterSet2",
        ...this.CreateBoosterSettings(race, hasTrails, trailData),
        alwaysOn,
        _singleBoosters: singleBoosters
      };
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * The booster effect for one level of detail: the race's booster shape, colours and textures over the hull's own
   * parameters, as plain values.
   *
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} rdata The race's booster data.
   * @param {string} lodOption The BOOSTER_LOD option's value.
   * @param {string} [effectPath] The effect path; BoosterVolumetric.fx by default (EveSOF.h:149).
   * @param {Map<string, ArrayLike<number>|number>} [parameters] The hull's parameters, which win over the race's; none
   *   by default.
   * @returns {object} The Tr2Effect values.
   * @carbon
   */
  CreateBoosterEffect(rdata, lodOption, effectPath = "res:/Graphics/Effect/Managed/Space/Booster/BoosterVolumetric.fx",
    parameters = new Map())
  {
    const constParameters = [];
    // Tr2Effect::AddParameterVector4 and AddParameterFloat (Tr2Effect.cpp:484-512): a name already present is not
    // added again, so the hull's parameter wins over the race's; a float fills all four components.
    const add = (name, value) => {
      if (constParameters.some(parameter => parameter.name === name)) return;
      const vector = Array.isArray(value) || ArrayBuffer.isView(value)
        ? Array.from(value)
        : [ value, value, value, value ];
      constParameters.push({ _type: "Tr2ConstantEffectParameter", name, value: vector });
    };
    for (const [ name, value ] of parameters) add(name, value);
    add("NoiseSpeed0", rdata.shape0.noiseSpeed);
    add("NoiseAmplitudeStart0", rdata.shape0.noiseAmplitureStart);
    add("NoiseAmplitudeEnd0", rdata.shape0.noiseAmplitureEnd);
    add("NoiseFrequency0", rdata.shape0.noiseFrequency);
    add("Color0", rdata.shape0.color);
    add("NoiseSpeed1", rdata.shape1.noiseSpeed);
    add("NoiseAmplitudeStart1", rdata.shape1.noiseAmplitureStart);
    add("NoiseAmplitudeEnd1", rdata.shape1.noiseAmplitureEnd);
    add("Color1", rdata.shape1.color);
    add("WarpNoiseSpeed0", rdata.warpShape0.noiseSpeed);
    add("WarpNoiseAmplitudeStart0", rdata.warpShape0.noiseAmplitureStart);
    add("WarpNoiseAmplitudeEnd0", rdata.warpShape0.noiseAmplitureEnd);
    add("WarpNoiseFrequency0", rdata.warpShape0.noiseFrequency);
    add("WarpColor0", rdata.warpShape0.color);
    add("WarpNoiseSpeed1", rdata.warpShape1.noiseSpeed);
    add("WarpNoiseAmplitudeStart1", rdata.warpShape1.noiseAmplitureStart);
    add("WarpNoiseAmplitudeEnd1", rdata.warpShape1.noiseAmplitureEnd);
    add("WarpColor1", rdata.warpShape1.color);
    add("ShapeAtlasSize", [rdata.shapeAtlasHeight, rdata.shapeAtlasCount, 0, 0]);
    add("BoosterScale", rdata.scale);

    return {
      _type: "Tr2Effect",
      effectFilePath: effectPath,
      options: [ { _type: "Tr2ShaderOption", name: "BOOSTER_LOD", value: lodOption } ],
      constParameters,
      parameters: [],
      resources: [
        { _type: "TriTextureParameter", name: "ShapeMap", resourcePath: rdata.shapeAtlasResPath },
        { _type: "TriTextureParameter", name: "GradientMap0", resourcePath: rdata.gradient0ResPath },
        { _type: "TriTextureParameter", name: "GradientMap1", resourcePath: rdata.gradient1ResPath },
        { _type: "TriTextureParameter", name: "NoiseMap", resourcePath: "res:/Texture/Global/noise32cube_volume.dds" }
      ],
      samplerOverrides: []
    };
  }

  /**
   * Emits booster appearance settings without hull placements or locators.
   * Shared by full construction and race-only updates; trail ownership stays
   * with the hull and callers retain live trail history during updates.
   * @param {object} race Prepared race booster data.
   * @param {boolean} hasTrails Whether the hull owns a trail set.
   * @param {Array<object>} [trailData=[]] The trail set's EveTrailsSetSingleTrailData records.
   * @returns {object} Booster appearance values.
   * @internal
   */
  CreateBoosterSettings(race, hasTrails, trailData = [])
  {
    const effect = this.CreateBoosterEffect(race, "BOOSTER_LOD_HIGH");
    const effectFar = this.CreateBoosterEffect(race, "BOOSTER_LOD_LOW");
    const glows = createGlow();

    let trails = null;
    if (hasTrails)
    {
      const trailEffect = {
        _type: "Tr2Effect",
        effectFilePath: "res:/Graphics/Effect/Managed/Space/Booster/VolumetricTrails.fx",
        options: [],
        constParameters: [
          { _type: "Tr2ConstantEffectParameter", name: "TrailSize", value: Array.from(race.trailSize) },
          { _type: "Tr2ConstantEffectParameter", name: "TrailColor", value: Array.from(race.trailColor) }
        ],
        parameters: [],
        resources: [],
        samplerOverrides: []
      };
      trails = {
        _type: "EveTrailsSet",
        // Carbon: trail->SetMeshResPath(g_volumetricTrailPath) (EveSOF.cpp:3007).
        geometryResPath: this.volumetricTrailPath,
        effect: trailEffect,
        trailData
      };
    }

    return {
      glowScale: Number(race.glowScale ?? 1),
      glowColor: arrayValue(race.glowColor, [0, 0, 0, 0]),
      warpGlowColor: arrayValue(race.warpGlowColor, [0, 0, 0, 0]),
      symHaloScale: Number(race.symHaloScale ?? 1),
      haloScaleX: Number(race.haloScaleX ?? 1),
      haloScaleY: Number(race.haloScaleY ?? 1),
      haloColor: arrayValue(race.haloColor, [0, 0, 0, 0]),
      warpHaloColor: arrayValue(race.warpHaloColor, [0, 0, 0, 0]),
      lightOffset: Number(race.lightOffset ?? 0),
      lightFlickerAmplitude: Number(race.lightFlickerAmplitude ?? 0),
      lightFlickerFrequency: Number(race.lightFlickerFrequency ?? 0),
      lightRadius: Number(race.lightRadius ?? 0),
      lightColor: arrayValue(race.lightColor, [0, 0, 0, 0]),
      lightWarpRadius: Number(race.lightWarpRadius ?? 0),
      lightWarpColor: arrayValue(race.lightWarpColor, [0, 0, 0, 0]),
      effect,
      effectFar,
      glows,
      trails
    };
  }

  /**
   * Emits the child-graph booster set into a placement container (Carbon
   * EveSOF::SetupChildBoosters, EveSOF.cpp:3069-3150): first-hull
   * driveName/effectPath/parameter/texture overrides with the
   * EveChildBoosterSet defaults as fallback, the LOD effect pair, one glow
   * sprite set, and every hull's items with the cumulative multi-hull
   * offset. Quad-renderer registration and PrepareResources are engine
   * realizations; the booster set node carries everything else.
   *
   * @adapted Pushes the child booster set as plain values for later hydration and resource preparation, with the
   *   booster records EveChildBoosterSet::Add derives (EveChildBoosterSet.cpp:162-176). The first hull supplies the
   *   drive name, shader path, parameter and texture overrides for the whole set; all hulls contribute items.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} child The placement container's values, whose `objects` take the booster set.
   * @param {EveSOFDNA} dna The part's DNA.
   * @carbon
   */
  SetupChildBoosters(child, dna)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupChildBoosters");
    try
    {
      if (dna.GetHullBoosterCount() === 0) return;
      const race = dna.GetRaceBoosterData();
      const hull0 = dna.GetHullBoosterData(0);

      // EveChildBoosterSet.DEFAULT_DRIVE_NAME / DEFAULT_EFFECT_PATH
      // (EveChildBoosterSet.h:94-96); SOF stays import-free of trinity.
      const driveName = hull0.driveName || "ThrustMain";
      const effectPath = hull0.effectPath ||
        "res:/Graphics/Effect/Managed/Space/Booster/ChildBoosterVolumetric.fx";
      const effect = this.CreateBoosterEffect(race, "BOOSTER_LOD_HIGH", effectPath, hull0.parameters);
      const effectFar = this.CreateBoosterEffect(race, "BOOSTER_LOD_LOW", effectPath, hull0.parameters);
      for (const [ name, texture ] of hull0.textures)
      {
        setResourceTexture2D(effect, name, texture.resFilePath);
        setResourceTexture2D(effectFar, name, texture.resFilePath);
      }

      const glows = createGlow();

      // EveSOF.cpp:3123-3147 supplies the glow set before adding boosters. Record each
      // EveSpriteSet::Add as values so hydration preserves its authored blink seed.
      const flares = {
        Add__Blink(position, blinkRate, blinkPhase, minScale, maxScale, falloff, color, warpColor)
        {
          glows.sprites.push({
            _type: "EveSpriteSetItem", position: Array.from(position), blinkRate, blinkPhase,
            minScale, maxScale, falloff, color: Array.from(color), warpColor: Array.from(warpColor), boneIndex: 0
          });
        }
      };
      const lightOffset = race.lightOffset;
      const singleBoosters = [];
      const hullOffset = [0, 0, 0];
      for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
      {
        const hull = dna.GetHullBoosterData(hullIndex);
        for (let i = 0; i < hull.items.length; i++)
        {
          const item = hull.items[i];
          // TriMatrixTranslate (EveSOF.cpp:3133): the hull offset is added to the translation.
          const transform = Array.from(item.transform);
          transform[12] += hullOffset[0];
          transform[13] += hullOffset[1];
          transform[14] += hullOffset[2];
          // EveChildBoosterSet::Add (EveChildBoosterSet.cpp:162-176).
          singleBoosters.push({
            _type: "EveChildBoosterSet::SingleBoosterData",
            transform,
            lightPosition: boosterLightPosition(transform, lightOffset),
            lightRadius: boosterScale(transform) * item.lightScale,
            lightPhase: GenerateBoosterLightPhase(),
            atlasIndex0: item.atlasIndex0 >>> 0,
            atlasIndex1: item.atlasIndex1 >>> 0,
            wavePhase: carbonRandom.triFloatRandom01()
          });
          // EveChildBoosterSet.cpp:173-181, EveBoosterUtilities.cpp:121,158-160 draw
          // light, wave and the shared flare seed before moving to the next item.
          CreateBoosterFlares(flares, transform, race);
        }
        addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
      }

      child.objects.push({
        _type: "EveChildBoosterSet",
        name: "Boosters",
        driveName,
        glowScale: Number(race.glowScale ?? 1),
        glowColor: arrayValue(race.glowColor, [0, 0, 0, 0]),
        warpGlowColor: arrayValue(race.warpGlowColor, [0, 0, 0, 0]),
        symHaloScale: Number(race.symHaloScale ?? 1),
        haloScaleX: Number(race.haloScaleX ?? 1),
        haloScaleY: Number(race.haloScaleY ?? 1),
        haloColor: arrayValue(race.haloColor, [0, 0, 0, 0]),
        warpHaloColor: arrayValue(race.warpHaloColor, [0, 0, 0, 0]),
        lightOffset,
        lightFlickerAmplitude: Number(race.lightFlickerAmplitude ?? 0),
        lightFlickerFrequency: Number(race.lightFlickerFrequency ?? 0),
        lightRadius: Number(race.lightRadius ?? 0),
        lightColor: arrayValue(race.lightColor, [0, 0, 0, 0]),
        lightWarpRadius: Number(race.lightWarpRadius ?? 0),
        lightWarpColor: arrayValue(race.lightWarpColor, [0, 0, 0, 0]),
        effect,
        effectFar,
        glows,
        _singleBoosters: singleBoosters
      });
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Normalizes a synchronous controller or model-curve resource result: the
   * document resMan loaded (`_ResolveResources`) or a configured resolver's.
   * Unresolved or incompatible roots return null with diagnostics; malformed
   * descriptors and Promises throw.
   *
   * @param {string} path The resource's res path.
   * @param {string} role `controller`, `modelRotationCurve` or `modelTranslationCurve`, which selects the interface
   *   the root must implement.
   * @returns {object|null} A `{ kind, fields, raw, values }` descriptor, or null when unresolved or of the wrong type.
   * @throws {TypeError} If the resolver returns a promise or a malformed descriptor.
   */
  _resolveObjectResource(path, role)
  {
    let descriptor = this._objectResourceResolver(String(path ?? ""), { role });
    if (descriptor && typeof descriptor.then === "function")
    {
      throw new TypeError("EveSOF object resource resolver must be synchronous");
    }
    if (descriptor === null || descriptor === undefined)
    {
      // Carbon: controllers log "controller resource file %s is invalid!"
      // (EveSOF.cpp:2263); model curves skip silently (1896-1919).
      this._buildDiagnostics.push({
        code: "unresolved-object-resource",
        reason: "not-resolved",
        role,
        path: String(path ?? "")
      });
      return null;
    }
    if (!descriptor || typeof descriptor !== "object")
    {
      throw new TypeError("EveSOF object resource resolver must return an object descriptor or null");
    }
    if (IsModelValuesRoot(descriptor)) descriptor = { values: descriptor };
    let kind = descriptor.kind;
    let values = null;
    if (descriptor.values !== undefined)
    {
      if (!IsModelValuesRoot(descriptor.values))
      {
        throw new TypeError("EveSOF object values descriptor requires a self-describing root with _type");
      }
      values = descriptor.values;
      kind = values._type;
    }
    if (typeof kind !== "string" || kind.length === 0)
    {
      throw new TypeError("EveSOF object resource descriptor requires a root kind");
    }
    // Carbon loads these roles through typed LoadObject calls, so a root that
    // does not implement the role's interface never attaches: controllers log
    // and skip (EveSOF.cpp:2263); model curves skip (1896-1919).
    const gate = OBJECT_RESOURCE_ROLE_GATES[role];
    if (gate && !gate.kinds.has(kind) && !descriptorClaimsInterface(descriptor, gate.interfaceName))
    {
      this._buildDiagnostics.push({
        code: "object-resource-wrong-type",
        role,
        path: String(path ?? ""),
        kind,
        expected: gate.interfaceName
      });
      return null;
    }
    return {
      kind,
      fields: descriptor.fields && typeof descriptor.fields === "object" ? descriptor.fields : {},
      raw: descriptor.raw && typeof descriptor.raw === "object" ? descriptor.raw : {},
      values
    };
  }

  /**
   * A resolved resource as plain values: a new copy of its values, whose `_id`/`_ref` labels become object
   * identity, or of its kind and fields, with any raw fields over them.
   *
   * @param {object} descriptor The descriptor `_resolveObjectResource` returned.
   * @returns {object} The resource's values.
   */
  _addObjectResource(descriptor)
  {
    if (!descriptor.values)
    {
      return { _type: descriptor.kind, ...cloneFields(descriptor.fields), ...cloneValue(descriptor.raw) };
    }
    return Object.assign(ResolveValuesIdentity(descriptor.values), cloneValue(descriptor.raw));
  }

  /**
   * Emits the currently maintained Carbon attachment stages in source order.
   *
   * @adapted Pushes plain values in Carbon's stage order. Banners go to an owner with `externalParameters`, where
   *   Carbon casts the owner's root to EveSpaceObject2 (EveSOF.cpp:539). The sprite and sprite-line effect is made
   *   per call, where Carbon's is an EveSOF member made in its constructor (EveSOF.cpp:137-140).
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {?object} obj The attachment owner's fields, which take the attachments and lights, and, when it
   *   has `externalParameters`, the banners; null for none.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each attachment is repeated under.
   * @param {number} buildFlags The owner's `EveSOFDataHull.BuildFilter` value; an instanced placement turns skinning
   *   off.
   * @carbon
   */
  SetupAttachments(obj, dna, offsets, buildFlags)
  {
    if (obj === null)
    {
      return;
    }
    this._spriteSetEffect = {
      _type: "Tr2Effect",
      effectFilePath: "res:/graphics/effect/managed/space/spaceobject/fx/blinkinglightspool.fx",
      constParameters: [],
      parameters: [],
      resources: []
    };
    this.SetupSpriteSets(obj, dna, offsets, buildFlags);
    this.SetupSpotlightSets(obj, dna, offsets, buildFlags);
    this.SetupPlaneSets(obj, dna, offsets, buildFlags);
    this.SetupSpriteLineSets(obj, dna, offsets, buildFlags);
    this.SetupHazeSets(obj, dna, offsets, buildFlags);

    if (Array.isArray(obj.externalParameters))
    {
      if (dna.UsingSof6()) this.SetupBannerSets(obj, dna, offsets);
      else this.SetupBanners(obj, dna, offsets);
    }

    this.SetupLights(obj, dna, offsets);
  }

  /**
   * Emits visible EveSpriteSet attachments and their SOF6 lights.
   *
   * @adapted Pushes plain sprite and light values without resource acquisition or set rebuilding, with the sprite
   *   effect SetupAttachments makes per call. Light timestamps use the injected buildTime.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The attachment owner's fields, whose `attachments` take the sprite sets.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each sprite is repeated under.
   * @param {number} buildFlags The owner's `EveSOFDataHull.BuildFilter` value; an instanced placement turns skinning
   *   off.
   * @carbon
   */
  SetupSpriteSets(obj, dna, offsets, buildFlags)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupSpriteSets");
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const spriteSets = dna.GetHullSpriteSets(hullIndex);
      for (let i = 0; i < spriteSets.length; i++)
      {
        const set = spriteSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) continue;
        const sprites = [];
        const lights = [];
        let index = 0;
        for (let j = 0; j < offsets.length; j++)
        {
          const offset = offsets[j];
          const offsetMatrix = arrayValue(offset, identityMatrix());
          for (let k = 0; k < set.items.length; k++)
          {
            const item = set.items[k];
            const sourceColor = dna.GetColorSet()[item.colorType];
            if (!sourceColor) continue;
            let color = Array.from(sourceColor, value => Number(value) * Number(item.intensity ?? 1));
            const position = vec3.transformMat4(
              vec3.create(),
              [
                item.position[0] + hullOffset[0],
                item.position[1] + hullOffset[1],
                item.position[2] + hullOffset[2]
              ],
              offsetMatrix
            );
            if (dna.UsingSof6()) color = saturateColor(color, item.saturation);

            sprites.push({
              _type: "EveSpriteSetItem",
              blinkPhase: Number(item.blinkPhase ?? 0),
              blinkRate: Number(item.blinkRate ?? 0.1),
              boneIndex: Number(item.boneIndex ?? 0),
              falloff: Number(item.falloff ?? 0),
              maxScale: Number(item.maxScale ?? 10),
              minScale: Number(item.minScale ?? 1),
              position: vec3Values(position),
              color
            });

            if (dna.UsingSof6())
            {
              if (item.light)
              {
                const lightColor = saturateColor(color, item.light.saturation);
                lights.push({
                  _type: "EveSpriteLight",
                  lightData: {
                    position: [
                      item.light.translation[0] + position[0],
                      item.light.translation[1] + position[1],
                      item.light.translation[2] + position[2]
                    ],
                    rotation: arrayValue(item.light.rotation, [0, 0, 0, 1]),
                    color: lightColor,
                    radius: Number(item.light.outerScaleMultiplier ?? 2),
                    innerRadius: Number(item.light.innerScaleMultiplier ?? 1),
                    brightness: Number(item.light.intensity ?? 1),
                    noiseAmplitude: Number(item.light.noiseAmplitude ?? 0),
                    noiseFrequency: Number(item.light.noiseFrequency ?? 1),
                    noiseOctaves: Number(item.light.noiseOctaves ?? 1),
                    boneIndex: Number(item.boneIndex ?? 0),
                    flags: 1,
                    startTime: this.buildTime,
                    isVolumetric: false
                  },
                  blinkPhase: Number(item.blinkPhase ?? 0),
                  blinkRate: Number(item.blinkRate ?? 0.1),
                  minScale: Number(item.minScale ?? 1),
                  maxScale: Number(item.maxScale ?? 10),
                  index,
                  lightProfilePath: String(item.light.lightProfilePath ?? "")
                });
              }
              index++;
            }
          }
        }
        obj.attachments.push({
          _type: "EveSpriteSet",
          effect: this._spriteSetEffect,
          skinned: set.skinned === true && buildFlags !== EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT,
          sprites,
          lights
        });
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon spotlight geometry, effects, and authored SOF6 light descriptors.
   *
   * @adapted Pushes plain effect, texture, spotlight and light values instead of constructing and rebuilding
   *   attachments. Light timestamps use buildTime.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The attachment owner's fields, whose `attachments` take the spotlight sets.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each spotlight is repeated under.
   * @param {number} buildFlags The owner's `EveSOFDataHull.BuildFilter` value; an instanced placement turns skinning
   *   off.
   * @carbon
   */
  SetupSpotlightSets(obj, dna, offsets, buildFlags)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupSpotlightSets");
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const spotlightSets = dna.GetHullSpotlightSets(hullIndex);
      for (let i = 0; i < spotlightSets.length; i++)
      {
        const set = spotlightSets[i];
        if (dna.UsingSof6()
          && !dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) continue;

        const coneEffect = {
          _type: "Tr2Effect",
          effectFilePath: "res:/graphics/effect/managed/space/spaceobject/fx/spotlightconepool.fx",
          constParameters: [{
            _type: "Tr2ConstantEffectParameter",
            name: "zOffset",
            value: Array(4).fill(Number(set.zOffset ?? 0))
          }],
          parameters: [],
          resources: [{
            _type: "TriTextureParameter",
            name: "TextureMap",
            resourcePath: String(set.coneTextureResPath ?? "")
          }]
        };
        const glowEffect = {
          _type: "Tr2Effect",
          effectFilePath: "res:/graphics/effect/managed/space/spaceobject/fx/spotlightglowpool.fx",
          constParameters: [],
          parameters: [],
          resources: [{
            _type: "TriTextureParameter",
            name: "TextureMap",
            resourcePath: String(set.glowTextureResPath ?? "")
          }]
        };
        const spotlightItems = [];
        const lights = [];
        let index = 0;

        for (let j = 0; j < offsets.length; j++)
        {
          const offset = offsets[j];
          const offsetMatrix = arrayValue(offset, identityMatrix());
          for (let k = 0; k < set.items.length; k++)
          {
            const item = set.items[k];
            let coneColor;
            let flareColor;
            let spriteColor;
            let lightColor;
            if (dna.UsingSof6())
            {
              lightColor = dna.GetColorSet()[item.colorType];
              if (!lightColor) continue;
              coneColor = multiplyColor(modifyColor(lightColor, item.saturation * 0.75, 0.5), item.coneIntensity);
              flareColor = multiplyColor(modifyColor(lightColor, item.saturation, 1), item.flareIntensity);
              spriteColor = multiplyColor(modifyColor(lightColor, item.saturation * 0.9, 0.75), item.spriteIntensity);
            }
            else
            {
              const faction = dna.GetFactionSpotlightSetData(item.groupIndex);
              if (!faction) continue;
              coneColor = multiplyColor(faction.coneColor, item.coneIntensity);
              flareColor = multiplyColor(faction.flareColor, item.flareIntensity);
              spriteColor = multiplyColor(faction.spriteColor, item.spriteIntensity);
              lightColor = faction.coneColor;
            }

            const transform = arrayValue(item.transform, identityMatrix());
            mat4.multiply(
              transform,
              mat4.fromTranslation(mat4.create(), hullOffset),
              transform
            );
            mat4.multiply(transform, offsetMatrix, transform);
            // Fix (EveSOF.cpp:1120-1121; Carbon known defect CE-356): Carbon composes the hull offset into the
            // transform, then adds it to the translation again with TriMatrixTranslate, so a later hull's spotlights
            // sit one hull offset too far; ours applies it once.

            spotlightItems.push({
              _type: "EveSpotlightSetItem",
              boneIndex: Number(item.boneIndex ?? 0),
              boosterGainInfluence: item.boosterGainInfluence === true,
              coneColor,
              flareColor,
              spriteColor,
              spriteScale: arrayValue(item.spriteScale, [1, 1, 1]),
              transform
            });

            if (dna.UsingSof6())
            {
              if (item.light)
              {
                const position = vec3.create();
                const rotation = quat.create();
                const scaling = vec3.create();
                mat4.decomposeMirrorAware(transform, rotation, position, scaling);
                const mirrored = scaling[0] < 0;
                const scale = Array.from(scaling, Math.abs);
                const angle = scale[2] > 0
                  ? Math.atan(Math.max(scale[0], scale[1]) / (2 * scale[2])) * 180 / Math.PI
                  : 0;
                const localPosition = vec3.clone(arrayValue(item.light.translation, [0, 0, 0]));
                if (mirrored) localPosition[0] = -localPosition[0];
                vec3.transformQuat(localPosition, localPosition, rotation);
                vec3.add(localPosition, localPosition, position);
                lights.push({
                  _type: "EveSpotlightLight",
                  lightData: {
                    position: Array.from(localPosition),
                    rotation: Array.from(rotation),
                    color: saturateColor(lightColor, item.saturation * item.light.saturation),
                    innerAngle: Number(item.light.innerAngleMultiplier ?? 0.5) * angle,
                    outerAngle: Number(item.light.outerAngleMultiplier ?? 1) * angle,
                    innerRadius: Number(item.light.innerScaleMultiplier ?? 1) * scale[2],
                    radius: Number(item.light.outerScaleMultiplier ?? 1) * scale[2],
                    brightness: Number(item.light.intensity ?? 1) * Number(item.coneIntensity ?? 0),
                    noiseAmplitude: Number(item.light.noiseAmplitude ?? 0),
                    noiseFrequency: Number(item.light.noiseFrequency ?? 1),
                    noiseOctaves: Number(item.light.noiseOctaves ?? 1),
                    texturePath: String(item.light.lightProfilePath ?? ""),
                    boneIndex: Number(item.boneIndex ?? 0),
                    flags: 1,
                    startTime: this.buildTime,
                    isVolumetric: false
                  },
                  index,
                  lightProfilePath: String(item.light.lightProfilePath ?? ""),
                  boosterGainInfluence: item.boosterGainInfluence === true
                });
              }
              index++;
            }
          }
        }

        obj.attachments.push({
          _type: "EveSpotlightSet",
          coneEffect,
          glowEffect,
          lights,
          skinned: set.skinned === true && buildFlags !== EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT,
          spotlightItems
        });
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon plane-set effects, items, and authored SOF6 lights.
   *
   * @adapted Pushes plain plane, effect, texture and light values; the texture parameters sit in the effect and in
   *   the set, one object in both places. No effect updates or set rebuilding. Light timestamps use the injected
   *   buildTime.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The attachment owner's fields, whose `attachments` take the plane sets.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each plane is repeated under.
   * @param {number} buildFlags The owner's `EveSOFDataHull.BuildFilter` value; an instanced placement turns skinning
   *   off.
   * @carbon
   */
  SetupPlaneSets(obj, dna, offsets, buildFlags)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupPlaneSets");
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const planeSets = dna.GetHullPlaneSets(hullIndex);
      for (let i = 0; i < planeSets.length; i++)
      {
        const set = planeSets[i];
        if (dna.UsingSof6()
          && !dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) continue;
        const skinned = set.skinned === true && buildFlags !== EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT;
        const resources = [];
        let imageMap = null;
        let pickBufferID = 0;
        if (set.usage === EveSOFDataHullPlaneSet.Usage.USAGE_SPACE_VIDEO)
        {
          imageMap = {
            _type: "TriTextureParameter",
            name: "ImageMap",
            resourcePath: "dynamic:/inspacevideos"
          };
          resources.push(imageMap);
        }
        else if (set.usage === EveSOFDataHullPlaneSet.Usage.USAGE_HANGAR_VIDEO)
        {
          imageMap = {
            _type: "TriTextureParameter",
            name: "ImageMap",
            resourcePath: "dynamic:/hangarvideos"
          };
          resources.push(imageMap);
          pickBufferID = 100;
        }
        const layerMap1 = {
          _type: "TriTextureParameter",
          name: "Layer1Map",
          resourcePath: String(set.layer1MapResPath ?? "")
        };
        const layerMap2 = {
          _type: "TriTextureParameter",
          name: "Layer2Map",
          resourcePath: String(set.layer2MapResPath ?? "")
        };
        const maskMap = {
          _type: "TriTextureParameter",
          name: "MaskMap",
          resourcePath: String(set.maskMapResPath ?? "")
        };
        resources.push(layerMap1, layerMap2, maskMap);
        const planeData = [
          set.usage === EveSOFDataHullPlaneSet.Usage.USAGE_HAZE ? 1 : 0,
          Number(set.atlasSize ?? 1),
          Math.floor(set.atlasAspectRatio[0]),
          Math.floor(set.atlasAspectRatio[1])
        ];
        const effect = {
          _type: "Tr2Effect",
          effectFilePath: getPlaneSetEffectPath(set.usage, skinned),
          constParameters: [{
            _type: "Tr2ConstantEffectParameter",
            name: "PlaneData",
            value: planeData
          }],
          parameters: [],
          resources
        };

        const planes = [];
        const lights = [];
        let usesLightParameters = false;
        let index = 0;
        for (let j = 0; j < offsets.length; j++)
        {
          const offset = offsets[j];
          const offsetMatrix = arrayValue(offset, identityMatrix());
          for (let k = 0; k < set.items.length; k++)
          {
            const item = set.items[k];
            const transform = mat4.fromRotationTranslationScale(
              mat4.create(),
              item.rotation,
              [
                item.position[0] + hullOffset[0],
                item.position[1] + hullOffset[1],
                item.position[2] + hullOffset[2]
              ],
              [1, 1, 1]
            );
            mat4.multiply(transform, offsetMatrix, transform);
            const position = vec3.create();
            const rotation = quat.create();
            const ignoredScale = vec3.create();
            mat4.decomposeMirrorAware(transform, rotation, position, ignoredScale);

            let color;
            if (dna.UsingSof6())
            {
              const sourceColor = dna.GetColorSet()[item.colorType];
              if (!sourceColor) continue;
              color = saturateColor(multiplyColor(sourceColor, item.intensity), item.saturation);
            }
            else
            {
              color = vec4Values(item.color);
              const faction = dna.GetFactionPlaneSetData(item.groupIndex);
              if (faction) color = arrayValue(faction.color, [0, 0, 0, 0]);
            }

            const blinkData = [
              item.blinkRate,
              item.blinkPhase,
              item.dutyCycle,
              item.blinkMode
            ];
            planes.push({
              _type: "EvePlaneSetItem",
              boneIndex: item.boneIndex,
              color,
              layer1Scroll: vec4Values(item.layer1Scroll),
              layer1Transform: vec4Values(item.layer1Transform),
              layer2Scroll: vec4Values(item.layer2Scroll),
              layer2Transform: vec4Values(item.layer2Transform),
              maskAtlasID: Number(item.maskMapAtlasIndex ?? 0) >>> 0,
              position: vec3Values(position),
              rotation: vec4Values(rotation),
              scaling: vec3Values(item.scaling),
              blinkData
            });

            if (dna.UsingSof6())
            {
              if (item.lights.length) usesLightParameters = true;
              const maxScale = Math.max(item.scaling[0], item.scaling[1], item.scaling[2]);
              for (let n = 0; n < item.lights.length; n++)
              {
                const light = item.lights[n];
                const lightRotation = quat.normalize(
                  quat.create(),
                  quat.multiply(
                    quat.create(),
                    rotation,
                    light.rotation
                  )
                );
                const lightPosition = vec3.transformQuat(
                  vec3.create(),
                  light.translation,
                  rotation
                );
                vec3.add(lightPosition, lightPosition, position);
                lights.push({
                  _type: "EvePlaneLight",
                  lightData: {
                    position: Array.from(lightPosition),
                    rotation: Array.from(lightRotation),
                    color: saturateColor(color, light.saturation),
                    radius: Number(light.outerScaleMultiplier ?? 2) * maxScale,
                    innerRadius: Number(light.innerScaleMultiplier ?? 1) * maxScale,
                    brightness: Number(light.intensity ?? 1),
                    noiseAmplitude: Number(light.noiseAmplitude ?? 0),
                    noiseFrequency: Number(light.noiseFrequency ?? 1),
                    noiseOctaves: Number(light.noiseOctaves ?? 1),
                    boneIndex: Number(item.boneIndex ?? -1),
                    flags: 1,
                    startTime: this.buildTime,
                    isVolumetric: false
                  },
                  saturation: Number(light.saturation ?? 1),
                  index,
                  lightProfilePath: String(light.lightProfilePath ?? ""),
                  fadeType: item.blinkMode,
                  blinkPhase: item.blinkPhase,
                  blinkRate: item.blinkRate
                });
              }
              index++;
            }
          }
        }
        obj.attachments.push({
          _type: "EvePlaneSet",
          effect,
          lights,
          pickBufferID,
          planes,
          skinned,
          imageMapParameter: usesLightParameters ? imageMap : null,
          layerMap1Parameter: usesLightParameters ? layerMap1 : null,
          layerMap2Parameter: usesLightParameters ? layerMap2 : null,
          maskMapParameter: usesLightParameters ? maskMap : null
        });
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon sprite-line geometry and authored SOF6 per-sprite lights.
   *
   * @adapted Pushes plain sprite-line and light values, stores light-profile paths instead of acquiring resources,
   *   and uses the sprite effect SetupAttachments makes per call. Light timestamps use the injected buildTime.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The attachment owner's fields, whose `attachments` take the sprite-line sets.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each sprite line is repeated under.
   * @param {number} buildFlags The owner's `EveSOFDataHull.BuildFilter` value; an instanced placement turns skinning
   *   off.
   * @carbon
   */
  SetupSpriteLineSets(obj, dna, offsets, buildFlags)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupSpriteLineSets");
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const spriteLineSets = dna.GetHullSpriteLineSets(hullIndex);
      for (let i = 0; i < spriteLineSets.length; i++)
      {
        const set = spriteLineSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) continue;
        const spriteLines = [];
        const lights = [];
        let index = 0;
        for (let j = 0; j < offsets.length; j++)
        {
          const offset = offsets[j];
          const offsetMatrix = arrayValue(offset, identityMatrix());
          for (let k = 0; k < set.items.length; k++)
          {
            const item = set.items[k];
            const sourceColor = dna.GetColorSet()[item.colorType];
            if (!sourceColor) continue;
            let color = multiplyColor(sourceColor, item.intensity);
            if (dna.UsingSof6()) color = saturateColor(color, item.saturation);

            const transform = mat4.fromRotationTranslationScale(
              mat4.create(),
              item.rotation,
              [
                item.position[0] + hullOffset[0],
                item.position[1] + hullOffset[1],
                item.position[2] + hullOffset[2]
              ],
              [1, 1, 1]
            );
            mat4.multiply(transform, offsetMatrix, transform);
            const position = vec3.create();
            const rotation = quat.create();
            const ignoredScale = vec3.create();
            mat4.decomposeMirrorAware(transform, rotation, position, ignoredScale, 1);
            const line = {
              blinkPhase: Number(item.blinkPhase ?? 0),
              blinkPhaseShift: Number(item.blinkPhaseShift ?? 0),
              blinkRate: Number(item.blinkRate ?? 0.1),
              boneIndex: Number(item.boneIndex ?? 0),
              color,
              falloff: Number(item.falloff ?? 0),
              isCircle: item.isCircle === true,
              maxScale: Number(item.maxScale ?? 10),
              minScale: Number(item.minScale ?? 1),
              position: Array.from(position),
              rotation: Array.from(rotation),
              scaling: arrayValue(item.scaling, [1, 1, 1]),
              spacing: Number(item.spacing ?? 1)
            };
            spriteLines.push({ _type: "EveSpriteLineSetItem", ...line });

            if (dna.UsingSof6())
            {
              if (item.light)
              {
                const lightColor = saturateColor(color, item.light.saturation);
                // Fix (EveSOF.cpp:1424-1427; Carbon known defect CE-28): Carbon adds the item's position to
                // GetPositions' positions, which already hold it, and multiplies the light's rotation by the item's
                // again for each sprite, so each light turns further; ours places each light at its sprite and gives
                // every light the light's rotation times the item's.
                // Carbon (row-vector): lightData.rotation * m_rotation - the light's rotation first.
                const lightRotation = Array.from(quat.normalize(
                  quat.create(),
                  quat.multiply(quat.create(), line.rotation, item.light.rotation)
                ));
                const positions = getSpriteLinePositions(line);
                for (let spriteIndex = 0; spriteIndex < positions.length; spriteIndex++)
                {
                  lights.push({
                    _type: "EveSpriteLight",
                    lightData: {
                      position: [
                        item.light.translation[0] + positions[spriteIndex][0],
                        item.light.translation[1] + positions[spriteIndex][1],
                        item.light.translation[2] + positions[spriteIndex][2]
                      ],
                      rotation: lightRotation,
                      color: lightColor,
                      radius: Number(item.light.outerScaleMultiplier ?? 2),
                      innerRadius: Number(item.light.innerScaleMultiplier ?? 1),
                      brightness: Number(item.light.intensity ?? 1),
                      noiseAmplitude: Number(item.light.noiseAmplitude ?? 0),
                      noiseFrequency: Number(item.light.noiseFrequency ?? 1),
                      noiseOctaves: Number(item.light.noiseOctaves ?? 1),
                      boneIndex: Number(item.boneIndex ?? 0),
                      flags: 1,
                      startTime: this.buildTime,
                      isVolumetric: false
                    },
                    blinkPhase: Number(item.blinkPhase ?? 0) + Number(item.blinkPhaseShift ?? 0) * spriteIndex,
                    blinkRate: Number(item.blinkRate ?? 0.1),
                    minScale: Number(item.minScale ?? 1),
                    maxScale: Number(item.maxScale ?? 10),
                    index,
                    lightProfilePath: String(item.light.lightProfilePath ?? "")
                  });
                }
              }
              index++;
            }
          }
        }
        obj.attachments.push({
          _type: "EveSpriteLineSet",
          effect: this._spriteSetEffect,
          lights,
          skinned: set.skinned === true && buildFlags !== EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT,
          spriteLines
        });
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon haze geometry and authored SOF6 point-light descriptors.
   *
   * @adapted Pushes plain haze and light values without resource acquisition or set rebuilding. The effects are made
   *   per call and shared by path, where Carbon's are EveSOF members made in its constructor (EveSOF.cpp:142-155).
   *   Light timestamps use the injected buildTime.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The attachment owner's fields, whose `attachments` take the haze sets.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each haze is repeated under.
   * @param {number} buildFlags The owner's `EveSOFDataHull.BuildFilter` value; an instanced placement turns skinning
   *   off.
   * @carbon
   */
  SetupHazeSets(obj, dna, offsets, buildFlags)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupHazeSets");
    const hullOffset = [0, 0, 0];
    // Carbon's three haze effects are EveSOF members (EveSOF.h:168); ours share by path within this call.
    const effects = new Map();
    const getEffect = (path) =>
    {
      if (!path) return null;
      if (!effects.has(path))
      {
        effects.set(path, {
          _type: "Tr2Effect",
          effectFilePath: path,
          constParameters: [],
          parameters: [],
          resources: []
        });
      }
      return effects.get(path);
    };

    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const hazeSets = dna.GetHullHazeSets(hullIndex);
      for (let i = 0; i < hazeSets.length; i++)
      {
        const set = hazeSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) continue;
        let effectPath = "";
        if (set.hazeType === EveSOFDataHullHazeSet.HazeType.TYPE_SPHERICAL)
        {
          effectPath = set.skinned === true && buildFlags !== EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT
            ? "res:/graphics/effect/managed/space/spaceobject/fx/skinned_hazespherical.fx"
            : "res:/graphics/effect/managed/space/spaceobject/fx/hazespherical.fx";
        }
        else if (set.hazeType === EveSOFDataHullHazeSet.HazeType.TYPE_HALFSPHERICAL)
        {
          effectPath = "res:/graphics/effect/managed/space/spaceobject/fx/hazehalfspherical.fx";
        }

        const hazes = [];
        const lights = [];
        let index = 0;
        for (let j = 0; j < offsets.length; j++)
        {
          const offset = offsets[j];
          const offsetMatrix = arrayValue(offset, identityMatrix());
          for (let k = 0; k < set.items.length; k++)
          {
            const item = set.items[k];
            const sourceColor = dna.GetColorSet()[item.colorType];
            if (!sourceColor) continue;
            let color = multiplyColor(sourceColor, item.hazeBrightness);
            const transform = mat4.fromRotationTranslationScale(
              mat4.create(),
              arrayValue(item.rotation, [0, 0, 0, 1]),
              [
                item.position[0] + hullOffset[0],
                item.position[1] + hullOffset[1],
                item.position[2] + hullOffset[2]
              ],
              [1, 1, 1]
            );
            mat4.multiply(transform, offsetMatrix, transform);
            const position = vec3.create();
            const rotation = quat.create();
            const ignoredScale = vec3.create();
            mat4.decomposeMirrorAware(transform, rotation, position, ignoredScale);
            if (dna.UsingSof6()) color = saturateColor(color, item.saturation);

            hazes.push({
              _type: "EveHazeSetItem",
              color,
              rotation: Array.from(rotation),
              scaling: arrayValue(item.scaling, [1, 1, 1]),
              boneIndex: Number(item.boneIndex ?? -1),
              position: Array.from(position),
              hazeData: [
                Number(item.hazeFalloff ?? 6),
                Number(item.sourceSize ?? 0.2),
                Number(item.sourceBrightness ?? 2),
                item.boosterGainInfluence === true ? 1 : 0
              ]
            });

            if (dna.UsingSof6())
            {
              const scaling = arrayValue(item.scaling, [1, 1, 1]);
              const maxScale = Math.max(scaling[0], scaling[1], scaling[2]);
              for (let n = 0; n < item.lights.length; n++)
              {
                const light = item.lights[n];
                const lightPosition = vec3.transformQuat(
                  vec3.create(),
                  arrayValue(light.translation, [0, 0, 0]),
                  rotation
                );
                vec3.add(lightPosition, lightPosition, position);
                const lightRotation = quat.normalize(
                  quat.create(),
                  quat.multiply(
                    quat.create(),
                    rotation,
                    arrayValue(light.rotation, [0, 0, 0, 1])
                  )
                );
                lights.push({
                  _type: "EveHazeSetLight",
                  lightData: {
                    position: Array.from(lightPosition),
                    rotation: Array.from(lightRotation),
                    color: saturateColor(sourceColor, light.saturation),
                    radius: Number(light.outerScaleMultiplier ?? 2) * maxScale,
                    innerRadius: Number(light.innerScaleMultiplier ?? 1) * maxScale,
                    brightness: Number(light.intensity ?? 1),
                    noiseAmplitude: Number(light.noiseAmplitude ?? 0),
                    noiseFrequency: Number(light.noiseFrequency ?? 1),
                    noiseOctaves: Number(light.noiseOctaves ?? 1),
                    boneIndex: Number(item.boneIndex ?? -1),
                    flags: 1,
                    startTime: this.buildTime,
                    isVolumetric: false
                  },
                  index,
                  boosterGainInfluence: item.boosterGainInfluence === true,
                  boneMatrix: identityMatrix(),
                  lightProfilePath: String(light.lightProfilePath ?? "")
                });
              }
            }
            index++;
          }
        }

        obj.attachments.push({
          _type: "EveHazeSet",
          effect: getEffect(effectPath),
          display: true,
          hazes,
          lights
        });
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon's legacy per-item-visible banner groups.
   *
   * @adapted Pushes plain banner, light, effect and external-parameter values; native
   *   effect updates, set rebuilding and parameter initialization are deferred to the
   *   consumer. Light timestamps use buildTime.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's fields, whose `attachments` take the banner sets and
   *   `externalParameters` their image parameters.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each banner is repeated under.
   * @carbon
   */
  SetupBanners(obj, dna, offsets)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupBanners");
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const hullBanners = dna.GetHullBanners(hullIndex);
      for (let i = 0; i < hullBanners.length; i++)
      {
        const set = hullBanners[i];
        const banners = [];
        const lights = [];
        let index = 0;
        // Carbon makes the set on the first visible item, before its offsets (EveSOF.cpp:1607-1610).
        let visible = false;
        for (let j = 0; j < set.items.length; j++)
        {
          const value = set.items[j];
          if (!dna.IsInVisibilityData(value.visibilityGroup)) continue;
          visible = true;
          for (let k = 0; k < offsets.length; k++)
          {
            const offset = offsets[k];
            const item = addBannerItem(value.item, hullOffset, offset);
            banners.push(item.ref);
            const light = value.bannerLight;
            const scaling = arrayValue(value.item.scaling, [1, 1, 1]);
            const radius = Number(light.radiusMultiplier ?? 1) * Math.max(scaling[0], scaling[1], scaling[2]);
            lights.push({
              _type: "EveBannerLight",
              lightData: {
                position: item.position,
                rotation: [0, 0, 0, 1],
                color: [0, 0, 0, 0],
                radius,
                innerRadius: radius * Number(light.innerRadiusMultiplier ?? 0.3),
                brightness: Number(light.brightness ?? 1),
                noiseAmplitude: Number(light.noiseAmplitude ?? 0),
                noiseFrequency: Number(light.noiseFrequency ?? 1),
                noiseOctaves: Number(light.noiseOctaves ?? 1),
                boneIndex: -1,
                flags: 1,
                startTime: this.buildTime,
                isVolumetric: false
              },
              saturation: Number(light.saturation ?? 1),
              index: index++,
              boneMatrix: identityMatrix(),
              lightProfilePath: ""
            });
          }
        }
        if (visible)
        {
          addBannerSet(obj, dna, Number(set.usage), banners, lights, EveSOFDataHullBanner.Usage._USAGE_COUNT);
        }
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon's SOF6 visibility-grouped banner sets.
   *
   * @adapted Pushes plain banner, light, effect and external-parameter values; native
   *   effect updates, set rebuilding and parameter initialization are deferred to the
   *   consumer. Light timestamps use buildTime.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's fields, whose `attachments` take the banner sets and
   *   `externalParameters` their image parameters.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each banner is repeated under.
   * @carbon
   */
  SetupBannerSets(obj, dna, offsets)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupBannerSets");
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const bannerSets = dna.GetHullBannerSets(hullIndex);
      for (let i = 0; i < bannerSets.length; i++)
      {
        const set = bannerSets[i];
        if (!dna.IsInVisibilityData(set.visibilityGroup) || set.bannerTypes.size === 0) continue;
        for (const [usage, values] of set.bannerTypes)
        {
          const banners = [];
          const lights = [];
          let index = 0;
          for (let j = 0; j < values.length; j++)
          {
            const value = values[j];
            for (let k = 0; k < offsets.length; k++)
            {
              const offset = offsets[k];
              const item = addBannerItem(value.item, hullOffset, offset);
              banners.push(item.ref);
              const light = value.light;
              if (light)
              {
                const scaling = arrayValue(value.item.scaling, [1, 1, 1]);
                const maxScale = Math.max(scaling[0], scaling[1], scaling[2]);
                const lightPosition = vec3.transformQuat(
                  vec3.create(),
                  arrayValue(light.translation, [0, 0, 0]),
                  item.rotation
                );
                vec3.add(lightPosition, lightPosition, item.position);
                const lightRotation = quat.normalize(
                  quat.create(),
                  quat.multiply(
                    quat.create(),
                    item.rotation,
                    arrayValue(light.rotation, [0, 0, 0, 1])
                  )
                );
                lights.push({
                  _type: "EveBannerLight",
                  lightData: {
                    position: Array.from(lightPosition),
                    rotation: Array.from(lightRotation),
                    color: [0, 0, 0, 0],
                    radius: Number(light.outerScaleMultiplier ?? 2) * maxScale,
                    innerRadius: Number(light.innerScaleMultiplier ?? 1) * maxScale,
                    brightness: Number(light.intensity ?? 1),
                    noiseAmplitude: Number(light.noiseAmplitude ?? 0),
                    noiseFrequency: Number(light.noiseFrequency ?? 1),
                    noiseOctaves: Number(light.noiseOctaves ?? 1),
                    boneIndex: -1,
                    flags: 1,
                    startTime: this.buildTime,
                    isVolumetric: false
                  },
                  saturation: Number(light.saturation ?? 1),
                  index,
                  boneMatrix: identityMatrix(),
                  lightProfilePath: String(light.lightProfilePath ?? "")
                });
              }
            }
            index++;
          }
          // Carbon makes the set on the first banner, before its offsets (EveSOF.cpp:1767-1770).
          if (values.length)
          {
            addBannerSet(obj, dna, Number(usage), banners, lights, EveSOFDataHullBannerSetItem.Usage._USAGE_COUNT);
          }
        }
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Emits Carbon hull lights with faction visibility, color, and multi-hull transforms.
   *
   * @adapted Pushes plain light values instead of constructing native lights
   *   and calling SetLightData. Timestamps use buildTime; unsupported light kinds and
   *   missing colors are skipped without native error logging.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The light owner's fields, whose `lights` take the lights.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each light is repeated under.
   * @carbon
   */
  SetupLights(obj, dna, offsets)
  {
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const lightSets = dna.GetHullLightSets(hullIndex);
      for (let i = 0; i < lightSets.length; i++)
      {
        const lightSet = lightSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(lightSet.visibilityGroup))) continue;
        for (let j = 0; j < lightSet.items.length; j++)
        {
          const item = lightSet.items[j];
          // Each light class writes its own data, as each one's constructor does (EveSOFData.cpp:1014-1025).
          const data = item.constructor.getData(item);
          const lightKind = getLightKind(data.type);
          const color = dna.GetColorSet()[data.lightColor];
          if (!lightKind || !color) continue;

          for (let k = 0; k < offsets.length; k++)
          {
            const offset = offsets[k];
            const transform = mat4.fromRotationTranslationScale(
              mat4.create(),
              data.rotation,
              [
                data.position[0] + hullOffset[0],
                data.position[1] + hullOffset[1],
                data.position[2] + hullOffset[2]
              ],
              [1, 1, 1]
            );
            mat4.multiply(transform, arrayValue(offset, identityMatrix()), transform);
            const position = vec3.create();
            const rotation = quat.create();
            const ignoredScale = vec3.create();
            mat4.decomposeMirrorAware(transform, rotation, position, ignoredScale);

            // Hull lights emit Carbon's Blue rows, which map into the light's
            // embedded LightData m_lightData (Tr2PointLight_Blue.cpp:18-34);
            // the light's accessors write them into that record. The packed-set
            // light items above emit their structs' nested lightData.
            // @adapted startTime, type and isDynamic are not in any light's exposure
            //   (Tr2Light_Blue.cpp maps none, and the point and spot tables end without a
            //   chain), so the values leave them to construction, as Carbon's do:
            //   Tr2Light.cpp:89 stamps startTime from the frame time, and each class's
            //   constructor sets type and isDynamic (Tr2PointLight.cpp:11,
            //   Tr2SpotLight.cpp:13, Tr2TexturedPointLight.cpp:12-13). SOF builds values,
            //   not lights, so a caller wanting the deterministic buildTime sets startTime
            //   on each light after constructing.
            const lightFields = {
              flags: data.flags,
              position: Array.from(position),
              rotation: Array.from(rotation),
              boneIndex: data.boneIndex,
              radius: data.radius,
              innerRadius: data.innerRadius,
              color: Array.from(color),
              brightness: data.brightness,
              noiseAmplitude: data.noiseAmplitude,
              noiseFrequency: data.noiseFrequency,
              noiseOctaves: data.noiseOctaves,
              castsShadows: 0,
              isVolumetric: false
            };
            if (lightKind.className === "Tr2SpotLight")
            {
              lightFields.innerAngle = data.innerAngle;
              lightFields.outerAngle = data.outerAngle;
            }
            if (lightKind.className === "Tr2TexturedPointLight")
            {
              lightFields.texturePath = data.texturePath;
            }
            obj.lights.push({ _type: lightKind.className, ...lightFields });
          }
        }
      }
      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
  }

  /**
   * Adds each hull's turret locators and the last hull's audio locator, moved by the hulls before it.
   *
   * @adapted Pushes plain EveLocator2 values where Carbon creates the locators and adds them with AddLocator.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values, whose `locators` take the locators.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @carbon
   */
  SetupLocators(obj, dna)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupLocators");
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const turretLocators = dna.GetHullTurretLocators(hullIndex);
      for (let i = 0; i < turretLocators.length; i++)
      {
        const locator = turretLocators[i];
        // TriMatrixTranslate (EveSOF.cpp:3322-3324): the hull offset is added to the translation.
        const transform = Array.from(locator.transform);
        transform[12] += hullOffset[0];
        transform[13] += hullOffset[1];
        transform[14] += hullOffset[2];
        obj.locators.push({ _type: "EveLocator2", name: locator.name, transform });
      }

      const audioPosition = dna.GetHullAudioPosition(hullIndex);
      if (audioPosition)
      {
        const transform = identityMatrix();
        transform[12] = audioPosition[0] + hullOffset[0];
        transform[13] = audioPosition[1] + hullOffset[1];
        transform[14] = audioPosition[2] + hullOffset[2];
        obj.locators.push({ _type: "EveLocator2", name: "locator_audio_booster", transform });
      }

      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon: CreateArmorDamageEffect (EveSOF.cpp:2601-2625), a file-local function in Carbon.
   *
   * The armor damage effect of the DNA's race, as plain values, or null when the generic or race damage data is
   * missing.
   *
   * @param {EveSOFDNA} dna The hull's DNA.
   * @returns {object|null} The Tr2Effect values, or null.
   */
  static createArmorDamageEffect(dna)
  {
    const genericDamageData = dna.GetGenericDamageData();
    const raceDamageData = dna.GetRaceDamageData();
    if (!genericDamageData || !raceDamageData) return null;
    return {
      _type: "Tr2Effect",
      effectFilePath: dna.GetCompleteShaderPath(genericDamageData.armorShader),
      constParameters: effectParameters(raceDamageData.armorDamageParameters),
      parameters: [],
      resources: effectResources(raceDamageData.armorDamageTextures)
    };
  }

  /**
   * The armor damage effect for a hull or layout part: one per race and animation in a build, shared by whatever
   * asks for it.
   *
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {Map<string, object>} cache The build's armor damage effects, keyed by race name and whether the hull is
   *   animated (EveSOF.h:45, EveSOF.cpp:2633).
   * @param {EveSOFDNA} dna The hull's DNA.
   * @returns {object|null} The Tr2Effect values, or null when the DNA has no damage data.
   * @carbon
   */
  GetOrCreateArmorDamageEffect(cache, dna)
  {
    const key = `${dna.GetRaceName()}\u0000${dna.IsHullAnimated()}`;
    if (cache.has(key)) return cache.get(key);

    const armorDamageShader = EveSOF.createArmorDamageEffect(dna);
    if (armorDamageShader !== null) cache.set(key, armorDamageShader);
    return armorDamageShader;
  }

  /**
   * The hull's locator sets with only the multi-hull offset applied, for a placement child to own: the object merges
   * them at runtime through the child's transform and skeleton, so the bone indices stay as authored. Same-name sets
   * across hulls become one set.
   *
   * @adapted Returns plain EveLocatorSets values where Carbon returns EveLocatorSets objects.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {EveSOFDNA} dna The part's DNA.
   * @returns {Array<object>} The EveLocatorSets values, one per set name with locators.
   * @carbon
   */
  BuildHullLocalLocatorSets(dna)
  {
    const result = [];
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const setNames = dna.GetHullLocatorSetNames(hullIndex);
      for (let i = 0; i < setNames.length; i++)
      {
        const name = setNames[i];
        const locators = dna.GetHullLocators(name, hullIndex);
        if (locators === null || locators.length === 0) continue;

        const localLocators = locators.map(locator => ({
          _type: "Locator",
          position: [
            locator.position[0] + hullOffset[0],
            locator.position[1] + hullOffset[1],
            locator.position[2] + hullOffset[2]
          ],
          direction: Array.from(locator.rotation),
          scale: Array.from(locator.scaling),
          boneIndex: locator.boneIndex,
          partTag: locator.partTag
        }));

        // EveLocatorSets::Append to the set of that name, or a new set (EveSOF.cpp:3431-3445).
        const resultSet = result.find(set => set.name === name);
        if (resultSet !== undefined)
        {
          for (let j = 0; j < localLocators.length; j++)
          {
            const locator = localLocators[j];
            resultSet.locators.push(locator);
          }
        }
        else
        {
          result.push({ _type: "EveLocatorSets", name, locators: localLocators });
        }
      }

      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    return result;
  }

  /**
   * Merges each hull's locator sets into the object's, each locator repeated under every offset and moved by the
   * hulls before it. With no offsets a set is empty and merges nothing (EveSOF.cpp:3376-3394).
   *
   * @adapted Merges plain EveLocatorSets values into the object's values where Carbon calls MergeToLocatorSet on the
   *   object.
   * @internal Prepared assembly; called only behind asynchronous public entries.
   * @param {object} obj The space object's values, whose `locatorSets` take the sets.
   * @param {EveSOFDNA} dna The hull's DNA.
   * @param {Array<ArrayLike<number>>} offsets The placements each locator is repeated under.
   * @param {number} [partTag] The part tag every locator carries; NO_PART_TAG by default (EveSOF.h:118).
   * @carbon
   */
  SetupLocatorSets(obj, dna, offsets, partTag = NO_PART_TAG)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSOF::SetupLocatorSets");
    const { locatorTranslation, locatorTransform, locatorMatrix, locatorPosition, locatorRotation, locatorScale } = scratch;
    const hullOffset = [0, 0, 0];
    for (let hullIndex = 0; hullIndex < dna.GetMultiHullCount(); hullIndex++)
    {
      const setNames = dna.GetHullLocatorSetNames(hullIndex);
      for (let i = 0; i < setNames.length; i++)
      {
        const name = setNames[i];
        const locators = dna.GetHullLocators(name, hullIndex);
        if (locators === null) continue;

        const distributedLocators = [];
        for (let j = 0; j < offsets.length; j++)
        {
          const offset = offsets[j];
          for (let k = 0; k < locators.length; k++)
          {
            const locator = locators[k];
            // Carbon (row-vector): TransformationMatrix( 1, rotation, position + hullOffset ) * offset - the
            // locator first (EveSOF.cpp:3383-3387). The decomposed scale is dropped and the authored one kept.
            vec3.add(locatorTranslation, locator.position, hullOffset);
            mat4.fromRotationTranslationScale(locatorTransform, locator.rotation, locatorTranslation, ONE_SCALE);
            mat4.multiply(locatorMatrix, offset, locatorTransform);
            mat4.decomposeMirrorAware(locatorMatrix, locatorRotation, locatorPosition, locatorScale);
            distributedLocators.push({
              _type: "Locator",
              position: Array.from(locatorPosition),
              direction: Array.from(locatorRotation),
              scale: Array.from(locator.scaling),
              boneIndex: locator.boneIndex,
              partTag
            });
          }
        }
        mergeToLocatorSet(obj, { _type: "EveLocatorSets", name, locators: distributedLocators });
      }

      addOffset(hullOffset, dna.GetHullNextSubsystemOffset(hullIndex));
    }
    TelemetryZone.end(zone);
  }

  /**
   * Acquires generic data before returning the data manager's generic record.
   * @adapted JavaScript awaits catalog acquisition before reading the data manager's record.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<EveSOFDataGeneric>} The data manager's generic record.
   */
  async GetGenericData(options = {})
  {
    await this._EnsureCatalogReady(options);
    return this.dataMgr.GetGenericData();
  }

  /**
   * Acquires the catalog and, with a partial catalogue, the named hull's record file.
   *
   * @param {string} name The hull's name.
   * @param {object} options Catalog readiness options; `catalog` goes to the library builder.
   */
  async _EnsureHullRecord(name, options)
  {
    await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      await this._sofLibraryBuilder._FetchNamed("hull", name, options.catalog ?? {});
    }
  }

  /**
   * Acquires the hull catalog before returning its normalized projection.
   * @adapted JavaScript awaits catalog acquisition before reading Carbon's data-manager projection.
   * @param {string} name The hull's name.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<object|null>} The hull projection, or null for an unknown hull.
   */
  async GetHullData(name, options = {})
  {
    name = String(name);
    await this._EnsureHullRecord(name, options);
    return this.dataMgr.GetHullData(name);
  }

  /**
   * Ours: acquires the hull's record as `GetHullData` does, then answers its
   * build class without preparing the hull (EveSOFDataMgr.GetHullBuildClass).
   *
   * @param {string} name The hull's name, as listed.
   * @param {object} [options] As `GetHullData`.
   * @returns {Promise<number|null>} An `EveSOFDataHull.BuildClass` value, or null for an unknown hull.
   */
  async GetHullBuildClass(name, options = {})
  {
    name = String(name);
    await this._EnsureHullRecord(name, options);
    return this.dataMgr.GetHullBuildClass(name);
  }

  /**
   * Acquires the faction catalog before returning the faction record; EveSOFDataFaction.generateFactionData gives its
   * FactionData.
   * @adapted JavaScript awaits catalog acquisition before reading the data manager's faction record.
   * @param {string} name The faction's name.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<EveSOFDataFaction|null>} The faction record, or null for an unknown faction.
   */
  async GetFactionData(name, options = {})
  {
    name = String(name);
    await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      await this._sofLibraryBuilder._FetchNamed("faction", name, options.catalog ?? {});
      await this._sofLibraryBuilder._EnsureFactionDependencies(name, options.catalog ?? {});
    }
    return this.dataMgr.GetFactionData(name);
  }

  /**
   * Acquires the race catalog before returning its normalized projection.
   * @adapted JavaScript awaits catalog acquisition before reading Carbon's data-manager projection.
   * @param {string} name The race's name.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<object|null>} The race projection, or null for an unknown race.
   */
  async GetRaceData(name, options = {})
  {
    name = String(name);
    await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      await this._sofLibraryBuilder._FetchNamed("race", name, options.catalog ?? {});
    }
    return this.dataMgr.GetRaceData(name);
  }

  /**
   * Acquires the material catalog before returning a copy of its normalized projection.
   * @adapted JavaScript awaits catalog acquisition before reading Carbon's data-manager projection, and answers a copy:
   *   the data manager keeps the one it generated.
   * @param {string} name The material's name.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<object|null>} A copy of the material projection, or null for an unknown material.
   */
  async GetMaterialData(name, options = {})
  {
    name = String(name);
    await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      await this._sofLibraryBuilder._FetchNamed("material", name, options.catalog ?? {});
    }
    const materialData = this.dataMgr.GetMaterialData(name);
    if (materialData === null) return null;
    const parameters = new Map();
    for (const [ parameterName, value ] of materialData.parameters) parameters.set(parameterName, Array.from(value));
    return { parameters };
  }

  /**
   * Acquires the pattern catalog before returning the pattern record; EveSOFDataPattern.generatePatternData gives its
   * PatternData.
   * @adapted JavaScript awaits catalog acquisition before reading the data manager's pattern record.
   * @param {string} name The pattern's name.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<import("./pattern/EveSOFDataPattern.js").EveSOFDataPattern|null>} The pattern record, or null
   *   for an unknown pattern.
   */
  async GetPatternData(name, options = {})
  {
    name = String(name);
    await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      await this._sofLibraryBuilder._FetchNamed("pattern", name, options.catalog ?? {});
    }
    return this.dataMgr.GetPatternData(name);
  }

  /** Acquires one layout before returning its record; the async form of EveSOFDataMgr.GetLayoutData, and
   * EveSOFDataLayout.generateLayoutData gives its LayoutData.
   *
   * @param {string} name The layout's name.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<object|null>} The layout record, or null for an unknown layout.
   */
  async GetLayoutData(name, options = {})
  {
    name = String(name);
    await this._FetchLayouts([ name ], options);
    return this.dataMgr.GetLayoutData(name);
  }

  /** Acquires selected layouts before returning their records, in request order with duplicates kept; the async
   * form of EveSOFDataMgr.GetLayoutData__Vector.
   *
   * @param {Array<string>} names The layouts' names.
   * @param {object} [options={}] Catalog readiness options.
   * @returns {Promise<Array<object>>} The layout records; unknown names are skipped.
   */
  async GetLayoutData__Vector(names, options = {})
  {
    names = names.map(name => String(name));
    await this._FetchLayouts(names, options);
    return this.dataMgr.GetLayoutData__Vector(names);
  }

  /**
   * Acquires one pattern, as GetPatternData does, before returning EveSOFDataMgr.GetPatternHullDataJson's
   * answer: the pattern's application to one hull.
   *
   * @param {string} patternName The pattern's name.
   * @param {string} hullName The hull's name.
   * @param {object} [options={}] Catalogue readiness options.
   * @returns {Promise<object|null>} The application as JSON, or null.
   */
  async GetPatternHullDataJson(patternName, hullName, options = {})
  {
    await this.GetPatternData(patternName, options);
    return this.dataMgr.GetPatternHullDataJson(patternName, hullName);
  }

  /**
   * Acquires one hull and, with a partial catalogue, every pattern its folder lists before returning
   * EveSOFDataMgr.ListPatternDataNamesForHull's answer, which reads every pattern record; so a partial
   * catalogue answers as a whole one does.
   *
   * @param {string} hullName The hull's name.
   * @param {object} [options={}] Catalogue readiness options.
   * @returns {Promise<string[]|null>} The pattern names, or null for an unknown hull.
   */
  async ListPatternDataNamesForHull(hullName, options = {})
  {
    await this.GetHullData(hullName, options);
    if (this._sofLibraryBuilder && !this._dataPath)
    {
      const builder = this._sofLibraryBuilder;
      await Promise.all(builder.ListRecordNames("pattern").map(name => builder._FetchNamed("pattern", name, options.catalog ?? {})));
    }
    return this.dataMgr.ListPatternDataNamesForHull(String(hullName));
  }

  /**
   * Initializes and, with a library builder, fetches the named layouts.
   * @adapted JavaScript awaits per-file layout acquisition before prepared assembly.
   * @param {Array<string>} names The layouts' names.
   * @param {object} options Catalog readiness options; `catalog` goes to the library builder.
   */
  async _FetchLayouts(names, options)
  {
    await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      await Promise.all(names.map(name => this._sofLibraryBuilder._FetchNamed("layout", name, options.catalog ?? {})));
    }
  }

  /**
   * Overwrites turret shader constants or vector parameters with the
   * turret-area material selected by a faction catalog entry (Carbon
   * EveSOF.cpp:4282-4291).
   *
   * @adapted Delegates effect traversal and mutation through the supplied turret’s
   *   ApplySofTurretMaterial interface instead of walking Trinity objects inside SOF.
   * @param {object} turretSet Turret set exposing ApplySofTurretMaterial.
   * @param {string} factionName The faction's name; an unknown faction changes nothing.
   * @param {object} [options={}] Catalog readiness options.
   */
  async SetupTurretMaterialFromFaction(turretSet, factionName, options = {})
  {
    const faction = await this.GetFactionData(factionName, options);
    if (faction === null) return;
    const factionData = EveSOFDataFaction.generateFactionData(faction);
    const genericData = EveSOFDataGeneric.generateGenericData(this.dataMgr.GetGenericData());
    this._ApplyFactionToTurretShader(turretSet, genericData, factionData);
  }

  /**
   * Resolves faction turret parameters and forwards them to the turret.
   *
   * @adapted Delegates effect traversal and updates to the supplied turret's
   *   ApplySofTurretMaterial method, keeping SOF independent of Trinity classes
   *   (EveSOF.cpp:4223-4276).
   * @param {object} turret Turret exposing ApplySofTurretMaterial.
   * @param {import("./generic/EveSOFDataGeneric.js").GenericData} genericData The GenericData
   *   (EveSOFDataGeneric.generateGenericData).
   * @param {import("./faction/EveSOFDataFaction.js").FactionData} factionData The faction's FactionData
   *   (EveSOFDataFaction.generateFactionData).
   * @param {object} [options={}] Catalog readiness options; `catalog` goes to the library builder.
   * @returns {Promise<void>} Resolves after materials have been applied.
   * @carbon
   */
  async ApplyFactionToTurretShader(turret, genericData, factionData, options = {})
  {
    await this._EnsureCatalogReady(options);
    if (this._sofLibraryBuilder)
    {
      await this._sofLibraryBuilder._EnsureFactionProjectionDependencies(factionData, options.catalog ?? {});
    }
    this._ApplyFactionToTurretShader(turret, genericData, factionData);
  }

  /**
   * Applies already-resolved native faction material parameters synchronously.
   *
   * @adapted the SOF layer cannot import the Trinity layer: takes the turret in place of its Tr2Effect and hands its
   *   ApplySofTurretMaterial a lookup from parameter name to the faction's value; the null-shader return and the walk
   *   over the effect's constant or vector parameters are there.
   * @param {object} turret Turret exposing ApplySofTurretMaterial, which it calls with a lookup from parameter
   *   name to the faction's value.
   * @param {import("./generic/EveSOFDataGeneric.js").GenericData} genericData The GenericData.
   * @param {import("./faction/EveSOFDataFaction.js").FactionData} factionData The faction's FactionData.
   * @carbon
   */
  _ApplyFactionToTurretShader(turret, genericData, factionData)
  {
    turret.ApplySofTurretMaterial(parameterName => findTurretFactionParameter(
      this.dataMgr,
      genericData,
      factionData,
      parameterName
    ));
  }

  /**
   * Applies a faction's turret-area material to every opaque area of a child
   * turret's mesh (Carbon EveSOF.cpp:4293-4320).
   *
   * @adapted Delegates opaque mesh-area traversal and mutation through the child
   *   turret’s ApplySofTurretMaterial interface instead of walking Trinity objects in SOF.
   * @param {object|null} childTurret Child turret exposing ApplySofTurretMaterial; null changes nothing.
   * @param {string} factionName The faction's name; an unknown faction changes nothing.
   * @param {object} [options={}] Catalog readiness options.
   */
  async SetupChildTurretMaterialFromFaction(childTurret, factionName, options = {})
  {
    const faction = await this.GetFactionData(factionName, options);
    if (!childTurret || faction === null) return;
    const factionData = EveSOFDataFaction.generateFactionData(faction);
    const genericData = EveSOFDataGeneric.generateGenericData(this.dataMgr.GetGenericData());
    this._ApplyFactionToTurretShader(childTurret, genericData, factionData);
  }

  /**
   * Parses the parent DNA and applies its faction turret values to matching
   * shader constants or vector parameters.
   *
   * @adapted Delegates effect traversal and mutation through the turret’s
   *   ApplySofTurretMaterial interface. Invalid DNA returns without Carbon’s error log.
   * @param {object} turretSet Turret set exposing ApplySofTurretMaterial.
   * @param {string} dnaString The parent's DNA string.
   * @param {object} [options={}] Catalog readiness options.
   */
  async SetupTurretMaterialFromDNA(turretSet, dnaString, options = {})
  {
    const dna = await this.CreateDna(dnaString, options);
    if (!dna) return;
    turretSet.ApplySofTurretMaterial(parameterName => dna.GetFactionTurretParameters(parameterName));
  }

}

function findTurretFactionParameter(dataMgr, genericData, factionData, parameterName)
{
  const prefixes = genericData.materialPrefixes;
  const info = new EveSOFUtilsParameterName(prefixes, parameterName);
  if (info.IsMaterialIdxValid())
  {
    // Fix (EveSOF.cpp:4242, :4262; Carbon known defect CE-437): Carbon indexes the four-entry materialUsageList
    // (EveSOFDataMgr.h:628) with no bound test, so a material index past 3 reads past its end; ours keeps such an
    // index as it is.
    const materialIndex = info.GetMaterialIdx();
    info.ChangeMaterialIdx(genericData, factionData.materialUsageList[materialIndex] ?? materialIndex);
  }
  // EveSOF.cpp:4245 and :4265 read the generic turret area type.
  return EveSOFUtils.searchForParameterData__AreaMaterialData(
    dataMgr,
    factionData.colorData.colors,
    factionData.areaMaterials,
    genericData.turretAreaType,
    info
  );
}

// A three- or four-component vector, a record's or a gl-matrix result, as the plain array the values document takes,
// read by index: Array.from over a typed array is slow.
function vec3Values(vector)
{
  return [vector[0], vector[1], vector[2]];
}

function vec4Values(vector)
{
  return [vector[0], vector[1], vector[2], vector[3]];
}

// A copy as a plain array. Record vectors are typed arrays, which Array.from copies through their iterator; an indexed
// copy into a preallocated array is many times faster for them.
function arrayValue(value, fallback)
{
  if (!value) return fallback.slice();
  const result = new Array(value.length);
  for (let index = 0; index < value.length; index++) result[index] = value[index];
  return result;
}

/** The larger of a booster transform's X and Y basis lengths (EveBoosterSet2.cpp:785). */
function boosterScale(transform)
{
  return Math.max(
    Math.sqrt(transform[0] * transform[0] + transform[1] * transform[1] + transform[2] * transform[2]),
    Math.sqrt(transform[4] * transform[4] + transform[5] * transform[5] + transform[6] * transform[6])
  );
}

/**
 * Module scratch, each value copied out before its user returns: `boosterLightPosition` and
 * `transformLayoutEllipsoid` (vec3_0), `SetupLocatorSets` (the locator values).
 */
const scratch = {
  vec3_0: vec3.create(),
  vec3_1: vec3.create(),
  vec3_2: vec3.create(),
  quat_0: quat.create(),
  quat_1: quat.create(),
  mat4_0: mat4.create(),
  mat4_1: mat4.create(),
  mat4_2: mat4.create(),
  mat4_3: mat4.create(),
  locatorTranslation: vec3.create(),
  locatorTransform: mat4.create(),
  locatorMatrix: mat4.create(),
  locatorPosition: vec3.create(),
  locatorRotation: quat.create(),
  locatorScale: vec3.create()
};

// The unit scale Carbon's SetupLocatorSets builds each locator's matrix with (EveSOF.cpp:3385).
const ONE_SCALE = [ 1, 1, 1 ];

/** A booster's light position: (0, 0, -lightOffset) through its transform (EveBoosterSet2.cpp:776-777). */
function boosterLightPosition(transform, lightOffset)
{
  const vec3_0 = scratch.vec3_0;
  return Array.from(vec3.transformMat4(vec3_0, [0, 0, -lightOffset], transform));
}

/**
 * The placement members a child's class declares. Carbon hands placement to
 * each class's own `Setup` (EveSOF.cpp:2058, :2222), and a class whose
 * Setup ignores a value has no member for it: `EveChildTransform::Setup`
 * ignores `lowestLodVisible` (EveChildTransform.cpp:27-45), which only
 * `EveChildMesh` keeps. The reader rejects an undeclared member, so a value
 * the class would not take is left out; a class not registered here keeps them
 * all. The scale, rotation and translation apply only when the child uses them
 * (`m_useSRT`, EveChildTransform.cpp:29), `useSRT` defaulting on.
 */
function DeclaredPlacement(kind, fields, placement)
{
  const info = ClassInfo.getData(kind);
  // EveSOF.cpp:2058-2061,2222-2225 sets origin separately. Empty Setup leaves authored SRT alone
  // (EveSpaceObjectChild.cpp:60-62), even on a cloud with exposed transform fields.
  const usesSRT = !EMPTY_CHILD_SETUP_KINDS.has(kind) && fields.useSRT !== false;
  const declared = {};
  const placementEntries = Object.entries(placement);
  for (let i = 0; i < placementEntries.length; i++)
  {
    const entry = placementEntries[i];
    const name = entry[0], value = entry[1];
    if (!usesSRT && SRT_MEMBERS.has(name)) continue;
    if (info === null || HasRowNamed(info, name)) declared[name] = value;
  }
  return declared;
}

/**
 * Whether the class or one of its exposure parents has a row of this name, Carbon's or ours, exposed or not
 * (`EveChildTransform.translation` is a member of ours with no exposure): the rows the values reader takes, walked
 * as Carbon's FindEntry walks `mParentClassInfo` by name (IRootReader.cpp:304-318).
 *
 * @param {ClassInfo} info The class's record.
 * @param {string} name The member's name.
 * @returns {boolean} True when a row has the name.
 */
function HasRowNamed(info, name)
{
  return info.GetEntry(name, ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS) !== null;
}

/** The placement members `EveChildTransform::Setup` writes only under `m_useSRT`. */
const SRT_MEMBERS = new Set([ "scaling", "rotation", "translation" ]);

function composeChildPlacement(source, offset)
{
  const transform = mat4.fromRotationTranslationScale(
    mat4.create(),
    arrayValue(source.rotation, [0, 0, 0, 1]),
    arrayValue(source.translation, [0, 0, 0]),
    [1, 1, 1]
  );
  mat4.multiply(transform, arrayValue(offset, identityMatrix()), transform);
  const position = vec3.create();
  const rotation = quat.create();
  const ignoredScale = vec3.create();
  mat4.decomposeMirrorAware(transform, rotation, position, ignoredScale);
  return {
    translation: Array.from(position),
    rotation: Array.from(rotation),
    scaling: arrayValue(source.scaling, [1, 1, 1]),
    lowestLodVisible: Number(source.lowestLodVisible ?? 0),
    origin: 1
  };
}

// The rate binding Carbon adds for one dynamic emitter (EveSOF.cpp:1931-1936, :1965-1970).
function bindEmitterRate(curveSet, curve, emitter)
{
  curveSet.bindings.push({
    _type: "TriValueBinding",
    sourceAttribute: "currentValue",
    sourceObject: curve,
    destinationAttribute: "rate",
    destinationObject: emitter
  });
}

/**
 * Carbon: RecursiveBindParticleEmitters (EveSOF.cpp:1921-1948), the EveTransform overload: binds the curve to the
 * rate of each dynamic emitter of the transform and of its EveTransform children, in the curve set.
 *
 * @adapted Walks plain values, whose sparse lists may be left out, and tests each class by its `_type`: values have
 *   no interfaces to cast to.
 * @param {object} transform The EveTransform's values.
 * @param {object} curveSet The TriCurveSet's values, whose `bindings` take the bindings.
 * @param {object} curve The Tr2CurveScalar's values.
 */
function RecursiveBindParticleEmitters_EveTransform(transform, curveSet, curve)
{
  if (Object.hasOwn(transform, "particleEmitters"))
  {
    for (let i = 0; i < transform.particleEmitters.length; i++)
    {
      const emitter = transform.particleEmitters[i];
      if (emitter._type === "Tr2DynamicEmitter") bindEmitterRate(curveSet, curve, emitter);
    }
  }
  if (Object.hasOwn(transform, "children"))
  {
    for (let i = 0; i < transform.children.length; i++)
    {
      const child = transform.children[i];
      if (child._type === "EveTransform") RecursiveBindParticleEmitters_EveTransform(child, curveSet, curve);
    }
  }
}

/**
 * Carbon: RecursiveBindParticleEmitters (EveSOF.cpp:1950-1974), the EveSpaceObjectChild overload: a container's
 * objects in turn, or a particle system's dynamic emitters, bound to the curve in the curve set.
 *
 * @adapted Walks plain values, whose sparse lists may be left out, and tests each class by its `_type`: values have
 *   no interfaces to cast to.
 * @param {object} child The EveSpaceObjectChild's values.
 * @param {object} curveSet The TriCurveSet's values, whose `bindings` take the bindings.
 * @param {object} curve The Tr2CurveScalar's values.
 */
function RecursiveBindParticleEmitters_EveSpaceObjectChild(child, curveSet, curve)
{
  if (child._type === "EveChildContainer")
  {
    if (Object.hasOwn(child, "objects"))
    {
      for (let i = 0; i < child.objects.length; i++)
      {
        const object = child.objects[i];
        RecursiveBindParticleEmitters_EveSpaceObjectChild(object, curveSet, curve);
      }
    }
  }
  else if (child._type === "EveChildParticleSystem")
  {
    if (Object.hasOwn(child, "particleEmitters"))
    {
      for (let i = 0; i < child.particleEmitters.length; i++)
      {
        const emitter = child.particleEmitters[i];
        if (emitter._type === "Tr2DynamicEmitter") bindEmitterRate(curveSet, curve, emitter);
      }
    }
  }
}

function scalarKey(time, value)
{
  return {
    time: Number(time),
    value: Number(value),
    leftTangent: 0,
    rightTangent: 0,
    id: 0,
    interpolation: 1,
    tangentType: 1
  };
}

function quaternionKey(time, value)
{
  return {
    time: Number(time),
    value: arrayValue(value, [0, 0, 0, 1]),
    id: 0,
    interpolation: 1
  };
}

function identityMatrix()
{
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ];
}

function addOffset(target, value)
{
  if (!value) return;
  target[0] += Number(value[0] ?? 0);
  target[1] += Number(value[1] ?? 0);
  target[2] += Number(value[2] ?? 0);
}

function getLightKind(value)
{
  switch (Number(value))
  {
    case EveSOFDataHullLightSetItem.LightType.POINT_LIGHT:
      return { className: "Tr2PointLight", type: 1, isDynamic: false };
    case EveSOFDataHullLightSetItem.LightType.TEXTURED_POINT_LIGHT:
      return { className: "Tr2TexturedPointLight", type: 1, isDynamic: true };
    case EveSOFDataHullLightSetItem.LightType.SPOT_LIGHT:
      return { className: "Tr2SpotLight", type: 2, isDynamic: false };
    default:
      return null;
  }
}

function saturateColor(value, saturation)
{
  const source = arrayValue(value, [0, 0, 0, 0]);
  if (Number(saturation) === 1) return source;
  const intensity = source[0] * 0.299 + source[1] * 0.587 + source[2] * 0.114;
  const factor = Math.max(0, Number(saturation));
  return [
    intensity + (source[0] - intensity) * factor,
    intensity + (source[1] - intensity) * factor,
    intensity + (source[2] - intensity) * factor,
    source[3]
  ];
}

function multiplyColor(value, multiplier)
{
  return arrayValue(value, [0, 0, 0, 0]).map(component => component * Number(multiplier ?? 0));
}

function modifyColor(value, saturation, brightness)
{
  const source = arrayValue(value, [0, 0, 0, 0]);
  const divisor = Math.max(source[0], source[1], source[2], 1);
  const red = source[0] / divisor;
  const green = source[1] / divisor;
  const blue = source[2] / divisor;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  let hue = 0;
  let hsvSaturation = 0;
  if (delta !== 0)
  {
    hsvSaturation = maximum !== 0 ? delta / maximum : 0;
    if (red === maximum) hue = (green - blue) / delta;
    else if (green === maximum) hue = 2 + (blue - red) / delta;
    else hue = 4 + (red - green) / delta;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  hsvSaturation *= Number(saturation);
  const hsvValue = maximum * Number(brightness);
  return [...hsvToRgb(hue, hsvSaturation, hsvValue), source[3]];
}

function hsvToRgb(hue, saturation, value)
{
  const nextSaturation = saturation === 0 ? 1e-9 : saturation;
  const sector = hue / 60;
  const index = Math.floor(sector);
  const fraction = sector - index;
  const p = value * (1 - nextSaturation);
  const q = value * (1 - nextSaturation * fraction);
  const t = value * (1 - nextSaturation * (1 - fraction));
  switch (index)
  {
    case 0: return [value, t, p];
    case 1: return [q, value, p];
    case 2: return [p, value, t];
    case 3: return [p, q, value];
    case 4: return [t, p, value];
    default: return [value, p, q];
  }
}

function getPlaneSetEffectPath(usage, skinned)
{
  switch (Number(usage))
  {
    case EveSOFDataHullPlaneSet.Usage.USAGE_STANDARD:
    case EveSOFDataHullPlaneSet.Usage.USAGE_HAZE:
      return skinned
        ? "res:/graphics/effect/managed/space/spaceobject/fx/skinned_planeglow.fx"
        : "res:/graphics/effect/managed/space/spaceobject/fx/planeglow.fx";
    case EveSOFDataHullPlaneSet.Usage.USAGE_SPACE_VIDEO:
    case EveSOFDataHullPlaneSet.Usage.USAGE_HANGAR_VIDEO:
      return skinned
        ? "res:/graphics/effect/managed/space/spaceobject/fx/skinned_planehologram.fx"
        : "res:/graphics/effect/managed/space/spaceobject/fx/planehologram.fx";
    default:
      return "";
  }
}

function getSpriteLinePositions(item)
{
  const result = [];
  const position = arrayValue(item.position, [0, 0, 0]);
  const rotation = arrayValue(item.rotation, [0, 0, 0, 1]);
  const scaling = arrayValue(item.scaling, [1, 1, 1]);
  if (item.isCircle)
  {
    const count = Math.max(0, Math.trunc(Number(item.spacing ?? 1)));
    for (let index = 0; index < count; index++)
    {
      const angle = index * Math.PI * 2 / Number(item.spacing);
      const point = vec3.transformQuat(
        vec3.create(),
        [scaling[0] * Math.sin(angle), 0, scaling[1] * Math.cos(angle)],
        rotation
      );
      vec3.add(point, point, position);
      result.push(Array.from(point));
    }
  }
  else
  {
    const count = Math.max(0, Math.trunc(Number(scaling[0] ?? 0)));
    const direction = vec3.transformQuat(vec3.create(), [1, 0, 0], rotation);
    const point = position.slice();
    for (let index = 0; index < count; index++)
    {
      result.push(point.slice());
      point[0] += Number(item.spacing ?? 1) * direction[0];
      point[1] += Number(item.spacing ?? 1) * direction[1];
      point[2] += Number(item.spacing ?? 1) * direction[2];
    }
  }
  return result;
}

function addBannerItem(source, hullOffset, offset)
{
  const transform = mat4.fromRotationTranslationScale(
    mat4.create(),
    arrayValue(source.rotation, [0, 0, 0, 1]),
    [
      source.position[0] + hullOffset[0],
      source.position[1] + hullOffset[1],
      source.position[2] + hullOffset[2]
    ],
    [1, 1, 1]
  );
  mat4.multiply(transform, arrayValue(offset, identityMatrix()), transform);
  const position = vec3.create();
  const rotation = quat.create();
  const ignoredScale = vec3.create();
  mat4.decomposeMirrorAware(transform, rotation, position, ignoredScale);
  return {
    ref: {
      _type: "EveBannerItem",
      bone: Number(source.bone ?? -1),
      position: Array.from(position),
      rotation: Array.from(rotation),
      scaling: arrayValue(source.scaling, [1, 1, 1]),
      angleX: Number(source.angleX ?? 0),
      // No `reference`: Carbon writes it while building (EveSOFDataMgr.cpp:890, 928) and does not expose it; it waits
      // for SOF's object build.
      angleY: Number(source.angleY ?? 0)
    },
    position: Array.from(position),
    rotation: Array.from(rotation)
  };
}

function addBannerSet(obj, dna, usage, banners, lights, usageCount)
{
  const shader = dna.GetGenericBannerShaderData();
  const constParameters = sortedKeys(shader.defaultParameters).map(name => ({
    _type: "Tr2ConstantEffectParameter",
    name,
    value: arrayValue(shader.defaultParameters.get(name), [0, 0, 0, 0])
  }));
  const resources = sortedKeys(shader.defaultTextures).map(name => ({
    _type: "TriTextureParameter",
    name,
    resourcePath: shader.defaultTextures.get(name).resFilePath
  }));
  const imageMap = {
    _type: "TriTextureParameter",
    name: "ImageMap",
    resourcePath: ""
  };
  resources.push(imageMap);
  const effect = {
    _type: "Tr2Effect",
    effectFilePath: shader.shader,
    constParameters,
    parameters: [],
    resources
  };
  obj.attachments.push({
    _type: "EveBannerSet",
    banners,
    effect,
    isPickable: false,
    key: usage,
    lights,
    primaryTextureParameter: imageMap
  });
  obj.externalParameters.push({
    _type: "Tr2ExternalParameter",
    name: usage >= 0 && usage < usageCount ? BANNER_EXTERNAL_PARAMETER_NAMES[usage] : "",
    destinationObject: imageMap,
    destinationAttribute: "resourcePath"
  });
}

// FillMeshAreaVector's area (EveSOF.cpp:783-898): one hull area's Tr2MeshArea and its own effect, as plain values.
function buildMeshArea(dna, area, shaderData, areaType, meshIndexOffset, resolveTexturePath, alphaCutoutShadowsEnabled)
{
  let castsShadows = false;
  const options = [];
  if (areaType === TriBatchType.TRIBATCHTYPE_DECAL)
  {
    options.push({ _type: "Tr2ShaderOption", name: "SPACE_OBJECT_TRANSPARENCY", value: "SOT_CLIP" });
    castsShadows = alphaCutoutShadowsEnabled;
  }
  else if (areaType === TriBatchType.TRIBATCHTYPE_TRANSPARENT)
  {
    options.push({ _type: "Tr2ShaderOption", name: "SPACE_OBJECT_TRANSPARENCY", value: "SOT_TRANSPARENT" });
  }
  else if (areaType === TriBatchType.TRIBATCHTYPE_OPAQUE)
  {
    options.push({ _type: "Tr2ShaderOption", name: "SPACE_OBJECT_TRANSPARENCY", value: "SOT_OPAQUE" });
    castsShadows = true;
  }

  const patternLayerCount = dna.GetPatternLayerCount();
  options.push({
    _type: "Tr2ShaderOption",
    name: "SPACE_OBJECT_PPT_ENABLED",
    value: patternLayerCount > 0 ? "SOPPT_ENABLED" : "SOPPT_DISABLED"
  });

  // parameters, then the generic defaults the area does not set
  const constParameters = [];
  const parameterNames = new Set();
  const areaParameters = EveSOFDataParameter.getMapByName(area.parameters);
  for (let i = 0; i < shaderData.parameters.length; i++)
  {
    const name = shaderData.parameters[i];
    const value = dna.GetMeshAreaParameter(area.areaType, name, areaParameters, area.blockedMaterials);
    if (value)
    {
      constParameters.push({ _type: "Tr2ConstantEffectParameter", name, value: Array.from(value) });
      parameterNames.add(name);
    }
  }
  const defaultParameterNames = sortedKeys(shaderData.defaultParameters);
  for (let i = 0; i < defaultParameterNames.length; i++)
  {
    const name = defaultParameterNames[i];
    if (parameterNames.has(name)) continue;
    constParameters.push({
      _type: "Tr2ConstantEffectParameter",
      name,
      value: Array.from(shaderData.defaultParameters.get(name))
    });
  }

  // shader textures from the hull data, then pattern textures, then the generic defaults; a name already added stays
  const resources = [];
  const resourceNames = new Set();
  const areaTextures = EveSOFDataTexture.getMapByName(area.textures);
  const areaTextureNames = sortedKeys(areaTextures);
  for (let i = 0; i < areaTextureNames.length; i++)
  {
    const name = areaTextureNames[i];
    const textureZone = TelemetryZone.begin(TrinityTelemetryCategory(), "texture");
    resources.push({
      _type: "TriTextureParameter",
      name,
      resourcePath: resolveTexturePath(areaTextures.get(name).resFilePath)
    });
    resourceNames.add(name);
    TelemetryZone.end(textureZone);
  }
  const samplerOverrides = [];
  const samplerNames = new Set();
  const pattern = patternLayerCount > 0 ? dna.GetPatternApplicationData() : null;
  for (let layerIndex = 0; layerIndex < patternLayerCount; layerIndex++)
  {
    const layer = dna.GetPatternLayerData(pattern, layerIndex);
    if (!dna.IsPatternLayerApplicableToArea(layer, area.areaType)) continue;
    if (!resourceNames.has(layer.textureName))
    {
      resources.push({ _type: "TriTextureParameter", name: layer.textureName, resourcePath: layer.textureResFilePath });
      resourceNames.add(layer.textureName);
    }
    // pattern textures almost always require a sampler change: repeat is boring....
    const samplerName = `${layer.textureName}Sampler`;
    if (!samplerNames.has(samplerName))
    {
      samplerNames.add(samplerName);
      samplerOverrides.push({
        _type: "Tr2SamplerOverride",
        name: samplerName,
        addressU: layer.projectionAddressModeU,
        addressV: layer.projectionAddressModeV,
        addressW: 1,
        filter: 3,
        mipFilter: 2,
        lodBias: 0,
        maxMipLevel: 0,
        maxAnisotropy: 4
      });
    }
  }
  const defaultTextureNames = sortedKeys(shaderData.defaultTextures);
  for (let i = 0; i < defaultTextureNames.length; i++)
  {
    const name = defaultTextureNames[i];
    if (resourceNames.has(name)) continue;
    resources.push({ _type: "TriTextureParameter", name, resourcePath: shaderData.defaultTextures.get(name).resFilePath });
    resourceNames.add(name);
  }

  // Ours: Carbon names neither the effect nor the area (EveSOF.cpp:794-895); both take the hull area's name, by
  // which CjsSOFUpdater._PlanMesh pairs a live area with its hull area.
  const effect = {
    _type: "Tr2Effect",
    name: area.name,
    effectFilePath: dna.GetCompleteShaderPath(area.shader),
    options,
    constParameters,
    parameters: [],
    resources,
    samplerOverrides
  };
  // new mesharea; SetupShaders limits distortion areas to the high LOD (EveSOF.cpp:2382-2386)
  return {
    _type: "Tr2MeshArea",
    name: area.name,
    index: area.index + meshIndexOffset,
    count: area.count,
    reversed: false,
    alphaCutout: areaType === TriBatchType.TRIBATCHTYPE_DECAL,
    useSHLighting: false,
    castsShadows,
    generateDepthArea: shaderData.doGenerateDepthArea,
    minLod: -1,
    effect
  };
}

// Tr2Effect::GetResourceByName: the effect's first resource parameter of that name, or null.
function getEffectResourceByName(effect, name)
{
  for (let i = 0; i < effect.resources.length; i++)
  {
    const resource = effect.resources[i];
    if (resource.name === name) return resource;
  }
  return null;
}

function createLayoutContainerFields(name)
{
  return {
    name: String(name ?? ""),
    objects: [],
    curveSets: [],
    attachments: [],
    observers: [],
    lights: [],
    controllers: []
  };
}

/** The list members a space object's build fields start with (ensureSpaceObjectBuildFields). */
const SPACE_OBJECT_BUILD_LISTS = [
  "effectChildren",
  "children",
  "curveSets",
  "attachments",
  "decals",
  "customMasks",
  "lights",
  "externalParameters",
  "controllers",
  "observers",
  "locators",
  "locatorSets"
];

function ensureSpaceObjectBuildFields(fields)
{
  for (let i = 0; i < SPACE_OBJECT_BUILD_LISTS.length; i++)
  {
    const name = SPACE_OBJECT_BUILD_LISTS[i];
    if (!Array.isArray(fields[name])) fields[name] = [];
  }
  if (!Object.hasOwn(fields, "impactOverlay")) fields.impactOverlay = null;
}

function normalizePartTag(value)
{
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 0xffffffff)
  {
    throw new RangeError("EveSOF partTag must be an unsigned 32-bit integer");
  }
  return number >>> 0;
}

/**
 * A modular part's placement, copied so the caller may reuse its arrays while the build waits for resources.
 *
 * @param {ArrayLike<number>} scale The part's scale.
 * @param {ArrayLike<number>} rotation The part's rotation quaternion.
 * @param {ArrayLike<number>} translation The part's position.
 * @returns {{scale: number[], rotation: number[], translation: number[]}} The copies.
 */
function createPartPlacement(scale, rotation, translation)
{
  return {
    scale: Array.from(scale),
    rotation: Array.from(rotation),
    translation: Array.from(translation)
  };
}

function replacePlainValues(target, values)
{
  if (!target || typeof target !== "object" || Array.isArray(target))
  {
    throw new TypeError("EveSOF.BuildChild requires a registered object or plain values root");
  }
  const targetKeys = Object.keys(target);
  for (let i = 0; i < targetKeys.length; i++)
  {
    const key = targetKeys[i];
    delete target[key];
  }
  Object.assign(target, values);
}

// A hull's own locators, unmoved (EveSOF.cpp:3464-3482).
const ZERO_OFFSET = [ 0, 0, 0 ];

// The shader model layout graphics conditions compare: SOF may not import Trinity, so Tr2Renderer's default.
const SHADER_MODEL = TR2SHADERMODEL.TR2SM_3_0_HI;

// A copy of a hull locator, as Carbon copies EveSOFDataMgr::LocatorDirectionData (EveSOF.cpp:3469, :3573), its position
// moved by hullOffset in float.
function copyLocator(locator, hullOffset)
{
  return {
    uniqueID: locator.uniqueID,
    position: [
      Math.fround(locator.position[0] + hullOffset[0]),
      Math.fround(locator.position[1] + hullOffset[1]),
      Math.fround(locator.position[2] + hullOffset[2])
    ],
    rotation: [ locator.rotation[0], locator.rotation[1], locator.rotation[2], locator.rotation[3] ],
    scaling: [ locator.scaling[0], locator.scaling[1], locator.scaling[2] ],
    boneIndex: locator.boneIndex
  };
}

// Carbon LengthSq on a Vector3, in float.
function lengthSq(value)
{
  return Math.fround(Math.fround(Math.fround(value[0] * value[0]) + Math.fround(value[1] * value[1]))
    + Math.fround(value[2] * value[2]));
}

// Carbon Lerp( a, b, s ) on floats: a + ( b - a ) * s.
function lerpScalar(a, b, s)
{
  return Math.fround(a + Math.fround(Math.fround(b - a) * s));
}

/**
 * Carbon: TriQuaternionToYawPitchRoll (trinity/trinity/TriMath.cpp:358-519). A quaternion's yaw, pitch and roll.
 *
 * @param {ArrayLike<number>} value The quaternion.
 * @returns {number[]} Its [yaw, pitch, roll].
 */
function triQuaternionToYawPitchRoll(value)
{
  let y = 2 * (value[0] * value[3] - value[2] * value[1]);
  const w = Math.sqrt(Math.max(1 - y * y, 0));
  const gamma = Math.SQRT1_2 / Math.sqrt(w + 1);
  y = Math.max(-1, Math.min(1, y));
  const pitch = Math.asin(y);
  const qPitch = [y * gamma, 0, 0, (w + 1) * gamma];
  if (Math.abs(Math.abs(y) - 1) < 0.00001)
  {
    const combined = quat.multiply(quat.create(), quat.conjugate(quat.create(), qPitch), value);
    let roll = 2 * Math.acos(Math.max(-1, Math.min(1, combined[3])));
    if (roll > Math.PI) roll -= Math.PI * 2;
    if (combined[2] > 0) roll = -roll;
    return [0, pitch, -roll];
  }
  const denominator = 1 / (qPitch[0] * qPitch[0] - qPitch[3] * qPitch[3]);
  const yawRoll = [
    (value[3] * qPitch[0] - value[0] * qPitch[3]) * denominator,
    -(value[2] * qPitch[0] + value[1] * qPitch[3]) * denominator,
    -(value[2] * qPitch[3] + value[1] * qPitch[0]) * denominator,
    (value[0] * qPitch[0] - value[3] * qPitch[3]) * denominator
  ];
  const divisor = Math.sqrt(yawRoll[3] * yawRoll[3] + yawRoll[2] * yawRoll[2]);
  const rollGamma = divisor === 0 ? 0 : 1 / divisor;
  const rollConW = Math.max(-1, Math.min(1, yawRoll[3] * rollGamma));
  let roll = 2 * Math.acos(rollConW);
  if (roll > Math.PI) roll -= Math.PI * 2;
  if (yawRoll[2] < 0) roll = -roll;
  yawRoll[1] = (yawRoll[0] * yawRoll[2] + yawRoll[1] * yawRoll[3]) * rollGamma;
  yawRoll[3] = (yawRoll[2] * yawRoll[2] + yawRoll[3] * yawRoll[3]) * rollGamma;
  let yaw = Math.asin(Math.max(-1, Math.min(1, yawRoll[1])));
  if (yawRoll[3] < 0) yaw = Math.PI - yaw;
  if (yaw < 0) yaw += Math.PI;
  return [yaw * 2, pitch, roll];
}

// The part tag Carbon gives a tagged container's children: RegisterChild hands each child its parent's tag as it
// joins the objects list (EveSpaceObjectChild.cpp:182-192, EveChildContainer.cpp:145-147), and a container passes
// a new tag down (EveChildContainer.cpp:1123-1133). Values have no registration, so they carry the tags.
function stampChildPartTag(child, partTag)
{
  child.partTag = partTag;
  // A loaded container's values leave out an empty list.
  if (child._type !== "EveChildContainer" || child.objects === undefined) return;
  for (let i = 0; i < child.objects.length; i++) stampChildPartTag(child.objects[i], partTag);
}

/** The lists that hold a space object's or container's child objects. */
const CHILD_LIST_KEYS = [ "effectChildren", "objects" ];

/**
 * AudGameObjResource.cpp:30,551-569,875 stores the applied factor, initially one. Omit the
 * request from the reader's copy of each new holder so only a successful setter can change it.
 * WithoutChildPartTags already copied the holders. The observer records are still shared.
 */
function omitSofEmitterScaling(holder)
{
  if (holder.observers)
  {
    holder.observers = holder.observers.map(local =>
    {
      const emitter = local.observer;
      if (!emitter || emitter._type !== "AudEmitter") return local;
      const observer = { ...emitter };
      delete observer.scalingFactor;
      return { ...local, observer };
    });
  }
  for (let j = 0; j < CHILD_LIST_KEYS.length; j++)
  {
    const children = holder[CHILD_LIST_KEYS[j]];
    if (!children) continue;
    for (let i = 0; i < children.length; i++)
    {
      if (children[i]._type === "EveChildContainer") omitSofEmitterScaling(children[i]);
    }
  }
}

/**
 * Carbon's SOF initializes each hull audio emitter it builds with its name, prefix and placed position, then sets its
 * attenuation scaling (EveSOF.cpp:2306-2310). Ours runs it on the built emitters, found in the observers of the
 * root and of its placement containers; the name, prefix and scaling came from the values, the position from the
 * emitter's TriObserverLocal, which the SOF placed at the same point. The emitter's own Initialize already ran when
 * the values were built; registration is once only, and SOF emitters post no event.
 */
function initializeSofEmitters(holder, values)
{
  if (Object.hasOwn(values, "_ref")) return;
  const container = blue.classes.GetClassRegistration("EveChildContainer").type;
  for (let i = 0; i < holder.observers.length; i++)
  {
    // Loaded effects can reference an observer owned by another node. Only a declared
    // emitter here carries a new SOF request (EveSOF.cpp:2282-2310).
    const request = values.observers[i].observer;
    if (!request || request._type !== "AudEmitter") continue;
    const observer = holder.observers[i];
    // Asked only here: an emitter exists only where audio's classes are registered.
    const emitter = blue.classes.DynamicCast(observer.observer, blue.classes.GetClassRegistration("ITr2AudEmitter").type);
    if (emitter === null) continue;
    emitter.Initialize__WithParameters(emitter.name, emitter.eventPrefix, observer.position);
    // AudEmitter.cpp:102-111 remaps the original request before asking the backend to apply it.
    emitter.SetAttenuationScalingFactor(request.scalingFactor ?? emitter.scalingFactor);
  }
  for (let j = 0; j < CHILD_LIST_KEYS.length; j++)
  {
    const key = CHILD_LIST_KEYS[j];
    if (holder[key] === undefined) continue;
    const childList = holder[key];
    for (let i = 0; i < childList.length; i++)
    {
      const child = childList[i];
      if (blue.classes.DynamicCast(child, container) !== null) initializeSofEmitters(child, values[key][i]);
    }
  }
}

/**
 * Carbon's `impactOverlay->Set(...)` (EveSOF.cpp:2781) on a built overlay: its members came from the values, and
 * the shield shape, which Carbon persists nowhere, comes from the DNA's impact effect type.
 */
function setImpactOverlayShape(overlay, dna)
{
  overlay.Set(
    overlay.hullDamageFlickerCurve,
    overlay.armorImpactEmitter,
    overlay.hullImpactEmitter,
    overlay.armorDamageShader,
    overlay.mesh,
    dna.GetImpactEffectType() === EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_ELLIPSOID
  );
}

function layoutContainerIsEmpty(fields)
{
  return ["objects", "curveSets", "attachments", "observers", "lights", "controllers"]
    .every(name => !Array.isArray(fields[name]) || fields[name].length === 0);
}

function transformLayoutSphere(source, transform)
{
  if (!source || Number(source[3]) < 0) return null;
  const center = vec3.transformMat4(vec3.create(), source, transform);
  const scale = mat4.getScaling(vec3.create(), transform);
  const maxScale = Math.max(Math.abs(scale[0]), Math.abs(scale[1]), Math.abs(scale[2]));
  return [center[0], center[1], center[2], Number(source[3]) * maxScale];
}

function includeLayoutSphere(current, next)
{
  if (!next || next[3] < 0) return current;
  if (!current || current[3] < 0) return next.slice();
  const dx = next[0] - current[0];
  const dy = next[1] - current[1];
  const dz = next[2] - current[2];
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (current[3] >= distance + next[3]) return current;
  // Fix (math/include/Sphere_inline.h:83-87; Carbon known defect CE-385): Carbon also returns unchanged when the
  // current sphere lies inside the placement's, keeping the smaller sphere (EveSOF.cpp:4048); the port takes the
  // placement's sphere, which holds both.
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

// EveSOF.cpp:4053-4058 (BuildChild :479-484): the placed hull's sphere box, or, when the hull has an ellipsoid, the
// box of the ellipsoid transformed. Null when the hull has neither.
function transformLayoutEllipsoid(source, instanceSphere, transform)
{
  // Fix (EveSOF.cpp:4054, :479; Carbon known defect CE-466): Carbon tests AxisAlignedEllipsoid::IsInitialized,
  // which rejects only the all-zero ellipsoid, so the data default radius (-1, -1, -1) (EveSOFData.cpp:349) counts
  // as authored and a placed hull with no ellipsoid adds a 2 m box; ours takes the sphere unless radius.x > 0,
  // Carbon's own authored test (EveSpaceObject2.cpp:3819).
  if (!(source.radius[0] > 0))
  {
    if (!instanceSphere) return null;
    return {
      min: instanceSphere.slice(0, 3).map(value => value - instanceSphere[3]),
      max: instanceSphere.slice(0, 3).map(value => value + instanceSphere[3])
    };
  }

  // AxisAlignedBox(ellipsoid) (AxisAlignedBox_inline.h:37-41), then AxisAlignedBox::Transform over its eight
  // corners (AxisAlignedBox.cpp:9-34).
  const corner = scratch.vec3_0;
  const min = [ Infinity, Infinity, Infinity ];
  const max = [ -Infinity, -Infinity, -Infinity ];
  for (let index = 0; index < 8; index++)
  {
    for (let axis = 0; axis < 3; axis++)
    {
      const sign = (index >> (2 - axis)) & 1 ? 1 : -1;
      corner[axis] = source.center[axis] + sign * source.radius[axis];
    }
    vec3.transformMat4(corner, corner, transform);
    for (let axis = 0; axis < 3; axis++)
    {
      if (corner[axis] < min[axis]) min[axis] = corner[axis];
      if (corner[axis] > max[axis]) max[axis] = corner[axis];
    }
  }
  return { min, max };
}

/**
 * Carbon: AxisAlignedEllipsoid::IsPointInside (math/include/AxisAlignedEllipsoid_inline.h:101-108)
 *
 * @param {{center: ArrayLike<number>, radius: ArrayLike<number>}} ellipsoid The ellipsoid.
 * @param {ArrayLike<number>} point The point.
 * @returns {boolean} True when the point lies inside the ellipsoid or on it.
 */
function isPointInsideEllipsoid(ellipsoid, point)
{
  let lengthSq = 0;
  for (let axis = 0; axis < 3; axis++)
  {
    const d = (point[axis] - ellipsoid.center[axis]) / ellipsoid.radius[axis];
    lengthSq += d * d;
  }
  return lengthSq <= 1;
}

/**
 * Carbon: AxisAlignedEllipsoid::IncludeBox (math/include/AxisAlignedEllipsoid_inline.h:77-93)
 *
 * Grows the ellipsoid to hold the box: the largest box inside the ellipsoid, its box scaled by 1/√3 about its
 * centre, takes in the box, and the ellipsoid becomes that box's, its half size grown by √3. Nothing changes when the
 * box's minimum and maximum corners lie inside the ellipsoid.
 *
 * @param {{center: ArrayLike<number>, radius: ArrayLike<number>}} ellipsoid The ellipsoid, whose center and radius
 *   are replaced with new arrays.
 * @param {{min: Array<number>, max: Array<number>}} box The box.
 */
function includeBoxInEllipsoid(ellipsoid, box)
{
  if (isPointInsideEllipsoid(ellipsoid, box.max) && isPointInsideEllipsoid(ellipsoid, box.min)) return;

  const min = new Array(3);
  const max = new Array(3);
  for (let axis = 0; axis < 3; axis++)
  {
    // Fix (math/include/AxisAlignedEllipsoid_inline.h:84-86; Carbon known defect CE-371): Carbon's
    // AxisAlignedBox::Scale multiplies the box's minimum and maximum (AxisAlignedBox_inline.h:154-162), so the box
    // shrinks about the origin and an off-centre ellipsoid drifts toward it with each box taken in; ours shrinks the
    // box about the ellipsoid's centre.
    min[axis] = ellipsoid.center[axis] - ellipsoid.radius[axis] * ONE_OVER_SQRT_THREE;
    max[axis] = ellipsoid.center[axis] + ellipsoid.radius[axis] * ONE_OVER_SQRT_THREE;

    // AxisAlignedBox::IncludeBox takes in the box's two corners (AxisAlignedBox_inline.h:73-83).
    min[axis] = Math.min(min[axis], box.min[axis], box.max[axis]);
    max[axis] = Math.max(max[axis], box.min[axis], box.max[axis]);
  }
  ellipsoid.radius = max.map((value, axis) => (value - min[axis]) * 0.5 * SQRT_THREE);
  ellipsoid.center = min.map((value, axis) => (value + max[axis]) * 0.5);
}


// Tr2Effect::SetOption (Tr2Effect.cpp:548-567): sets the value of the option of that name, or adds the option.
function setEffectOption(effect, name, value)
{
  // Sparse values leave out an empty option list, as a decal's effect does.
  if (!Object.hasOwn(effect, "options")) effect.options = [];
  for (let i = 0; i < effect.options.length; i++)
  {
    const option = effect.options[i];
    if (option.name === name)
    {
      option.value = value;
      return;
    }
  }
  effect.options.push({ _type: "Tr2ShaderOption", name, value });
}

/** The area lists of a mesh's values that take a shader option (addMeshShaderOption). */
const MESH_AREA_LISTS = [ "opaqueAreas", "transparentAreas", "additiveAreas", "distortionAreas", "depthAreas" ];

function addMeshShaderOption(mesh, name, value)
{
  for (let j = 0; j < MESH_AREA_LISTS.length; j++)
  {
    const field = MESH_AREA_LISTS[j];
    const meshAreas = mesh[field];
    for (let i = 0; i < meshAreas.length; i++)
    {
      const area = meshAreas[i];
      setEffectOption(area.effect, name, value);
    }
  }
}

// EveChildMesh::SetShaderOption (EveChildMesh.cpp:1281-1303), as EveSOF.cpp:4142 calls it: the option on the mesh's areas
// and the decals; the child has no overlay effects or attachments yet.
function addChildMeshShaderOption(childFields, name, value)
{
  addMeshShaderOption(childFields.mesh, name, value);
  for (let i = 0; i < childFields.decals.length; i++)
  {
    const decal = childFields.decals[i];
    setEffectOption(decal.decalEffect, name, value);
  }
}

function propagateInstancedMeshInstances(sourceInstances, requestedOffsets)
{
  const offsets = Array.isArray(requestedOffsets) && requestedOffsets.length
    ? requestedOffsets.map(value => arrayValue(value, identityMatrix()))
    : [identityMatrix()];
  const identityFastPath = offsets.length === 1 && isIdentityMatrix(offsets[0]);
  const instances = [];
  const instanceTransforms = [];
  if (identityFastPath)
  {
    for (let i = 0; i < sourceInstances.length; i++)
    {
      const source = sourceInstances[i];
      instances.push(clonePackedInstance(source));
      instanceTransforms.push(Array.from(unpackInstanceMatrix(source)));
    }
    return { instances, instanceTransforms };
  }

  for (let i = 0; i < offsets.length; i++)
  {
    const offset = offsets[i];
    for (let j = 0; j < sourceInstances.length; j++)
    {
      const source = sourceInstances[j];
      const combined = mat4.multiply(
        mat4.create(),
        offset,
        unpackInstanceMatrix(source)
      );
      instances.push(packInstanceMatrix(combined, source.boneIndex));
      // Fix (EveSOF.cpp:2441-2450; Carbon known defect CE-355): with placement offsets Carbon stores the transposed
      // product, which the raytraced instances then read, where without them it stores the matrix (:2461-2463); ours
      // stores the product.
      instanceTransforms.push(Array.from(combined));
    }
  }
  return { instances, instanceTransforms };
}

function clonePackedInstance(source)
{
  return {
    transform0: source.transform0.slice(),
    transform1: source.transform1.slice(),
    transform2: source.transform2.slice(),
    lastTransform0: source.lastTransform0.slice(),
    lastTransform1: source.lastTransform1.slice(),
    lastTransform2: source.lastTransform2.slice(),
    boneIndex: source.boneIndex
  };
}

function unpackInstanceMatrix(source)
{
  const t0 = source.transform0, t1 = source.transform1, t2 = source.transform2;
  return new Float32Array([
    t0[0], t1[0], t2[0], 0,
    t0[1], t1[1], t2[1], 0,
    t0[2], t1[2], t2[2], 0,
    t0[3], t1[3], t2[3], 1
  ]);
}

function packInstanceMatrix(matrix, boneIndex)
{
  const transform0 = [matrix[0], matrix[4], matrix[8], matrix[12]];
  const transform1 = [matrix[1], matrix[5], matrix[9], matrix[13]];
  const transform2 = [matrix[2], matrix[6], matrix[10], matrix[14]];
  return {
    transform0,
    transform1,
    transform2,
    lastTransform0: transform0.slice(),
    lastTransform1: transform1.slice(),
    lastTransform2: transform2.slice(),
    boneIndex: Number(boneIndex ?? 0) | 0
  };
}

function isIdentityMatrix(value)
{
  const identity = identityMatrix();
  return identity.every((item, index) => Number(value[index]) === item);
}

function translationBounds(instances)
{
  const min = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const max = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (let i = 0; i < instances.length; i++)
  {
    const instance = instances[i];
    const point = [
      instance.transform0[3],
      instance.transform1[3],
      instance.transform2[3]
    ];
    for (let axis = 0; axis < 3; axis++)
    {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { min, max };
}

function maximumInstanceScale(instances)
{
  let maxLengthSquared = 0;
  for (let i = 0; i < instances.length; i++)
  {
    const instance = instances[i];
    const rows = [instance.transform0, instance.transform1, instance.transform2];
    for (let j = 0; j < rows.length; j++)
    {
      const row = rows[j];
      const value = arrayValue(row, [0, 0, 0, 0]);
      maxLengthSquared = Math.max(
        maxLengthSquared,
        value[0] * value[0] + value[1] * value[1] + value[2] * value[2]
      );
    }
  }
  return Math.sqrt(maxLengthSquared);
}

function createInstancedMeshArea(dna, source, shaderData, resolveTexturePath)
{
  const constParameters = [];
  const parameterNames = new Set();
  for (let i = 0; i < shaderData.parameters.length; i++)
  {
    const name = shaderData.parameters[i];
    const value = dna.GetMeshAreaParameter(EveSOFDataArea.AreaType.TYPE_PRIMARY, name);
    if (!value || parameterNames.has(name)) continue;
    parameterNames.add(name);
    constParameters.push({
      _type: "Tr2ConstantEffectParameter",
      name,
      value: Array.from(value)
    });
  }
  const defaultParameterNames = sortedKeys(shaderData.defaultParameters);
  for (let i = 0; i < defaultParameterNames.length; i++)
  {
    const name = defaultParameterNames[i];
    if (parameterNames.has(name)) continue;
    parameterNames.add(name);
    constParameters.push({
      _type: "Tr2ConstantEffectParameter",
      name,
      value: Array.from(shaderData.defaultParameters.get(name))
    });
  }

  const resources = [];
  const resourceNames = new Set();
  const textureNames = sortedKeys(source.textures);
  for (let i = 0; i < textureNames.length; i++)
  {
    const name = textureNames[i];
    if (resourceNames.has(name)) continue;
    resourceNames.add(name);
    resources.push({
      _type: "TriTextureParameter",
      name,
      resourcePath: resolveTexturePath(source.textures.get(name).resFilePath)
    });
  }
  const defaultTextureNames = sortedKeys(shaderData.defaultTextures);
  for (let i = 0; i < defaultTextureNames.length; i++)
  {
    const name = defaultTextureNames[i];
    if (resourceNames.has(name)) continue;
    resourceNames.add(name);
    resources.push({
      _type: "TriTextureParameter",
      name,
      resourcePath: shaderData.defaultTextures.get(name).resFilePath
    });
  }

  const option = {
    _type: "Tr2ShaderOption",
    name: "SPACE_OBJECT_INSTANCED_ATTACHMENT",
    value: "SOIA_ENABLED"
  };
  const effect = {
    _type: "Tr2Effect",
    effectFilePath: dna.GetCompleteShaderPath(source.shader),
    options: [option],
    constParameters,
    parameters: [],
    resources,
    samplerOverrides: []
  };
  return {
    _type: "Tr2MeshArea",
    name: "hull",
    index: 0,
    count: 1,
    reversed: false,
    useSHLighting: false,
    effect
  };
}

/**
 * Carbon: CreateGlow (EveSOF.cpp:2926-2943), a file-local function: a sprite set with the animated booster glow
 * effect, as plain values.
 *
 * @returns {object} The EveSpriteSet values.
 */
function createGlow()
{
  return {
    _type: "EveSpriteSet",
    sprites: [],
    effect: {
      _type: "Tr2Effect",
      effectFilePath: "res:/Graphics/Effect/Managed/Space/Booster/BoosterGlowAnimated.fx",
      options: [],
      constParameters: [],
      parameters: [],
      resources: [
        { _type: "TriTextureParameter", name: "NoiseMap", resourcePath: "res:/Texture/global/noise.dds" },
        { _type: "TriTextureParameter", name: "DiffuseMap", resourcePath: "res:/Texture/Particle/whitesharp.dds" }
      ],
      samplerOverrides: []
    }
  };
}

// Tr2Effect::SetResourceTexture2D (Tr2Effect.cpp:2287-2298) on an effect's values: sets the path of the texture of
// that name, or adds one.
function setResourceTexture2D(effect, name, path)
{
  for (let i = 0; i < effect.resources.length; i++)
  {
    const resource = effect.resources[i];
    if (resource._type === "TriTextureParameter" && resource.name === name)
    {
      resource.resourcePath = path;
      return;
    }
  }
  effect.resources.push({ _type: "TriTextureParameter", name, resourcePath: path });
}


// EveSpaceObject2::MergeToLocatorSet (EveSpaceObject2.cpp:2885-2906) on the object's values: an empty set merges
// nothing; the set's locators go after those of the object's set of that name, or the set is added.
function mergeToLocatorSet(obj, locatorSet)
{
  if (locatorSet.locators.length === 0) return;

  for (let i = 0; i < obj.locatorSets.length; i++)
  {
    const set = obj.locatorSets[i];
    if (set.name === locatorSet.name)
    {
      for (let j = 0; j < locatorSet.locators.length; j++)
      {
        const locator = locatorSet.locators[j];
        set.locators.push(locator);
      }
      return;
    }
  }
  obj.locatorSets.push(locatorSet);
}

function sortedKeys(map)
{
  return [...map.keys()].sort((a, b) => a.localeCompare(b));
}

// EveSOF.cpp:3197-3214: the first hull's index buffers, or with several hulls those made for the combined geometry;
// each buffer as Carbon's data manager copies it (EveSOFDataMgr.cpp:966-974, :159-166).
// EveSOF.cpp:3198-3210: the decal's index buffers for the combined geometry of a multi-hull DNA; none when the item
// has none for it.
function findMultiHullDecalIndices(item, geometryPath)
{
  for (let i = 0; i < item.multiHullIndexBuffers.length; i++)
  {
    const entry = item.multiHullIndexBuffers[i];
    if (entry.combinedGeometryResPath === geometryPath) return decalIndices(entry.indexBuffers);
  }
  return [];
}

function decalIndices(indexBuffers)
{
  const result = [];
  for (let index = 0; index < indexBuffers.length; index++) result.push(indexBuffers[index].GetIndices());
  return result;
}

function effectParameters(parameters)
{
  return sortedKeys(parameters).map(name => ({
    _type: "Tr2ConstantEffectParameter",
    name,
    value: Array.from(parameters.get(name))
  }));
}

function effectResources(textures)
{
  return sortedKeys(textures).map(name => ({
    _type: "TriTextureParameter",
    name,
    resourcePath: textures.get(name).resFilePath
  }));
}

function createImpactEmitter(values)
{
  const emitterData = {
    angle: values.angle,
    innerAngle: values.innerAngle,
    minSpeed: values.minMaxSpeed[0],
    maxSpeed: values.minMaxSpeed[1]
  };
  const paramsData = {
    minLifeTime: values.minMaxLifeTime[0],
    maxLifeTime: values.minMaxLifeTime[1],
    sizes: [
      values.sizes[0],
      values.sizes[1],
      values.sizes[2]
    ],
    sizeVariance: values.sizes[3],
    colors: [0, 1, 2, 3].map(index => Array.from(values.colors[index])),
    textureIndex: values.textureIndex >>> 0,
    velocityStretchRotation: values.velocityStretchRotation,
    drag: values.drag,
    turbulenceAmplitude: values.turbulenceAmplitude,
    turbulenceFrequency: values.turbulenceFrequency >>> 0,
    colorMidpoint: values.colorMidpoint
  };
  return {
    _type: "Tr2GpuUniqueEmitter",
    rate: values.rate,
    angle: emitterData.angle,
    innerAngle: emitterData.innerAngle,
    minSpeed: emitterData.minSpeed,
    maxSpeed: emitterData.maxSpeed,
    minLifeTime: paramsData.minLifeTime,
    maxLifeTime: paramsData.maxLifeTime,
    sizes: paramsData.sizes,
    sizeVariance: paramsData.sizeVariance,
    color0: paramsData.colors[0],
    color1: paramsData.colors[1],
    color2: paramsData.colors[2],
    color3: paramsData.colors[3],
    textureIndex: paramsData.textureIndex,
    colorMidpoint: paramsData.colorMidpoint,
    velocityStretchRotation: paramsData.velocityStretchRotation,
    drag: paramsData.drag,
    turbulenceAmplitude: paramsData.turbulenceAmplitude,
    turbulenceFrequency: paramsData.turbulenceFrequency
  };
}

/**
 * Counts how many times each node is reached from a starting reference.
 *
 * Recursion stops at a node already seen. A cycle therefore terminates at a
 * repeated node, which receives an identity so projection can emit a back
 * reference. Other nodes on the cycle need not have multiple visits.
 */

function cloneFields(fields)
{
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, cloneValue(value)]));
}

function cloneValue(value)
{
  if (Array.isArray(value)) return value.map(cloneValue);
  if (!value || typeof value !== "object") return value;
  return { ...value };
}


function createSwarmBehaviorFields(source)
{
  if (!source) return null;
  const result = {};
  for (let i = 0; i < SWARM_BEHAVIOR_FIELD_NAMES.length; i++)
  {
    const name = SWARM_BEHAVIOR_FIELD_NAMES[i];
    result[name] = Number(source[name]);
  }
  result.weightDeceleration = Number(source.weightDecelerate ?? source.weightDeceleration);
  return result;
}



function SofRequestKey(path, output)
{
  return `${normalizeResourcePath(path)}\0${output}`;
}

function CollectSofRequest(requests, path, output, role, context = null)
{
  const normalizedPath = normalizeResourcePath(path);
  if (!normalizedPath) return null;
  const key = SofRequestKey(normalizedPath, output);
  if (!requests.has(key))
  {
    requests.set(key, { key, path: normalizedPath, output, role, context });
  }
  return key;
}




async function ResolveSofDependency(load, path, role, results, resultKey = path)
{
  try
  {
    const value = await load();
    results.set(resultKey, value);
    return value;
  }
  catch (cause)
  {
    const error = new Error(`EveSOF failed to resolve ${role} resource: ${path}`, { cause });
    error.code = "EVE_SOF_RESOURCE_RESOLUTION_FAILED";
    error.path = path;
    error.role = role;
    throw error;
  }
}

/**
 * Resolves a document the build inlines: a child, a controller or a model curve. Carbon's EveSOF loads each with
 * BeResMan->LoadObject (EveSOF.cpp:1904, 1914, 2006, 2169, 2257), which logs a failure and answers null
 * (BlueResMan.cpp:754-759, 765-768, 788-793), so the build goes on and each site meets the null (EveSOF.cpp:2008,
 * 2171, 2257).
 *
 * @param {() => Promise<*>} load Starts the load.
 * @param {Map<string, *>} results Where the projection pass finds it.
 * @param {string} resultKey Its key in results.
 * @returns {Promise<*>} The document, or null when it could not be loaded.
 */


// Native service exposure has no lifecycle interfaces or exposure parent.
