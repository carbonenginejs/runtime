// Source: trinity/trinity/Tr2QuadRenderer.h
import { exposure as be } from "#be";
//   trinity/trinity/Tr2QuadRenderer.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
// UpdateInstanceBuffer uploads the merged instance data to a ring buffer. The renderer
// creates shared quad buffers and vertex declarations during resource preparation.
import { Tr2QuadRendererEffectRecord } from "./Tr2QuadRendererEffectRecord.js";
import { type } from "#schema";
import { Tr2RenderBatch } from "../batch/TriRenderBatch/index.js";
import { TriBatchType, TriStorageFlags } from "#consts/graphics";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed, Tr2BufferDescriptionAL } from "#trinityal";
import * as CcpLog from "#logging";
import { Tr2RingVertexBuffer } from "../device/Tr2RingVertexBuffer.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";
import { IRoot } from "#exposure/IRoot";
import { blue } from "#blue";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/** Initial size of the instance buffer (cpp:17). */
const BUFFER_INITIAL_SIZE = 4 * 1024 * 1024;

/** Carbon's anonymous `Align` (cpp:19-22). */
function Align(offset, alignment)
{
  return Math.floor((offset + alignment - 1) / alignment) * alignment;
}

/** The lowest common multiple, Carbon's `std::lcm` (cpp:81). */
function Lcm(a, b)
{
  const gcd = (x, y) => (y ? gcd(y, x % y) : x);
  return (a * b) / gcd(a, b);
}

/**
 * Collects quad instances and emits their batches.
 * Carbon: Tr2QuadRenderer (trinity/trinity/Tr2QuadRenderer.h:22-23)
 */
@be.define({
  name: "Tr2QuadRenderer",
  // Tr2QuadRenderer.h:22-23: the C++ base list, in Carbon's order.
  inherit: [ IRoot, Tr2DeviceResource ],
  // Tr2QuadRenderer_Blue.cpp:11-19, in Carbon's order.
  members: [
    [ be.PROP_RO, "instanceBufferSize" ],
    [ be.PROP_RO, "instanceDataSize" ]
  ]
})
export class Tr2QuadRenderer extends IRoot
{
  /**
   * m_vertexBufferOffset (uint32_t): the frame's ring offset; Carbon's -1, 0xFFFFFFFF, when there is none or the
   * upload failed (cpp:27, :189).
   *
   * @carbon
   */
  @type.uint32
  vertexBufferOffset = 0xFFFFFFFF;

  /**
   * m_lastInstanceDataSize (uint32_t)
   *
   * @carbon
   */
  @type.uint32
  lastInstanceDataSize = 0;

  /**
   * m_bufferAlignment (uint32_t) - lcm of registered instance sizes.
   *
   * @carbon
   */
  @type.uint32
  bufferAlignment = 4;

  /**
   * m_bufferSize - bytes accumulated this frame across all records.
   *
   * @carbon
   */
  @type.uint32
  bufferSize = 0;

  /**
   * m_effects - EffectKey -> Tr2QuadRendererEffectRecord.
   *
   * @carbon
   */
  _effects = new Map();

  /**
   * m_buffer - the merged CPU instance bytes.
   *
   * @carbon
   */
  _buffer = null;

  /**
   * m_quad - quad corner indices 0..4n-1 as floats; null until created.
   *
   * @carbon
   */
  _quad = null;

  /**
   * m_quadIB - six uint16 indices per quad; null until created.
   *
   * @carbon
   */
  _quadIB = null;

  /**
   * m_vertexBuffer - the ring the merged instances are uploaded into.
   *
   * @carbon
   */
  _vertexBuffer = null;

