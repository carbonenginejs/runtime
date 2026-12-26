import { blue, BlueClasses, BlueList, IsMatch } from "#blue";
import { BeClasses } from "#exposure/registry";
import { meta, type, SettingApplies, SettingCategory } from "#schema";
import { BLUELISTEVENT } from "#consts/blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import * as CcpLog from "#logging";
import { IEveSpaceObject2 } from "../../trinity/eve/IEveSpaceObject2.js";
import { EveSpaceObject2 } from "../../trinity/eve/spaceObject/EveSpaceObject2.js";
import { ITr2ShLightingReceiver } from "../../trinity/core/lighting/ITr2ShLightingReceiver.js";
import { INotify } from "#exposure/interfaces/INotify";
import { EveEntity } from "../../trinity/eve/EveEntity.js";
import { EveChildUpdateParams } from "../../trinity/eve/EveChildUpdateParams.js";
import { IEveEffectChildrenOwner } from "../../trinity/eve/child/IEveEffectChildrenOwner.js";
import { Tr2Lod } from "../../trinity/eve/EveLODHelper.js";
import { RawData } from "../../trinity/core/rawData/RawData.js";
import { Tr2VariableStore } from "../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../trinity/generated/trinityCore/enums.js";
import { ITr2InteriorDynamic } from "../trinity/interior/ITr2InteriorDynamic.js";
import { CjsAvatar } from "../avatar/CjsAvatar.js";
import { CjsSpaceInteriorCell } from "./CjsSpaceInteriorCell.js";
import { CjsSpaceInteriorDynamicRenderable } from "./CjsSpaceInteriorDynamicRenderable.js";
import { ITr2LightOwner } from "../../trinity/eve/lights/ITr2LightOwner.js";
import { Tr2Light } from "../../trinity/eve/lights/Tr2Light.js";
import { CreateLightRecord, ReleaseLightRecord } from "../../trinity/eve/lights/lightConversion.js";
import { Tr2LightManager } from "../../trinity/core/lighting/Tr2LightManager.js";
import { EveComponentType } from "../../trinity/eve/EntityComponents.js";
import { Tr2InteriorLightSource } from "../trinity/interior/Tr2InteriorLightSource.js";
import { Tr2InteriorPerObjectLightData } from "../generated/interior/Tr2InteriorPerObjectLightData.js";

/**
 * Characters and Incarna cells in a space scene: an `IEveSpaceObject2` that sits in `EveSpaceScene.objects` and holds
 * dynamics (avatars) as `Tr2InteriorScene` holds them, and cells as `EveSpaceObject2` holds its effect children. It
 * updates its dynamics in the interior scene's order, culls them against the space scene's frustum, and hands the scene,
 * for each visible dynamic, the renderable it holds for it, so their batches join the space scene's own lists. It is
 * placed as `EveEffectRoot2` is: its scaling, rotation and translation make its local-to-world transform each update
 * (EveEffectRoot2.cpp:197-205), and its members are placed in its local space.
 *
 * Its cells (`CjsSpaceInteriorCell`, Eve child containers whose children are the statics as `EveChildMesh`) take
 * the parent part of `EveSpaceObject2`'s: each update it fills its space per-object records, its world transforms and
 * the SH it received, and hands each cell update params naming itself as the space object parent
 * (EveSpaceObject2.cpp:582-601, :706-725), so every child mesh copies those records (`GetPerObjectStructs`,
 * `GetParentData`; EveChildMesh.cpp:998-999); it culls the cells with its world transform and adds their renderables
 * (EveSpaceObject2.cpp:1559-1567), and registers them in its registry (EveSpaceObject2.cpp:318-366).
 *
 * As `EveSwarm` holds one `EveSwarmRenderable` per member and hands the scene those rather than the members
 * (EveSwarm.cpp:916-926, :1000-1014), it holds one `CjsSpaceInteriorDynamicRenderable` per dynamic, made in
 * `AddDynamic` and dropped in `RemoveDynamic`. That renderable draws its character with the space per-object data the
 * V5 entries read, which the holder advances once a frame after updating its dynamics, and commits each character's
 * transparent batches in the Incarna order (Tr2InteriorScene.cpp:609-632).
 *
 * It supplies its characters V5 scene inputs, so each draws on its catalogue's V5 entries: `AddDynamic` hands a
 * dynamic `CjsAvatar.SceneInputs.SCENE_INPUTS_V5`, as a parent hands its child its inputs (`EveChildUpdateParams`,
 * EveSpaceObject2.cpp:580-601), and `RemoveDynamic` hands back the interior scene's default. `Tr2InteriorScene` hands
 * nothing, so its characters keep their shipped effects. It also supplies the scene values those entries read outside
 * the space per-frame buffers, `CharacterSpaceSceneData`, among them its `sunScale`.
 *
 * It receives the scene's SH lighting as `EveSpaceObject2` does (`ITr2ShLightingReceiver`). By default
 * (`shLightingSampling`) it takes one sample for the whole interior and hands each renderable the coefficients every
 * update, as `EveSwarm` hands each `EveSwarmRenderable` its pixel data (EveSwarm.cpp:463, :483); or it has each
 * renderable take its own at its character's world sphere. They stay zero while the scene has no SH manager.
 *
 * Its characters cast into the sun cascades as `EveSwarm`'s swarmers do: it is an `EveEntity`, and while
 * `castShadow` is on it registers each renderable as a shadow caster in its registry when it joins one and when it adds a
 * dynamic, and unregisters it when it leaves and when it removes the dynamic (EveSwarm.cpp:912-924, :946-963,
 * :1000-1030). `sunScale` keeps the sun's light from its characters; `castShadow` keeps their shadows.
 *
 * It holds a cloth scene as `Tr2InteriorScene` does, null unless a host sets one, as current Carbon's is: a dynamic is
 * handed it as it enters (`AddToScene`, retried each update while the dynamic is not ready) and at each post-physics
 * update, and a scene set steps after the dynamics' updates.
 *
 * Its effect children (`effectChildren`: the quads, glows, badges and other effects a room shows) take the same parent
 * part as its cells, as `EveSpaceObject2` gives its effect children: owner and registry with the list
 * (EveSpaceObject2.cpp:318-366), both update passes with the params it hands its cells (:582-601, :706-725), visibility
 * (:1694-1697), renderables (:1563-1569), the quad renderer (:2223-2263) and a place in its box; and it is their
 * `IEveEffectChildrenOwner`, so an effect's actions add and remove them (:3386-3431).
 *
 * It holds its room's lights as `Tr2InteriorScene` does (`lights`, `AddLightSource`, `RemoveLightSource`), updates
 * them as that scene does, and is an `ITr2LightOwner` while it has any, as `EveSpaceObject2` registers while its list
 * is not empty (EveSpaceObject2.cpp:408-427, :4089-4092): it hands the space scene's light manager each as a V5 light
 * (`GetLights`), matched to the interior's brightness at `lightMatchPoint`. Its `ambientColor`, decoded as the shipped
 * interior skins decode the interior scene's, reaches each character's pixel block, where the V5 entries take it in
 * place of the space scene's ambient.
 *
 * Everything else is `IEveSpaceObject2`'s default.
 *
 * Ours: Carbon has no interior in space.
 *
 * Modelled on: EveTransform (trinity/trinity/Eve/EveTransform.h:33-42)
 * Modelled on: EveEffectRoot2 (trinity/trinity/Eve/EveEffectRoot2.h:38-235)
 * Modelled on: Tr2InteriorScene (trinity/trinity/Interior/Tr2InteriorScene.h:45-53)
 * Modelled on: EveSpaceObject2 (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.h:221-240)
 */
