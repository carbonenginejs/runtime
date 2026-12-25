import { Tr2DeviceResourceAL } from "../Tr2DeviceResourceAL/index.js";
import { Tr2BufferDescriptionAL } from "../Tr2BufferAL/Tr2BufferDescriptionAL.js";
// Source: trinity/trinityal/include/Tr2BufferAL.h
//   trinity/trinityal/dx11/Tr2BufferALDx11.cpp
//   trinity/trinityal/metal/Tr2BufferALMetal.mm
//
// A device-backed `Tr2BufferAL` for WebGPU. Trinity producers such as `Tr2Blitter`
// and `Tr2RingBuffer` fill a CPU shadow, which this backend uploads to device storage.
//
// WHICH BACKEND THIS IMITATES, AND WHY IT MATTERS.
//
// Carbon has two families of MapForWriting. DX11 with WRITE_OFTEN and Metal
// with NON_SYNCRONIZED_WRITE hand back a pointer into GPU-visible memory and
// let the driver (or an engine-side pool) RENAME the underlying allocation on
// unmap, so a second map in the same frame gets fresh storage and previously
// recorded draws keep the bytes they were given. DX11 plain WRITE, DX12
// STATIC and Metal plain WRITE instead hand back a CPU scratch and upload the
// whole buffer on unmap.
//
// This is the second family for plain WRITE. For WRITE_OFTEN it is not enough,
// and the buffer renames as the first family does - unless the buffer also
// carries NON_SYNCRONIZED_WRITE (below). `queue.writeBuffer` lands
// before the next SUBMIT, but a frame's draws are recorded into one command
// buffer submitted at EndScene - so every write in the frame lands before ANY
// of its draws run, and all of them read the last one. The blitter's quad
// (WRITE_OFTEN, `Tr2Blitter.cpp:181`) showed it: the nebula's camera-space
// quad was drawn with the tonemap's screen quad, off screen. A second map of
// a WRITE_OFTEN buffer in one frame therefore moves to fresh storage, as
// DX11's WRITE_DISCARD does (`Tr2BufferALDx11.cpp:419-429`); see
// `MapForWriting`. Storage is reused from the next frame on, which is safe
// because that frame's writes are queued after this frame's submit.
//
// NON_SYNCRONIZED_WRITE IS THE CALLER'S PROMISE NOT TO OVERWRITE BYTES IN USE,
// and every backend answers it by writing in place: DX11 maps
// WRITE_NO_OVERWRITE (`Tr2BufferALDx11.cpp:329-333`), Metal maps the same
// buffer with no renaming (`Tr2BufferALMetal.mm:186-200`), DX12 takes a
// NON_SYNCHRONIZED lock (`Tr2BufferALDx12.cpp:291`). Its callers - the rings
// (`Tr2DynamicRingBuffer.cpp:421,466`, `Tr2RingBuffer.cpp:107`) and the
// instanced-mesh instance buffer (`EveInstancedMeshManager.cpp:416`) - write a
// fresh, fenced region on each put, so no draw recorded this frame reads bytes
// a later write in the frame replaces. Such a buffer is not renamed: it keeps
// one storage, as on every backend. The fence is submission-ordered
// (CjsWebgpuFenceAL), which is what makes rewriting a submitted frame's
// region safe here.
//
// A map hands back the whole shadow, so the backend cannot see which bytes the
// caller wrote, and WebGPU has no in-place write: the only way to the device is
// `queue.writeBuffer` of named bytes. `UnmapForWriting` therefore uploads the
// whole shadow, and `UnmapForWriting__WrittenRange` (ours) uploads only the
// range a caller that knows it passes - the ring's put, which was 4 MB per put
// through the whole-buffer unmap, and a particle system's live particles. A
// renamed map takes the range too: its other bytes are undefined, as after
// DX11's WRITE_DISCARD.
//
// The shadow is RETAINED, not reallocated per map - which is DX11's behaviour
// specifically, not the family's. DX11 allocates `m_writeLockMemory` once and
// only if empty (`Tr2BufferALDx11.cpp:357-363`), so it survives across maps.
// DX12 STATIC calls CreateScratch on every map (`Tr2ResourceHelper.cpp:192`)
// and Metal plain WRITE makes a fresh MTLBuffer (`Tr2BufferALMetal.mm:233-237`)
// - both hand back UNINITIALISED scratch, which is only safe because on those
// backends plain-WRITE UpdateBuffer never goes through map/unmap at all.
// Retaining is what makes a partial update correct here, since our shadow is
// the authoritative copy between maps.
//
// Carbon's plain-WRITE updates copy the requested range directly
// (`Tr2BufferALDx11.cpp:430-434`, `Tr2BufferALMetal.mm:303-308`).
//
// MapForReading IS ONE FRAME LATE. Metal copies into a staging buffer and
// waits for the GPU (Tr2BufferALMetal.mm:131-160); WebGPU cannot wait, so each
// call starts a copy and mapAsync and answers with the last copy that has
// completed. See MapForReading.
//
// THREE OF CARBON'S BUFFER METHODS ARE NOT HERE, AND SHOULD NOT BE.
// `GetGpuResource` (DX) and `GetMetalBuffer` (Metal) are the SAME accessor
// under each backend's own name for its native object; ours is
// `GetDeviceBuffer`, which is that name for WebGPU. `CreateStagingBuffer` is
// declared only by DX11, and PRIVATE there (`Tr2BufferALDx11.h:43`) - it is an
// implementation detail of that backend's upload path, not part of the
// contract, and neither dx12, metal nor the stub has it.
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult } from "#trinityal";
import { Tr2CpuUsage, Tr2GpuUsage, HasFlag } from "#consts/render-context";
import { RenderContextALOf } from "../renderContextAL.js";
import { ForgetBindingResource } from "./core/bindingIndex.js";
import { Tr2MemoryCounterAL } from "../Tr2MemoryCounterAL.js";
import { CjsWebgpuDevice, g_ccpStatistics_bufferWholeUploadBytes, g_ccpStatistics_bufferWholeUploads } from "./CjsWebgpuDevice.js";


