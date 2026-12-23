import { BlueList, IsMatch } from "#blue";
import { meta, type } from "#schema";
import { box3 } from "#math/box3";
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
import { Tr2VariableStore } from "../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../trinity/generated/trinityCore/enums.js";
import { ITr2InteriorDynamic } from "../trinity/interior/ITr2InteriorDynamic.js";
import { CjsAvatar } from "../avatar/CjsAvatar.js";
import { CjsSpaceInteriorCell } from "./CjsSpaceInteriorCell.js";
import { CjsSpaceInteriorDynamicRenderable } from "./CjsSpaceInteriorDynamicRenderable.js";

/**
 * Characters and Incarna cells in a space scene: an `IEveSpaceObject2` that sits in `EveSpaceScene.objects` and holds
 * dynamics (avatars) and cells as `Tr2InteriorScene` holds them. It updates them in the interior scene's order, culls
 * them against the space scene's frustum, and hands the scene the visible statics and, for each visible dynamic, the
 * renderable it holds for it, so their batches join the space scene's own lists. It is placed as `EveEffectRoot2` is:
 * its scaling, rotation and translation make its local-to-world transform each update (EveEffectRoot2.cpp:197-205),
 * and its members are placed in its local space.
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
 * Everything else is `IEveSpaceObject2`'s default.
 *
 * Ours: Carbon has no interior in space.
 *
 * Modelled on: EveTransform (trinity/trinity/Eve/EveTransform.h:33-42)
 * Modelled on: EveEffectRoot2 (trinity/trinity/Eve/EveEffectRoot2.h:38-235)
 * Modelled on: Tr2InteriorScene (trinity/trinity/Interior/Tr2InteriorScene.h:45-53)
 */
