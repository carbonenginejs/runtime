import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBulletStorm.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBulletStorm.cpp
// Hand-maintained after promotion from generated schema intake.
import { type } from "#schema";
import { INotify, IsMatch } from "#blue";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { TriBatchType } from "#consts/graphics";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { BlueList } from "#blue";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";

/** BulletStormVertex (cpp:20-23): one float corner id. */
const CORNER_STRIDE = 4;

/** PerInstanceVertex (cpp:25-30): source position, source direction and the per-instance random data, 10 floats. */
const INSTANCE_STRIDE = 40;

/** Locator-driven bullet-storm child: instances, target blobs, and the clip-sphere state machine. */
@be.define({
  notOwned: [
    "sourceObject"
  ],
  name: "EveChildBulletStorm",
  // EveChildBulletStorm.h:36-41: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, ITr2Renderable, Tr2DeviceResource, INotify, IInitialize ],
  // EveChildBulletStorm_Blue.cpp:10-41, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2Renderable, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "objectCount", be.READ ],
    [ be.ATTR, "clipSphere", be.READ ],
    [ be.ATTR, "multiplier", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "speed", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sourceLocatorSet", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "range", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceObject", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "sourceRadius", be.READ ],
    [ be.ATTR, "targetObjects", be.READ | be.NOTIFY ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Rebuild", be.WRAP ],
    [ be.METHOD, "StartEffect", be.WRAP ],
    [ be.METHOD, "StopEffect", be.WRAP ],
    [ be.METHOD, "CanChangeState", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildBulletStorm extends EveSpaceObjectChild
{

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildBulletStorm.h:36-41).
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
   * Carbon's constructor (cpp:35-50): prepares its buffers.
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
  }

  /**
   * Carbon EveChildBulletStorm.cpp:70: only instance-source edits rebuild the swarm.
   *
   * @param {*} names The changed member, matched against "multiplier", "sourceObject" and "sourceLocatorSet" with
   *   IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(names)
  {
    if (IsMatch(names, "multiplier") || IsMatch(names, "sourceObject") || IsMatch(names, "sourceLocatorSet"))
      this.Rebuild();
    return true;
  }


  /** @carbon */
  _changingClipSphere = false;

  /**
   * m_hasUpdated: nothing renders before the first update.
   *
   * @carbon
   */
  _hasUpdated = false;

  /**
   * m_vertexDeclHandle
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexBuffer: the four quad corners.
   *
   * @carbon
   */
  _vertexBuffer = new Tr2BufferAL();

  /**
   * m_perInstanceBuffer: one PerInstanceVertex per entry of instances.
   *
   * @carbon
   */
  _perInstanceBuffer = new Tr2BufferAL();

  /** m_clipShereMul (float, h:99; Carbon's spelling): +1 while StartEffect grows the clip sphere, -1 while StopEffect shrinks it. @carbon */
  _clipSphereMultiplier = 0;

  /**
   * The per-instance vertices Rebuild makes: Carbon's local `std::vector<PerInstanceVertex> verts` (cpp:21-26, 179),
   * kept here because the upload is split from the build (`_CreateInstanceBuffer`). Not a Blue list. Ours: Carbon keeps
   * no member for it.
   */
  @type.array({ kind: "rawStruct", className: "PerInstanceVertex" })
  instances = [];

  /** @carbon */
  @type.vec4.array()
  targetBlobs = [];

  /** @carbon */
  @type.mat4
  worldTransform = mat4.create();

  /** m_targetObjects (PIEveSpaceObject2Vector) [READ, NOTIFY] */
  @type.list("IEveSpaceObject2")
  targetObjects = new BlueList();

  /** m_objectCount (unsigned int) [READ] */
  @type.uint32
  objectCount = 0;

  /** m_clipSphere (float) [READ] */
  @type.float32
  clipSphere = 1;

  /** m_sourceRadius (float) [READ] */
  @type.float32
  sourceRadius = 0;

  /** m_sourceObject (EveSpaceObject2Ptr) [READWRITE, NOTIFY] */
  @type.object.ref("EveSpaceObject2")
  sourceObject = null;

  /** m_multiplier (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  multiplier = 1;

  /** m_speed (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  speed = 1000;

  /** m_sourceLocatorSet (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  sourceLocatorSet = "";

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_range (float) [READWRITE, PERSIST] */
  @type.float32
  range = 1000;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /**
   * Carbon method CanChangeState (MAP_METHOD_AND_WRAP).
   *
   * @returns {boolean} True while the clip sphere is not animating.
   * @implemented
   */
  CanChangeState()
  {
    return !this._changingClipSphere;
  }

  /**
   * Carbon EveChildBulletStorm::Initialize (cpp:60-64): a loaded storm prepares its resources.
   *
   * @returns {boolean} Always true.
   * @adapted only a prepared storm prepares again; one not yet used is prepared
   *   by its first use.
   * @carbon
   */
  Initialize()
  {
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    return true;
  }

  /**
   * Carbon EveChildBulletStorm::ReleaseResources (cpp:98-103). Adapted: the buffers are destroyed explicitly.
   *
   * @adapted no destructors: the buffers are destroyed explicitly. Takes no TriStorage argument; Carbon's is unused.
   * @carbon
   */
  ReleaseResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
    this._perInstanceBuffer.Destroy();
  }

  /**
   * Releases final ownership because JavaScript has no deterministic destructor.
   *
   * Carbon: ~EveChildBulletStorm (trinity/trinity/Eve/SpaceObject/Children/EveChildBulletStorm.cpp:52-54).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Carbon EveChildBulletStorm::OnPrepareResources (cpp:110-150): the instanced declaration (corner id on stream 0,
   * PerInstanceVertex on stream 1), the four-corner buffer, the per-instance buffer, and two quads of the shared
   * quad-list index buffer. Adapted: the AL description replaces the native stride/count overload.
   *
   * @returns {boolean} True when the declaration and the corner buffer were created; the Rebuild result is not tested.
   * @adapted JavaScript has no overloads, so the corner buffer is created from an AL description. Rebuild creates the
   *   per-instance buffer only for a prepared storm here, so this also calls our own _CreateInstanceBuffer, which holds
   *   Carbon's Create call.
   * @carbon
   */
  _OnPrepareResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(EveChildBulletStorm._VertexDefinition());
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;

    if (!this._vertexBuffer.IsValid())
    {
      if (Failed(this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(CORNER_STRIDE, 4, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE),
        EveChildBulletStorm._corners, Tr2RenderContext_GetMainThreadRenderContext()))) return false;
    }

    this.Rebuild();
    this._CreateInstanceBuffer();
    Tr2Renderer.ReserveQuadListIndexBuffer(2);
    return true;
  }

  /**
   * Carbon method Rebuild (MAP_METHOD_AND_WRAP; cpp:156-205): one instance per locator of the source's set, multiplier
   * times, each carrying the locator position, its up axis and (rand, rand, rand, (j + streamRand) / multiplier).
   * Random draws delegate to the matching generator in global/math/random.js.
   * CPU instances are retained; GPU buffers are created only while resource creation is allowed.
   *
   * @returns {boolean} False without a source object or its locator set, or when the per-instance buffer of a prepared
   *   storm could not be created; otherwise true.
   * @adapted the CPU instances are built always; the per-instance buffer only for a
   *   prepared storm, and otherwise by _OnPrepareResources, so a build allocates
   *   nothing.
   */
  Rebuild()
  {
    this.instances.length = 0;
    this.objectCount = 0;
    this._perInstanceBuffer.Destroy();
    if (!this.sourceObject) return false;
    const locators = this.sourceObject.GetLocatorsForSet(this.sourceLocatorSet);
    if (!locators) return false;
    const count = Math.max(0, Number(this.multiplier) >>> 0);
    for (let j = 0; j < locators.length; j++)
    {
      const locator = locators[j];
      const direction = vec3.transformQuat(vec3.create(), vec3.fromValues(0, 1, 0), locator.direction);
      const randomOffset = carbonRandom.triRand();
      for (let i = 0; i < count; i++)
      {
        // Native Vector3 constructor argument evaluation on the Windows target.
        const randomZ = carbonRandom.triRand();
        const randomY = carbonRandom.triRand();
        const randomX = carbonRandom.triRand();
        this.instances.push({
          sourcePositionOS: vec3.clone(locator.position),
          sourceDirectionOS: vec3.clone(direction),
          data: vec4.fromValues(randomX, randomY, randomZ, (i + randomOffset) / count)
        });
      }
    }
    this.objectCount = this.instances.length;
    return this._state === Tr2DeviceResourceState.PREPARED ? this._CreateInstanceBuffer() : true;
  }

  /**
   * The upload half of Carbon Rebuild (cpp:192-204): the per-instance stream from
   * the CPU instances, while resource creation is allowed.
   *
   * Split out so Rebuild allocates only for a prepared storm and _OnPrepareResources allocates while preparing.
   *
   * @returns {boolean} False when the buffer could not be created.
   */
  _CreateInstanceBuffer()
  {
    if (this.objectCount > 0 && Tr2Renderer.IsResourceCreationAllowed())
    {
      const vertices = new Float32Array(this.objectCount * INSTANCE_STRIDE / 4); // alloc: per-instance stream, rebuilt on edit
      for (let index = 0; index < this.objectCount; index++)
      {
        const instance = this.instances[index];
        vertices.set(instance.sourcePositionOS, index * 10);
        vertices.set(instance.sourceDirectionOS, index * 10 + 3);
        vertices.set(instance.data, index * 10 + 6);
      }
      if (Failed(this._perInstanceBuffer.Create(Tr2BufferDescriptionAL.create__Stride(INSTANCE_STRIDE, this.objectCount, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE),
        vertices, Tr2RenderContext_GetMainThreadRenderContext()))) return false;
    }
    return true;
  }

  /**
   * Carbon EveChildBulletStorm::GetRenderables (cpp:84-91): once updated and displayed. Adapted: returns the array.
   *
   * @param {Array} renderables Receives this storm once it is displayed and updated.
   * @returns {Array} The same renderables array.
   * @adapted
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (this.display && this._hasUpdated) renderables.push(this);
    return renderables;
  }

  /**
   * Carbon EveChildBulletStorm::GetBoundingSphere (cpp:209-212): reports a sphere without writing one - the storm may be huge.
   *
   * @param {vec4} _sphere Receives the bounding sphere; not written.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(_sphere, _query = 0)
  {
    return true;
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildBulletStorm.cpp:295-298): copies the world transform into out, and returns out.
   *
   * @implemented
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon method StartEffect (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartEffect()
  {
    this._clipSphereMultiplier = 1;
    this.clipSphere = 0;
    this._changingClipSphere = true;
  }

  /**
   * Carbon method StopEffect (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StopEffect()
  {
    this._clipSphereMultiplier = -1;
    this.clipSphere = 0;
    this._changingClipSphere = true;
  }

  /**
   * Carbon EveChildBulletStorm::HasTransparentBatches is always false.
   *
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon EveChildBulletStorm::GetSortValue is the constant zero.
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
   * Carbon EveChildBulletStorm::GetBatches (cpp:313-350): additive only; the corner quad on stream 0 drawn once per
   * instance from stream 1 over the shared quad-list index buffer. Adapted: the effect is asked IsGood before drawing,
   * as the other instanced draws do.
   *
   * @param {object} batches The batch accumulator that receives the batch.
   * @param {number} batchType The TriBatchType being collected; only the additive pass draws.
   * @param {object} perObjectData Per-object data set on the batch.
   * @param {number} _reason Render reason; unused.
   * @adapted Ours: asks the storm and its effect IsGood before the buffer tests, which renews their device resources,
   *   and returns unless both are good. Tr2RenderBatch.SetIndices takes the index buffer and its stride where Carbon's
   *   SetInidices takes the ring buffer.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE) return;
    if (!this.display || !this.effect) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing builds them.
    const good = this.IsGood();
    const effectGood = this.effect.IsGood();
    if (!good || !effectGood) return;
    if (!this._vertexBuffer.IsValid() || !this._perInstanceBuffer.IsValid()) return;
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;
    const indexBuffer = Tr2Renderer.GetQuadListIndexBuffer();
    if (!indexBuffer.IsValid()) return;

    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    batch.SetStreamSource(0, this._vertexBuffer, CORNER_STRIDE);
    batch.SetStreamSource(1, this._perInstanceBuffer, INSTANCE_STRIDE);
    batch.SetIndices(indexBuffer.GetBuffer(), indexBuffer.GetStride());
    batch.SetDrawIndexedInstanced(6, this.objectCount, indexBuffer.GetStartIndex(), 0, 0);
    batches.Commit(batch);
  }

  /**
   * Carbon EveChildBulletStorm::GetPerObjectData (cpp:393-410): transposed
   * world (Set(MATRIX) does it), effectInfo = (targetObjects.length,
   * sourceRadius + range, clipSphere, speed), then targetPositionsWS[i] per
   * target blob. Slots past targetBlobs.length are NEVER written - the
   * per-element writes keep Carbon's arena-garbage tail. VS-only payload.
   *
   * @param {object} accumulator The batch accumulator the record is allocated from.
   * @returns {object} The filled EveChildBulletStormPerObjectData record.
   * @implemented
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    const data = accumulator.Alloc("EveChildBulletStormPerObjectData");

    data.SetAndTranspose("worldTransform", this.worldTransform);
    data.Set("effectInfo", [
      this.targetObjects.length,
      this.sourceRadius + this.range,
      this.clipSphere,
      this.speed
    ]);

    for (let index = 0; index < this.targetBlobs.length; index++)
    {
      data.SetIndex("targetPositionsWS", index, this.targetBlobs[index]);
    }

    return data;
  }

  /**
   * Re-reads the world transform from the owning space object, rebuilds the
   * world-space target blobs for up to the first ten targets (each blob radius
   * floored at 4050), refreshes the source object's radius, and - while the clip
   * sphere is still animating - advances it at the storm's travel speed over the
   * total reach, clamped to -1..1.
   * Carbon: EveChildBulletStorm::UpdateAsyncronous (trinity/trinity/Eve/SpaceObject/Children/EveChildBulletStorm.cpp:248-289).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frame delta time.
   * @param {object} params EveChildUpdateParams; supplies the space-object parent.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    if (params.spaceObjectParent) params.spaceObjectParent.GetLocalToWorldTransform(this.worldTransform);
    this.targetBlobs.length = 0;
    const list = this.targetObjects.slice(0, 10);
    for (let i = 0; i < list.length; i++)
    {
      const target = list[i];
      const position = vec3.create();
      target.GetModelCenterWorldPosition(position);
      // Carbon reads targetSize.w whether or not GetBoundingSphere succeeded.
      const sphere = vec4.create();
      target.GetBoundingSphere(sphere);
      this.targetBlobs.push(vec4.fromValues(position[0], position[1], position[2], Math.max(sphere[3], 4050)));
    }
    if (this.sourceObject)
    {
      const { vec4_0 } = EveChildBulletStorm.scratch;
      if (this.sourceObject.GetBoundingSphere(vec4_0)) this.sourceRadius = vec4_0[3];
    }
    if (this._changingClipSphere)
    {
      this.clipSphere += this._clipSphereMultiplier * this.speed * updateContext.GetDeltaT() / (this.sourceRadius + this.range);
      this.clipSphere = Math.max(-1, Math.min(1, this.clipSphere));
      this._changingClipSphere = Math.abs(this.clipSphere) !== 1;
    }
    this._hasUpdated = true;
  }

  /**
   * Carbon's static s_spriteVertexDecl (cpp:113-121).
   *
   * @returns {Tr2VertexDefinition} The shared vertex definition, filled on first use.
   */
  static _VertexDefinition()
  {
    const definition = EveChildBulletStorm._vertexDefinition;
    if (definition.empty())
    {
      definition.Add("FLOAT32_1", "TEXCOORD", 0, 0);
      definition.Add("FLOAT32_3", "TEXCOORD", 1, 1, 1);
      definition.Add("FLOAT32_3", "TEXCOORD", 2, 1, 1);
      definition.Add("FLOAT32_4", "TEXCOORD", 3, 1, 1);
    }
    return definition;
  }

  static _vertexDefinition = new Tr2VertexDefinition();

  static scratch = { vec4_0: vec4.create() };

  /** The four corner ids (cpp:126-131). */
  static _corners = new Float32Array([ 0, 1, 2, 3 ]);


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
}