/** Carbon's "no descriptor heap index", as the stub buffer spells it. */
const NO_HEAP_INDEX = 0xffffffff;


/** Carbon's usage flags mapped onto `GPUBufferUsage`. */
function gpuBufferUsage(gpuUsage, usage)
{
  let mask = 0;

  if (HasFlag(gpuUsage, Tr2GpuUsage.VERTEX_BUFFER)) mask |= usage.VERTEX;
  if (HasFlag(gpuUsage, Tr2GpuUsage.INDEX_BUFFER)) mask |= usage.INDEX;
  if (HasFlag(gpuUsage, Tr2GpuUsage.SHADER_RESOURCE)) mask |= usage.STORAGE;
  if (HasFlag(gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS)) mask |= usage.STORAGE;
  if (HasFlag(gpuUsage, Tr2GpuUsage.DRAW_INDIRECT_ARGS)) mask |= usage.INDIRECT;
  if (HasFlag(gpuUsage, Tr2GpuUsage.COPY_DESTINATION)) mask |= usage.COPY_DST;

  return mask;
}

/** The staging copy a CPU read needs: the buffer must be a copy source. */
function cpuReadUsage(cpuUsage, usage)
{
  return HasFlag(cpuUsage, Tr2CpuUsage.READ) ? (usage.COPY_SRC ?? 0) : 0;
}


/**
 * Implements the WebGPU backend of `Tr2BufferAL` with a `GPUBuffer` and a retained CPU shadow.
 * Mapped writes upload from the shadow at unmap. Readback returns the last completed staging copy.
 * The implementation lives in TrinityAL; `Tr2BaseDeviceResourceAL` registers resources on the Trinity side.
 *
 * Carbon: Tr2BufferAL (trinity/trinityal/include/Tr2BufferAL.h:42)
 */
