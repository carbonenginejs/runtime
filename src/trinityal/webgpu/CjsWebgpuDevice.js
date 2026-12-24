import { BeClasses } from "#exposure/registry";
import { meta } from "#schema";
import { setWgslDeviceFeatures } from "#resource/format/wgsl-device-features";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";

// Ours (a load readout counter): what this backend uploads and creates each frame. Carbon
// counts neither: a WebGPU write is a whole copy where Carbon maps memory, and a creation can stall on a GPU-process
// compile.
export const g_ccpStatistics_bufferBytesWritten = new CcpStaticStatisticsEntry("Trinity/AL/bufferBytesWritten", true, CcpStatisticsType_t.CST_MEMORY, "Bytes passed to GPUQueue.writeBuffer: device buffers and constant-arena pages");
export const g_ccpStatistics_textureBytesWritten = new CcpStaticStatisticsEntry("Trinity/AL/textureBytesWritten", true, CcpStatisticsType_t.CST_MEMORY, "Bytes passed to GPUQueue.writeTexture");
export const g_ccpStatistics_renderPipelinesCreated = new CcpStaticStatisticsEntry("Trinity/AL/renderPipelinesCreated", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Render pipelines created; the mip generator's are not counted");
export const g_ccpStatistics_computePipelinesCreated = new CcpStaticStatisticsEntry("Trinity/AL/computePipelinesCreated", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Compute pipelines created; the video colour sampler's are not counted");
export const g_ccpStatistics_shaderModulesCreated = new CcpStaticStatisticsEntry("Trinity/AL/shaderModulesCreated", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Shader modules created");
export const g_ccpStatistics_bufferWholeUploadBytes = new CcpStaticStatisticsEntry("Trinity/AL/bufferWholeUploadBytes", true, CcpStatisticsType_t.CST_MEMORY, "Of bufferBytesWritten, the bytes a mapped buffer uploads whole when it is unmapped");
export const g_ccpStatistics_bufferWholeUploads = new CcpStaticStatisticsEntry("Trinity/AL/bufferWholeUploads", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Whole uploads of mapped buffers when they are unmapped");

function fail(message)
{
  throw new Error(`CjsWebgpuDevice: ${message}`);
}

function alignedBufferSize(byteLength)
{
  return Math.ceil(byteLength / 4) * 4;
}

/**
 * Engine-owned WebGPU device boundary: the `GPUDevice`, its lifetime and loss,
 * and the device buffers the abstraction layer creates. Rendering goes through
 * CjsWebgpuRenderContextAL.
 */
export class CjsWebgpuDevice
{

  /**
   * The bytes "Trinity/AL/bufferWholeUploadBytes" counts, by buffer name (its first device buffer's label), since the
   * page loaded, so the buffers that dominate can be named. A running total.
   *
   * Ours: the device's own diagnostic, not an entry, as a name is no statistic.
   *
   * @type {Map<string, number>}
   */
  static bufferWholeUploadBytesByName = new Map();

  /**
   * The GPU provider (`navigator.gpu` or an injected one), kept for
   * Recreate. Set by the constructor.
   * @type {GPU|null}
   */
  _gpu = null;

  /**
   * The adapter the device came from, when known. Set by the constructor.
   * @type {GPUAdapter|null}
   */
  _adapter = null;

  /**
   * The native device; null once destroyed. Set by the constructor.
   * @type {GPUDevice|null}
   */
  _device = null;

  /**
   * The adapter request options, reused by Recreate. Set by the constructor.
   * @type {object|null}
   */
  _adapterOptions = null;

  /**
   * The device descriptor, reused by Recreate. Set by the constructor.
   * @type {object|null}
   */
  _deviceDescriptor = null;

  /**
   * The `GPUBufferUsage` table. Set by the constructor.
   * @type {object|null}
   */
  _bufferUsage = null;

  /**
   * The `GPUTextureUsage` table. Set by the constructor.
   * @type {object|null}
   */
  _textureUsage = null;

  /**
   * Device generation; advances on every recreate and on destruct.
   * @type {number}
   */
  _generation = 1;

  /**
   * Lifecycle state: "ready", "lost" or "destroyed".
   * @type {string}
   */
  _state = "ready";

  /**
   * The accepted device-loss record, if any.
   * @type {GPUDeviceLostInfo|null}
   */
  _lostInfo = null;

  /**
   * Serial of the latest Recreate request; supersedes older ones.
   * @type {number}
   */
  _recreateSerial = 0;

  /**
   * Advances on destruct so an in-flight Recreate is rejected.
   * @type {number}
   */
  _lifecycleVersion = 0;

  /**
   * Requests or accepts a WebGPU adapter and device, then returns a ready
   * engine boundary.
   *
   * @param {object} [options] Device options, also handed to the constructor.
   * @param {GPU|null} [options.gpu] The GPU provider; `navigator.gpu` when the key is absent.
   * @param {GPUAdapter} [options.adapter] An adapter to use instead of requesting one.
   * @param {GPUDevice} [options.device] A device to use instead of requesting one.
   * @param {object} [options.adapterOptions] Passed to `requestAdapter`.
   * @param {object} [options.deviceDescriptor] Passed to `requestDevice`.
   * @returns {Promise<CjsWebgpuDevice>} The ready boundary; rejects when no adapter or device can be had.
   */
  static async Request(options = {})
  {
    const gpu = Object.prototype.hasOwnProperty.call(options, "gpu")
      ? options.gpu
      : (globalThis.navigator ?? {}).gpu;
    let adapter = options.adapter ?? null;
    let device = options.device ?? null;

    if (!device)
    {
      if (!adapter)
      {
        if (!gpu || typeof gpu.requestAdapter !== "function") fail("WebGPU is unavailable");
        adapter = await gpu.requestAdapter(options.adapterOptions);
        if (!adapter) fail("requestAdapter returned null");
      }
      if (typeof adapter.requestDevice !== "function") fail("the GPUAdapter cannot request a device");
      device = await adapter.requestDevice(options.deviceDescriptor);
    }
    return new CjsWebgpuDevice({ ...options, gpu, adapter, device });
  }

  /**
   * Creates a ready engine boundary around an already-acquired GPU device.
   *
   * @param {object} [options] Device options.
   * @param {GPUDevice} options.device The device; throws without one.
   * @param {GPU|null} [options.gpu] The GPU provider, kept for `Recreate`.
   * @param {GPUAdapter|null} [options.adapter] The adapter the device came from.
   * @param {object|null} [options.adapterOptions] Kept for `Recreate`.
   * @param {object|null} [options.deviceDescriptor] Kept for `Recreate`.
   * @param {object} [options.bufferUsage] The `GPUBufferUsage` table; the global one by default.
   * @param {object} [options.textureUsage] The `GPUTextureUsage` table; the global one by default.
   */
  constructor(options = {})
  {
    if (!options.device || typeof options.device.createShaderModule !== "function") fail("a GPUDevice is required");
    this._gpu = options.gpu || null;
    this._adapter = options.adapter || null;
    this._device = options.device;
    if (this._device) setWgslDeviceFeatures(this._device.features ?? []);
    this._adapterOptions = options.adapterOptions ?? null;
    this._deviceDescriptor = options.deviceDescriptor ?? null;
    this._bufferUsage = options.bufferUsage || globalThis.GPUBufferUsage || null;
    this._textureUsage = options.textureUsage || globalThis.GPUTextureUsage || null;
    this._WatchDevice(this._device, this._generation);
  }

  /**
   * Returns the adapter associated with the boundary, when known.
   *
   * @returns {GPUAdapter|null} The adapter, or null.
   */
  GetAdapter()
  {
    return this._adapter;
  }

  /**
   * Returns the ready native GPU device.
   *
   * @returns {GPUDevice} The device; throws unless the boundary is ready.
   */
  GetDevice()
  {
    this._AssertReady();
    return this._device;
  }

  /**
   * The `GPUBufferUsage` table this device builds masks from.
   *
   * It is injectable (`options.bufferUsage`) so a test can drive buffer
   * creation without a real WebGPU global.
   *
   * @returns {object} The usage flags.
   */
  GetBufferUsage()
  {
    return this._bufferUsage;
  }

  /**
   * The `GPUTextureUsage` flags this device creates textures with; injectable
   * for the same reason as the buffer usage.
   *
   * @returns {object|null} The usage flags.
   */
  GetTextureUsage()
  {
    return this._textureUsage;
  }

  /**
   * Returns the generation used to reject objects from earlier device
   * lifecycles.
   *
   * @returns {number} The generation; `Recreate` advances it.
   */
  GetGeneration()
  {
    return this._generation;
  }

  /**
   * Returns the most recently accepted device-loss record, if any.
   *
   * @returns {GPUDeviceLostInfo|null} The loss record, or null.
   */
  GetLostInfo()
  {
    return this._lostInfo;
  }

  /**
   * Reports whether the boundary is currently in the lost state.
   *
   * @returns {boolean} True when lost.
   */
  IsLost()
  {
    return this._state === "lost";
  }

  /**
   * Reports whether the boundary currently has a usable device.
   *
   * @returns {boolean} True when ready.
   */
  IsReady()
  {
    return this._state === "ready";
  }

  // A buffer Trinity owns and rewrites. Carbon's `Tr2BufferAL` is the caller;
  // see `CjsWebgpuBufferAL`. The handle is opaque: the `GPUBuffer` is in its
  // `_record`, which only this class reads, and which Destroy empties.

  /**
   * Creates a buffer whose contents the caller rewrites.
   *
   * @param {object} options `{ label, size, usage }` - usage is a raw
   *   `GPUBufferUsage` mask; COPY_DST is added because writes arrive through
   *   `WriteDeviceBuffer`.
   * @returns {object} An opaque handle carrying `size` and `Destroy`.
   */
  CreateDeviceBuffer({ label = "device-buffer", size, usage })
  {
    const device = this.GetDevice();

    if (!Number.isInteger(size) || size <= 0) fail("a device buffer needs a positive integer size");
    if (!Number.isInteger(usage) || usage <= 0) fail("a device buffer needs a usage mask");

    // WebGPU requires a multiple of 4, and writeBuffer requires the same of
    // every write. Rounding up here means the shadow copy and the GPU buffer
    // always agree on length.
    const aligned = alignedBufferSize(size);
    const buffer = device.createBuffer({ label, size: aligned, usage: usage | this._bufferUsage.COPY_DST });

    const handle = {
      size: aligned,
      requestedSize: size,
      // The live buffer's record; null once destroyed.
      _record: { buffer, size: aligned, generation: this.GetGeneration() },
      Destroy: () =>
      {
        const record = handle._record;
        if (!record) return false;
        handle._record = null;
        record.buffer.destroy();
        return true;
      }
    };

    return handle;
  }

  /**
   * Uploads bytes into a device buffer: all of `bytes`, or the `size` bytes
   * from `dataOffset` within it. A range is passed to `queue.writeBuffer` as
   * its ArrayBuffer and byte offsets, so a caller writing part of a large
   * shadow per frame allocates no view.
   *
   * @param {object} handle A `CreateDeviceBuffer` handle.
   * @param {ArrayBufferView} bytes The bytes to write, or the view holding them.
   * @param {number} [offset] Byte offset into the buffer.
   * @param {number} [dataOffset] Byte offset of the range within `bytes`.
   * @param {number} [size] Bytes to write from `dataOffset`; all the rest of `bytes` when omitted.
   * @returns {object} The handle.
   */
  WriteDeviceBuffer(handle, bytes, offset = 0, dataOffset = 0, size = bytes.byteLength - dataOffset)
  {
    const record = handle._record;

    if (!record) fail("that is not a live device buffer");
    if (!ArrayBuffer.isView(bytes)) fail("device buffer data must be an ArrayBufferView");
    if (offset % 4 !== 0) fail("a device buffer write must start on a four-byte boundary");
    if (size % 4 !== 0) fail("a device buffer write must be a whole number of four-byte words");
    if (dataOffset < 0 || dataOffset + size > bytes.byteLength) fail("that range runs past the end of the data");
    if (offset + size > record.size) fail("that write runs past the end of the device buffer");

    if (dataOffset === 0 && size === bytes.byteLength) this.GetDevice().queue.writeBuffer(record.buffer, offset, bytes);
    else this.GetDevice().queue.writeBuffer(record.buffer, offset, bytes.buffer, bytes.byteOffset + dataOffset, size);
    g_ccpStatistics_bufferBytesWritten.Add(size);

    return handle;
  }

  /**
   * The `GPUBuffer` behind a handle, for binding it to a draw.
   *
   * @param {object} handle A `CreateDeviceBuffer` handle.
   * @returns {GPUBuffer} The buffer.
   */
  GetDeviceBuffer(handle)
  {
    const record = handle._record;

    if (!record) fail("that is not a live device buffer");

    return record.buffer;
  }

  /**
   * Submits command buffers to the ready device queue.
   *
   * @param {GPUCommandBuffer[]} commandBuffers The finished command buffers.
   */
  Submit(commandBuffers)
  {
    this.GetDevice().queue.submit(commandBuffers);
  }

  /**
   * Settles once the GPU has finished everything submitted so far; a lost device settles it too.
   *
   * @returns {Promise<void>} The queue's own promise.
   */
  OnSubmittedWorkDone()
  {
    return this.GetDevice().queue.onSubmittedWorkDone();
  }

  /**
   * Acquires or accepts a replacement adapter/device and advances the device
   * generation.
   *
   * @param {object} [options] Replacement options; each falls back to what this boundary kept.
   * @param {GPU} [options.gpu] The GPU provider.
   * @param {GPUAdapter} [options.adapter] An adapter to use instead of requesting one.
   * @param {GPUDevice} [options.device] A device to use instead of requesting one.
   * @param {object} [options.adapterOptions] Passed to `requestAdapter`.
   * @param {object} [options.deviceDescriptor] Passed to `requestDevice`.
   * @returns {Promise<CjsWebgpuDevice>} This boundary, ready on the new device; rejects when destroyed or superseded by a later lifecycle change.
   */
  async Recreate(options = {})
  {
    if (this._state === "destroyed") fail("cannot recreate a destroyed device");
    const requestSerial = ++this._recreateSerial;
    const lifecycleVersion = this._lifecycleVersion;
    const previous = this._device;
    const gpu = options.gpu || this._gpu;
    if (!gpu || typeof gpu.requestAdapter !== "function") fail("recreation requires the original GPU provider");
    const adapterOptions = Object.hasOwn(options, "adapterOptions") ? options.adapterOptions : this._adapterOptions;
    const deviceDescriptor = Object.hasOwn(options, "deviceDescriptor") ? options.deviceDescriptor : this._deviceDescriptor;
    const adapter = options.adapter || await gpu.requestAdapter(adapterOptions);
    if (!adapter) fail("requestAdapter returned null during recreation");
    const device = options.device || await adapter.requestDevice(deviceDescriptor);
    if (this._state === "destroyed" || this._lifecycleVersion !== lifecycleVersion || this._recreateSerial !== requestSerial)
    {
      if (device !== previous && device !== this._device) device.destroy();
      fail("recreation was superseded by another lifecycle change");
    }
    this._gpu = gpu;
    this._adapter = adapter;
    this._device = device;
    setWgslDeviceFeatures(device.features ?? []);
    this._adapterOptions = adapterOptions ?? null;
    this._deviceDescriptor = deviceDescriptor ?? null;
    this._generation += 1;
    this._state = "ready";
    this._lostInfo = null;
    this._WatchDevice(device, this._generation);
    if (previous && previous !== device) previous.destroy();
    return this;
  }

  /**
   * Ends this object, once: its OnDestruct, then its destructors.
   *
   * Thin public entry; this class does not extend the graph root.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Transitions the boundary to destroyed, invalidates its generation, and
   * destroys the native device.
   *
   * Preserves this browser/wrapper owner's existing cleanup through graph lifetime dispatch.
   */
  OnDestruct()
  {
    if (this._state === "destroyed") return;
    const device = this._device;
    this._lifecycleVersion += 1;
    this._recreateSerial += 1;
    this._state = "destroyed";
    this._generation += 1;
    this._device = null;
    if (device) device.destroy();
  }

  /**
   * Throws unless the boundary has a ready native device.
   */
  _AssertReady()
  {
    if (this._state !== "ready" || !this._device) fail(`device is ${this._state}`);
  }

  /**
   * Tracks loss for one device generation and accepts only a still-current
   * loss event. `GPUDevice.lost` is a spec member that resolves once, with a
   * `GPUDeviceLostInfo`, and never rejects.
   *
   * Nothing is called back: the abstraction layer pulls the state through
   * IsLost, as Carbon's TriDevice pulls `GetDeviceRemovedReason()` each tick
   * (TriDevice12.cpp:290-304).
   *
   * @param {GPUDevice} device The device to watch.
   * @param {number} generation Its generation.
   * @returns {void}
   */
  _WatchDevice(device, generation)
  {
    device.lost.then(info =>
    {
      if (this._device !== device || this._generation !== generation || this._state !== "ready") return;
      this._state = "lost";
      this._lostInfo = info;
    });
  }
}


meta.define({ name: "CjsWebgpuDevice" })(CjsWebgpuDevice);
