// Source: trinity/trinity/Eve/EveOccluder.h:20-49 (Tr2OcclusionBuffer)
// Source: trinity/trinity/Eve/EveOccluder.cpp:15-122
import { Tr2BufferAL } from "../../../../trinityal/Tr2BufferAL/index.js";
//
// THE LENS-FLARE OCCLUSION BUFFER: one R32_UINT GPU buffer of 13-word slots,
// registered in the global store as "FlareOcclusionBuffer". Word 0 of a slot
// is its combined visibility (float bits), 1..4 the per-occluder visibilities,
// 5.. the occluder sprites' pixel counters. A new slot is Cleared to 1.0 by
// the management compute effect; CopyCounters folds the counters into the
// visibilities each frame. The god rays multiply by word 0 of a lens flare's
// BACKGROUND slot, indexed through LensflareFxOccScale (EveLensflare).
//
// Carbon keeps it as a function-local static singleton; getInstance is that.
import { meta, type } from "#schema";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { TriStorageFlags } from "#consts/graphics";
import { PixelFormat } from "#consts/render-context";
import { OCCLUDER_MANAGEMENT_EFFECT_PATH } from "#consts/effectPaths";
import { Tr2Effect } from "../../../shader/Tr2Effect.js";
import { Tr2GpuBuffer } from "../../../core/device/Tr2GpuBuffer.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { Tr2VariableStore } from "../../../core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../../generated/trinityCore/enums.js";

/** `ELEMENT_SIZE` (EveOccluder.h:42): uint32 words per slot. */
const ELEMENT_SIZE = 13;

/** `INITIAL_SIZE` (EveOccluder.cpp:102): slots in the first allocation. */
const INITIAL_SIZE = 4;

/** The float whose bits are `value`, as Carbon's `*reinterpret_cast<float*>( &clear )`. */
const bitsAsFloat = value => new Float32Array(new Uint32Array([ value >>> 0 ]).buffer)[0];