@meta.define({
  name: "CjsSpaceInterior",
  inherit: [ IEveSpaceObject2, IInitialize, ITr2ShLightingReceiver, INotify, IListNotify, IEveEffectChildrenOwner, ITr2LightOwner, EveEntity ],
  interfaces: [ IEveSpaceObject2, IInitialize, ITr2ShLightingReceiver, INotify, IListNotify, IEveEffectChildrenOwner, ITr2LightOwner, EveEntity ],
  members: [
    [ meta.ATTR, "dynamics", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "cells", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "effectChildren", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "scaling", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "translation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sunScale", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "sunTint", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "castShadow", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "shadowSizeThreshold", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lights", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "shadowCount", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lightMatchPoint", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "ambientColor", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "reflectionScale", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "skinReflectionTint", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "garmentReflectionTint", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "localLightTint", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "localLightScale", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "characterLightingOn", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "glassClamp", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "glassHighlightGain", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "shLightingSampling", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "shLightingScale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "characterLighting", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "reflectionMapPath", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "reflectionVariableNames", meta.READWRITE | meta.NOTIFY ],
    [ meta.METHOD, "AddDynamic", meta.WRAP ],
    [ meta.METHOD, "RemoveDynamic", meta.WRAP ],
    [ meta.METHOD, "SetCharacterLighting", meta.WRAP ],
    [ meta.METHOD, "AddLightSource", meta.WRAP ],
    [ meta.METHOD, "RemoveLightSource", meta.WRAP ]
  ]
})
export class CjsSpaceInterior extends IEveSpaceObject2
{

  /** The dynamic objects (avatars) it holds, as `Tr2InteriorScene.dynamics` (Tr2InteriorScene_Blue.cpp:337). */
  @type.list("ITr2InteriorDynamic")
  dynamics = new BlueList();

  /** The cells it holds, its Eve child containers, as `EveSpaceObject2.effectChildren` (EveSpaceObject2_Blue.cpp). */
  @type.list("CjsSpaceInteriorCell")
  cells = new BlueList();

  /**
   * Its effect children, as `EveSpaceObject2.effectChildren` (EveSpaceObject2.h:747, EveSpaceObject2_Blue.cpp:361-362):
   * the effects it shows beside its cells, which hold statics only.
   */
  @type.list("EveSpaceObjectChild")
  effectChildren = new BlueList();

  /** Its scaling, as `EveEffectRoot2.scaling` (EveEffectRoot2_Blue.cpp:93). */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** Its rotation, as `EveEffectRoot2.rotation` (EveEffectRoot2_Blue.cpp:94). */
  @type.quat
  rotation = quat.create();

  /** Its translation, as `EveEffectRoot2.translation` (EveEffectRoot2_Blue.cpp:95). */
  @type.vec3
  translation = vec3.create();

  /** The local-to-world transform of the last update, as `EveEffectRoot2::m_lastUpdateMatrix` (EveEffectRoot2.h:187). */
  _lastUpdateMatrix = mat4.create();

  /**
   * What the sun's radiance on its characters is multiplied by: 1, the full sun, or 0 where the interior keeps the
   * sun from its characters. Its characters take it in their lighting settings (`Sun.w`), handed when it changes
   * (`OnModified`); its statics read it as `CharacterSpaceSceneData.z`, registered each update.
   */
  @type.float32
  sunScale = 1;

  /**
   * The tint of the sun's light on its characters, in rgb, linear as a light's colour is; white by default. Its
   * characters take it in their lighting settings (`Sun.rgb`), handed when it changes (`OnModified`). Ours.
   */
  @type.color
  sunTint = vec4.fromValues(1, 1, 1, 1);

  /**
   * Whether its characters cast into the sun cascades, as `EveSpaceObject2.castShadow` (EveSpaceObject2_Blue.cpp:233-234);
   * on by default. A change registers its renderables again.
   */
  @type.boolean
  castShadow = true;

  /**
   * The size in a cascade's shadow map, in pixels, a character must pass to cast there: Carbon's swarmer hard-codes 15
   * (EveSwarm.cpp:264); each interior can tune it.
   */
  @type.float32
  shadowSizeThreshold = 15;

  /**
   * Its room's lights, in its own space, as `Tr2InteriorScene.lights` (Tr2InteriorScene_Blue.cpp:336): added and removed
   * by `AddLightSource` and `RemoveLightSource`, and handed to the space scene's light manager as V5 lights
   * (`GetLights`).
   */
  @type.list("ITr2InteriorLight")
  lights = new BlueList();

  /**
   * How many of its first lights cast, those of them with a cone under 90 degrees, as `Tr2InteriorScene.shadowCount`
   * (Tr2InteriorScene.cpp:752-766).
   */
  @type.int32
  shadowCount = 4;

  /**
   * Where, in its own space, each light's V5 brightness equals the interior light's (`getLightMatchBrightness`): set it
   * where its characters stand. Ours.
   */
  @type.vec3
  lightMatchPoint = vec3.create();

  /**
   * Its room's ambient, as `Tr2InteriorScene.ambientColor` (Tr2InteriorScene.cpp:123), kept as authored, in gamma: its
   * characters take pow(rgb, 2.2), as the shipped interior skins decode the interior scene's, in place of the space
   * scene's ambient. The linear copy is made when the value is set (`OnModified`), as Tr2Vector4Parameter::SetValue
   * makes an sRGB value's (Shader/Parameter/Tr2Vector4Parameter.cpp:82-85), so a host that writes its components
   * calls `OnModified("ambientColor")` after.
   */
  @type.color
  ambientColor = vec4.create();

  /** The ambient it hands its characters: its own, decoded when set (`_DecodeAmbient`). */
  _ambient = vec4.create();

  /**
   * The gain of its characters' environment reflection (the V5 skin entries' `SkinReflection.fxh`): x skin, y the
   * garment material; z and w unused. At 0 a term adds nothing, so its characters look as they do without it. Its
   * characters take x and y in their lighting settings (`SkinReflection.w`, `GarmentReflection.w`), handed when it
   * changes (`OnModified`). Ours.
   */
  @type.vec4
  reflectionScale = vec4.fromValues(1, 1, 1, 0);

  /**
   * The tint of its characters' environment reflection on skin, in rgb, linear; white by default. Its characters take it
   * in their lighting settings (`SkinReflection.rgb`), handed when it changes (`OnModified`). Ours.
   */
  @type.color
  skinReflectionTint = vec4.fromValues(1, 1, 1, 1);

  /**
   * The tint of its characters' environment reflection on the garment material, in rgb, linear; white by default. Its
   * characters take it in their lighting settings (`GarmentReflection.rgb`), handed when it changes (`OnModified`). Ours.
   */
  @type.color
  garmentReflectionTint = vec4.fromValues(1, 1, 1, 1);

  /**
   * The tint of the space scene's local lights on its characters, in rgb, linear as a light's colour is; white by
   * default. Its characters take it in their lighting settings (`LocalLights.rgb`), handed when it changes
   * (`OnModified`). Ours.
   */
  @type.color
  localLightTint = vec4.fromValues(1, 1, 1, 1);

  /**
   * The gain of the space scene's local lights on its characters: 1 as they come, 0 none. Its characters take it in their
   * lighting settings (`LocalLights.w`), handed when it changes (`OnModified`). Ours.
   */
  @type.float32
  localLightScale = 1;

  /**
   * Whether its characters' lighting settings apply: on by default. Off, every character entry renders as before the
   * settings, with no decode, tint or gain but the reflection gains, the space scene's sun scale
   * (`CharacterSpaceSceneData.z`), and glass clamped at highlight gain 1, as shipped. Its characters take it in their
   * lighting settings (`Debug.x`), handed when it changes (`OnModified`). Ours.
   */
  @type.boolean
  characterLightingOn = true;

  /**
   * Whether its characters' glass clamps its lit pass's colour before output, as the shipped glass saturates it: on by
   * default; off shows the raw highlight. Its characters take it in their lighting settings (`Glass.x`), handed when it
   * changes (`OnModified`). Ours.
   */
  @type.boolean
  glassClamp = true;

  /**
   * The gain on its characters' glass highlight, the white lobe: 1 as shipped. Its characters take it in their lighting
   * settings (`Glass.y`), handed when it changes (`OnModified`). Ours.
   */
  @type.float32
  glassHighlightGain = 1;

  /**
   * Where the scene's SH lighting is sampled for its characters (`shLightingSampling`). `SH_LIGHTING_PER_INTERIOR`:
   * once for the whole interior, at its translation, as `EveSwarm` samples once for its swarmers.
   * `SH_LIGHTING_PER_CHARACTER`: once per character, at its world sphere, so characters across a room take the light
   * where they stand. Ours.
   */
  static ShLightingSampling = {
    SH_LIGHTING_PER_INTERIOR: 0,
    SH_LIGHTING_PER_CHARACTER: 1
  };

  /** Where the scene's SH lighting is sampled for its characters (`ShLightingSampling`); once per interior by default. */
  @type.int32
  @type.enum("ShLightingSampling")
  shLightingSampling = CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_INTERIOR;

  /**
   * The gain on the scene's SH lighting it hands its characters, sampled per interior or per character: 1 hands it as
   * sampled, 0 hands none. The blend of its Incarna probes and its statics' SH are not scaled: the gain converts the
   * exterior's light for the characters inside, as `ambientColor` does. Ours.
   */
  @type.float32
  shLightingScale = 1;

  /** The colour spaces `characterLighting.x` takes incoming light in. Ours. */
  static IncomingColorSpace = {
    INCOMING_COLOR_SPACE_LINEAR: 0,
    INCOMING_COLOR_SPACE_SRGB: 1
  };

  /**
   * Its characters' lighting settings, which convert the space scene's light for them: x the incoming colour space
   * (`IncomingColorSpace`), linear by default, where sRGB has its characters' shaders decode each local light's colour
   * and the sun's with pow( color, y ); y that exponent, 2.2; z a gamma adjust and w a spare, kept for later and not
   * read yet. It hands them to each character when it adds one and at `Initialize`; a change goes through
   * `SetCharacterLighting`. Nothing hands them per frame. Ours.
   */
  @type.vec4
  characterLighting = vec4.fromValues(CjsSpaceInterior.IncomingColorSpace.INCOMING_COLOR_SPACE_LINEAR, 2.2, 0, 0);

  /**
   * The sixteen registers it hands its characters: `characterLighting`, then each source's tint and strength, and the
   * rest kept for later settings, all written on every hand-over, so a character reads no register it was not given.
   */
  _characterLightingBlock = new Float32Array(16 * 4);

  /** The per-interior SH it hands its characters: the sampled coefficients times `shLightingScale`. */
  _shLightingCharacters = new Float32Array(28);

  /**
   * Its cells' reflection map, which a cell's own takes the place of; empty for none. Its static glass reads it as
   * `CellReflectionMap`, and each character takes it from the cells it is in. Ours.
   */
  @type.path("TriTextureRes")
  reflectionMapPath = "";

  /** Its reflection map, from `reflectionMapPath`. */
  _reflectionMap = null;

  /**
   * The global store names its characters' own reflection inputs read, published each update: its reflection map, or
   * the space scene's environment reflection without one (`UpdateSyncronous`). No Carbon class binds these inputs; the
   * client did. A material's own texture still takes its input (`Tr2Effect::MapPassResources`, Tr2Effect.cpp:1433-1485).
   * Not `ReflectionMap`, which in space is the scene's own. Ours, as `Tr2InteriorScene.backgroundCubemapVariableNames`
   * is for an interior stage.
   * @type {string[]}
   */
  @type.string.array()
  reflectionVariableNames = [ "ClothingReflectionCube", "GlassReflectionCube" ];

  /** The texture variables `reflectionVariableNames` names, registered in the global store at `Initialize`. @type {TriVariable[]} */
  _reflectionVariables = [];

  /**
   * The global store's `EveSpaceSceneEnvMap`, the space scene's environment reflection, which a scene registers as it is
   * made (EveSpaceScene.cpp:254); found at `Initialize`.
   * @type {?TriVariable}
   */
  _sceneEnvMap = null;

  /** The renderables whose characters took their SH from their cells' probes in the last update. */
  _probeLit = new Set();

  /** `EveEntity::m_registry`, runtime-only. */
  registry = null;

  /** `EveEntity::m_componentIndexLookup`, runtime-only. */
  _componentIndexLookup = new Map();

  /** `EveEntity::m_indexInRegistry`, runtime-only. */
  indexInRegistry = -1;

  /**
   * Whether hair casts into the sun cascades where its map's alpha passes a 4x4 Bayer threshold in shadow-map pixels, so
   * a card casts as much as it covers, in place of the shipped Shadow stage's 2x2 checkerboard, which casts half of
   * every pixel it covers. Off by default, so hair casts as shipped. Each interior writes it as
   * `CharacterSpaceSceneData.y` every update. Ours.
   */
  @meta.setting({
    name: "characterHairShadowDither",
    category: SettingCategory.CHARACTERS,
    applies: SettingApplies.ALWAYS
  })
  static characterHairShadowDither = false;

  /**
   * `CharacterSpaceSceneData`: x, the cull direction, 1 as `Tr2InteriorScene` fills it (Tr2InteriorScene.cpp:1331);
   * y, 1 with the hair shadow dither on (`characterHairShadowDither`); z, the sun scale; w unused.
   */
  _sceneData = vec4.fromValues(1, 0, 1, 0);

  /**
   * Its estimated size on screen in pixels, from `UpdateVisibility`, as `EveSpaceObject2::m_estimatedPixelDiameterWithChildren`
   * (EveSpaceObject2.cpp:1644); `UpdateShLighting` fades the SH in by it.
   */
  _estimatedPixelDiameterWithChildren = 0;

  /** The radius of its members' sphere in its own space, from `UpdateVisibility`, as `EveSpaceObject2::m_boundingSphereRadius`. */
  _boundingSphereRadius = 0;

  /** Its space per-object vertex record, which its cells' meshes copy, as `EveSpaceObject2::m_vsData`. */
  _vsData = RawData.create("EveSpaceObjectVSData");

  /** Its space per-object pixel record, which its cells' meshes copy, as `EveSpaceObject2::m_psData`. */
  _psData = RawData.create("EveSpaceObjectPSData");

  /** The SH lighting it received, seven coefficients: its pixel record's `shLightingCoefficients`, as `EveSpaceObject2`'s. */
  _shLightingCoefficients = this._psData.Get("shLightingCoefficients");

  /** The local-to-world transform of the update before the last, its pixel and vertex records' `worldTransformLast`. */
  _previousUpdateMatrix = mat4.create();

  /** The update params its synchronous pass hands its cells, refilled each frame. */
  _syncParams = new EveChildUpdateParams();

  /** The update params its asynchronous pass hands its cells, refilled each frame. */
  _asyncParams = new EveChildUpdateParams();

  /** Never written: the fresh params each pass's own are reset to, as `EveSpaceObject2._freshParams`. */
  static _freshParams = new EveChildUpdateParams();

  /** One renderable per dynamic, in the order of `dynamics`, as `EveSwarm::m_renderables` (EveSwarm.h:275). */
  @type.list("CjsSpaceInteriorDynamicRenderable")
  renderables = new BlueList();

  /**
   * The cloth simulation of its dynamics' garments, as `Tr2InteriorScene::m_apexScene` (Tr2InteriorScene.h:211): null
   * unless a host sets one, as current Carbon never fills that member. Runtime-only.
   * @type {object|null}
   */
  clothScene = null;

  /** The dynamics whose `AddToScene` has not yet succeeded, as `Tr2InteriorScene::m_dynamicsPendingLoad`. */
  _dynamicsPendingLoad = [];

  /**
   * Listens to its cells, its effect children and its lights, as `EveSpaceObject2` listens to its effect children and
   * lights (EveSpaceObject2.cpp:219).
   */
  constructor()
  {
    super();
    this.cells.SetNotify(this);
    this.effectChildren.SetNotify(this);
    this.lights.SetNotify(this);
  }

  /**
   * A cell inserted takes this interior as its owner and joins its registry; one removed leaves both, as
   * `EveSpaceObject2::OnListModified` handles its effect children (EveSpaceObject2.cpp:318-366); an effect child the same
   * (`_OnEffectChildrenModified`), and a light registers or drops its light owner (`_OnLightListModified`). A load
   * sends nothing: they take their owner at `Initialize` and join when the interior registers its components.
   *
   * @param {number} event The list event and its flags.
   * @param {number} [_key] The first index.
   * @param {number} [_key2] The second index.
   * @param {object|null} [value] The cell or effect child.
   * @param {BlueList|null} [list] The list.
   * @returns {void}
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if ((event & BLUELISTEVENT.BELIST_LOADING) !== 0) return;
    if (list === this.effectChildren)
    {
      this._OnEffectChildrenModified(event & BLUELISTEVENT.BELIST_EVENTMASK, value);
      return;
    }
    if (list === this.lights)
    {
      this._OnLightListModified(event & BLUELISTEVENT.BELIST_EVENTMASK);
      return;
    }
    if (list !== this.cells) return;
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
    const registry = this.IsInRegistry() ? this.GetComponentRegistry() : null;
    if (masked === BLUELISTEVENT.BELIST_INSERTED)
    {
      value.SetOwner(this);
      if (registry) value.Register(registry);
    }
    else if (masked === BLUELISTEVENT.BELIST_REMOVED)
    {
      if (registry) value.UnRegister(registry);
      value.SetOwner(null);
    }
    else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      for (const cell of this.cells)
      {
        if (registry) cell.UnRegister(registry);
        cell.SetOwner(null);
      }
    }
  }

  /**
   * One effect children list event, as `EveSpaceObject2::OnListModified` handles it (EveSpaceObject2.cpp:318-366): an
   * inserted child takes this interior as its owner and joins its registry while it is in one; a removed child leaves
   * the registry and its owner; an unload lets every child go. Each joins as Carbon casts it, a silent `EveEntity`
   * query (cpp:333, 340, 354).
   *
   * @adapted no controller variables are handed an inserted child (cpp:326-329): the interior has none
   * @param {number} masked The list event, masked.
   * @param {object|null} value The child.
   * @returns {void}
   */
  _OnEffectChildrenModified(masked, value)
  {
    const registry = this.IsInRegistry() ? this.GetComponentRegistry() : null;
    if (masked === BLUELISTEVENT.BELIST_INSERTED)
    {
      value.SetOwner(this);
      const entity = registry ? CjsSpaceInterior._asEntity(value) : null;
      if (entity) entity.Register(registry);
    }
    else if (masked === BLUELISTEVENT.BELIST_REMOVED)
    {
      const entity = registry ? CjsSpaceInterior._asEntity(value) : null;
      if (entity) entity.UnRegister(registry);
      value.SetOwner(null);
    }
    else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      for (let i = 0; i < this.effectChildren.length; i++)
      {
        const child = this.effectChildren[i], entity = registry ? CjsSpaceInterior._asEntity(child) : null;
        if (entity) entity.UnRegister(registry);
        child.SetOwner(null);
      }
    }
  }

  /**
   * A child as an `EveEntity`, or null: Carbon's `BlueCastPtr<EveEntity>`, a silent query (`BlueSmartPtr.h:247-301`).
   * @param {object} child The child.
   * @returns {EveEntity|null}
   */
  static _asEntity(child)
  {
    return BeClasses.QueryThisInterface(child, EveEntity, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
  }

  /**
   * Its first effect child of a name, or null. Modelled on: EveSpaceObject2::GetEffectChildByName
   * (EveSpaceObject2.cpp:3386-3397).
   * @param {string} name The child's name.
   * @returns {object|null}
   */
  GetEffectChildByName(name)
  {
    const children = this.effectChildren;
    for (let i = 0; i < children.length; i++) if (children[i].GetName() === name) return children[i];
    return null;
  }

  /**
   * Appends an effect child, which the list's insert makes its own (`OnListModified`). Modelled on:
   * EveSpaceObject2::AddToEffectChildrenList (EveSpaceObject2.cpp:3403-3414), which first hands it the object's
   * inherited properties; the interior has none.
   * @param {object} child The child.
   * @returns {void}
   */
  AddToEffectChildrenList(child)
  {
    this.effectChildren.Append(child);
  }

  /**
   * Removes an effect child it holds, which the list's removal lets go of (`OnListModified`). Modelled on:
   * EveSpaceObject2::RemoveFromEffectChildrenList (EveSpaceObject2.cpp:3417-3431), which also unregisters it before the
   * removal; here the removal does.
   * @param {object} child The child.
   * @returns {void}
   */
  RemoveFromEffectChildrenList(child)
  {
    const index = this.effectChildren.FindKey(child);
    if (index >= 0) this.effectChildren.Remove(index);
  }

  /**
   * Each cell it holds takes it as its owner, as `EveSpaceObject2::Initialize` sets its effect children's
   * (EveSpaceObject2.cpp:257-268), and so does each effect child: a load or `from` fills them without the list's insert.
   * Then its reflection map
   * is loaded, as Incarna's cell loads its own at its `Initialize` (Interior/Tr2InteriorCell.cpp:59-62 at trinity
   * 24d033fa~1), and its reflection variables are registered (`_RegisterReflectionVariables`).
   *
   * @returns {boolean} True.
   */
  Initialize()
  {
    for (let i = 0; i < this.cells.length; i++) this.cells[i].SetOwner(this);
    for (let i = 0; i < this.effectChildren.length; i++) this.effectChildren[i].SetOwner(this);
    this._SetReflectionMapPath();
    this._RegisterReflectionVariables();
    this._DecodeAmbient();
    this._HandCharacterLighting();
    return true;
  }

  /**
   * Fills its lighting settings block and hands it to each of its characters.
   *
   * @returns {void}
   */
  _HandCharacterLighting()
  {
    this._FillCharacterLightingBlock();
    for (let i = 0; i < this.renderables.length; i++) this.renderables[i].SetCharacterLighting(this._characterLightingBlock);
  }

  /**
   * Its sixteen lighting settings registers, every one written: `characterLighting`; each source's tint in rgb and
   * strength in w, the sun, the local lights, the skin reflection and the garment reflection; whether the settings apply
   * (`characterLightingOn`); the glass clamp and highlight gain; then the reserved registers, zero.
   *
   * @returns {void}
   */
  _FillCharacterLightingBlock()
  {
    const block = this._characterLightingBlock;
    block.set(this.characterLighting, 0);
    FillTintRegister(block, 4, this.sunTint, this.sunScale);
    FillTintRegister(block, 8, this.localLightTint, this.localLightScale);
    FillTintRegister(block, 12, this.skinReflectionTint, this.reflectionScale[0]);
    FillTintRegister(block, 16, this.garmentReflectionTint, this.reflectionScale[1]);
    block[20] = this.characterLightingOn ? 1 : 0;
    block[21] = 0;
    block[22] = 0;
    block[23] = 0;
    block[24] = this.glassClamp ? 1 : 0;
    block[25] = this.glassHighlightGain;
    block.fill(0, 26);
  }

  /**
   * Takes new character lighting settings and hands them to each of its characters, which write them into their
   * per-object data. Ours.
   *
   * @param {ArrayLike<number>} lighting The settings: colour space (`IncomingColorSpace`), exponent, gamma adjust, spare.
   * @returns {void}
   */
  SetCharacterLighting(lighting)
  {
    vec4.copy(this.characterLighting, lighting);
    this._HandCharacterLighting();
  }

  /**
   * Its ambient's linear copy, pow(rgb, 2.2), which its characters take; alpha as authored.
   *
   * @returns {void}
   */
  _DecodeAmbient()
  {
    const color = this.ambientColor;
    vec4.set(this._ambient, Math.pow(color[0], 2.2), Math.pow(color[1], 2.2), Math.pow(color[2], 2.2), color[3]);
  }

  /**
   * Its cells and effect children let go of it as their owner, as `EveSpaceObject2`'s destructor clears its effect children's
   * (EveSpaceObject2.cpp:251-254), and its reflection variables are cleared, as `Tr2InteriorScene` clears its own.
   *
   * @param {object} [_options] The destruct options.
   * @returns {void}
   */
  OnDestruct(_options)
  {
    for (let i = 0; i < this.cells.length; i++) this.cells[i].SetOwner(null);
    for (let i = 0; i < this.effectChildren.length; i++) this.effectChildren[i].SetOwner(null);
    for (let i = 0; i < this._reflectionVariables.length; i++) this._reflectionVariables[i].Clear();
  }

  /**
   * Registers a texture variable in the global store for each of `reflectionVariableNames`, clearing those it held
   * first, as `Tr2InteriorScene` registers its background cube map's names, and finds the space scene's environment
   * reflection (`EveSpaceSceneEnvMap`), reserving the name if no scene has registered it yet. Ours.
   *
   * @returns {void}
   * @throws {Error} For a listed name the global store holds as another type than a texture.
   */
  _RegisterReflectionVariables()
  {
    for (let i = 0; i < this._reflectionVariables.length; i++) this._reflectionVariables[i].Clear();
    const store = Tr2VariableStore.globalStore();
    this._sceneEnvMap = store.GetVariable("EveSpaceSceneEnvMap");
    this._reflectionVariables = this.reflectionVariableNames.map(name =>
    {
      const variable = store.RegisterVariableInternal(name, TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
      if (variable === null) throw new Error("CjsSpaceInterior: the global store holds " + name + " as another type than a texture");
      return variable;
    });
  }

  /**
   * Adds a dynamic once. Modelled on: Tr2InteriorScene::AddDynamic (Tr2InteriorScene.cpp:995-1015): the dynamic enters
   * the interior's cloth scene (`AddToScene`), or waits in the pending-load list until its update finds it ready. Its
   * renderable is made, bound and registered as a caster as `EveSwarm::AddSwarmer` makes one per vehicle
   * (EveSwarm.cpp:912-924), and it is handed the V5 scene inputs the interior supplies (`CjsAvatar.sceneInputs`).
   *
   * @adapted the dynamic is handed V5 scene inputs; Tr2InteriorScene hands none, as its characters read the interior's.
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic to add.
   * @returns {void}
   */
  AddDynamic(dynamic)
  {
    if (!dynamic)
    {
      CcpLog.CCP_LOGERR("Attempt to add NULL dynamic to space interior!");
      return;
    }

    if (this.dynamics.FindKey(dynamic) !== -1) return;

    if (!dynamic.AddToScene(this.clothScene) && !this._dynamicsPendingLoad.includes(dynamic)) this._dynamicsPendingLoad.push(dynamic);
    this.dynamics.Insert(-1, dynamic);
    dynamic.sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_V5;
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(this, dynamic);
    this._FillCharacterLightingBlock();
    renderable.SetCharacterLighting(this._characterLightingBlock);
    const registry = this.GetComponentRegistry();
    if (registry && this.castShadow) renderable.Register(registry);
    this.renderables.Append(renderable);
  }

  /**
   * Removes a dynamic it holds. Modelled on: Tr2InteriorScene::RemoveDynamic (Tr2InteriorScene.cpp:1026-1046): the
   * dynamic leaves the cloth scene (`RemoveFromScene`) and the pending-load list. Its renderable is unbound,
   * unregistered and dropped as `EveSwarm::RemoveSwarmer` drops a vehicle's (EveSwarm.cpp:946-963), and it is handed back
   * the interior scene's inputs, which `Tr2InteriorScene` leaves.
   *
   * @adapted the dynamic is handed back the interior's scene inputs, the default Tr2InteriorScene leaves.
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic to remove.
   * @returns {void}
   */
  RemoveDynamic(dynamic)
  {
    const index = this.dynamics.FindKey(dynamic);
    if (index === -1)
    {
      CcpLog.CCP_LOG("CjsSpaceInterior::RemoveDynamic() - interiorDynamic not found in the space interior!");
      return;
    }

    dynamic.RemoveFromScene();
    this.dynamics.Remove(index);
    const pending = this._dynamicsPendingLoad.indexOf(dynamic);
    if (pending !== -1) this._dynamicsPendingLoad.splice(pending, 1);
    dynamic.sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR;
    const renderable = this.renderables[index];
    renderable.InitializeRenderable(null, null);
    const registry = this.GetComponentRegistry();
    if (registry) renderable.UnRegister(registry);
    this.renderables.DestructItem(renderable);
  }

  /**
   * Updates the dynamics in the Incarna `Tr2InteriorScene::Update`'s order (Interior/Tr2InteriorScene.cpp: 309-442 at
   * trinity 24d033fa~1): the dynamics still waiting retry `AddToScene` (Tr2InteriorScene.cpp:430-447), then every
   * dynamic's pre-physics update (:402-410 at 24d033fa~1), then every dynamic's post-physics update (:418-427), handed
   * then its lights, as `Tr2InteriorScene::Update` does (Tr2InteriorScene.cpp:475-481), then
   * the cloth scene, which then steps their garments when a host has set one, as at trinity dbc510a98~1 (Interior/Tr2InteriorScene.cpp:395-398);
   * then its cells' and its effect children's synchronous pass, as `EveSpaceObject2::UpdateSyncronous` runs its effect
   * children's with params naming itself the space object parent (EveSpaceObject2.cpp:582-601). The time is the update context's, as
   * `EveTransform::UpdateAsyncronous` takes it (EveTransform.cpp:118).
   *
   * @adapted writes none of the interior scene's globals (sun, ambient, eye position), as the space scene owns the
   *   frame; there are no curve sets or pending loads, and no once-per-time guard
   *   (Tr2InteriorScene.cpp:405-409), as the space scene updates each object once a frame. Before the dynamics' updates
   *   it hands each cell its reflection map, and each dynamic tests every cell, so its post-physics update writes the
   *   maps of the cells it is in. Its local-to-world
   *   transform is made first, as `EveEffectRoot2::UpdateSyncronous` makes it (EveEffectRoot2.cpp:201-204), with no
   *   ball or curves to move it. It registers `CharacterSpaceSceneData`, its sun scale included, on the global store.
   *   Each renderable then takes its posed dynamic, so the frame's passes share one pair of poses, the SH it received
   *   and its decoded ambient, as `EveSwarm` hands its renderables its pixel data after updating its vehicles
   *   (EveSwarm.cpp:463, :483).
   *   Its cells' params carry no speed, bones or ball, which it has none of.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateSyncronous(updateContext)
  {
    const simTime = updateContext.GetTime();
    const cells = this.cells, dynamics = this.dynamics;

    mat4.copy(this._previousUpdateMatrix, this._lastUpdateMatrix);
    mat4.fromRotationTranslationScale(this._lastUpdateMatrix, this.rotation, this.translation, this.scaling);

    // Ours: the scene values the V5 character entries read outside the space per-frame buffers, registered on the
    // global store as Carbon registers such values (EveOccluder.cpp:158, Tr2InteriorScene.cpp:169). One value serves
    // every interior: two with different sun scales share the last one registered, as Carbon's interior scenes share
    // their globals.
    this._sceneData[1] = CjsSpaceInterior.characterHairShadowDither ? 1 : 0;
    this._sceneData[2] = this.sunScale;
    Tr2VariableStore.globalStore().RegisterVariableInternal("CharacterSpaceSceneData", TriVariableContentType.TRIVARIABLE_FLOAT4, this._sceneData);

    // Ours: each cell takes its reflection map, which a cell's own takes the place of.
    if (this._reflectionMap !== null) this._reflectionMap.KeepAlive();
    for (let i = 0; i < cells.length; i++) cells[i].SetInteriorReflectionMap(this._reflectionMap);

    // Ours: its characters' own reflection inputs take its reflection map, or the space scene's environment reflection
    // without one; the scene's reference follows its probe or nebula.
    const reflectionVariables = this._reflectionVariables;
    if (reflectionVariables.length > 0)
    {
      const reflection = this._reflectionMap !== null ? this._reflectionMap : this._sceneEnvMap.value;
      for (let i = 0; i < reflectionVariables.length; i++) reflectionVariables[i].SetValue(reflection);
    }

    // Ours: each character joins every cell it is in and takes that cell's reflection map, as Incarna's
    // Tr2InteriorScene::UpdateDynamics has each moved dynamic test every cell (Interior/Tr2InteriorScene.cpp:1943-1978
    // at trinity 24d033fa~1); every update, for every character.
    for (let i = 0; i < dynamics.length; i++)
    {
      for (let j = 0; j < cells.length; j++) dynamics[i].TestCellIntersectionAndAdd(cells[j]);
    }

    // Tr2InteriorScene.cpp:430-447: a dynamic that was not ready to enter the scene tries again.
    const pending = this._dynamicsPendingLoad;
    for (let i = 0; i < pending.length;)
    {
      if (pending[i].AddToScene(this.clothScene)) pending.splice(i, 1);
      else i++;
    }

    for (let i = 0; i < dynamics.length; i++) dynamics[i].PrePhysicsUpdate(simTime);
    for (let i = 0; i < dynamics.length; i++) dynamics[i].PostPhysicsUpdate(simTime, this.clothScene);

    // Tr2InteriorScene.cpp:475-481: its lights after the dynamics.
    const lights = this.lights;
    for (let i = 0; i < lights.length; i++) lights[i].Update(simTime);
    if (this.clothScene !== null) this.clothScene.PostUpdate(simTime);

    const params = this._syncParams.Copy(CjsSpaceInterior._freshParams);
    params.spaceObjectParent = this;
    mat4.copy(params.localToWorldTransform, this._lastUpdateMatrix);

    // Each avatar child takes its posed dynamic under this object's world transform, once a frame for all passes, as
    // its children take their parameters (EveSpaceObject2.cpp:582-601), and the SH this object hands it.
    const renderables = this.renderables;
    const perInterior = this.shLightingSampling === CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_INTERIOR;
    const handed = this._shLightingCharacters, coefficients = this._shLightingCoefficients, scale = this.shLightingScale;
    for (let i = 0; i < handed.length; i++) handed[i] = coefficients[i] * scale;
    for (let i = 0; i < renderables.length; i++)
    {
      renderables[i].UpdateSyncronous(updateContext, params);
      if (perInterior) renderables[i].SetShaderData(handed);
      renderables[i].SetAmbientColor(this._ambient);
    }
    this.UpdateSecondaryLighting();

    for (let i = 0; i < cells.length; i++) cells[i].UpdateSyncronous(updateContext, params);
    const effectChildren = this.effectChildren;
    for (let i = 0; i < effectChildren.length; i++) effectChildren[i].UpdateSyncronous(updateContext, params);
  }

  /**
   * Fills its space per-object records, then runs its cells' and effect children's asynchronous pass with params naming itself the space
   * object parent, as `EveSpaceObject2::UpdateAsyncronous` invalidates and fills its records and then runs its effect
   * children's (EveSpaceObject2.cpp:650-680, :706-725). Each cell's meshes copy the records there
   * (EveChildContainer.cpp:560-567; EveChildMesh.cpp:998-999).
   *
   * @adapted the records hold its world transforms and the SH it received; it has no ship data, clip spheres, custom
   *   data, shape ellipsoid or custom masks, so those keep their defaults.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateAsyncronous(updateContext)
  {
    const vsData = this._vsData, psData = this._psData, { mat4_0 } = CjsSpaceInterior.scratch;
    vsData.Invalidate();
    psData.Invalidate();
    mat4.invert(mat4_0, this._lastUpdateMatrix);
    vsData.SetAndTranspose("worldTransform", this._lastUpdateMatrix);
    vsData.SetAndTranspose("invWorldTransform", mat4_0);
    vsData.SetAndTranspose("worldTransformLast", this._previousUpdateMatrix);
    psData.SetAndTranspose("worldTransform", this._lastUpdateMatrix);
    psData.SetAndTranspose("invWorldTransform", mat4_0);
    psData.SetAndTranspose("worldTransformLast", this._previousUpdateMatrix);

    const params = this._asyncParams.Copy(CjsSpaceInterior._freshParams);
    params.spaceObjectParent = this;
    mat4.copy(params.localToWorldTransform, this._lastUpdateMatrix);
    const cells = this.cells, effectChildren = this.effectChildren;
    for (let i = 0; i < cells.length; i++) cells[i].UpdateAsyncronous(updateContext, params);
    for (let i = 0; i < effectChildren.length; i++) effectChildren[i].UpdateAsyncronous(updateContext, params);
  }

  /**
   * Hands a child copies of its space per-object records, the vertex record's custom data taken from the pixel
   * record's, as `EveSpaceObject2::GetPerObjectStructs` does (EveSpaceObject2.cpp:1468-1473).
   *
   * @implemented
   * @param {RawData} vsData Receives a copy of the vertex record.
   * @param {RawData} psData Receives a copy of the pixel record.
   * @returns {void}
   */
  GetPerObjectStructs(vsData, psData)
  {
    vsData.CopyFrom(this._vsData);
    psData.CopyFrom(this._psData);
    vsData.Set("customData", this._psData.Get("customData"));
  }

  /**
   * Fills a child's parent data, as `EveSpaceObject2::GetParentData` does (EveSpaceObject2.cpp:1859-1871): its world
   * transform and its pixel record's values, the SH a live view into the record. It has no ship data or clip spheres,
   * so those are the record's defaults.
   *
   * @implemented
   * @param {object} out The parent data, refreshed in place.
   * @returns {object} out
   */
  GetParentData(out)
  {
    const psData = this._psData, lane_0 = CjsSpaceInterior.scratch.lane_0;
    mat4.copy(out.transform, this._lastUpdateMatrix);
    out.killCount = 0;
    psData.Copy("shipData", out.shipData);
    psData.Copy("clipSphereCenter", out.clipSphereCenter);
    out.clipRadiusSq = psData.Copy("clipRadiusSq", lane_0)[0];
    out.clipRadius2Sq = psData.Copy("clipRadius2Sq", lane_0)[0];
    out.clipFactor = psData.Copy("clipSphereFactor", lane_0)[0];
    out.clipFactor2 = psData.Copy("clipSphereFactor2", lane_0)[0];
    out.shLighting = this._shLightingCoefficients;
    psData.Copy("customData", out.customData);
    return out;
  }

  /**
   * Picks each dynamic's model for the frame, then runs its avatar children's, its cells' and its effect children's visibility with its world
   * transform, as `EveSpaceObject2::UpdateVisibility` runs its effect children's (EveSpaceObject2.cpp:1694-1697); each
   * avatar child keeps its dynamic in the frustum, as `Tr2InteriorScene::VisibilityQuery` and `ResolveVisibility` keep
   * their dynamics (Tr2InteriorScene.cpp:507-581). The frustum is the update context's, as `EveTransform::UpdateVisibility` takes it
   * (EveTransform.cpp:302-368).
   *
   * @adapted one frustum, the space scene's, serves the LOD choice and the test; the interior scene derives each from
   *   the renderer's view and projection. A dynamic's box is in this object's space, so its child tests it after this
   *   object's local-to-world transform, in place of the dynamic's own `IsInFrustum`. Its size on screen is estimated
   *   from its members' sphere under that transform, as `EveSpaceObject2::UpdateVisibility` estimates its own
   *   (EveSpaceObject2.cpp:1641-1645). Its cells and effect children take the high LOD, as it has no LOD of its own.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {mat4} _parentTransform The parent's world transform; unused, as the scene is its parent.
   * @returns {void}
   */
  UpdateVisibility(updateContext, _parentTransform)
  {
    const frustum = updateContext.GetFrustum();
    const cells = this.cells, dynamics = this.dynamics, renderables = this.renderables;
    const { sph3_0 } = CjsSpaceInterior.scratch;

    for (let i = 0; i < dynamics.length; i++) dynamics[i].SetLOD(frustum);

    if (this.GetBoundingSphere(sph3_0))
    {
      this._boundingSphereRadius = sph3_0[3];
      sph3.transformMat4(sph3_0, sph3_0, this._lastUpdateMatrix);
      this._estimatedPixelDiameterWithChildren = frustum.GetPixelSizeAccrossEst(sph3_0);
    }

    for (let i = 0; i < renderables.length; i++) renderables[i].UpdateVisibility(updateContext, this._lastUpdateMatrix);
    for (let i = 0; i < cells.length; i++) cells[i].UpdateVisibility(updateContext, this._lastUpdateMatrix);
    const effectChildren = this.effectChildren;
    for (let i = 0; i < effectChildren.length; i++) effectChildren[i].UpdateVisibility(updateContext, this._lastUpdateMatrix, Tr2Lod.TR2_LOD_HIGH);
  }

  /**
   * Samples the scene's SH lighting for the whole interior, faded in across the low-detail threshold by its size on
   * screen; or, under `SH_LIGHTING_PER_CHARACTER`, has each renderable sample at its character's world sphere and
   * keeps none of its own. Modelled on: EveSpaceObject2::UpdateShLighting (EveSpaceObject2.cpp:1394-1404).
   *
   * @adapted the sample is at its translation, its world position, as `EveEffectRoot2` is placed; the radius is its
   *   members' sphere's.
   * @adapted under SH_LIGHTING_PER_CHARACTER each character takes its own sample, where Carbon's swarm takes one for
   *   all its swarmers.
   * @param {Tr2ShLightingManager} manager The scene's manager.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateShLighting(manager, updateContext)
  {
    const coefficients = this._shLightingCoefficients;
    coefficients.fill(0);

    if (this.shLightingSampling === CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_CHARACTER)
    {
      const renderables = this.renderables;
      for (let i = 0; i < renderables.length; i++)
      {
        if (!this._probeLit.has(renderables[i])) renderables[i].SampleShLighting(manager, updateContext, this.shLightingScale);
      }
      return;
    }

    const low = updateContext.GetLowDetailThreshold();
    if (this._estimatedPixelDiameterWithChildren > low)
    {
      const intensityFadeRadius = (updateContext.GetMediumDetailThreshold() - low) * 0.25;
      const intensity = Math.min(Math.max((this._estimatedPixelDiameterWithChildren - low) / intensityFadeRadius, 0), 1);
      manager.GetLighting(this.translation, intensity, this._boundingSphereRadius * EveSpaceObject2.secondaryLightingRadiusCutoffFactor, coefficients);
    }
  }

  /**
   * Blends each character's SH from the cells whose probes hold its probe point, each weighted by how deep the point is
   * in the cell's box (`getCellDistance`), into the character's SH matrices, as Incarna's
   * `Tr2InteriorScene::UpdateSecondaryLighting` does (Interior/Tr2InteriorScene.cpp:556-597 at trinity 40395591a~1). A
   * character inside such a cell takes the blend in place of the SH the interior samples; the others keep that.
   *
   * @adapted the blend reaches the character's renderable in the space entries' SH form (`shLightingFromProbeMatrices`),
   *   where Incarna's shaders read the matrices, and it takes the place of the sampled SH, which Incarna's interior had
   *   none of; the probe point is in the interior's space, and each cell looks up in its own.
   * @returns {void}
   */
  UpdateSecondaryLighting()
  {
    const { sh_0, mat4_2, mat4_3, mat4_4, vec3_3 } = CjsSpaceInterior.scratch;
    const renderables = this.renderables, cells = this.cells;
    this._probeLit.clear();
    for (let i = 0; i < renderables.length; i++)
    {
      const dynamic = renderables[i].dynamic;
      if (!dynamic.GetShProbePosition(vec3_3)) continue;
      const red = dynamic.GetRedLightProbeMatrix(), green = dynamic.GetGreenLightProbeMatrix(), blue = dynamic.GetBlueLightProbeMatrix();
      red.fill(0);
      green.fill(0);
      blue.fill(0);

      let totalDistance = 0;
      for (let j = 0; j < cells.length; j++)
      {
        if (!cells[j].HasSHProbes()) continue;
        const distance = CjsSpaceInterior.getCellDistance(cells[j], vec3_3);
        if (distance > 0)
        {
          cells[j].GetSHProbe(vec3_3, mat4_2, mat4_3, mat4_4);
          for (let k = 0; k < 16; k++)
          {
            red[k] += mat4_2[k] * distance;
            green[k] += mat4_3[k] * distance;
            blue[k] += mat4_4[k] * distance;
          }
          totalDistance += distance;
        }
      }
      if (totalDistance > 0)
      {
        totalDistance = 1 / totalDistance;
        for (let k = 0; k < 16; k++)
        {
          red[k] *= totalDistance;
          green[k] *= totalDistance;
          blue[k] *= totalDistance;
        }
        CjsSpaceInterior.shLightingFromProbeMatrices(red, green, blue, sh_0);
        renderables[i].SetShaderData(sh_0);
        this._probeLit.add(renderables[i]);
      }
    }
  }

  /**
   * How deep a point is in a cell's box: its least distance to the box's six faces, 0 outside the box or while the box
   * is not ready. Incarna's GetCellDistance (Interior/Tr2InteriorScene.cpp:447-463 at trinity 24d033fa~1), a free
   * function there.
   *
   * @param {CjsSpaceInteriorCell} cell The cell.
   * @param {vec3} point The point, in the interior's space.
   * @returns {number}
   */
  static getCellDistance(cell, point)
  {
    const scratch = CjsSpaceInterior.scratch, vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5;
    if (!cell.GetBoundingBox(vec3_4, vec3_5)) return 0;

    let distance = point[0] - vec3_4[0];
    distance = Math.min(distance, point[1] - vec3_4[1]);
    distance = Math.min(distance, point[2] - vec3_4[2]);
    distance = Math.min(distance, vec3_5[0] - point[0]);
    distance = Math.min(distance, vec3_5[1] - point[1]);
    distance = Math.min(distance, vec3_5[2] - point[2]);
    return Math.max(distance, 0);
  }

  /**
   * Three probe SH matrices, red, green and blue, in the space entries' SH form: each channel's irradiance over the
   * unit normal n, the quadratic form (n, 1) M (n, 1), rewritten in the seven rows `EvaluateShLighting` reads (rows 0-2
   * each channel's linear band and constant, rows 3-5 its xy, yz, zz and zx terms, row 6 the x² - y² term of all three),
   * x² + y² + z² = 1 folding the squares into the constant, the zz term and x² - y². Ours.
   *
   * No factor is applied, so the space entries' 1 / π gives the albedo times the irradiance over π. Whether Incarna's
   * shaders divided by π is unknown: they are not in Carbon's history.
   *
   * @param {mat4} red The red matrix.
   * @param {mat4} green The green matrix.
   * @param {mat4} blue The blue matrix.
   * @param {Float32Array} out Receives the 28 floats.
   * @returns {Float32Array} out
   */
  static shLightingFromProbeMatrices(red, green, blue, out)
  {
    for (let c = 0; c < 3; c++)
    {
      const m = c === 0 ? red : c === 1 ? green : blue;
      const half = (m[0] + m[5]) * 0.5;
      out[c * 4] = m[3] + m[12];
      out[c * 4 + 1] = m[7] + m[13];
      out[c * 4 + 2] = m[11] + m[14];
      out[c * 4 + 3] = m[15] + half;
      out[12 + c * 4] = m[1] + m[4];
      out[12 + c * 4 + 1] = m[6] + m[9];
      out[12 + c * 4 + 2] = m[10] - half;
      out[12 + c * 4 + 3] = m[2] + m[8];
      out[24 + c] = (m[0] - m[5]) * 0.5;
    }
    out[27] = 0;
    return out;
  }

  /**
   * Drops the SH lighting it received, its own and each renderable's. Modelled on: EveSpaceObject2::ClearShLighting
   * (EveSpaceObject2.cpp:1406-1409).
   *
   * @returns {void}
   */
  ClearShLighting()
  {
    const coefficients = this._shLightingCoefficients, renderables = this.renderables;
    coefficients.fill(0);
    for (let i = 0; i < renderables.length; i++) renderables[i].SetShaderData(coefficients);
  }

  /**
   * Registers each renderable as a shadow caster in its registry while `castShadow` is on, and nothing of its own: it
   * is a container. Modelled on: EveSwarm::RegisterComponents (EveSwarm.cpp:1000-1017). Its cells join the registry
   * as `EveSpaceObject2::RegisterComponents` registers its effect children (EveSpaceObject2.cpp:4104-4111), and their
   * meshes cast by their own `castShadow`; so do its effect children, each an `EveEntity` (`_asEntity`). While it
   * has lights it registers as their owner, as `EveSpaceObject2` does (EveSpaceObject2.cpp:4089-4092).
   *
   * @returns {void}
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (!registry) return;

    if (this.lights.length) registry.RegisterComponent(EveComponentType.LightOwner, this);
    const cells = this.cells, effectChildren = this.effectChildren;
    for (let i = 0; i < cells.length; i++) cells[i].Register(registry);
    for (let i = 0; i < effectChildren.length; i++)
    {
      const entity = CjsSpaceInterior._asEntity(effectChildren[i]);
      if (entity) entity.Register(registry);
    }
    if (!this.castShadow) return;

    const renderables = this.renderables;
    for (let i = 0; i < renderables.length; i++) renderables[i].Register(registry);
  }

  /**
   * Unregisters itself as a light owner and each renderable, cell and effect child from its registry. Modelled on:
   * EveSwarm::UnRegisterComponents (EveSwarm.cpp:1019-1030), and `EveSpaceObject2::UnRegisterComponents` for its
   * effect children (EveSpaceObject2.cpp:4133-4140).
   *
   * @returns {void}
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (!registry) return;

    registry.UnRegisterComponent(EveComponentType.LightOwner, this);
    const cells = this.cells, effectChildren = this.effectChildren;
    for (let i = 0; i < cells.length; i++) cells[i].UnRegister(registry);
    for (let i = 0; i < effectChildren.length; i++)
    {
      const entity = CjsSpaceInterior._asEntity(effectChildren[i]);
      if (entity) entity.UnRegister(registry);
    }
    const renderables = this.renderables;
    for (let i = 0; i < renderables.length; i++) renderables[i].UnRegister(registry);
  }

  /**
   * A change of `castShadow` registers it again, so its renderables join or leave the casters. Modelled on:
   * EveSpaceObject2::OnModified (EveSpaceObject2.cpp:2470-2473). A change of `reflectionMapPath` loads its map
   * through resMan, as Incarna's cell loads its own (Interior/Tr2InteriorCell.cpp:85-107 at trinity 24d033fa~1). A
   * change of `reflectionVariableNames` registers its reflection variables again.
   *
   * @param {string} propertyName The changed member.
   * @returns {boolean} True.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "castShadow")) this.ReRegister();
    if (IsMatch(propertyName, "reflectionMapPath")) this._SetReflectionMapPath();
    if (IsMatch(propertyName, "reflectionVariableNames")) this._RegisterReflectionVariables();
    if (IsMatch(propertyName, "ambientColor")) this._DecodeAmbient();
    if (IsMatch(propertyName, "sunScale") || IsMatch(propertyName, "sunTint") || IsMatch(propertyName, "localLightTint")
      || IsMatch(propertyName, "localLightScale") || IsMatch(propertyName, "reflectionScale")
      || IsMatch(propertyName, "skinReflectionTint") || IsMatch(propertyName, "garmentReflectionTint")
      || IsMatch(propertyName, "characterLightingOn") || IsMatch(propertyName, "glassClamp")
      || IsMatch(propertyName, "glassHighlightGain")) this._HandCharacterLighting();
    return true;
  }

  /**
   * Its reflection map from `reflectionMapPath`, through resMan; none for an empty path. Modelled on:
   * Tr2InteriorCell::SetReflectionMapPath (Interior/Tr2InteriorCell.cpp:85-99 at trinity 24d033fa~1).
   *
   * @returns {void}
   */
  _SetReflectionMapPath()
  {
    this._reflectionMap = this.reflectionMapPath ? blue.resMan.GetResource(this.reflectionMapPath) : null;
  }

  /**
   * Whether it belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one it is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks its registry to re-evaluate its components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry it belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null}
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined}
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }

  /**
   * Appends its avatar children's renderables, then its cells', then its effect children's, as `EveSpaceObject2` adds its effect children's
   * (EveSpaceObject2.cpp:1559-1567); a child adds itself while `UpdateVisibility` kept it.
   *
   * @param {Array} out Collected renderables.
   * @param {object|null} _impostors The impostor manager; unused, as nothing here is impostored.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    const renderables = this.renderables, cells = this.cells;
    for (let i = 0; i < renderables.length; i++) renderables[i].GetRenderables(out);
    for (let i = 0; i < cells.length; i++) cells[i].GetRenderables(out);
    const effectChildren = this.effectChildren;
    for (let i = 0; i < effectChildren.length; i++) effectChildren[i].GetRenderables(out);
    return out;
  }

  /**
   * Registers its effect children with the quad renderer, as `EveSpaceObject2::RegisterWithQuadRenderer` registers its
   * effect children (EveSpaceObject2.cpp:2223-2233); its cells hold statics only.
   *
   * @param {object} quadRenderer The scene's quad renderer.
   * @returns {void}
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    const effectChildren = this.effectChildren;
    for (let i = 0; i < effectChildren.length; i++) effectChildren[i].RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Adds its effect children's quads for the frame, as `EveSpaceObject2::AddQuadsToQuadRenderer` adds its effect
   * children's (EveSpaceObject2.cpp:2241-2263); the interior has no display flag or impostor mode to stop them.
   *
   * @param {object} frustum The frame's frustum.
   * @param {object} quadRenderer The scene's quad renderer.
   * @returns {void}
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    const effectChildren = this.effectChildren;
    for (let i = 0; i < effectChildren.length; i++) effectChildren[i].AddQuadsToQuadRenderer(frustum, quadRenderer);
  }

  /**
   * Writes the union of its members' boxes in this object's space: each cell's and effect child's world sphere, brought
   * into this space by the inverse of the last update's transform, and each dynamic's world box. Effect children count,
   * as `EveSpaceObject2::GetBoundingSphere` counts them in its bounds with children (EveSpaceObject2.cpp:2515-2521). Modelled on:
   * EveTransform::GetLocalBoundingBox (EveTransform.cpp:375-383).
   *
   * @param {vec3} min Receives the minimum corner.
   * @param {vec3} max Receives the maximum corner.
   * @returns {boolean} Whether any member has a box.
   */
  GetLocalBoundingBox(min, max)
  {
    const scratch = CjsSpaceInterior.scratch;
    const vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec3_2 = scratch.vec3_2, vec3_3 = scratch.vec3_3;
    const { mat4_1, sph3_1 } = scratch;
    const cells = this.cells, effectChildren = this.effectChildren, dynamics = this.dynamics;
    let valid = false;

    vec3.set(vec3_2, Infinity, Infinity, Infinity);
    vec3.set(vec3_3, -Infinity, -Infinity, -Infinity);
    if (cells.length || effectChildren.length) mat4.invert(mat4_1, this._lastUpdateMatrix);
    for (let i = 0; i < cells.length + effectChildren.length; i++)
    {
      const member = i < cells.length ? cells[i] : effectChildren[i - cells.length];
      if (!member.GetBoundingSphere(sph3_1)) continue;
      sph3.transformMat4(sph3_1, sph3_1, mat4_1);
      vec3.set(vec3_0, sph3_1[0] - sph3_1[3], sph3_1[1] - sph3_1[3], sph3_1[2] - sph3_1[3]);
      vec3.set(vec3_1, sph3_1[0] + sph3_1[3], sph3_1[1] + sph3_1[3], sph3_1[2] + sph3_1[3]);
      vec3.min(vec3_2, vec3_2, vec3_0);
      vec3.max(vec3_3, vec3_3, vec3_1);
      valid = true;
    }
    for (let i = 0; i < dynamics.length; i++)
    {
      if (!dynamics[i].GetWorldBoundingBox(vec3_0, vec3_1)) continue;
      vec3.min(vec3_2, vec3_2, vec3_0);
      vec3.max(vec3_3, vec3_3, vec3_1);
      valid = true;
    }

    if (!valid) return false;
    vec3.copy(min, vec3_2);
    vec3.copy(max, vec3_3);
    return true;
  }

  /**
   * Writes the sphere around its members' box, as `EveTransform::GetBoundingSphere` makes one from its box
   * (EveTransform.cpp:402-433, `BoundingSphereFromBox`, Utilities/BoundingSphere.cpp:182-197); the query changes
   * nothing, as every member is in the box.
   *
   * @param {vec4} sphere Receives centre xyz and radius w.
   * @param {number} [_query] A BoundingSphereQuery.
   * @returns {boolean} Whether any member has a box.
   */
  GetBoundingSphere(sphere, _query)
  {
    const scratch = CjsSpaceInterior.scratch, vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5;
    if (!this.GetLocalBoundingBox(vec3_4, vec3_5)) return false;
    sph3.fromBounds(sphere, vec3_4, vec3_5);
    return true;
  }

  /**
   * Writes the model centre: the centre of its members' box, or the local origin when no member has one, through the
   * transform its scaling, rotation and translation make now. Modelled on: EveEffectRoot2::UpdateModelCenterWorldPosition
   * (EveEffectRoot2.cpp:403-412), which rebuilds that transform rather than using the last update's.
   *
   * @adapted the interior has no world transform to update (no ball or curves), so the transform is its placement alone.
   * @param {vec3} position Receives the position.
   * @param {number} _time Blue time in ticks.
   * @returns {void}
   */
  UpdateModelCenterWorldPosition(position, _time)
  {
    const { mat4_0 } = CjsSpaceInterior.scratch;
    mat4.fromRotationTranslationScale(mat4_0, this.rotation, this.translation, this.scaling);
    this._ModelCenterAt(position, mat4_0);
  }

  /**
   * Writes the model centre: the centre of its members' box, or the local origin when no member has one, through
   * the last update's local-to-world transform. Modelled on: EveEffectRoot2::GetModelCenterWorldPosition
   * (EveEffectRoot2.cpp:414-418), its bounds' centre.
   *
   * @param {vec3} position Receives the position.
   * @returns {void}
   */
  GetModelCenterWorldPosition(position)
  {
    this._ModelCenterAt(position, this._lastUpdateMatrix);
  }

  /**
   * Writes the centre of the members' box, or the local origin when no member has one, through a transform.
   *
   * @param {vec3} position Receives the position.
   * @param {mat4} transform The local-to-world transform.
   * @returns {void}
   */
  _ModelCenterAt(position, transform)
  {
    const scratch = CjsSpaceInterior.scratch, vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5;
    if (this.GetLocalBoundingBox(vec3_4, vec3_5))
    {
      vec3.add(vec3_4, vec3_4, vec3_5);
      vec3.scale(position, vec3_4, 0.5);
    }
    else vec3.set(position, 0, 0, 0);
    vec3.transformMat4(position, position, transform);
  }

  /**
   * Writes the last update's local-to-world transform. Modelled on: EveEffectRoot2::GetLocalToWorldTransform
   * (EveEffectRoot2.cpp:432-436).
   *
   * @param {mat4} transform Receives the matrix.
   * @returns {void}
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.copy(transform, this._lastUpdateMatrix);
  }

  /**
   * Adds a light to its room, once, as `Tr2InteriorScene::AddLightSource` does (Tr2InteriorScene.cpp:937-954); a null
   * light is logged.
   *
   * Modelled on: Tr2InteriorScene::AddLightSource (trinity/trinity/Interior/Tr2InteriorScene.cpp:937-954)
   * @param {ITr2InteriorLight|null} lightSource The light.
   * @returns {void}
   */
  AddLightSource(lightSource)
  {
    if (!lightSource)
    {
      CcpLog.CCP_LOGERR("Attempt to add NULL light source to interior scene!");
      return;
    }
    if (this.lights.FindKey(lightSource) === -1) this.lights.Insert(-1, lightSource);
  }

  /**
   * Removes a light from its room, as `Tr2InteriorScene::RemoveLightSource` does (Tr2InteriorScene.cpp:964-984); one it
   * does not hold is logged. Its cells hold statics only, so there is no cell to take the light from.
   *
   * Modelled on: Tr2InteriorScene::RemoveLightSource (trinity/trinity/Interior/Tr2InteriorScene.cpp:964-984)
   * @param {ITr2InteriorLight} lightSource The light.
   * @returns {void}
   */
  RemoveLightSource(lightSource)
  {
    const index = this.lights.FindKey(lightSource);
    if (index === -1)
    {
      CcpLog.CCP_LOGERR("CjsSpaceInterior.RemoveLightSource() - interiorLightSource not found in the interior!");
      return;
    }
    this.lights.Remove(index);
  }

  /**
   * Hands the space scene's light manager each of its lights as a V5 light, one record each, as
   * `EveSmartLightPointLight::GetLights` hands its placements (EveSmartLightPointLight.cpp:68-138): what the light's
   * `PopulateLightData` gives (Tr2InteriorLightSource.cpp:100-138), its position and the reverse of its cone's
   * direction taken into the world by this object's transform (V5 lights by dot(direction, L), the interior by
   * dot(spotDirection, -L)), its radius by its scale, its linear colour times `getLightMatchBrightness` at
   * `lightMatchPoint`, and its cone's cosines; a light with no cone is a point light. Those of its first
   * `shadowCount` lights whose cone is under 90 degrees cast, as `Tr2InteriorScene::RenderShadows` renders their maps
   * (Tr2InteriorScene.cpp:752-766). Each is submitted without the radius scale (`AddLight(record, false)`).
   *
   * Ours: Carbon has no interior in space, so the conversion is its own.
   * @param {Tr2LightManager} lightManager The light manager collecting lights.
   * @returns {void}
   */
  GetLights(lightManager)
  {
    const lights = this.lights, m = this._lastUpdateMatrix;
    const record = CjsSpaceInterior._lightRecord, data = CjsSpaceInterior._interiorLightData;
    const { vec3_0 } = CjsSpaceInterior.scratch;

    // The scale of its world basis, as EveChildContainer::GetLights takes its own (EveChildContainer.cpp:665-667).
    const scaling = (
      Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) +
      Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]) +
      Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10])
    ) / 3;

    for (let i = 0; i < lights.length; i++)
    {
      const light = lights[i];
      light.PopulateLightData(data);

      const brightness = CjsSpaceInterior.getLightMatchBrightness(vec3.distance(data.position, this.lightMatchPoint), data.radius, data.pointLightFalloff);
      vec3.transformMat4(record.position, data.position, m);
      vec3.scale(record.color, data.color, brightness);
      record.radius = data.radius * scaling;
      record.innerRadius = 0;
      record.flags = Tr2LightManager.FLAG_AFFECTS_SURFACES;
      record.owner = this;

      if (data.coneCosAlphaOuter < 1)
      {
        vec3.negate(vec3_0, data.spotDirection);
        vec3.set(record.direction,
          vec3_0[0] * m[0] + vec3_0[1] * m[4] + vec3_0[2] * m[8],
          vec3_0[0] * m[1] + vec3_0[1] * m[5] + vec3_0[2] * m[9],
          vec3_0[0] * m[2] + vec3_0[1] * m[6] + vec3_0[2] * m[10]);
        vec3.normalize(record.direction, record.direction);
        record.outerAngle = data.coneCosAlphaOuter;
        record.innerAngle = data.coneCosAlphaInner;
        // 1 / tan of the outer half-angle, as LightData::AsPerSpotLightData gives it (Tr2Light.cpp:80).
        record.projectionPlaneDistance = data.coneCosAlphaOuter / Math.sqrt(1 - data.coneCosAlphaOuter * data.coneCosAlphaOuter);
        record.lightType = Tr2Light.SPOT_LIGHT;
      }
      else
      {
        vec3.set(record.direction, 0, 0, -1);
        record.outerAngle = 0;
        record.innerAngle = 0;
        record.projectionPlaneDistance = 1;
        record.lightType = Tr2Light.POINT_LIGHT;
      }

      if (i < this.shadowCount && BeClasses.DynamicCast(light, Tr2InteriorLightSource).coneAlphaOuter < 90)
      {
        record.flags |= Tr2LightManager.FLAG_CASTS_SHADOWS;
      }

      lightManager.AddLight(record, false);
    }
    ReleaseLightRecord(record);
  }

  /**
   * Leaves adding a light to owners that override this native default; its lights come through `AddLightSource`.
   *
   * @implemented
   * @param {object} _light The Tr2Light.
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#AddLight
   */
  AddLight(_light)
  {
  }

  /**
   * Leaves clearing lights to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#ClearLights
   */
  ClearLights()
  {
  }

  /**
   * One lights list event: the first light registers it as a light owner, the last removal or an unload drops it, as
   * `EveSpaceObject2` follows its lights list (EveSpaceObject2.cpp:408-427).
   *
   * @param {number} masked The list event, masked to its change bits.
   * @returns {void}
   */
  _OnLightListModified(masked)
  {
    if (!this.IsInRegistry()) return;
    const registry = this.GetComponentRegistry();
    if (masked === BLUELISTEVENT.BELIST_UNLOADSTART || (masked === BLUELISTEVENT.BELIST_REMOVED && !this.lights.length))
    {
      registry.UnRegisterComponent(EveComponentType.LightOwner, this);
    }
    else if (masked === BLUELISTEVENT.BELIST_INSERTED && this.lights.length === 1)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * The brightness that makes a V5 light equal an interior light at a distance from it: the interior's attenuation,
   * 1 - saturate(distance / radius)^falloff (the shipped interior skins' light loop), over the quad v5 falloff, that of
   * `GetLocalLightFalloff` (custom/interior/SpaceObjectLighting.fxh:45-50). Ours.
   *
   * @param {number} distance The distance from the light where the two match.
   * @param {number} radius The light's radius.
   * @param {number} falloff The interior light's falloff exponent.
   * @returns {number} The brightness; 0 at or past the radius.
   */
  static getLightMatchBrightness(distance, radius, falloff)
  {
    const offset = 0.001, atRadius = 1 / (radius + offset);
    const quadV5 = Math.min(Math.max((1 / (distance + offset) - atRadius) / (1 / offset - atRadius), 0), 1) / offset;
    if (quadV5 <= 0) return 0;
    return (1 - Math.pow(Math.min(Math.max(distance / radius, 0), 1), falloff)) / quadV5;
  }

  /**
   * The light record `GetLights` fills for each light and `ReleaseLightRecord` clears after them.
   *
   * @adapted a reused static record stands in for a per-call local; Tr2LightManager.AddLight copies it.
   */
  static _lightRecord = CreateLightRecord();

  /** The interior light data `GetLights` has each light's `PopulateLightData` fill. */
  static _interiorLightData = new Tr2InteriorPerObjectLightData();

  /** Scratch slots, written before they are read. */
  static scratch = {
    lane_0: new Float32Array(1),
    sh_0: new Float32Array(28),
    mat4_2: mat4.create(),
    mat4_3: mat4.create(),
    mat4_4: mat4.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    vec3_5: vec3.create(),
    sph3_0: sph3.create(),
    sph3_1: sph3.create(),
    mat4_0: mat4.create(),
    mat4_1: mat4.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    vec3_5: vec3.create()
  };
}

/**
 * Writes one tint register of a character lighting settings block: the tint's rgb, then the strength.
 *
 * @param {Float32Array} block The block.
 * @param {number} offset Where the register starts.
 * @param {ArrayLike<number>} tint The tint; rgb is read.
 * @param {number} strength The strength.
 * @returns {void}
 */
function FillTintRegister(block, offset, tint, strength)
{
  block[offset] = tint[0];
  block[offset + 1] = tint[1];
  block[offset + 2] = tint[2];
  block[offset + 3] = strength;
}