export class CjsWebgpuBufferAL extends Tr2DeviceResourceAL
{
  /**
   * Carbon m_memory (Tr2BufferALDx11.h:49): this buffer's bytes on the GPU memory
   * counters, set when it is created and taken back when it is released.
   *
   * @type {Tr2MemoryCounterAL}
   */
  _memory = new Tr2MemoryCounterAL();

  /** m_desc */
  _desc = null;

  /** The device that owns the buffer, for writes and destruction. */
  _webgpu = null;

  /** The opaque `CreateDeviceBuffer` handle: the storage draws bind now. */
  _handle = null;

  /** Every storage a WRITE_OFTEN buffer has renamed through; `_handle` is one of them. */
  _handles = [];

  /** Which of `_handles` is current. */
  _handleIndex = 0;

  /** The `GPUBufferUsage` mask every renamed storage is created with. */
  _usageMask = 0;

  /** The AL context, whose recording scene number decides when to rename. */
  _al = null;

  /** The recording scene of the last map, or -1. */
  _mappedScene = -1;

  /** The retained CPU shadow; see the head comment on why it is retained. */
  _shadow = null;

  /** Whether a map is open, so a double map is caught rather than silently nested. */
  _mapped = false;

  /** The last completed read-back copy, or null. */
  _readback = null;

  /** Whether a read-back copy is in flight. */
  _readbackPending = false;

  /** The record MapForWriting refills and returns; a caller reads it before mapping this buffer again. */
  _mapRecord = { result: ALResult.S_OK, data: null }; // alloc: one per buffer, refilled by each MapForWriting

  /**
   * Creates the buffer against a device.
   *
   * @adapted
   * @param {Tr2BufferDescriptionAL} desc The description.
   * @param {ArrayBufferView|null} initialData Initial contents, if any.
   * @param {object} renderContext The WebGPU render context AL.
   * @returns {number} An `ALResult` value.
   */
  Create(desc, initialData, renderContext)
  {
    this._Reset();

    if (!desc || desc.count === 0) return ALResult.E_INVALIDARG;

    // Carbon's immutability rule (dx11:48-52, dx12:45, metal:47-52): a buffer
    // the CPU can never write must arrive with its contents, or nothing can
    // ever put bytes in it.
    const writable = HasFlag(desc.cpuUsage, Tr2CpuUsage.WRITE)
      || HasFlag(desc.gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS);

    if (!writable && !initialData) return ALResult.E_INVALIDARG;

    // DX12 refuses READ together with WRITE_OFTEN (Tr2BufferALDx12.cpp:51-54),
    // not READ alone: Carbon creates CPU-readable buffers, the post-process
    // exposure buffer among them (Tr2PostProcessRenderer.cpp:1705). Creation
    // follows that rule; MapForReading answers one frame late (see there).
    if (HasFlag(desc.cpuUsage, Tr2CpuUsage.READ) && HasFlag(desc.cpuUsage, Tr2CpuUsage.WRITE_OFTEN))
    {
      return ALResult.E_INVALIDARG;
    }

    // Trinity hands its own context, as Carbon's upcast lets it (`Tr2RingBuffer`,
    // `Tr2GpuResourcePool`); the AL behind it is what creates.
    const al = RenderContextALOf(renderContext);

    if (!al.IsValid()) return ALResult.E_INVALIDCALL;

    const webgpu = al.GetWebgpu();
    if (!webgpu) return ALResult.E_INVALIDCALL;

    const size = desc.GetSizeInBytes();
    if (size === 0) return ALResult.E_INVALIDARG;

    const gpuMask = gpuBufferUsage(desc.gpuUsage, webgpu.GetBufferUsage());
    if (gpuMask === 0) return ALResult.E_INVALIDARG;
    const mask = gpuMask | cpuReadUsage(desc.cpuUsage, webgpu.GetBufferUsage());

    this._handle = webgpu.CreateDeviceBuffer({ label: desc.label ?? "Tr2BufferAL", size, usage: mask });
    this._handles = [ this._handle ];
    this._handleIndex = 0;
    this._usageMask = mask;
    this._al = al;
    this._mappedScene = -1;
    this._webgpu = webgpu;
    this._desc = Object.assign(new Tr2BufferDescriptionAL(), desc);
    this._shadow = new Uint8Array(this._handle.size);

    if (initialData)
    {
      const bytes = new Uint8Array(initialData.buffer, initialData.byteOffset, initialData.byteLength);
      this._shadow.set(bytes.subarray(0, Math.min(bytes.length, this._shadow.length)));
      webgpu.WriteDeviceBuffer(this._handle, this._shadow);
    }

    // Carbon Tr2BufferALDx11.cpp:176: stride times count.
    this._memory.Set__Size(Tr2MemoryCounterAL.MemoryType.BUFFER, desc.stride * desc.count);
    return ALResult.S_OK;
  }

