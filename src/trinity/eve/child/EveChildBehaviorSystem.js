import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.cpp
import { exposure as be } from "#be";
import { BlueList, IsMatch } from "#blue";
import { IListNotify } from "../../../blue/exposure/IListNotify.js";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { EveEntity } from "../EveEntity.js";
import { INotify } from "../../../blue/exposure/INotify.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { type } from "#schema";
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
import { ITr2DebugRenderable } from "#interfaces";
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
export class EveChildBehaviorSystem extends EveChildTransform
{

  /** m_rotation (Quaternion) [READWRITE, PERSIST] - EveChildBehaviorSystem_Blue.cpp:18 */

  @type.quat
  rotation = quat.create();

  /** m_translation (Vector3) [READWRITE, PERSIST] - EveChildBehaviorSystem_Blue.cpp:19 */

  @type.vec3
  translation = vec3.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] - EveChildBehaviorSystem_Blue.cpp:20 */

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_localTransform (Matrix) [READWRITE, PERSIST] (EveChildBehaviorSystem_Blue.cpp:21) */

  @type.mat4
  localTransform = mat4.create();

  /** m_splineTunnels (PSplineTunnelGroupVector) [READ, PERSIST, NOTIFY] */


  @type.list("SplineTunnelGroup")
  splineTunnels = new BlueList(SplineTunnelGroup, { className: "SplineTunnelGroup" });

  /** m_behaviorGroups (PBehaviorGroupVector) [READ, PERSIST] */

  @type.list("BehaviorGroup")
  behaviorGroups = new BlueList(BehaviorGroup, { className: "BehaviorGroup" });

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

  _boosterInstanceBuffer = new Tr2BufferAL();

  /** @carbon */
  _shipStride = 96;

  _boosterStride = 48;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildBehaviorSystem.h:24-33).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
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
   *   unused is released (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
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
    for (const group of this.behaviorGroups) group.SetVertexFunctionReferance(null);
  }

  /**
   * Releases both instance streams; preparation recreates their current capacity.
   * Carbon: trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.h:69-71;
   *   EveChildBehaviorSystem.cpp:189-198 and 529-565.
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
   *
   * @adapted
   * @carbon
   */

  _OnPrepareResources()
  {
    this._shipInstanceBuffer.Destroy();
    this._boosterInstanceBuffer.Destroy();
    this.ChangeBufferInstanceCount();
    this._CreateInstanceBuffers();
    return this._shipInstanceBuffer.IsValid() && this._boosterInstanceBuffer.IsValid();
  }

  /**
   * Carbon EveChildBehaviorSystem.cpp:88-184: wire groups, tunnels and registry membership.
   * Carbon declaration: EveChildBehaviorSystem::OnListModified (trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.h:60).
   *
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (list === this.behaviorGroups)
    {
      const group = CjsGraph.cast(value, BehaviorGroup);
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
      const tunnel = CjsGraph.cast(value, SplineTunnelGroup);
      if ([BLUELISTEVENT.BELIST_INSERTED, BLUELISTEVENT.BELIST_REMOVED, BLUELISTEVENT.BELIST_LOADFINISHED].includes(masked))
      {
        if (tunnel) tunnel.SetSystemTunnelFunctionReferenceAndColor(() => this.UpdateTunnelRegistry(), 0xffffff00);
        else if (masked === BLUELISTEVENT.BELIST_LOADFINISHED) this._behaviorGroupLoadedForTunnel = false;
      }
    }
    if (list === this.behaviorGroups && !(event & BLUELISTEVENT.BELIST_LOADING) && this.IsInRegistry())
    {
      const registry = this.GetComponentRegistry();
      if (masked === BLUELISTEVENT.BELIST_INSERTED) CjsGraph.cast(value, EveEntity)?.Register(registry);
      else if (masked === BLUELISTEVENT.BELIST_REMOVED) CjsGraph.cast(value, EveEntity)?.UnRegister(registry);
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (const item of list) CjsGraph.cast(item, EveEntity)?.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::Initialize (cpp:67-77).
   *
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
   * @implemented
   * @carbon
   */

  OnModified(value = null)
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
    for (const group of this.behaviorGroups)
    {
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
    for (const group of this.splineTunnels)
    {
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

    for (const group of this.behaviorGroups)
    {
      group.CreateVertexDeclaration();
    }

    for (const group of this.behaviorGroups)
    {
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
   * @carbon
   */

  UpdateAsyncronous(updateContext, params)
  {
    // Carbon chooses the immediate child parent first. Only a direct hull
    // parent supplies inherited per-object values as well as placement.
    const parent = params.childParent ?? params.spaceObjectParent;
    const parentTransform = parent ? parent.GetLocalToWorldTransform(EveChildBehaviorSystem._parentTransform) : params.localToWorldTransform;
    if (!params.childParent && params.spaceObjectParent)
    {
      // Carbon copies the hull records only for a direct space-object parent;
      // unlike EveChildMesh it does not rebase clip data by child translation.
      params.spaceObjectParent.GetPerObjectStructs(this._perObjectData.vs, this._perObjectData.ps);
    }

    // cpp:599: the OUTGOING transform becomes worldTransformLast, before the
    // new one is built.
    this._perObjectData.vs.SetAndTranspose("worldTransformLast", this.worldTransform);
    this._perObjectData.ps.SetAndTranspose("worldTransformLast", this.worldTransform);

    if (parentTransform && parentTransform.length === 16)
    {
      this.UpdateTransform(parentTransform);
    }

    this._perObjectData.vs.SetAndTranspose("worldTransform", this.worldTransform);
    this._perObjectData.ps.SetAndTranspose("worldTransform", this.worldTransform);

    // CARBON QUIRK (cpp:604), reproduced deliberately. Every other filler of
    // this field inverts the ALREADY-TRANSPOSED matrix - EveChildMesh.cpp:949,
    // EveChildContainer.cpp:584, EveSpaceObject2.cpp:638 - which yields
    // Transpose(Inverse(W)). This class inverts the LOGICAL matrix instead and
    // stores Inverse(W) untransposed, the transpose of what the shader reads
    // everywhere else. It is invisible for a rotation-free placement and wrong
    // under a rotated one. Carbon writes it as a plain copy, so this does too
    // and the stored bytes match Carbon's exactly. Reported upstream;
    // do not "fix" it without a Carbon-side decision, because art and DNA were
    // authored against the shipped behaviour.
    const inverse = EveChildBehaviorSystem._inverseScratch;
    if (!mat4.invert(inverse, this.worldTransform))
    {
      mat4.identity(inverse);
    }
    this._perObjectData.vs.SetWithoutTransposing("invWorldTransform", inverse);

    // Carbon copies the stored matrix into PS unchanged (cpp:608).
    this._perObjectData.ps.SetWithoutTransposing("invWorldTransform", inverse);

    for (const group of this.behaviorGroups)
    {
      group.UpdateAsyncronous(updateContext);
    }

    this._hasUpdated = true;
    return this.worldTransform;
  }

  /**
   * Carbon EveChildBehaviorSystem::UpdateVisibility (cpp:655-666).
   *
   * @implemented
   * @carbon
   */

  UpdateVisibility(updateContext, _parentTransform = null, _parentLod = null)
  {
    if (!this.display)
    {
      return;
    }

    for (const group of this.behaviorGroups)
    {
      group.UpdateVisibility(updateContext, this.worldTransform);
    }
  }

  /**
   * Publishes the updated system, fills both AL streams, then its PlayFX
   * renderables (Carbon GetRenderables). Mapping remains on the render thread.
   *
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

    for (const group of this.behaviorGroups)
    {
      group.GetRenderables(renderables);
    }
    return renderables;
  }

  /**
   * Carbon returns true without writing the sphere (cpp:668-671).
   *
   * @implemented
   */
  GetBoundingSphere(_sphere = null, _query = 0)
  {
    return true;
  }

  /**
   * Carbon's body is empty (EveChildBehaviorSystem.cpp:664-666): the argument is left as it was.
   *
   * @adapted
   * @carbon
   */

  GetLocalToWorldTransform(_transform = null)
  {
  }

  /**
   * Carbon's body is empty (cpp:682-684).
   *
   * @adapted
   */
  ChangeLOD(_lod)
  {
  }

  /**
   * Forwards to the base transform setup (cpp:623-626).
   *
   * @implemented
   * @carbon
   */

  Setup(scale = null, rotation = null, translation = null, lowestLodVisible = null)
  {
    return super.Setup(scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildBehaviorSystem::RegisterComponents (cpp:686-700): each behavior group registers while displayed.
   * Every group is an EveEntity, so Carbon's BlueCastPtr to one always succeeds.
   *
   * @adapted Carbon multiple-inherits EveEntity per concrete child; here it is the child root's base, so the class
   *   inherits GetComponentRegistry. Without a registry nothing registers.
   * @carbon
   */

  RegisterComponents()
  {
    if (!this.display)
    {
      return;
    }

    const registry = this.GetComponentRegistry();
    if (!registry)
    {
      return;
    }
    for (const group of this.behaviorGroups)
    {
      group.Register(registry);
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::UnRegisterComponents (cpp:702-711).
   *
   * @adapted as RegisterComponents, the registry comes from the inherited EveEntity base.
   * @carbon
   */

  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (!registry)
    {
      return;
    }
    for (const group of this.behaviorGroups)
    {
      group.UnRegister(registry);
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::RegisterWithQuadRenderer (cpp:713-719).
   *
   * @implemented
   * @carbon
   */

  RegisterWithQuadRenderer(quadRenderer)
  {
    for (const group of this.behaviorGroups)
    {
      group.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::AddQuadsToQuadRenderer (cpp:721-732).
   *
   * @implemented
   * @carbon
   */

  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }

    for (const group of this.behaviorGroups)
    {
      group.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::GetWorldTransform (cpp:734-737).
   *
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
   *   nothing (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   * @carbon
   */

  ChangeBufferInstanceCount()
  {
    let count = 0;
    for (const group of this.behaviorGroups) count += group.GetSize();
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

    for (const group of this.behaviorGroups)
    {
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
    for (const group of this.behaviorGroups)
    {
      group.RenderDebugInfo(renderer, this.worldTransform);
    }

    if (renderer.HasOption(this, "SplineTunnels"))
    {
      for (const tunnel of this.splineTunnels)
      {
        tunnel.RenderDebugInfo(renderer, this.worldTransform);
      }
    }
  }

  /**
   * Carbon EveChildBehaviorSystem::GetTunnels (cpp:498-501).
   *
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
    for (const group of this.splineTunnels)
    {
      for (const tunnel of group.GetTunnels())
      {
        tunnel.tunnelID = id;
        id++;
        this._tunnels.push(tunnel);
      }
    }

    for (const group of this.behaviorGroups)
    {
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
   * @notImplemented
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
   * @notImplemented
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
   * @implemented
   * @carbon
   */

  GetInstanceBufferVertexCount(_bufferIndex = 0)
  {
    let size = 0;
    for (const group of this.behaviorGroups)
    {
      size += group.GetSize();
    }
    return size;
  }

  /**
   * Carbon EveChildBehaviorSystem::GetInstanceBufferBoundingBox (cpp:673-676).
   *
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
   * @implemented
   * @carbon
   */

  HasTransparentBatches()
  {
    for (const group of this.behaviorGroups)
    {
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
   * @implemented
   * @carbon
   */

  GetBatches(batches, batchType, perObjectData, _reason = 0)
  {
    if (!this.display || !this._shipInstanceBuffer.IsValid() || !this._boosterInstanceBuffer.IsValid()) return;
    if (!this.behaviorGroups.some(group => group.IsGroupVisible())) return;
    for (const group of this.behaviorGroups)
    {
      if (group.AllTheSame() === 1) continue;
      this.GetGroupBatches(batches, batchType, perObjectData, group.GetMesh(), group);
      this.GetGroupBoosterBatches(batches, batchType, perObjectData, group);
    }
  }

  /**
   * Carbon GetGroupBatches binds the group's mesh and the shared ship stream.
   *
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
    for (const area of mesh.GetAreas(batchType))
    {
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
      batch.SetPickingData__MeshArea(mesh.GetMeshIndex(), area.GetIndex());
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
   * @adapted returns Carbon's numeric Tr2VertexDefinition usage/index pairs rather than a renderer declaration.
   */
  GetVertexElementAddedThroughCode()
  {
    return [[5, 8], [5, 9], [5, 10], [5, 11], [5, 12], [5, 13]];
  }

  /**
   * Advances every behaviour group's agents by one step (Carbon cpp:287-293).
   * @param {Number} dt - elapsed seconds
   * @carbon
   */

  _UpdateAgents(dt)
  {
    for (const group of this.behaviorGroups)
    {
      group.UpdateAgents(dt, this);
    }
  }

  /**
   * Carbon UpdateBuffer maps both streams and writes groups in instance order.
   * Float views and offsets replace native byte-pointer arithmetic; finally
   * blocks preserve the native scope-exit unmaps, including packing failures.
   *
   * @adapted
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
        for (const group of this.behaviorGroups)
        {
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

}

// EveChildBehaviorSystem_Blue.cpp: native exposure.
