import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.cpp
import { exposure as be } from "#be";
import { BlueList, BlueClasses, IsMatch } from "#blue";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { EveEntity } from "../EveEntity.js";
import { INotify } from "#exposure/interfaces/INotify";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { meta, type } from "#schema";
import { BLUELISTEVENT } from "#consts/blue";
import { BehaviorGroup } from "./behaviors/BehaviorGroup.js";
import { SplineTunnelGroup } from "./behaviors/tunnels/SplineTunnelGroup.js";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { TriBatchType } from "#consts/graphics";
import { mat4 } from "#math/mat4";
import {
  createChildPerObjectRecords
} from "../perObjectData/childPerObjectRecords.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/index.js";
import { CreateLodAllocations } from "../../core/mesh/TriGeometryResAllocations.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";

/**
 * A child that drives behaviour groups - swarms, drones and the like - from its
 * own placement under the hull.
 */
@be.define({
  name: "EveChildBehaviorSystem",
  // EveChildBehaviorSystem.h:24-33: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, Tr2DeviceResource, ITr2Renderable, IInitialize, INotify, IListNotify, EveChildTransform, ITr2DebugRenderable, EveEntity ],
  // EveChildBehaviorSystem_Blue.cpp:9-36, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2Renderable, INotify, EveEntity ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "instanceCount", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "behaviorGroups", be.READ | be.PERSIST ],
    [ be.ATTR, "splineTunnels", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "GetVertexElementAddedThroughCode", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildBehaviorSystem extends EveSpaceObjectChild
{
  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_splineTunnels (PSplineTunnelGroupVector) [READ, PERSIST, NOTIFY] */


  @type.list("SplineTunnelGroup")
  splineTunnels = new BlueList();

  /** m_behaviorGroups (PBehaviorGroupVector) [READ, PERSIST] */
  @type.list("BehaviorGroup")
  behaviorGroups = new BlueList();

  /** m_instanceCount (unsigned) [READ] */
  @type.uint32
  instanceCount = 1;

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  // System-wide flattened tunnel registry with reassigned IDs (Carbon m_tunnels).
  /** @carbon */
  _tunnels = [];

  // Base-instance offsets per group (Carbon m_startInstanceValues).
  /** @carbon */
  _startInstanceValues = [];

  // Carbon m_hasUpdated: until an update ran, the object cannot be rendered.
  /** @carbon */
  _hasUpdated = false;

  /** m_vsData / m_psData - this system PERSISTENT per-object record pair. */
  _perObjectData = createChildPerObjectRecords();

  static _inverseScratch = mat4.create();
  static _parentTransform = mat4.create();

  // Carbon m_behaviorGroupLoaded/m_behaviorGroupLoadedForTunnel: one-shot
  // wiring flags for the callback pass-ins.
  /** @carbon */
  _behaviorGroupLoaded = false;

  /** @carbon */
  _behaviorGroupLoadedForTunnel = false;

  /**
   * Carbon instance streams: six float4 rows per ship, three per booster.
   *
   * @carbon
   */
  _shipInstanceBuffer = new Tr2BufferAL();

  /** m_boosterInstanceBuffer (Tr2BufferAL, h:137) @carbon */
  _boosterInstanceBuffer = new Tr2BufferAL();

  /** @carbon */
  _shipStride = 96;

  /** m_boosterStride (unsigned const, h:139) @carbon */
  _boosterStride = 48;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildBehaviorSystem.h:24-33).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon's constructor: zeroes its per-object records and prepares.
   *
   * @adapted Carbon registers with the device and prepares here, as the
   *   Tr2DeviceResource base constructor registers (Tr2DeviceResource.cpp:10-13).
   *   Here it does both on its first use (IsGood at its use site), so one built
   *   and never drawn is never listed and holds no device objects, and one left
   *   unused is released.
   */
  constructor()
  {
    super();
    this.behaviorGroups.SetNotify(this);
    this.splineTunnels.SetNotify(this);

    // Carbon's constructor memsets these records; child-mesh defaults differ.
    this._perObjectData.vs.Zero();
    this._perObjectData.ps.Zero();
  }

  /**
   * Explicit final ownership release replaces Carbon's member destructors.
   *
   * Carbon: ~EveChildBehaviorSystem (trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.cpp:63-65).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources();
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.SetVertexFunctionReferance(null);
    }
  }

  /**
   * Releases both instance streams; preparation recreates their current capacity.
   * Carbon: trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.h:69-71;
   *   EveChildBehaviorSystem.cpp:189-198 and 529-564.
   *
   * @adapted idle release destroys buffers retained by Carbon, freeing strongly
   *   registered AL storage without deterministic member destruction.
   * @carbon
   */
  ReleaseResources()
  {
    this._shipInstanceBuffer.Destroy();
    this._boosterInstanceBuffer.Destroy();
  }

  /**
   * Replaces the two native AL values, then allocates their current count.
   * Carbon: EveChildBehaviorSystem::OnPrepareResources (trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.cpp:188-197).
   *
   * @returns {boolean} Always true.
   * @adapted no destructors: both instance buffers are destroyed explicitly before the rebuild.
   *   ChangeBufferInstanceCount creates the buffers only for a prepared system here, so this also calls our own
   *   _CreateInstanceBuffers, which holds Carbon's two Create calls.
   * @carbon
   */
  _OnPrepareResources()
  {
    this._shipInstanceBuffer.Destroy();
    this._boosterInstanceBuffer.Destroy();
    this.ChangeBufferInstanceCount();
    this._CreateInstanceBuffers();
    return true;
  }

  /**
   * Carbon EveChildBehaviorSystem.cpp:88-185: wire groups, tunnels and registry membership.
   * Carbon declaration: EveChildBehaviorSystem::OnListModified (trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.h:60).
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [value] The inserted or removed item.
   * @param {BlueList|null} [list] The list that changed: behaviorGroups or splineTunnels.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (list === this.behaviorGroups)
    {
      const group = BeClasses.DynamicCast(value, BehaviorGroup);
      if (masked === BLUELISTEVENT.BELIST_INSERTED || masked === BLUELISTEVENT.BELIST_LOADFINISHED)
      {
        if (group)
        {
          group.SetVertexFunctionReferance(() => this.ChangeBufferInstanceCount());
          group.InitializeGeometryResource();
        }
        else if (masked === BLUELISTEVENT.BELIST_LOADFINISHED) this._behaviorGroupLoaded = false;
      }
      else if (masked === BLUELISTEVENT.BELIST_REMOVED && group) this.ChangeBufferInstanceCount();
    }
    if (list === this.splineTunnels)
    {
      const tunnel = BeClasses.DynamicCast(value, SplineTunnelGroup);
      if ([BLUELISTEVENT.BELIST_INSERTED, BLUELISTEVENT.BELIST_REMOVED, BLUELISTEVENT.BELIST_LOADFINISHED].includes(masked))
      {
        if (tunnel) tunnel.SetSystemTunnelFunctionReferenceAndColor(() => this.UpdateTunnelRegistry(), 0xffffff00);
        else if (masked === BLUELISTEVENT.BELIST_LOADFINISHED) this._behaviorGroupLoadedForTunnel = false;
      }
    }
    if (list === this.behaviorGroups && !(event & BLUELISTEVENT.BELIST_LOADING) && this.IsInRegistry())
    {
      // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:160, 166, 174).
      const registry = this.GetComponentRegistry();
      if (masked === BLUELISTEVENT.BELIST_INSERTED)
      {
        const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }
      else if (masked === BLUELISTEVENT.BELIST_REMOVED)
      {
        const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (let i = 0; i < list.length; i++)
        {
          const item = list[i];
          const entity = BeClasses.QueryThisInterface(item, EveEntity, item.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
          if (entity) entity.UnRegister(registry);
        }
      }
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::Initialize (cpp:67-77).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (this.staticTransform)
    {
      this.RebuildLocalTransform();
    }

    this.ChangeBufferInstanceCount();

    return true;
  }

  /**
   * Carbon EveChildBehaviorSystem::OnModified (cpp:79-86): a display change re-registers the components.
   *
   * @param {*} [value] The changed member, matched against "display" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "display"))
    {
      this.ReRegister();
    }
    return true;
  }

  /**
   * Hands every behavior group its buffer-resize callback and regenerates its
   * agents (Carbon PassInVertexesToBehaviorGroups, cpp:233-242). Carbon also
   * runs this from the Blue list notify; the JS port runs it from the first
   * UpdateSyncronous, matching Carbon's deferred-initialization comment.
   *
   * @implemented
   * @carbon
   */
  PassInVertexesToBehaviorGroups()
  {
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.SetVertexFunctionReferance(() => this.ChangeBufferInstanceCount());
      group.InitializeGeometryResource();
    }
    this._behaviorGroupLoaded = true;
  }

  /**
   * Hands every spline tunnel group the system tunnel-registry callback
   * (Carbon PassInTunnelFunctionsToBehaviorGroups, cpp:246-254).
   *
   * @implemented
   * @carbon
   */
  PassInTunnelFunctionsToBehaviorGroups()
  {
    const splineTunnels = this.splineTunnels;
    for (let i = 0; i < splineTunnels.length; i++)
    {
      const group = splineTunnels[i];
      group.SetSystemTunnelFunctionReferenceAndColor(() => this.UpdateTunnelRegistry(), 0xffffff00);
    }
    this._behaviorGroupLoadedForTunnel = true;
  }

  /**
   * Sync-side frame update (Carbon UpdateSyncronous, cpp:258-283): late
   * callback wiring, per-group vertex-declaration refresh,
   * group sync updates, then the agent simulation step.
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {Object} params - EveChildUpdateParams
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    // might be a better way to get these initialized but IInitialize doesn't
    // work since these need to be called after children are initialized
    if (!this._behaviorGroupLoaded)
    {
      this.PassInVertexesToBehaviorGroups();
    }
    if (!this._behaviorGroupLoadedForTunnel)
    {
      this.PassInTunnelFunctionsToBehaviorGroups();
    }

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.CreateVertexDeclaration();
    }

    const groups = this.behaviorGroups;
    for (let i = 0; i < groups.length; i++)
    {
      const group = groups[i];
      group.UpdateSyncronous(updateContext, params);
    }

    this._UpdateAgents(updateContext.GetDeltaT());
  }

  /**
   * Per-frame async update (Carbon UpdateAsyncronous, cpp:582-616): rebuild
   * the world transform from the parent, refresh the persistent VS/PS records,
   * then fan out to the groups.
   *
   * @adapted
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {Object} params - EveChildUpdateParams (localToWorldTransform)
   * @returns {mat4} The updated world transform.
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    // Carbon chooses the immediate child parent first. Only a direct hull
    // parent supplies inherited per-object values as well as placement.
    const localToWorldTransform = EveChildBehaviorSystem._parentTransform;
    if (params.childParent)
    {
      params.childParent.GetLocalToWorldTransform(localToWorldTransform);
    }
    else if (params.spaceObjectParent)
    {
      params.spaceObjectParent.GetLocalToWorldTransform(localToWorldTransform);
      // Carbon copies the hull records only for a direct space-object parent;
      // unlike EveChildMesh it does not rebase clip data by child translation.
      params.spaceObjectParent.GetPerObjectStructs(this._perObjectData.vs, this._perObjectData.ps);
    }
    else
    {
      mat4.copy(localToWorldTransform, params.localToWorldTransform);
    }

    // cpp:599: the OUTGOING transform becomes worldTransformLast, before the
    // new one is built.
    this._perObjectData.vs.SetAndTranspose("worldTransformLast", this.worldTransform);
    this._perObjectData.ps.SetAndTranspose("worldTransformLast", this.worldTransform);

    this.UpdateTransform(localToWorldTransform);

    this._perObjectData.vs.SetAndTranspose("worldTransform", this.worldTransform);
    this._perObjectData.ps.SetAndTranspose("worldTransform", this.worldTransform);

    // Quirk (EveChildBehaviorSystem.cpp:604; Carbon known defect CE-15): every other filler of this field stores
    // Transpose(Inverse(W)) (EveChildMesh.cpp:1049, EveChildContainer.cpp:574, EveSpaceObject2.cpp:664); this class
    // stores Inverse(W) untransposed, which differs for any placement but a scale at the origin. No shipped
    // behaviour-system shader reads the register, so the bytes match Carbon's.
    const inverse = mat4.inverseCarbon(EveChildBehaviorSystem._inverseScratch, this.worldTransform);
    this._perObjectData.vs.SetWithoutTransposing("invWorldTransform", inverse);

    // Carbon copies the stored matrix into PS unchanged (cpp:608).
    this._perObjectData.ps.SetWithoutTransposing("invWorldTransform", inverse);

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.UpdateAsyncronous(updateContext);
    }

    this._hasUpdated = true;
    return this.worldTransform;
  }

  /**
   * Carbon EveChildBehaviorSystem::UpdateVisibility (cpp:646-657).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to each group.
   * @param {mat4|null} [_parentTransform] Parent-to-world transform; unused, the groups get this system's world
   *   transform.
   * @param {number|null} [_parentLod] LOD of the owner space object; unused.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, _parentTransform = null, _parentLod = null)
  {
    if (!this.display)
    {
      return;
    }

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.UpdateVisibility(updateContext, this.worldTransform);
    }
  }

  /**
   * Publishes the updated system, fills both AL streams, then its PlayFX
   * renderables (Carbon GetRenderables). Mapping remains on the render thread.
   *
   * @param {Array} renderables Receives this system and its groups' renderables.
   * @returns {Array} The same renderables array.
   * @adapted Waits for device-tick preparation before publishing or mapping streams.
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (!this.display || !this._hasUpdated)
    {
      return renderables;
    }

    if (!this._behaviorGroupLoaded)
    {
      return renderables;
    }

    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). UpdateBuffer fills, and GetBatches draws, the streams preparing builds.
    if (!this.IsGood()) return renderables;
    renderables.push(this);

    this.UpdateBuffer(Tr2RenderContext_GetMainThreadRenderContext());

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.GetRenderables(renderables);
    }
    return renderables;
  }

  /**
   * Carbon's body is empty (EveChildBehaviorSystem.cpp:664-666): the argument is left as it was.
   *
   * @param {mat4|null} [_transform] Left unchanged.
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(_transform = null)
  {
  }

  /**
   * Carbon EveChildBehaviorSystem::Setup (EveChildBehaviorSystem.cpp:618-621): applies the SRT values through
   * EveChildTransform's Setup, qualified.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildBehaviorSystem::RegisterComponents (cpp:668-682): each behavior group that is an EveEntity
   * registers while displayed; BlueCastPtr<EveEntity> is a silent QueryThisInterface.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    if (!this.display)
    {
      return;
    }

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      const entity = BeClasses.QueryThisInterface(group, EveEntity, group.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(this.GetComponentRegistry());
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::UnRegisterComponents (cpp:684-693).
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      const entity = BeClasses.QueryThisInterface(group, EveEntity, group.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.UnRegister(this.GetComponentRegistry());
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::RegisterWithQuadRenderer (cpp:695-701).
   *
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to each behavior group.
   * @implemented
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::AddQuadsToQuadRenderer (cpp:703-714).
   *
   * @param {object} frustum The TriFrustum, passed to each behavior group.
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to each behavior group.
   * @implemented
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::GetWorldTransform (cpp:716-719).
   *
   * @returns {mat4} The system's world transform.
   * @implemented
   * @carbon
   */
  GetWorldTransform()
  {
    return this.worldTransform;
  }

  /**
   * Allocates the ship and booster streams after agent-count changes (Carbon
   * ChangeBufferInstanceCount). AL descriptions replace the native overload.
   * Before device creation the requested count is retained for prepare.
   *
   * @adapted the count is always kept; the streams are reallocated only for a
   *   prepared system, and otherwise by _OnPrepareResources, so a build allocates
   *   nothing.
   * @carbon
   */
  ChangeBufferInstanceCount()
  {
    let count = 0;
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      count += group.GetSize();
    }
    this.instanceCount = Math.max(1, count);
    if (this._state === Tr2DeviceResourceState.PREPARED) this._CreateInstanceBuffers();
  }

  /**
   * The allocation half of Carbon ChangeBufferInstanceCount: the ship and booster
   * streams for `instanceCount`.
   *
   * Split out so ChangeBufferInstanceCount allocates only for a prepared system and _OnPrepareResources allocates while preparing.
   *
   * @returns {void}
   */
  _CreateInstanceBuffers()
  {
    if (!Tr2Renderer.IsResourceCreationAllowed()) return;
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (Failed(this._shipInstanceBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
      this._shipStride, this.instanceCount, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN
    ), null, context))) return;
    this._boosterInstanceBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
      this._boosterStride, this.instanceCount, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN
    ), null, context);
  }

  /**
   * Carbon EveChildBehaviorSystem::GetDebugOptions (cpp:472-480): its own
   * "SplineTunnels" option, then every behavior group's. Carbon does not ask
   * the spline tunnel groups for theirs.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("SplineTunnels");

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::RenderDebugInfo (cpp:482-496): every
   * behavior group under the world transform, then, with "SplineTunnels",
   * every spline tunnel group under the same transform.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.RenderDebugInfo(renderer, this.worldTransform);
    }

    if (renderer.HasOption(this, "SplineTunnels"))
    {
      const splineTunnels = this.splineTunnels;
      for (let i = 0; i < splineTunnels.length; i++)
      {
        const tunnel = splineTunnels[i];
        tunnel.RenderDebugInfo(renderer, this.worldTransform);
      }
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::GetTunnels (cpp:498-501).
   *
   * @returns {Array} The tunnel registry.
   * @implemented
   * @carbon
   */
  GetTunnels()
  {
    return this._tunnels;
  }

  /**
   * Carbon EveChildBehaviorSystem::GetSplineTunnels (cpp:503-506).
   *
   * @returns {BlueList} The splineTunnels list.
   * @implemented
   * @carbon
   */
  GetSplineTunnels()
  {
    return this.splineTunnels;
  }

  /**
   * Flattens every tunnel group's tunnels into the system registry with
   * sequential IDs, then resets the behavior groups (Carbon
   * UpdateTunnelRegistry, cpp:508-527).
   *
   * @adapted Carbon copies each SplineTunnel by value into m_tunnels; here the tunnel records are shared, so the
   *   reassigned IDs stay visible to their groups.
   * @carbon
   */
  UpdateTunnelRegistry()
  {
    this._tunnels.length = 0;
    let id = 0;
    const splineTunnels = this.splineTunnels;
    for (let i = 0; i < splineTunnels.length; i++)
    {
      const group = splineTunnels[i];
      const tunnels = group.GetTunnels();
      for (let j = 0; j < tunnels.length; j++)
      {
        const tunnel = tunnels[j];
        tunnel.tunnelID = id;
        id++;
        this._tunnels.push(tunnel);
      }
    }

    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.InitializeGeometryResource();
    }
  }

  /**
   * Carbon declares `bool IsInstanceDataReady() const` (h:95) in the class's
   * ITr2InstanceData section, but defines it nowhere in trinity, and the class
   * does not take ITr2InstanceData as a base (h:24-33), so no Carbon call can
   * reach it: a call would fail to link.
   *
   * Not implemented: the name is carried so the declaration is present; there
   * is no Carbon body to port, so a call throws.
   *
   * @notImplemented Carbon declares it and defines it nowhere, so there is no body to port
   * @returns {boolean}
   * @carbon
   */
  IsInstanceDataReady()
  {
    throw new Error("EveChildBehaviorSystem.IsInstanceDataReady is declared by Carbon (EveChildBehaviorSystem.h:95) but has no Carbon body.");
  }

  /**
   * Carbon EveChildBehaviorSystem::GetInstanceBufferCount (cpp:206-209).
   *
   * @returns {number} Always 1.
   * @implemented
   * @carbon
   */
  GetInstanceBufferCount()
  {
    return 1;
  }

  /**
   * Carbon declares `unsigned int GetInstanceBufferVertexDeclaration( unsigned
   * int bufferIndex ) const` (h:97) in the class's ITr2InstanceData section,
   * but defines it nowhere in trinity, and the class does not take
   * ITr2InstanceData as a base (h:24-33), so no Carbon call can reach it: a
   * call would fail to link.
   *
   * Not implemented: the name is carried so the declaration is present; there
   * is no Carbon body to port, so a call throws.
   *
   * @notImplemented Carbon declares it and defines it nowhere, so there is no body to port
   * @param {number} _bufferIndex The instance buffer.
   * @returns {number}
   * @carbon
   */
  GetInstanceBufferVertexDeclaration(_bufferIndex)
  {
    throw new Error("EveChildBehaviorSystem.GetInstanceBufferVertexDeclaration is declared by Carbon (EveChildBehaviorSystem.h:97) but has no Carbon body.");
  }

  /**
   * Carbon EveChildBehaviorSystem::GetInstanceBufferVertexCount (cpp:221-229).
   *
   * @param {number} [_bufferIndex] Instance buffer index; unused.
   * @returns {number} The sum of every behavior group's size.
   * @implemented
   * @carbon
   */
  GetInstanceBufferVertexCount(_bufferIndex = 0)
  {
    let size = 0;
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      size += group.GetSize();
    }
    return size;
  }

  /**
   * Carbon EveChildBehaviorSystem::GetInstanceBufferBoundingBox (cpp:659-662).
   *
   * @param {number} _bufferIndex Instance buffer index; unused.
   * @param {vec3} _minBounds Receives the minimum corner; not written.
   * @param {vec3} _maxBounds Receives the maximum corner; not written.
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  GetInstanceBufferBoundingBox(_bufferIndex, _minBounds, _maxBounds)
  {
    return false;
  }

  /**
   * Carbon EveChildBehaviorSystem::HasTransparentBatches (cpp:424-441).
   *
   * @returns {boolean} True when the system is displayed and a group mesh has transparent areas.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      const mesh = group.GetMesh();
      if (this.display && mesh)
      {
        if (mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length !== 0)
        {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * No transparency, no sorting (cpp:447-450).
   *
   * @returns {number} Always 0.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    return 0;
  }

  /**
   * Carbon GetBatches: hide unready systems and mesh groups fully at sprite LOD.
   *
   * @param {object} batches The batch accumulator that receives the batches.
   * @param {number} batchType The TriBatchType being collected.
   * @param {object} perObjectData Per-object data set on every batch.
   * @param {number} [_reason] Render reason; unused.
   * @implemented
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason = 0)
  {
    if (!this.display || !this._shipInstanceBuffer.IsValid() || !this._boosterInstanceBuffer.IsValid()) return;
    if (!this.behaviorGroups.some(group => group.IsGroupVisible())) return;
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      if (group.AllTheSame() === 1) continue;
      this.GetGroupBatches(batches, batchType, perObjectData, group.GetMesh(), group);
      this.GetGroupBoosterBatches(batches, batchType, perObjectData, group);
    }
  }

  /**
   * Carbon GetGroupBatches binds the group's mesh and the shared ship stream.
   *
   * @param {object} batches The batch accumulator that receives the batches.
   * @param {number} batchType The TriBatchType whose mesh areas are drawn.
   * @param {object} perObjectData Per-object data set on every batch.
   * @param {object|null} mesh The group's mesh.
   * @param {BehaviorGroup} group The behavior group being drawn.
   * @adapted realize cold geometry through Trinity's existing allocation seam
   *   before binding; a deferred geometry descriptor would overwrite instancing.
   * @carbon
   */
  GetGroupBatches(batches, batchType, perObjectData, mesh, group)
  {
    if (!group.display || !mesh) return;
    const geometry = mesh.GetGeometryResource();
    if (!geometry || !geometry.IsGood()) return;
    const lod = geometry.GetMeshLod__LodIndex(mesh.GetMeshIndex(), 0);
    if (!lod || !CreateLodAllocations(geometry, mesh.GetMeshIndex(), lod, Tr2RenderContext_GetMainThreadRenderContext())) return;
    group.CreateVertexDeclaration();
    const areas = mesh.GetAreas(batchType);
    for (let i = 0; i < areas.length; i++)
    {
      const area = areas[i];
      if (!area.GetDisplay()) continue;
      const material = area.GetMaterialInterface();
      if (!material) continue;
      // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
      if (!material.IsGood()) continue;
      const reversed = area.GetReversed();
      if (reversed && !lod.reversedIndicesValid) continue;
      const draw = Tr2RenderBatch.resolveDrawArguments(lod, area.GetIndex(), area.GetCount(), reversed);
      if (!draw) continue;
      const batch = new Tr2RenderBatch();
      batch.SetMaterial(material);
      if (!batch.IsValid()) continue;
      batch.SetPerObjectData(perObjectData);
      batch.SetGeometry__Allocation(group.GetVertexDeclarationHandle(), lod.vertexAllocation,
        reversed ? lod.reversedIndexAllocation : lod.indexAllocation);
      batch.SetStreamSource(1, this._shipInstanceBuffer, this._shipStride);
      batch.SetDrawIndexedInstanced(draw.indexCountPerInstance, group.GetSize(),
        draw.startIndexLocation, draw.baseVertexLocation, this._startInstanceValues[group.GetGroupIndexIndicator()]);
      batches.Commit(batch);
    }
  }

  /**
   * Carbon GetGroupBoosterBatches submits boosters only to the additive pass.
   *
   * @param {object} batches The batch accumulator that receives the booster batch.
   * @param {number} batchType The TriBatchType being collected; only the additive pass draws boosters.
   * @param {object} perObjectData Per-object data set on the booster batch.
   * @param {BehaviorGroup} group The behavior group whose booster is drawn.
   * @implemented
   * @carbon
   */
  GetGroupBoosterBatches(batches, batchType, perObjectData, group)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE) return;
    const booster = group.GetBooster();
    if (!booster || !booster.GetDisplay()) return;
    const batch = booster.GetBatch(this._boosterInstanceBuffer,
      this._startInstanceValues[group.GetGroupIndexIndicator()], this._boosterStride, group.GetSize());
    batch.SetPerObjectData(perObjectData);
    batches.Commit(batch);
  }

  /**
   * Carbon EveChildBehaviorSystem::GetPerObjectData (cpp:456-468): a handle
   * over this system PERSISTENT record pair.
   *
   * @param {object|null} [_accumulator] The batch accumulator; unused.
   * @returns {{vs: object, ps: object}} The system's vertex and pixel per-object records.
   * @implemented
   * @carbon
   */
  GetPerObjectData(_accumulator = null)
  {
    return { vs: this._perObjectData.vs, ps: this._perObjectData.ps };
  }

  /**
   * Carbon method GetVertexElementAddedThroughCode (MAP_METHOD_AND_WRAP).
   *
   * @returns {Array<Array<number>>} Usage and usage-index pairs of the instance vertex elements.
   * @adapted returns Carbon's numeric Tr2VertexDefinition usage/index pairs rather than a renderer declaration.
   */
  @meta.ui({
    hidden: true
  })
  GetVertexElementAddedThroughCode()
  {
    return [[5, 8], [5, 9], [5, 10], [5, 11], [5, 12], [5, 13]];
  }

  /**
   * Advances every behaviour group's agents by one step (Carbon cpp:287-293).
   * @param {number} dt - elapsed seconds
   * @carbon
   */
  _UpdateAgents(dt)
  {
    const behaviorGroups = this.behaviorGroups;
    for (let i = 0; i < behaviorGroups.length; i++)
    {
      const group = behaviorGroups[i];
      group.UpdateAgents(dt, this);
    }
  }

  /**
   * Carbon UpdateBuffer maps both streams and writes groups in instance order.
   * Float views and offsets replace native byte-pointer arithmetic; finally
   * blocks preserve the native scope-exit unmaps, including packing failures.
   *
   * @param {object} renderContext The render context the instance buffers are mapped on.
   * @adapted typed arrays for views: float views and offsets replace the byte-pointer arithmetic, each group's offset
   *   being its start instance times 24 or 12 floats where Carbon advances by count times m_shipStride or
   *   m_boosterStride. No scope guards: nested finally blocks unmap the two buffers.
   * @carbon
   */
  UpdateBuffer(renderContext)
  {
    this._startInstanceValues.length = 0;
    const ships = this._shipInstanceBuffer.MapForWriting(renderContext);
    if (Failed(ships.result)) return;
    try
    {
      const boosters = this._boosterInstanceBuffer.MapForWriting(renderContext);
      if (Failed(boosters.result)) return;
      try
      {
        const shipData = new Float32Array(ships.data.buffer, ships.data.byteOffset, ships.data.byteLength / 4); // alloc: zero-copy view scoped to this AL mapping.
        const boosterData = new Float32Array(boosters.data.buffer, boosters.data.byteOffset, boosters.data.byteLength / 4); // alloc: zero-copy view scoped to this AL mapping.
        let start = 0;
        const behaviorGroups = this.behaviorGroups;
        for (let i = 0; i < behaviorGroups.length; i++)
        {
          const group = behaviorGroups[i];
          group.GetShipInfoForBuffer(shipData, this.worldTransform, start * 24);
          group.GetBoosterInfoForBuffer(boosterData, this.worldTransform, start * 12);
          group.SetGroupIndexIndicator(this._startInstanceValues.length);
          this._startInstanceValues.push(start);
          start += group.GetCount();
        }
      }
      finally { this._boosterInstanceBuffer.UnmapForWriting(renderContext); }
    }
    finally { this._shipInstanceBuffer.UnmapForWriting(renderContext); }
  }


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }

  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildBehaviorSystem
   * inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveChildBehaviorSystem inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveChildBehaviorSystem inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveChildBehaviorSystem inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveChildBehaviorSystem inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean} True while registered.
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
   * Leaves the given registry when it is the one this entity is in.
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
   * Asks the current registry to re-evaluate this entity's components.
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
   * The registry this entity belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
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
   * @returns {number|undefined} The slot index, or undefined.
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
}

// EveChildBehaviorSystem_Blue.cpp: native exposure.