  /**
   * Whether the buffer holds anything.
   *
   * @implemented
   * @returns {boolean} True while it holds a device buffer.
   */
  IsValid()
  {
    return this._handle !== null;
  }

  /**
   * The description this buffer was created from, or null.
   *
   * @implemented
   * @returns {Tr2BufferDescriptionAL|null} The description, or null before Create.
   */
  GetDesc()
  {
    return this._desc;
  }

  /**
   * The buffer's size in bytes, as the description gives it.
   *
   * @returns {number} Bytes, or zero before Create.
   */
  GetSizeInBytes()
  {
    return this._desc ? this._desc.GetSizeInBytes() : 0;
  }

  /**
   * The `GPUBuffer`, for binding it to a draw.
   *
   * @returns {GPUBuffer|null} The current handle's buffer, or null before Create.
   */
  GetDeviceBuffer()
  {
    return this._handle ? this._webgpu.GetDeviceBuffer(this._handle) : null;
  }

  /**
   * Opens the buffer for writing, returning the shadow to write into.
   *
   * Carbon returns `{ result, data }` from its stub and a raw pointer from the
   * backends; the stub's shape is the one Trinity callers already read.
   *
   * @adapted
   * @param {object} _renderContext Unused; the device came from Create.
   * @returns {{result: number, data: Uint8Array|null}} The shadow: this buffer's own record, refilled by each map.
   */
  MapForWriting(_renderContext)
  {
    const record = this._mapRecord;

    // Every backend permits a second map; none permits a NESTED one, and a
    // nested map here would upload twice and hide which write won.
    if (!this.IsValid() || !HasFlag(this._desc.cpuUsage, Tr2CpuUsage.WRITE) || this._mapped)
    {
      record.result = ALResult.E_INVALIDCALL;
      record.data = null;
      return record;
    }

    // NON_SYNCRONIZED_WRITE writes in place on every backend (head comment), so only a discarding map renames.
    if (HasFlag(this._desc.cpuUsage, Tr2CpuUsage.WRITE_OFTEN) && !HasFlag(this._desc.cpuUsage, Tr2CpuUsage.NON_SYNCRONIZED_WRITE)) this._Rename();

    this._mapped = true;

    record.result = ALResult.S_OK;
    record.data = this._shadow;
    return record;
  }

  /**
   * WRITE_OFTEN renaming: the first map in a scene writes the first storage,
   * each later map in the same scene the next one, created on demand. Draws
   * already recorded keep the storage they bound (`GetDeviceBuffer` is read at
   * the draw). By scene, not by frame: each scene is submitted on its own, and
   * a write is ordered after every earlier submit, so only a draw of the scene
   * being recorded can still lose its bytes.
   */
  _Rename()
  {
    const scene = this._al.GetRecordingSceneNumber();

    if (scene !== this._mappedScene)
    {
      this._mappedScene = scene;
      this._handleIndex = 0;
    }
    else
    {
      this._handleIndex += 1;
      if (this._handleIndex === this._handles.length)
      {
        const first = this._handles[0];
        const label = this._desc.label ?? "Tr2BufferAL";
        this._handles.push(this._webgpu.CreateDeviceBuffer({ label: `${label} (renamed ${this._handleIndex})`, size: first.requestedSize, usage: this._usageMask }));
      }
    }

    this._handle = this._handles[this._handleIndex];
  }

