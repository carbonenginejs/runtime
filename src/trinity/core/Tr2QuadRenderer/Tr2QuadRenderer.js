// Source: trinity/trinity/Tr2QuadRenderer.h
import { exposure as be } from "#be";
//   trinity/trinity/Tr2QuadRenderer.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
// The CPU half was implemented 2026-07-23 and the GPU half on 2026-09-27: the
// ring instance buffer (UpdateInstanceBuffer), the shared quad vertex and index
// buffers (RecreateQuadBuffers) and the vertex declarations (OnPrepareResources).
import { Tr2QuadRendererEffectRecord } from "./Tr2QuadRendererEffectRecord.js";
import { type } from "#schema";
import { Tr2RenderBatch } from "../batch/TriRenderBatch/index.js";
import { TriBatchType, TriStorageFlags } from "#consts/graphics";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed, Tr2BufferDescriptionAL } from "#trinityal";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { Tr2RingVertexBuffer } from "../device/Tr2RingVertexBuffer.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";
import { IRoot } from "../../../blue/exposure/IRoot.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";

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
   * m_vertexBufferOffset: the frame's ring offset, -1 when the upload failed (cpp:27).
   *
   * @carbon
   */
  @type.int32
  vertexBufferOffset = -1;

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
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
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

  /** Carbon's constructor (cpp:25-35): the ring grows 512 KiB at a time. */
  constructor()
  {
    super();
    this._vertexBuffer = new Tr2RingVertexBuffer();
    this._vertexBuffer.SetSizeIncrement(512 * 1024);
  }

  /**
   * Registers a quad effect once per key (Carbon Tr2QuadRenderer.cpp:61-83).
   * instanceSize is in bytes; the buffer alignment grows to the lcm of all
   * registered instance sizes.
   *
   * @implemented
   * @carbon
   */

  RegisterEffect(key, batchType, instanceSize, quadCount, definition, effect)
  {
    if (this._effects.has(key))
    {
      return;
    }
    const record = new Tr2QuadRendererEffectRecord();
    record.effect = effect ?? null;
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
   * Drops a registered effect and the quads accumulated for it.
   *
   * @adapted CE-241: Carbon declares UnregisterEffect (Tr2QuadRenderer.h:33) and never defines or calls it; ours is defined, and Tr2ImpostorManager calls it.
   * @carbon
   */

  UnregisterEffect(key)
  {
    this._effects.delete(key);
  }

  /**
   * Accumulates instance data for a registered effect (Carbon cpp:106-126).
   *
   * @adapted Carbon keeps a buffer per TBB thread; single-threaded JS keeps
   *   one pending list per record. The bytes are copied raw, as Carbon's memcpy;
   *   a number array is packed as float32, so a mixed-width record (float16
   *   tails) is packed by its producer first.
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
   * @implemented
   * @carbon
   */

  MergeBuffers()
  {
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
    return quadCount;
  }

  /**
   * Carbon UpdateInstanceBuffer (cpp:178-199): uploads the merged instances
   * into the ring and remembers where they landed.
   *
   * @adapted Carbon stops without a word on a failed upload (cpp:187-191). Here
   *   the first failure is logged with its code: no quad draws after one, and
   *   nothing else reports it.
   * @carbon
   */

  UpdateInstanceBuffer(renderContext)
  {
    if (this.bufferSize && !this._vertexBuffer.IsValid())
    {
      this._vertexBuffer.Create(BUFFER_INITIAL_SIZE);
    }

    const { result, offset } = this._vertexBuffer.PutData(this._buffer, this.bufferSize, this.bufferAlignment, renderContext);
    if (Failed(result))
    {
      this.vertexBufferOffset = -1;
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

  /**
   * Carbon RecreateQuadBuffers (cpp:206-236): the quad corner stream (each
   * vertex is its own index as a float) and the index list, grown to the
   * largest quad count seen.
   *
   * @implemented
   * @carbon
   */

  RecreateQuadBuffers(quadCount)
  {
    if (!quadCount) return;

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    if (!this._quad?.IsValid() || this._quad.GetSize() / 4 < quadCount * 4)
    {
      const quad = new Float32Array(quadCount * 4);
      for (let i = 0; i < quad.length; ++i) quad[i] = i;

      this._quad?.Destroy();
      this._quad = renderContext.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 4 * quadCount, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE), quad);
    }
    if (!this._quadIB?.IsValid() || this._quadIB.GetDesc().count < quadCount * 6)
    {
      const corners = [ 0, 2, 1, 0, 3, 2 ];
      const quadIB = new Uint16Array(quadCount * 6);
      for (let i = 0; i < quadCount; ++i)
      {
        for (let j = 0; j < 6; ++j) quadIB[i * 6 + j] = i * 4 + corners[j];
      }

      this._quadIB?.Destroy();
      this._quadIB = renderContext.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(2, quadCount * 6, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE), quadIB);
    }
  }

  /**
   * Carbon BeginRendering (cpp:244-253): merge, upload, size the quad
   * buffers, make the declarations.
   *
   * @implemented
   * @carbon
   */

  BeginRendering(renderContext)
  {
    const quadCount = this.MergeBuffers();
    this.UpdateInstanceBuffer(renderContext);
    this.RecreateQuadBuffers(quadCount);
    this.PrepareResources();
  }

  /**
   * Carbon DoneRendering (cpp:89-93): the ring region is fenced, the size reset.
   *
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
   */
  PrepareResources()
  {
    this.KeepAlive();
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Carbon OnPrepareResources (cpp:279-289): a declaration per registered effect.
   *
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
   * @carbon
   */

  GetBatches(batchType, accumulator)
  {
    if (this.vertexBufferOffset === -1 || !this._quadIB?.IsValid())
    {
      return;
    }

    for (const record of this._effects.values())
    {
      // Asked last, so only effects about to draw are renewed: see Tr2Effect.IsGood.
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
   * @implemented
   */
  @type.uint32
  get instanceDataSize()
  {
    return this.GetInstanceDataSize();
  }

  /** The registered effect records, for tests and diagnostics. */
  GetEffectRecords()
  {
    return this._effects;
  }

  /**
   * Carbon Tr2QuadRenderer::Instance - the scene-global singleton.
   *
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

  /** Copies one AddQuads input as the exact bytes Carbon memcpy would receive. */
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

}