/**
 * Allocates GPU slots for lens-flare occlusion and runs their per-frame compute.
 * Carbon: Tr2OcclusionBuffer (trinity/trinity/Eve/EveOccluder.h:20-49)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2OcclusionBuffer",
  inherit: [ Tr2DeviceResource ]
})
export class Tr2OcclusionBuffer
{
  /**
   * m_management (Tr2EffectPtr): Clear and CopyCounters (cpp:17-18).
   *
   * @carbon
   */
  @type.object.ref("Tr2Effect")
  management = null;

  /**
   * m_buffer (Tr2GpuBufferPtr), registered as "FlareOcclusionBuffer" (cpp:20-21).
   *
   * @carbon
   */
  @type.object.ref("Tr2GpuBuffer")
  buffer = null;

  /**
   * m_free (std::vector<uint32_t>): free slot bases, handed out from the back.
   *
   * @carbon
   */
  @type.uint32.array()
  free = [];

  /**
   * m_clear (std::vector<uint32_t>): slots waiting for the Clear compute.
   *
   * @carbon
   */
  @type.uint32.array()
  clear = [];

  /**
   * m_size (uint32_t): the buffer's element count; 0 until the first slot.
   *
   * @carbon
   */
  @type.uint32
  size = 0;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveOccluder.h:20).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:22-62).

  /** The shared occlusion service survives timer eviction; explicit release retains native storage-mask behavior. */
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

  /** Carbon's constructor (cpp:15-22). */
  constructor(...args)
  {
    this.management = new Tr2Effect();
    this.management.SetEffectPathName(OCCLUDER_MANAGEMENT_EFFECT_PATH);
    this.buffer = new Tr2GpuBuffer();
    Tr2VariableStore.globalStore().RegisterVariableInternal("FlareOcclusionBuffer", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this.buffer);
  }

  /**
   * Carbon AllocateOffset (cpp:24-39): a slot base, growing the buffer when
   * none is free, queued for Clear. Carbon returns a shared_ptr whose deleter
   * gives the slot back; JS has no RAII, so the holder calls DestroyOffset.
   *
   * @adapted Allocation renews JS residency; the holder explicitly returns its slot because JS has no shared_ptr deleter.
   * @returns {number|null} The slot base, or null when none could be made.
   * @carbon
   */
  AllocateOffset()
  {
    this.KeepAlive();
    if (!this.free.length) this.ResizeBuffer();
    if (!this.free.length) return null;

    const offset = this.free.pop();
    this.clear.push(offset);
    return offset;
  }

  /**
   * Carbon ProcessBuffer (cpp:41-57): Clear each queued slot (the offset goes
   * in as a FLOAT holding the slot's bits, OcclusionBufferOffset), then run
   * CopyCounters over every slot. Queued slots are only forgotten once every
   * Clear dispatched, so a frame whose compute is not ready retries.
   *
   * @adapted Processing renews JS residency instead of native constructor registration.
   * @param {Tr2RenderContext} renderContext The context to dispatch on.
   * @returns {void}
   * @carbon
   */
  ProcessBuffer(renderContext)
  {
    this.KeepAlive();
    let success = true;

    for (const offset of this.clear)
    {
      // Carbon's float overload (EveOccluder.cpp:46): slot 0's offset is a whole float.
      Tr2VariableStore.globalStore().RegisterVariableType("OcclusionBufferOffset", TriVariableContentType.TRIVARIABLE_FLOAT).SetValue(bitsAsFloat(offset));
      success = Tr2Renderer.runComputeShader(this.management, "Clear", 1, 1, 1, renderContext) && success;
    }

    if (success) this.clear.length = 0;

    if (this.size > 0)
    {
      Tr2Renderer.runComputeShader(this.management, "CopyCounters", this.size / ELEMENT_SIZE, 1, 1, renderContext);
    }
  }

  /**
   * Carbon DestroyOffset (cpp:70-74), the shared_ptr deleter: the slot goes
   * back on the free list.
   *
   * @adapted
   * @param {number|null} offset A slot base from AllocateOffset.
   * @returns {void}
   * @carbon
   */
  DestroyOffset(offset)
  {
    if (offset !== null && offset !== undefined) this.free.push(offset);
  }

  /**
   * Carbon OnPrepareResources (cpp:76-79): nothing to prepare; answers true.
   *
   * @implemented
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Carbon ReleaseResources (cpp:81-91): on managed-memory loss every slot is
   * requeued for Clear.
   *
   * @implemented
   * @param {number} storage Native storage mask.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(storage)
  {
    if (!(storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY)) return;
    this.clear.length = 0;
    for (let i = 0; i < this.size; i += ELEMENT_SIZE) this.clear.push(i);
  }

  /**
   * Carbon ResizeBuffer (cpp:93-122): four slots at first, doubled after;
   * the old contents are copied into the new buffer, and the new slots join
   * the free list in ascending order, so pop hands out the highest first.
   * Both the creation and the copy run on the main-thread render context, as
   * Carbon's do (Tr2GpuBuffer.cpp:164 inside Create; EveOccluder.cpp:114).
   *
   * @adapted the old buffer is an explicit AL copy destroyed once copied,
   *   because JS has no value-member destructor; Tr2GpuBuffer.Create still takes
   *   the context as an added argument, so the main-thread context its Carbon
   *   CreateBuffer reaches itself is handed to it; the copy goes through the AL
   *   the context composes (renderContextAL.js) where Carbon's context IS the AL.
   * @returns {void}
   * @carbon
   */
  ResizeBuffer()
  {
    const oldSize = this.size;
    this.size = this.size ? this.size * 2 : INITIAL_SIZE * ELEMENT_SIZE;

    const previous = this.buffer.GetGpuBuffer(0);
    const old = previous ? new Tr2BufferAL({ copy: previous }) : null;
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    try
    {
      this.buffer.Create(this.size, PixelFormat.PIXEL_FORMAT_R32_UINT, Tr2GpuBuffer.CreationFlags.GPU_WRITABLE, renderContext);
      if (old) renderContext.GetRenderContextAL().CopySubBuffer(this.buffer.GetGpuBuffer(0), 0, old, 0, old.GetDesc().GetSizeInBytes());
    }
    finally
    {
      if (old) old.Destroy();
    }

    for (let i = oldSize; i < this.size; i += ELEMENT_SIZE) this.free.push(i);
  }

  /**
   * Releases the function-static owner's GPU value and effect at final device shutdown.
   * Adapted: explicit teardown replaces the C++ static shared_ptr destructor.
   * Individual scene drivers never release this device-wide owner.
   */
  static ReleaseStaticResources()
  {
    const instance = Tr2OcclusionBuffer._instance;
    if (!instance) return;
    Tr2OcclusionBuffer._instance = null;
    const store = Tr2VariableStore.globalStore();
    const published = store.FindVariable("FlareOcclusionBuffer");
    if (published && published.GetValue() === instance.buffer) store.UnregisterVariable("FlareOcclusionBuffer");
    instance.management.Destruct();
    instance.buffer.Destruct();
    instance.clear.length = 0;
    instance.free.length = 0;
    instance.size = 0;
  }

  /**
   * Carbon GetInstance (cpp:59-63).
   *
   * @implemented
   * @carbon
   */
  static getInstance()
  {
    Tr2OcclusionBuffer._instance ??= new Tr2OcclusionBuffer();
    return Tr2OcclusionBuffer._instance;
  }

  /**
   * Carbon GetOccluderOffset (cpp:65-68): occluder `index`'s counter pair in
   * a slot, or 0 with no slot.
   *
   * @implemented
   * @param {number|null} offset A slot base.
   * @param {number} index The occluder index, 0-3.
   * @returns {number} The element index.
   * @carbon
   */
  static getOccluderOffset(offset, index)
  {
    return offset !== null && offset !== undefined ? offset + 5 + index * 2 : 0;
  }

  /** @carbon */
  static ELEMENT_SIZE = ELEMENT_SIZE;

  static _instance = null;

}