  /**
   * Closes the map and uploads the whole buffer.
   *
   * For plain WRITE this is what the backends do: DX11 `UpdateSubresource` of
   * the whole buffer (cpp:400), DX12 `CopyBufferRegion` of `m_size`
   * (Tr2ResourceHelper.cpp:234), Metal a blit of `m_mtlBuffer.length` (mm:259).
   * For WRITE_OFTEN they upload nothing: the caller wrote into GPU-visible
   * memory and the unmap only unmaps (dx11 cpp:384-391, mm:249-251).
   *
   * @adapted WebGPU cannot write in place, and a map does not tell the backend
   *   which bytes were written, so every unmap uploads the whole shadow. A
   *   caller that knows its range uses `UnmapForWriting__WrittenRange`.
   */
  UnmapForWriting()
  {
    if (!this._mapped) return;

    this._mapped = false;
    this._webgpu.WriteDeviceBuffer(this._handle, this._shadow);

    const bytes = this._shadow.byteLength, name = this._handles[0].label;
    g_ccpStatistics_bufferWholeUploadBytes.Add(bytes);
    g_ccpStatistics_bufferWholeUploads.Inc();
    CjsWebgpuDevice.bufferWholeUploadBytesByName.set(name, (CjsWebgpuDevice.bufferWholeUploadBytesByName.get(name) ?? 0) + bytes);
  }

  /**
   * Closes the map and uploads only `size` bytes at `offset`, the range the
   * caller wrote.
   *
   * After a renaming map (`WRITE_OFTEN` without `NON_SYNCRONIZED_WRITE`) the
   * bytes outside the range are undefined on the device, as after DX11's
   * WRITE_DISCARD (`Tr2BufferALDx11.cpp:329-333`); otherwise the storage keeps
   * them. Widened outward to four-byte bounds for `writeBuffer`, as
   * `UpdateBuffer` does; the extra bytes are the retained shadow's own.
   *
   * Carbon's AL unmap takes only the context (`Tr2BufferAL.h:84`). WebGPU writes from the CPU shadow with
   * `queue.writeBuffer`, so the caller supplies the modified byte range to avoid a full shadow upload.
   *
   * @param {number} offset Byte offset of the written range.
   * @param {number} size Bytes written.
   * @param {object} _renderContext Unused; the device came from Create.
   */
  UnmapForWriting__WrittenRange(offset, size, _renderContext)
  {
    if (!this._mapped) return;

    this._mapped = false;
    const start = offset & ~3;
    const end = Math.min((offset + size + 3) & ~3, this._shadow.length);
    if (end > start) this._webgpu.WriteDeviceBuffer(this._handle, this._shadow, start, start, end - start);
  }