  /** Whether a failed upload has been reported; see `UpdateInstanceBuffer`. */
  _uploadFailureLogged = false;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2QuadRenderer.h:22-23).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Shared renderer infrastructure survives timer eviction; native release still applies on reset. */
  _neverPurge = true;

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
   * Carbon's constructor (cpp:25-35): the ring grows 512 KiB at a time.
   *
   * Creates the instance ring vertex buffer and sets its size increment.
   */
  constructor()
  {
    super();
    this._vertexBuffer = new Tr2RingVertexBuffer();
    this._vertexBuffer.SetSizeIncrement(512 * 1024);
  }

  /**
   * Registers a quad effect once per key (Carbon Tr2QuadRenderer.cpp:61-83).
   * instanceSize is in bytes; the buffer alignment grows to the lcm of all
   * registered instance sizes. A set with no effect registers too, as Carbon's does.
   *
   * @param {number} key The `EffectKey` the effect is registered under; a key already registered is ignored.
   * @param {number} batchType The `TriBatchType` the effect's batches are emitted for.
   * @param {number} instanceSize Bytes per quad instance.
   * @param {number} quadCount Quads drawn per instance.
   * @param {Tr2VertexDefinition|null} definition The instance vertex layout.
   * @param {Tr2Effect|null} effect The effect to draw with; the record keeps a copy, or null.
   * @adapted the record owns an effect made from the given one: Carbon's counts a reference to it, and JavaScript has no counts, so ending the first object registered under a key would end the effect all the others draw with.
   * @carbon
   */
  RegisterEffect(key, batchType, instanceSize, quadCount, definition, effect)
  {
    if (this._effects.has(key))
    {
      return;
    }
    const record = new Tr2QuadRendererEffectRecord();
    record.effect = effect === null ? null : Tr2QuadRenderer._CopyEffect(effect);
    record.batchType = batchType;
    record.instanceSize = instanceSize >>> 0;
    record.count = 0;
    record.quadCount = quadCount >>> 0;
    record.vertexDeclHandle = Tr2EffectStateManager.Unknown;
    record.definition = definition ?? null;
    this._effects.set(key, record);
    this.bufferAlignment = Lcm(this.bufferAlignment, record.instanceSize || 1);
  }

  /**
   * Drops a registered effect and the quads accumulated for it, and ends the record's effect.
   *
   * @param {number} key The `EffectKey` the effect was registered under.
   * @adapted CE-241: Carbon declares UnregisterEffect (Tr2QuadRenderer.h:33) and never defines or calls it; ours is defined, and Tr2ImpostorManager calls it.
   * @carbon
   */
  UnregisterEffect(key)
  {
    const record = this._effects.get(key);
    this._effects.delete(key);
    record.effect.Destruct();
  }

  /**
   * The effect a record draws with: a copy of the given one, which keeps its variable store. The store is no member
   * Blue copies, and the tactical overlay's effects read variables of its own.
   *
   * @param {Tr2Effect} effect The effect registered.
   * @returns {Tr2Effect} The renderer's own.
   */
  static _CopyEffect(effect)
  {
    const copy = blue.classes.CopyTo(effect, null);
    if (effect.variableStore !== null)
    {
      copy.StartUpdate();
      copy.SetVariableStore(effect.variableStore);
      copy.EndUpdate();
    }
    return copy;
  }

  /**
   * Accumulates instance data for a registered effect (Carbon cpp:106-126).
   *
   * @adapted Carbon keeps a buffer per TBB thread; single-threaded JS keeps
   *   one pending list per record. The bytes are copied raw, as Carbon's memcpy;
   *   a number array is packed as float32, so a mixed-width record (float16
   *   tails) is packed by its producer first.
   * @param {number} effectKey The `EffectKey` of a registered effect; an unknown key is ignored.
   * @param {ArrayBufferView|ArrayBuffer|Array<number>} sprites The instance data, copied raw; a number array is packed as float32.
   * @param {number} [count=1] How many instances to copy, each `instanceSize` bytes.
   * @carbon
   */
  AddQuads(effectKey, sprites, count = 1)
  {
    const record = this._effects.get(effectKey);
    if (!record)
    {
      return;
    }

    const size = count * record.instanceSize;
    if (!size)
    {
      return;
    }

    record.pending.push(Tr2QuadRenderer._CopyInstanceBytes(sprites, size));
    record.addedSize += size;
    this.bufferSize += size;
  }

  /**
   * Concatenates every record's pending instances into one aligned CPU
   * buffer, stamping per-record bufferOffset/count (Carbon cpp:134-170).
   * Returns the largest quadCount among live records.
   *
   * @returns {number} The largest `quadCount` among records with instances, or 0.
   * @implemented
   * @carbon
   */
  MergeBuffers()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2QuadRenderer::MergeBuffers");
    // Add padding to accommodate alignment.
    for (const record of this._effects.values())
    {
      this.bufferSize += record.instanceSize;
    }

    const merged = new Uint8Array(this.bufferSize);
    let offset = 0;
    let quadCount = 0;
    for (const record of this._effects.values())
    {
      offset = Align(offset, record.instanceSize || 1);
      record.bufferOffset = offset;
      for (const chunk of record.pending)
      {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      record.pending.length = 0;
      record.addedSize = 0;
      record.count = record.instanceSize ? (offset - record.bufferOffset) / record.instanceSize : 0;
      if (record.count)
      {
        quadCount = Math.max(quadCount, record.quadCount);
      }
    }
    this._buffer = merged;
    TelemetryZone.end(zone);
    return quadCount;
  }

  /**
   * Carbon UpdateInstanceBuffer (cpp:178-199): uploads the merged instances
   * into the ring and remembers where they landed.
   *
   * @adapted Carbon stops without a word on a failed upload (cpp:187-191). Here
   *   the first failure is logged with its code: no quad draws after one, and
   *   nothing else reports it.
   * @param {object} renderContext The context the ring upload goes through.
   * @carbon
   */
  UpdateInstanceBuffer(renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2QuadRenderer::UpdateInstanceBuffer");
    try
    {
      if (this.bufferSize && !this._vertexBuffer.IsValid())
      {
        this._vertexBuffer.Create(BUFFER_INITIAL_SIZE);
      }

      const { result, offset } = this._vertexBuffer.PutData(this._buffer, this.bufferSize, this.bufferAlignment, renderContext);
      if (Failed(result))
      {
        this.vertexBufferOffset = 0xFFFFFFFF;
        if (!this._uploadFailureLogged)
        {
          this._uploadFailureLogged = true;
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Tr2QuadRenderer: instance upload failed (0x${(result >>> 0).toString(16)}), so quads are not drawn`);
        }
        return;
      }
      this.vertexBufferOffset = offset;
      this.lastInstanceDataSize = this.bufferSize;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon RecreateQuadBuffers (cpp:206-236): the quad corner stream (each
   * vertex is its own index as a float) and the index list, grown to the
   * largest quad count seen.
   *
   * @param {number} quadCount The quad count the buffers must hold; zero does nothing.
   * @implemented
   * @carbon
   */
  RecreateQuadBuffers(quadCount)
  {
    if (!quadCount) return;

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    if (!this._quad || !this._quad.IsValid() || this._quad.GetSize() / 4 < quadCount * 4)
    {
      const quad = new Float32Array(quadCount * 4);
      for (let i = 0; i < quad.length; ++i) quad[i] = i;

      if (this._quad) this._quad.Destroy();
      this._quad = renderContext.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 4 * quadCount, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE), quad);
    }
    if (!this._quadIB || !this._quadIB.IsValid() || this._quadIB.GetDesc().count < quadCount * 6)
    {
      const corners = [ 0, 2, 1, 0, 3, 2 ];
      const quadIB = new Uint16Array(quadCount * 6);
      for (let i = 0; i < quadCount; ++i)
      {
        for (let j = 0; j < 6; ++j) quadIB[i * 6 + j] = i * 4 + corners[j];
      }

      if (this._quadIB) this._quadIB.Destroy();
      this._quadIB = renderContext.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(2, quadCount * 6, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE), quadIB);
    }
  }

  /**
   * Carbon BeginRendering (cpp:244-253): merge, upload, size the quad
   * buffers, make the declarations.
   *
   * @param {object} renderContext The context the instance upload goes through.
   * @implemented
   * @carbon
   */
  BeginRendering(renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2QuadRenderer::BeginRendering");
    const quadCount = this.MergeBuffers();
    this.UpdateInstanceBuffer(renderContext);
    this.RecreateQuadBuffers(quadCount);
    this.PrepareResources();
    TelemetryZone.end(zone);
  }

  /**
   * Carbon DoneRendering (cpp:89-93): the ring region is fenced, the size reset.
   *
   * @param {object} renderContext The context the ring region is fenced on.
   * @implemented
   * @carbon
   */
  DoneRendering(renderContext)
  {
    this._vertexBuffer.DoneUsingData(renderContext);
    this.bufferSize = 0;
  }

  /**
   * Carbon ReleaseResources (cpp:262-271): declarations are recreated on prepare.
   *
   * @param {number} storage The `TriStorageFlags` being released; only `TRISTORAGE_MANAGEDMEMORY` resets the declarations.
   * @implemented
   * @carbon
   */
  ReleaseResources(storage)
  {
    if (storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY)
    {
      for (const record of this._effects.values())
      {
        record.vertexDeclHandle = Tr2EffectStateManager.Unknown;
      }
    }
  }

  /**
   * Carbon: Tr2DeviceResource::PrepareResources (trinity/trinity/Tr2DeviceResource.cpp:21-33).
   *
   * @adapted Explicit preparation renews JS residency; the base keeps the creation gate and readiness state.
   * @returns {boolean} What the base `Tr2DeviceResource.PrepareResources` returns.
   */
  PrepareResources()
  {
    this.KeepAlive();
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Carbon OnPrepareResources (cpp:279-289): a declaration per registered effect.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  _OnPrepareResources()
  {
    for (const record of this._effects.values())
    {
      if (record.vertexDeclHandle === Tr2EffectStateManager.Unknown)
      {
        record.vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(record.definition);
      }
    }
    return true;
  }

  /**
   * Emits one instanced batch per live record of the requested type
   * (Carbon cpp:297-318).
   *
   * @adapted Carbon commits a stack batch the accumulator copies; the
   *   accumulator allocates it here.
   * @param {number} batchType The `TriBatchType` to emit.
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that allocates and receives the batches.
   * @carbon
   */
  GetBatches(batchType, accumulator)
  {
    if (this.vertexBufferOffset === 0xFFFFFFFF || !this._quadIB || !this._quadIB.IsValid())
    {
      return;
    }

    for (const record of this._effects.values())
    {
      // Asked last, so only effects about to draw are renewed: see Tr2Effect.IsGood.
      // Bug (TriRenderBatch.cpp:75-79; Carbon known defect CE-378): a group registered with no effect has nothing to ask
      // once it has quads. Carbon's SetMaterial reads through the null pointer; here the call throws.
      if (record.count && record.batchType === batchType && record.vertexDeclHandle !== Tr2EffectStateManager.Unknown
        && record.effect.IsGood())
      {
        const batch = accumulator.Allocate(Tr2RenderBatch);
        batch.SetMaterial(record.effect);
        batch.SetGeometry(record.vertexDeclHandle, this._quad, 4, this._quadIB, this._quadIB.GetDesc().stride);
        batch.SetStreamSource(1, this._vertexBuffer.GetBuffer(), record.instanceSize);
        batch.SetDrawIndexedInstanced(6 * record.quadCount, record.count, 0, 0, (this.vertexBufferOffset + record.bufferOffset) / record.instanceSize);
        accumulator.Commit(batch);
      }
    }
  }

  /**
   * Carbon GetInstanceBufferSize (cpp:324-327).
   *
   * @returns {number} The instance ring buffer's size in bytes.
   * @implemented
   * @carbon
   */
  GetInstanceBufferSize()
  {
    return this._vertexBuffer.GetBufferSize();
  }

  /**
   * instanceBufferSize (MAP_PROPERTY_READONLY): Carbon's property over GetInstanceBufferSize, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2QuadRenderer_Blue.cpp:14).
   *
   * @returns {number} The instance ring buffer's size in bytes.
   * @implemented
   */
  @type.uint32
  get instanceBufferSize()
  {
    return this.GetInstanceBufferSize();
  }

  /**
   * Carbon GetInstanceDataSize (cpp:333-336).
   *
   * @returns {number} The byte size of the last successful instance upload.
   * @implemented
   * @carbon
   */
  GetInstanceDataSize()
  {
    return this.lastInstanceDataSize;
  }

  /**
   * instanceDataSize (MAP_PROPERTY_READONLY): Carbon's property over GetInstanceDataSize, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2QuadRenderer_Blue.cpp:19).
   *
   * @returns {number} The byte size of the last successful instance upload.
   * @implemented
   */
  @type.uint32
  get instanceDataSize()
  {
    return this.GetInstanceDataSize();
  }

  /**
   * The registered effect records, for tests and diagnostics.
   *
   * @returns {Map<number, Tr2QuadRendererEffectRecord>} The records by effect key.
   */
  GetEffectRecords()
  {
    return this._effects;
  }

  /**
   * Carbon Tr2QuadRenderer::Instance - the scene-global singleton.
   *
   * @returns {Tr2QuadRenderer} The singleton, created on first call.
   * @carbon
   */
  static Instance()
  {
    if (!Tr2QuadRenderer._instance)
    {
      Tr2QuadRenderer._instance = new Tr2QuadRenderer();
    }
    return Tr2QuadRenderer._instance;
  }

  /**
   * Copies one AddQuads input as the exact bytes Carbon memcpy would receive.
   *
   * @param {ArrayBufferView|ArrayBuffer|Array<number>} source The input; a number array is packed as float32.
   * @param {number} size How many bytes to copy.
   * @returns {Uint8Array} A new array holding the first `size` bytes.
   * @throws {TypeError} When `source` is not bytes or a number array.
   * @throws {RangeError} When `source` holds fewer than `size` bytes.
   */
  static _CopyInstanceBytes(source, size)
  {
    let bytes;

    if (ArrayBuffer.isView(source))
    {
      bytes = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    }
    else if (source instanceof ArrayBuffer)
    {
      bytes = new Uint8Array(source);
    }
    else if (Array.isArray(source))
    {
      const floats = Float32Array.from(source);
      bytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
    }
    else
    {
      throw new TypeError("Tr2QuadRenderer.AddQuads requires terminal bytes or float32-compatible numeric data.");
    }

    if (bytes.byteLength < size)
    {
      throw new RangeError(`Tr2QuadRenderer.AddQuads expected ${size} bytes, received ${bytes.byteLength}.`);
    }

    return bytes.slice(0, size);
  }

  static _instance = null;

  static TriBatchType = TriBatchType;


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
