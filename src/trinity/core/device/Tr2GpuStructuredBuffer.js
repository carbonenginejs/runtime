
import { Tr2DeviceResource } from "./Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "./deviceResourceState.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2GpuStructuredBuffer.h
// Source: trinity/trinity/Tr2GpuStructuredBuffer.cpp
// Hand-maintained from Carbon source; promoted from generated/trinityCore.
import { type } from "#schema";
import { INotify, IInitialize } from "#blue";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { ALResult, Succeeded, Tr2BufferDescriptionAL } from "#trinityal";
import { ITr2GpuBuffer } from "../ITr2GpuBuffer.js";

/** Carbon: Tr2GpuStructuredBuffer (trinity/trinity/Tr2GpuStructuredBuffer.h:18-22) */
@be.define({
  name: "Tr2GpuStructuredBuffer",
  // Tr2GpuStructuredBuffer.h:18-22: the C++ base list, in Carbon's order.
  inherit: [ ITr2GpuBuffer, INotify, IInitialize, Tr2DeviceResource ],
  interfaces: [ INotify, IInitialize, ITr2GpuBuffer ],
  members: [
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 3 ],
    [ be.ATTR, "count", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "stride", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "creationFlags", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "isValid" ],
    [ be.METHOD, "DebugGetData" ]
  ]
})
export class Tr2GpuStructuredBuffer extends ITr2GpuBuffer
{

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2GpuStructuredBuffer.h:18-22).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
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
   * Carbon Tr2GpuStructuredBuffer.cpp: create from persisted parameters on the ambient context.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this.CreateBuffer(Tr2RenderContext_GetMainThreadRenderContext());
    return true;
  }

  /**
   * Carbon ignores the AL result here; failed creation follows CreateBuffer's ownership rules.
   *
   * @param {*} _names The changed members; ignored, the buffer is re-created on any change.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_names)
  {
    this.CreateBuffer(Tr2RenderContext_GetMainThreadRenderContext());
    return true;
  }


  /**
   * Carbon's CreationFlag (Tr2GpuStructuredBuffer.h:30-36).
   *
   * @carbon
   */
  static CreationFlag = Object.freeze({ CPU_WRITABLE: 1, GPU_WRITABLE: 2 });

  /** m_creationFlags (CreationFlags) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  creationFlags = 0;

  /** m_count (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  count = 0;

  /** m_stride (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  stride = 0;

  /**
   * m_name - debug label; not Blue-exposed.
   *
   * @carbon
   */
  @type.string
  _name = "";

  /**
   * m_buffer: the AL buffer, null until CreateBuffer succeeds.
   *
   * @carbon
   */
  _buffer = null;

  /**
   * Carbon Create (cpp:78-84): records count, stride and flags, then builds
   * the AL buffer.
   *
   * The render context is an ADDED argument, as on Tr2GpuBuffer.Create:
   * Carbon's CreateBuffer reaches the main-thread context through
   * USE_MAIN_THREAD_RENDER_CONTEXT, and callers here hold their context.
   *
   * @adapted
   * @param {number} count Element count.
   * @param {number} stride Bytes per element.
   * @param {number} creationFlags `Tr2GpuStructuredBuffer.CreationFlag` bits.
   * @param {Tr2RenderContext} renderContext The context to create on.
   * @returns {number} An `ALResult`.
   * @carbon
   */
  Create(count, stride, creationFlags, renderContext)
  {
    this.count = count;
    this.stride = stride;
    this.creationFlags = creationFlags;
    return this.CreateBuffer(renderContext);
  }

  /**
   * Carbon CreateBuffer (cpp:118-149): SHADER_RESOURCE always, plus
   * UNORDERED_ACCESS when GPU-writable; CPU READ, or WRITE_OFTEN when
   * CPU-writable. A zero count or stride refuses and keeps the current
   * buffer; a failed create leaves none.
   *
   * @adapted Takes the caller's AL context; successful allocation renews JS device residency instead of constructor registration.
   * @param {Tr2RenderContext} renderContext The context to create on.
   * @returns {number} An `ALResult`.
   * @carbon
   */
  CreateBuffer(renderContext)
  {
    if (!this.count || !this.stride) return ALResult.E_INVALIDARG;
    if (this._buffer) this._buffer.Destroy();
    this._buffer = null;

    const { CPU_WRITABLE, GPU_WRITABLE } = Tr2GpuStructuredBuffer.CreationFlag;
    let gpuUsage = Tr2GpuUsage.SHADER_RESOURCE;
    let cpuUsage = Tr2CpuUsage.READ;
    if (this.creationFlags & GPU_WRITABLE) gpuUsage |= Tr2GpuUsage.UNORDERED_ACCESS;
    else if (this.creationFlags & CPU_WRITABLE) cpuUsage = Tr2CpuUsage.WRITE_OFTEN;

    const buffer = renderContext.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(this.stride, this.count, gpuUsage, cpuUsage), null);
    if (!buffer) return ALResult.E_FAIL;
    if (this._name) buffer.SetName(this._name);
    this._buffer = buffer;
    this.KeepAlive();
    return ALResult.S_OK;
  }

  /**
   * Carbon: Tr2GpuStructuredBuffer::ReleaseResources (trinity/trinity/Tr2GpuStructuredBuffer.cpp:160-162).
   * @implemented Carbon intentionally leaves this hook empty, including for TRISTORAGE_ALL.
   * @param {number} _storage Storage flags, unused by Carbon.
   * @carbon
   */
  ReleaseResources(_storage)
  {
  }

  /**
   * Carbon: Tr2GpuStructuredBuffer::OnPrepareResources (trinity/trinity/Tr2GpuStructuredBuffer.cpp:164-171).
   * @adapted Takes an optional AL context for isolated hosts; null represents the uncreated native value.
   * @param {Tr2RenderContext} renderContext Context used to restore an invalid buffer.
   * @returns {boolean} Whether allocation succeeded, or no allocation was needed.
   * @carbon
   */
  _OnPrepareResources(renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    if ((this._buffer === null || !this._buffer.IsValid()) && this.count !== 0 && this.stride !== 0)
    {
      return Succeeded(this.CreateBuffer(renderContext));
    }
    return true;
  }

  /**
   * Carbon SetName (cpp:151-158): labels the buffer now and on every re-create.
   *
   * @param {string} name The debug label.
   * @implemented
   * @carbon
   */
  SetName(name)
  {
    this._name = String(name ?? "");
    if (this._buffer) this._buffer.SetName(this._name);
  }

  /**
   * Carbon: ~Tr2GpuStructuredBuffer (trinity/trinity/Tr2GpuStructuredBuffer.cpp:23-25).
   * @adapted Explicitly destroys the AL value member (h:73); native Tr2BufferAL destruction
   * calls Destroy (trinity/trinityal/dx12/Tr2BufferALDx12.cpp:23-26). Graph dispatch handles bases.
   */
  _Destructor()
  {
    if (this._buffer) this._buffer.Destroy();
    this._buffer = null;
  }

  /**
   * Carbon GetGpuBuffer (cpp:94-97), the ITr2GpuBuffer face a GPUBUFFER
   * variable binds through; null until created.
   *
   * @adapted Binding renews JS device residency; Carbon retains the owner until destruction.
   * @param {number} [_index] Unused, as in Carbon.
   * @returns {object|null} The AL buffer.
   * @carbon
   */
  GetGpuBuffer(_index = 0)
  {
    this.KeepAlive();
    return this._buffer;
  }

  /**
   * Carbon IsValid (cpp:106-109).
   *
   * @returns {boolean} True when the buffer exists.
   * @implemented
   * @carbon
   */
  IsValid()
  {
    return this._buffer !== null;
  }

  /**
   * isValid (MAP_PROPERTY_READONLY): Carbon's property over IsValid, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2GpuStructuredBuffer_Blue.cpp:82).
   *
   * @returns {boolean} What `IsValid` returns.
   * @implemented
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /**
   * Carbon GetCount (cpp:173-175): the created buffer's element count, 0 without one.
   *
   * @returns {number} The element count, or 0.
   * @implemented
   * @carbon
   */
  GetCount()
  {
    return this._buffer ? this._buffer.GetDesc().count : 0;
  }

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented
   */
  __init__(...args)
  {
    throw new Error("Tr2GpuStructuredBuffer.__init__ is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method DebugGetData -> PyGetData (MAP_METHOD).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented
   */
  DebugGetData(...args)
  {
    throw new Error("Tr2GpuStructuredBuffer.DebugGetData is not implemented in CarbonEngineJS.");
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