  /**
   * Writes a range without a map.
   *
   * A `WRITE_OFTEN` buffer is accepted, as DX11 (`Tr2BufferALDx11.cpp:419-428`)
   * and Metal (`Tr2BufferALMetal.mm:293-301`) accept it by mapping, copying the
   * range and unmapping; Carbon's own `Tr2RingBuffer::PrepareBuffer` relies on
   * that (`Tr2RingBuffer.cpp:63`). The stub refuses it
   * (`Tr2BufferALStub.cpp:138-141`) and DX12 refuses it for a DYNAMIC buffer
   * (`Tr2ResourceHelper.cpp:253-256`), because such storage moves under a
   * partial write. Ours never moves: the retained shadow is written and the
   * range uploaded, the same result as the map path.
   *
   * @adapted
   * @param {number} offset Byte offset of the range.
   * @param {number} size Bytes in the range.
   * @param {ArrayBufferView} data The bytes.
   * @param {object} _renderContext Unused; the device came from Create.
   * @returns {number} An `ALResult` value.
   */
  UpdateBuffer(offset, size, data, _renderContext)
  {
    if (!this.IsValid()) return ALResult.E_INVALIDCALL;
    if (!HasFlag(this._desc.cpuUsage, Tr2CpuUsage.WRITE)) return ALResult.E_INVALIDCALL;
    if (!data) return ALResult.E_INVALIDARG;
    if (offset < 0 || size < 0 || offset + size > this._shadow.length) return ALResult.E_INVALIDARG;

    this._shadow.set(new Uint8Array(data.buffer, data.byteOffset, Math.min(data.byteLength, size)), offset);

    // Upload the RANGE, as every Carbon backend does for plain WRITE - DX11 a
    // D3D11_BOX (`Tr2BufferALDx11.cpp:431-433`), Metal a size-byte staging copy
    // (`Tr2BufferALMetal.mm:302-306`), DX12 a CopyBufferRegion of size at offset
    // (`Tr2ResourceHelper.cpp:258-266`). This used to write the whole shadow,
    // which was correct but paid the full buffer on every partial update.
    //
    // Widened outward to four-byte bounds because `queue.writeBuffer` requires
    // that alignment and D3D11_BOX does not. Widening is safe here and only
    // here: the shadow is RETAINED and authoritative, so the extra bytes on
    // each side are the same ones already on the device. The buffer size is
    // aligned at creation, so the widened end never runs past it.
    const start = offset & ~3;
    const end = Math.min((offset + size + 3) & ~3, this._shadow.length);

    this._webgpu.WriteDeviceBuffer(this._handle, this._shadow, start, start, end - start);

    return ALResult.S_OK;
  }

  /**
   * Copies a byte range of another buffer's shadow into this buffer's, at the
   * offsets and size of the GPU copy `CopySubBuffer` encodes beside it (Metal's
   * `MetalWorkQueue::CopyBufferToBuffer`, `MetalWorkQueue.mm:1038-1048`).
   * The shadow is what `UpdateBuffer` and the unmaps widen and upload from, so
   * it must hold the device's bytes; without this a copied range keeps the
   * shadow's old bytes, zeros in a buffer `Tr2SuballocatedBuffer._Expand` has
   * just created and filled by copy.
   *
   * Carbon's buffers have no CPU shadow.
   *
   * @param {number} offset Byte offset into this buffer.
   * @param {CjsWebgpuBufferAL} source The buffer the range is copied from.
   * @param {number} sourceOffset Byte offset into it.
   * @param {number} size Bytes copied.
   * @returns {void}
   */
  CopyShadowRange(offset, source, sourceOffset, size)
  {
    this._shadow.set(source._shadow.subarray(sourceOffset, sourceOffset + size), offset);
  }

  /**
   * Releases this implementation and unregisters its final owner.
   *
   * @implemented
   */
  Destroy()
  {
    this._Reset();
    super.Destroy();
  }

  /**
   * Retires storage while retaining the implementation registry entry.
   *
   * Takes the buffer off the memory counters, drops cached bind groups that use its device buffers,
   * queues every device buffer for release, and clears every created field.
   */
  _Reset()
  {
    // Carbon Tr2BufferALDx11.cpp:185, Tr2TextureALDx11.cpp:833: released storage leaves the counters.
    this._memory.Reset();
    // Cached bind groups that bind any of this buffer's GPUBuffers go with it.
    if (this._webgpu)
    {
      for (const handle of this._handles) ForgetBindingResource(this._webgpu.GetDeviceBuffer(handle));
    }
    for (const handle of this._handles) this._al.ReleaseLater(() => handle.Destroy());

    this._handle = null;
    this._handles = [];
    this._handleIndex = 0;
    this._al = null;
    this._mappedScene = -1;
    this._webgpu = null;
    this._desc = null;
    this._shadow = null;
    this._mapped = false;
    this._readback = null;
  }