@meta.define({
  name: "CjsSpaceInterior",
  inherit: [ IEveSpaceObject2, ITr2ShLightingReceiver, INotify, EveEntity ],
  interfaces: [ IEveSpaceObject2, ITr2ShLightingReceiver, INotify, EveEntity ],
  members: [
    [ meta.ATTR, "dynamics", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "cells", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "scaling", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "translation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sunScale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "castShadow", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "shadowSizeThreshold", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "shLightingSampling", meta.READWRITE | meta.PERSIST ],
    [ meta.METHOD, "AddDynamic", meta.WRAP ],
    [ meta.METHOD, "RemoveDynamic", meta.WRAP ]
  ]
})
export class CjsSpaceInterior extends IEveSpaceObject2
{

  /** The dynamic objects (avatars) it holds, as `Tr2InteriorScene.dynamics` (Tr2InteriorScene_Blue.cpp:337). */
  @type.list("ITr2InteriorDynamic")
  dynamics = new BlueList();

  /** The cells it holds, as `Tr2InteriorScene.cells`; placeholders until our own cell class exists. */
  @type.list("CjsSpaceInteriorCell")
  cells = new BlueList();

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
   * sun from its characters. It reaches the V5 character entries as `CharacterSpaceSceneData.z`.
   */
  @type.float32
  sunScale = 1;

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

  /** `EveEntity::m_registry`, runtime-only. */
  registry = null;

  /** `EveEntity::m_componentIndexLookup`, runtime-only. */
  _componentIndexLookup = new Map();

  /** `EveEntity::m_indexInRegistry`, runtime-only. */
  indexInRegistry = -1;

  /**
   * `CharacterSpaceSceneData`: x, the cull direction, 1 as `Tr2InteriorScene` fills it (Tr2InteriorScene.cpp:1331);
   * y unused; z, the sun scale; w unused.
   */
  _sceneData = vec4.fromValues(1, 1, 1, 0);

  /**
   * Its estimated size on screen in pixels, from `UpdateVisibility`, as `EveSpaceObject2::m_estimatedPixelDiameterWithChildren`
   * (EveSpaceObject2.cpp:1644); `UpdateShLighting` fades the SH in by it.
   */
  _estimatedPixelDiameterWithChildren = 0;

  /** The radius of its members' sphere in its own space, from `UpdateVisibility`, as `EveSpaceObject2::m_boundingSphereRadius`. */
  _boundingSphereRadius = 0;

  /** The SH lighting it received, seven coefficients, as `EveSpaceObject2`'s `m_psData.shLightingCoefficients`. */
  _shLightingCoefficients = new Float32Array(7 * 4); // alloc: retained pixel constant block

  /** One renderable per dynamic, in the order of `dynamics`, as `EveSwarm::m_renderables` (EveSwarm.h:275). */
  @type.list("CjsSpaceInteriorDynamicRenderable")
  renderables = new BlueList();

  /**
   * The statics, and the dynamics' renderables, that `UpdateVisibility` found in the frustum, which
   * `GetRenderables__Impostors` hands out.
   */
  _visibleObjects = [];

  /**
   * Adds a dynamic once. Modelled on: Tr2InteriorScene::AddDynamic (Tr2InteriorScene.cpp:995-1015). Its renderable is
   * made, bound and registered as a caster as `EveSwarm::AddSwarmer` makes one per vehicle (EveSwarm.cpp:912-924), and
   * it is handed the V5 scene inputs the interior supplies (`CjsAvatar.sceneInputs`).
   *
   * @adapted there is no physics scene in space, so the dynamic is not added to one (`AddToScene`) and there is no
   *   pending-load list.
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

    this.dynamics.Insert(-1, dynamic);
    dynamic.sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_V5;
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(this, dynamic);
    const registry = this.GetComponentRegistry();
    if (registry && this.castShadow) renderable.Register(registry);
    this.renderables.Append(renderable);
  }

  /**
   * Removes a dynamic it holds. Modelled on: Tr2InteriorScene::RemoveDynamic (Tr2InteriorScene.cpp:1026-1046). Its
   * renderable is unbound, unregistered and dropped as `EveSwarm::RemoveSwarmer` drops a vehicle's (EveSwarm.cpp:946-963),
   * and it is handed back the interior scene's inputs, which `Tr2InteriorScene` leaves.
   *
   * @adapted there is no physics scene in space, so the dynamic leaves none (`RemoveFromScene`) and there is no
   *   pending-load list.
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

    this.dynamics.Remove(index);
    dynamic.sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR;
    const renderable = this.renderables[index];
    renderable.InitializeRenderable(null, null);
    const registry = this.GetComponentRegistry();
    if (registry) renderable.UnRegister(registry);
    this.renderables.DestructItem(renderable);
  }

  /**
   * Updates the cells and dynamics in the Incarna `Tr2InteriorScene::Update`'s order (Interior/Tr2InteriorScene.cpp:
   * 309-442 at trinity 24d033fa~1): each cell's box (:357-364), each cell's statics and maps (:393-400), every
   * dynamic's pre-physics update (:402-410), then every dynamic's post-physics update (:418-427), with no physics scene
   * as `Tr2SkinnedObject::SetLOD` passes none (Tr2SkinnedObject.cpp:804). The time is the update context's, as
   * `EveTransform::UpdateAsyncronous` takes it (EveTransform.cpp:118).
   *
   * @adapted writes none of the interior scene's globals (sun, ambient, eye position), as the space scene owns the
   *   frame; there are no curve sets, lights, pending loads or cell membership tests, and no once-per-time guard
   *   (Tr2InteriorScene.cpp:405-409), as the space scene updates each object once a frame. Its local-to-world
   *   transform is made first, as `EveEffectRoot2::UpdateSyncronous` makes it (EveEffectRoot2.cpp:201-204), with no
   *   ball or curves to move it. It registers `CharacterSpaceSceneData`, its sun scale included, on the global store.
   *   Each renderable then takes its posed dynamic, so the frame's passes share one pair of poses, and the SH it
   *   received, as `EveSwarm` hands its renderables its pixel data after updating its vehicles (EveSwarm.cpp:463, :483).
   * @param {object} updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateSyncronous(updateContext)
  {
    const simTime = updateContext.GetTime();
    const cells = this.cells, dynamics = this.dynamics;

    mat4.fromRotationTranslationScale(this._lastUpdateMatrix, this.rotation, this.translation, this.scaling);

    // Ours: the scene values the V5 character entries read outside the space per-frame buffers, registered on the
    // global store as Carbon registers such values (EveOccluder.cpp:158, Tr2InteriorScene.cpp:169). One value serves
    // every interior: two with different sun scales share the last one registered, as Carbon's interior scenes share
    // their globals.
    this._sceneData[2] = this.sunScale;
    Tr2VariableStore.globalStore().RegisterVariableInternal("CharacterSpaceSceneData", TriVariableContentType.TRIVARIABLE_FLOAT4, this._sceneData);

    for (let i = 0; i < cells.length; i++) cells[i].UpdateBoundingBox();
    for (let i = 0; i < cells.length; i++) cells[i].Update(simTime);

    for (let i = 0; i < dynamics.length; i++) dynamics[i].PrePhysicsUpdate(simTime);
    for (let i = 0; i < dynamics.length; i++) dynamics[i].PostPhysicsUpdate(simTime, null);

    // Ours: each renderable takes the posed dynamic under this object's world transform, once a frame for all passes.
    const renderables = this.renderables;
    const perInterior = this.shLightingSampling === CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_INTERIOR;
    for (let i = 0; i < renderables.length; i++)
    {
      renderables[i].Update(this._lastUpdateMatrix);
      if (perInterior) renderables[i].SetShaderData(this._shLightingCoefficients);
    }
  }

  /**
   * Does nothing: all of its update is synchronous.
   *
   * @param {object} _updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Picks each dynamic's model for the frame, then keeps what is in the frustum: each cell's statics, then each
   * dynamic (its renderable), as `Tr2InteriorScene::VisibilityQuery` and `ResolveVisibility` do
   * (Tr2InteriorScene.cpp:507-581; the statics first at trinity 24d033fa~1, Interior/Tr2InteriorScene.cpp:576-626).
   * The frustum is the update context's, as `EveTransform::UpdateVisibility` takes it (EveTransform.cpp:302-368).
   *
   * @adapted one frustum, the space scene's, serves the LOD choice and the test; the interior scene derives each from
   *   the renderer's view and projection. A dynamic's box is in this object's space, so it is tested after this
   *   object's local-to-world transform, in place of the dynamic's own `IsInFrustum`. Its size on screen is estimated
   *   from its members' sphere under that transform, as `EveSpaceObject2::UpdateVisibility` estimates its own
   *   (EveSpaceObject2.cpp:1641-1645).
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {mat4} _parentTransform The parent's world transform; unused, as the scene is its parent.
   * @returns {void}
   */
  UpdateVisibility(updateContext, _parentTransform)
  {
    const frustum = updateContext.GetFrustum();
    const cells = this.cells, dynamics = this.dynamics, visible = this._visibleObjects;
    const { box3_0, mat4_0, sph3_0, vec3_0, vec3_1 } = CjsSpaceInterior.scratch;

    for (let i = 0; i < dynamics.length; i++) dynamics[i].SetLOD(frustum);

    if (this.GetBoundingSphere(sph3_0))
    {
      this._boundingSphereRadius = sph3_0[3];
      sph3.transformMat4(sph3_0, sph3_0, this._lastUpdateMatrix);
      this._estimatedPixelDiameterWithChildren = frustum.GetPixelSizeAccrossEst(sph3_0);
    }

    visible.length = 0;
    for (let i = 0; i < cells.length; i++)
    {
      const statics = cells[i].statics;
      for (let j = 0; j < statics.length; j++)
      {
        // A static writes its own transform into the matrix it is handed, which the interior scene gives as a local
        // (Tr2InteriorScene.cpp:566-570; Tr2InteriorPlaceable.cpp:636-645).
        if (statics[j].IsInFrustum(frustum, mat4_0)) visible.push(statics[j]);
      }
    }
    for (let i = 0; i < dynamics.length; i++)
    {
      if (!dynamics[i].GetWorldBoundingBox(vec3_0, vec3_1)) continue;
      box3.fromBounds(box3_0, vec3_0, vec3_1);
      box3.transformMat4(box3_0, box3_0, this._lastUpdateMatrix);
      if (frustum.IsBoxVisible(box3_0)) visible.push(this.renderables[i]);
    }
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
      for (let i = 0; i < renderables.length; i++) renderables[i].SampleShLighting(manager, updateContext);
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
   * is a container. Modelled on: EveSwarm::RegisterComponents (EveSwarm.cpp:1000-1017).
   *
   * @returns {void}
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (!registry || !this.castShadow) return;

    const renderables = this.renderables;
    for (let i = 0; i < renderables.length; i++) renderables[i].Register(registry);
  }

  /**
   * Unregisters each renderable from its registry. Modelled on: EveSwarm::UnRegisterComponents (EveSwarm.cpp:1019-1030).
   *
   * @returns {void}
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (!registry) return;

    const renderables = this.renderables;
    for (let i = 0; i < renderables.length; i++) renderables[i].UnRegister(registry);
  }

  /**
   * A change of `castShadow` registers it again, so its renderables join or leave the casters. Modelled on:
   * EveSpaceObject2::OnModified (EveSpaceObject2.cpp:2470-2473).
   *
   * @param {string} propertyName The changed member.
   * @returns {boolean} True.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "castShadow")) this.ReRegister();
    return true;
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
   * Appends the statics and the dynamics' renderables that `UpdateVisibility` kept, as `EveTransform::GetRenderables`
   * pushes what it draws (EveTransform.cpp:272-300).
   *
   * @param {Array} out Collected renderables.
   * @param {object|null} _impostors The impostor manager; unused, as nothing here is impostored.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    const visible = this._visibleObjects;
    for (let i = 0; i < visible.length; i++) out.push(visible[i]);
    return out;
  }

  /**
   * Writes the union of its members' world boxes: each cell's box (the union of its statics', in world space as a
   * cell has no transform) and each dynamic's world box, both in this object's space. Modelled on:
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
    const cells = this.cells, dynamics = this.dynamics;
    let valid = false;

    vec3.set(vec3_2, Infinity, Infinity, Infinity);
    vec3.set(vec3_3, -Infinity, -Infinity, -Infinity);
    for (let i = 0; i < cells.length; i++)
    {
      if (!cells[i].GetBoundingBox(vec3_0, vec3_1)) continue;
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

  /** Scratch slots, written before they are read. */
  static scratch = {
    box3_0: box3.create(),
    sph3_0: sph3.create(),
    mat4_0: mat4.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    vec3_5: vec3.create()
  };
}