  /**
   * Reads the buffer back to the CPU, ONE FRAME LATE.
   *
   * Carbon's Metal backend copies into a staging buffer and waits for the GPU
   * (`Tr2BufferALMetal.mm:131-160`). WebGPU has no synchronous wait, so this
   * starts a copy into a MAP_READ staging buffer and a `mapAsync`, and answers
   * with the most recent copy that has completed. Frame work is submitted at
   * EndScene, so that copy holds the previous frame's contents. Until a first
   * copy completes it answers E_FAIL, which Carbon's caller treats as "no data
   * this frame" (`Tr2PostProcessRenderer.cpp:1272`, the exposure debug view).
   * Validation follows Metal: a buffer without CPU READ is E_INVALIDCALL, an
   * empty or out-of-range span E_INVALIDARG.
   *
   * This is Carbon's whole-buffer MapForReading( data, renderContext ).
   *
   * @adapted a page cannot wait for the GPU, so the read answers from the last completed copy, one frame late
   * @param {object} _renderContext The context to map against; unused.
   * @returns {{result: number, data: Uint8Array|null}} The bytes, or null.
   */
  MapForReading(_renderContext)
  {
    return this._MapForReading(0, this._desc ? this._desc.GetSizeInBytes() : 0);
  }

  /**
   * Carbon's MapForReading( data, offset, size, renderContext ): a byte range,
   * one frame late as MapForReading; an empty span is E_INVALIDARG.
   *
   * @adapted a page cannot wait for the GPU, so the read answers from the last completed copy, one frame late
   * @param {object} _renderContext The context to map against; unused.
   * @param {number} offset Byte offset.
   * @param {number} size Byte count.
   * @returns {{result: number, data: Uint8Array|null}} The bytes, or null.
   */
  MapForReading__OffsetSize(_renderContext, offset, size)
  {
    return this._MapForReading(offset, size);
  }

  /**
   * Both overloads' body over an explicit byte span.
   *
   * Starts a fresh readback each call and answers from the last one that completed.
   *
   * @param {number} offset Byte offset of the span.
   * @param {number} span Bytes in the span.
   * @returns {{result: number, data: Uint8Array|null}} A copy of the span from the last completed readback; `E_INVALIDCALL` without storage or CPU read, `E_INVALIDARG` for a bad span, `E_FAIL` before a first readback completes.
   */
  _MapForReading(offset, span)
  {
    if (!this._handle || !this._desc) return { result: ALResult.E_INVALIDCALL, data: null };

    const total = this._desc.GetSizeInBytes();
    if (span <= 0 || offset < 0 || offset + span > total) return { result: ALResult.E_INVALIDARG, data: null };
    if (!HasFlag(this._desc.cpuUsage, Tr2CpuUsage.READ)) return { result: ALResult.E_INVALIDCALL, data: null };

    this._StartReadback(total);

    if (!this._readback) return { result: ALResult.E_FAIL, data: null };

    return { result: ALResult.S_OK, data: this._readback.slice(offset, offset + span) };
  }

  /**
   * Nothing to release: MapForReading hands out a copy.
   *
   * @adapted the read hands out a copy, so there is no staging storage to release
   */
  UnmapForReading()
  {
  }


  /**
   * Copies the whole buffer into a staging buffer and maps it, once at a time.
   *
   * Does nothing while a readback is pending; when the map completes, its bytes become the readback copy.
   *
   * @param {number} total The buffer's size in bytes, copied whole.
   */
  _StartReadback(total)
  {
    if (this._readbackPending) return;

    const device = this._webgpu.GetDevice();
    const usage = this._webgpu.GetBufferUsage();
    const source = this.GetDeviceBuffer();
    if (!device || !source || !usage.MAP_READ) return;

    const staging = device.createBuffer({ label: "Tr2BufferAL readback", size: total, usage: usage.MAP_READ | usage.COPY_DST });
    const encoder = device.createCommandEncoder({ label: "Tr2BufferAL readback" });
    encoder.copyBufferToBuffer(source, 0, staging, 0, total);
    device.queue.submit([ encoder.finish() ]);

    this._readbackPending = true;
    staging.mapAsync(GPUMapMode.READ).then(() =>
    {
      this._readback = new Uint8Array(staging.getMappedRange()).slice();
      staging.unmap();
    }, () => {}).finally(() =>
    {
      staging.destroy();
      this._readbackPending = false;
    });
  }

  /**
   * The buffer's size in bytes, under Carbon's name for the question.
   *
   * `GetSizeInBytes` above is this backend's own spelling and predates the
   * parity check. Both stay: the stub answers to `GetSize`
   * (`stub/Tr2BufferALStub.js`), so a caller written against one backend must
   * not fail against the other.
   *
   * @returns {number} Size in bytes.
   */
  GetSize()
  {
    return this.GetSizeInBytes();
  }

  /**
   * Which memory class this buffer occupies.
   *
   * MANAGED, as the stub buffer reports: WebGPU gives no placement control and
   * no residency signal, so the honest answer is the device-heap default rather
   * than a claim about video memory.
   *
   * @implemented
   * @returns {number} A `Tr2ALMemoryType` value.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * Fills in a device-resource description.
   *
   * Carbon's backends report size and memory class into the struct the resource
   * sweep walks; the base class's own version is empty
   * (`Tr2DeviceResourceAL/Tr2BaseDeviceResourceAL.js`), and so is the stub's.
   *
   * @adapted
   * @param {object} description The description to fill.
   * @returns {object} The description, filled.
   */
  Describe(description)
  {
    if (!description) return description;

    description.sizeInBytes = this.GetSize();
    description.memoryClass = this.GetMemoryClass();

    return description;
  }

  /**
   * Names the buffer for a debugger.
   *
   * `GPUObjectBase.label` is writable after creation, so unlike the stub this
   * one keeps the name where the browser's own error messages will quote it.
   *
   * @adapted
   * @param {string} name The name to attach.
   * @returns {number} An `ALResult` value.
   */
  SetName(name)
  {
    const buffer = this.GetDeviceBuffer();

    if (buffer) buffer.label = String(name);

    return ALResult.S_OK;
  }

  /**
   * The buffer's index in a shader-resource descriptor heap.
   *
   * WebGPU HAS NO DESCRIPTOR HEAP - a resource is reached through a bind group,
   * not by index into a global table - so this reports Carbon's "not in a heap"
   * sentinel, as the stub does. It is not a gap to be filled later; there is
   * nothing for it to number.
   *
   * @implemented
   * @returns {number} `NO_HEAP_INDEX`.
   */
  GetSrvIndexInHeap()
  {
    return NO_HEAP_INDEX;
  }

  /**
   * The buffer's index in an unordered-access descriptor heap.
   *
   * @implemented
   * @returns {number} `NO_HEAP_INDEX`; see `GetSrvIndexInHeap`.
   */
  GetUavIndexInHeap()
  {
    return NO_HEAP_INDEX;
  }
}

// DECLARED AS A CALL, NOT A DECORATOR, for the reason recorded in
// Tr2BitmapDimensions.js: the layer is imported straight from source by its
// tests and raw Node cannot parse decorator syntax.
//
// The donor is NAMED rather than left to be derived from this class's name.
// Carbon calls every backend's class the same thing and carries the backend in
// the FILE name, because only one backend compiles at a time; we ship them
// together, so the backend moves onto the class name. That divergence is the
// author's to declare, never a checker's to guess.
// Donor: metal/Tr2BufferALMetal.mm (plain WRITE family, with dx11 as the recorded choices). Create keeps Metal's refusals (zero count, immutable without data, READ with WRITE_OFTEN) and makes a GPUBuffer with a retained shadow copy. MapForWriting/UnmapForWriting/UpdateBuffer work on that shadow and upload the changed range with queue.writeBuffer (the deliberate second family); the map methods return { result, data }, MapForReading answers one frame late, and UnmapForReading frees nothing. The heap-index getters return 0xffffffff (WebGPU has no heap). Describe writes memoryClass and sizeInBytes, and SetName does not store the name.
meta.define({
  name: "CjsWebgpuBufferAL",
  chainTo: Tr2DeviceResourceAL
})(CjsWebgpuBufferAL);
