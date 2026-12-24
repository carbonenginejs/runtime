// Source: trinity/trinity/Tr2DirectInstanceData.h
import { exposure as be } from "#be";
//   trinity/trinity/Tr2DirectInstanceData.cpp
//   trinity/trinity/Tr2DirectInstanceData_Blue.cpp
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2VertexDefinition } from "../vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { ITr2InstanceData } from "./ITr2InstanceData/index.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


/**
 * Owns a directly writable AL instance buffer, its declaration and bounds.
 * The selected AL supplies mapping storage; this provider keeps no CPU copy.
 */
@be.define({
  name: "Tr2DirectInstanceData",
  // Tr2DirectInstanceData.h:19-21: the C++ base list, in Carbon's order.
  inherit: [ ITr2InstanceData, Tr2DeviceResource ],
  // Tr2DirectInstanceData_Blue.cpp:11-27, in Carbon's order.
  interfaces: [ ITr2InstanceData ],
  members: [
    [ be.PROP_RO, "count" ],
    [ be.METHOD, "SetBoundingBox", be.WRAP ],
    [ be.ATTR, "aabbMin", be.READ ],
    [ be.ATTR, "aabbMax", be.READ ]
  ]
})
// Carbon: MAP_INTERFACE( ITr2InstanceData ) (Tr2DirectInstanceData_Blue.cpp:12).
export class Tr2DirectInstanceData extends ITr2InstanceData
{

  /** m_aabb.m_max (Vector3) [READ] */
  @type.vec3
  aabbMax = vec3.create();

  /** m_aabb.m_min (Vector3) [READ] */
  @type.vec3
  aabbMin = vec3.create();

  /**
   * GetCount (MAP_PROPERTY_READONLY "count") - number of instances.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DirectInstanceData_Blue.cpp:15); getter GetCount only reads m_count.
   */
  @type.uint32
  count = 0;

  /**
   * m_layout (Tr2VertexDefinition) - CPU metadata for the direct GPU stream.
   *
   * @carbon
   */
  _layout = [];

  /** @carbon */
  _stride = 0;

  /** @carbon */
  _vertexDeclaration = Tr2EffectStateManager.Unknown;

  /** @carbon */
  _vertexBuffer = new Tr2BufferAL();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2DirectInstanceData.h:19-21).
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
   * Explicit JS teardown replaces the native resource destructor.
   *
   * Carbon: ~Tr2DirectInstanceData, implicit: m_vertexBuffer (trinity/trinity/Tr2DirectInstanceData.h:52).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Resets AL ownership explicitly in place of C++ RAII assignment (cpp:25-29).
   *
   * @adapted JavaScript has no destructors: the buffer is destroyed explicitly where Carbon assigns an empty one;
   *   Carbon's unused TriStorage parameter is not declared
   * @carbon
   */
  ReleaseResources()
  {
    this._vertexDeclaration = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
  }

  /**
   * Recreates the buffer and declaration (cpp:39-65). JavaScript supplies an
   * AL description object instead of the native stride/count overload.
   *
   * Nothing prepares this during a build, as in Carbon (constructor, cpp:12-19): the buffer is
   * stride times count, which SetLayout and GetData set afterwards, and Carbon creates it only once
   * both are non-zero (cpp:41-43).
   *
   * @returns {boolean} False when the buffer cannot be created.
   * @adapted JavaScript has no overloads: the buffer's Create takes a description object for Carbon's stride and count
   *   form. The layout's items are read from the definition, or from the layout itself when it is a plain array
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this._stride && this.count &&
      (!this._vertexBuffer.IsValid() || this._vertexBuffer.GetDesc().count < this.count))
    {
      const context = Tr2RenderContext_GetMainThreadRenderContext();
      const result = this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
        this._stride, this.count, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN
      ), null, context);
      if (Failed(result)) return false;
    }
    const items = this._layout.items ?? this._layout;
    if (this._vertexDeclaration === Tr2EffectStateManager.Unknown && items.length)
    {
      this._vertexDeclaration = Tr2EffectStateManager.getVertexDeclarationHandle(this._layout);
    }
    return true;
  }

  /**
   * Both a declaration and a valid AL allocation are required (cpp:74-77).
   *
   * @returns {boolean} True when the declaration exists and the buffer is valid.
   * @implemented
   * @carbon
   */
  IsInstanceDataReady()
  {
    return this._vertexDeclaration !== Tr2EffectStateManager.Unknown && this._vertexBuffer.IsValid();
  }

  /**
   * Returns the borrowed AL buffer and current row geometry (cpp:88-93).
   *
   * @param {number} [_bufferIndex=0] The instance buffer; ignored, there is one.
   * @param {number} [_screenSize=0] The screen size; ignored.
   * @returns {{buffer: *, offset: number, stride: number, count: number}} The buffer, offset 0, stride and row count.
   * @implemented
   * @carbon
   */
  GetInstanceData(_bufferIndex = 0, _screenSize = 0)
  {
    return { buffer: this._vertexBuffer, offset: 0, stride: this._stride, count: this.count };
  }

  /**
   * The sole stream's declaration handle; buffer index is unused (cpp:103-106).
   *
   * @param {number} [_bufferIndex=0] The instance buffer; ignored.
   * @returns {number} The vertex declaration handle.
   * @implemented
   * @carbon
   */
  GetInstanceBufferVertexDeclaration(_bufferIndex = 0)
  {
    return this._vertexDeclaration;
  }

  /**
   * Maps count rows for writing, growing only when required (cpp:168-204).
   * The AL returns a byte view instead of Carbon's output pointer and HRESULT.
   *
   * @param {number} count The number of rows to map; stored as the instance count.
   * @returns {Uint8Array|null} The mapped bytes, or null without a stride or rows, or when creation or mapping fails.
   * @adapted JavaScript has no pointers: answers the mapped byte view, or null
   * @carbon
   */
  GetData(count)
  {
    this.count = count;
    if (!this._stride || !this.count) return null;
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (!this._vertexBuffer.IsValid() || this._vertexBuffer.GetDesc().count < this.count)
    {
      const result = this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
        this._stride, this.count, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN
      ), null, context);
      if (Failed(result)) return null;
    }
    const mapping = this._vertexBuffer.MapForWriting(context);
    return Failed(mapping.result) ? null : mapping.data;
  }

  /**
   * Publishes writes by unmapping the valid buffer (cpp:211-221).
   *
   * @implemented
   * @carbon
   */
  UpdateData()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2DirectInstanceData::UpdateData");
    try
    {
      if (!this._vertexBuffer.IsValid()) return;
      this._vertexBuffer.UnmapForWriting(Tr2RenderContext_GetMainThreadRenderContext());
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Explicit AL release replaces C++ RAII; layout survives (cpp:236-240).
   *
   * @adapted JavaScript has no destructors: the buffer is destroyed explicitly where Carbon assigns an empty one
   * @carbon
   */
  DestroyData()
  {
    this._vertexBuffer.Destroy();
    this.count = 0;
  }

  /**
   * Assigns the CPU-side instance bounds without realizing a GPU buffer.
   * Accepts the JavaScript `{ min, max }` box representation; a two-vector
   * form is retained for consistency with `Tr2RuntimeInstanceData`.
   *
   * @param {object|vec3} bounds A `{ min, max }` box, or the minimum corner when `maxBounds` is given.
   * @param {vec3} [maxBounds] The maximum corner.
   * @throws {TypeError} When no minimum or maximum vector is found.
   * @adapted
   */
  SetBoundingBox(bounds, maxBounds)
  {
    const min = maxBounds === undefined ? bounds.min ?? bounds.minBounds : bounds;
    const max = maxBounds === undefined ? bounds.max ?? bounds.maxBounds : maxBounds;
    if (!min || !max)
    {
      throw new TypeError("Bounding box requires min and max vectors");
    }
    vec3.copy(this.aabbMin, min);
    vec3.copy(this.aabbMax, max);
  }

  /**
   * Number of instances in the GPU-side buffer.
   *
   * @returns {number} The instance count.
   * @implemented
   * @carbon
   */
  GetCount()
  {
    return this.count;
  }

  /**
   * Byte stride of one instance, computed by SetLayout as the largest offset
   * plus element size in the layout.
   *
   * @returns {number} The stride in bytes.
   * @implemented
   * @carbon
   */
  GetStride()
  {
    return this._stride;
  }

  /**
   * Discards rows and interns a stream-zero layout (cpp:130-150). JS accepts
   * the existing element-array form as well as Tr2VertexDefinition; explicit
   * byteSize descriptors retain their existing representation.
   *
   * @param {Tr2VertexDefinition|Array<object>} layout The instance layout; every element must use stream 0.
   * @adapted
   * @carbon
   */
  SetLayout(layout)
  {
    const items = layout.items ?? layout;
    this._vertexBuffer.Destroy();
    this._stride = 0;
    this.count = 0;
    for (const element of items)
    {
      if ((element.stream ?? 0) !== 0)
      {
        console.error("Tr2DirectInstanceData: vertex layout needs to reference stream 0 only");
        return;
      }
      const byteSize = element.byteSize ?? Tr2VertexDefinition.getDataTypeSizeInBytes(element.type);
      this._stride = Math.max(this._stride, element.offset + byteSize);
    }
    const copied = items.map(element => ({ ...element }));
    if (Array.isArray(layout)) this._layout = copied;
    else
    {
      this._layout = new Tr2VertexDefinition();
      this._layout.items = copied;
      this._layout.nextOffset = layout.nextOffset.slice();
    }
    this._vertexDeclaration = Tr2EffectStateManager.getVertexDeclarationHandle(this._layout);
  }

  /**
   * The owned vertex definition recorded by SetLayout.
   *
   * @returns {Tr2VertexDefinition|Array<object>} The recorded layout.
   * @implemented
   * @carbon
   */
  GetLayout()
  {
    return this._layout;
  }

  /**
   * The recorded bounds, copied into the caller's out; the buffer index is ignored because only one stream is
   * modelled.
   *
   * @param {number} _bufferIndex The instance buffer; ignored.
   * @param {{ min: vec3, max: vec3 }} out Receives the box, Carbon's by-value AxisAlignedBox.
   * @returns {{min: vec3, max: vec3}} `out`.
   * @implemented
   * @carbon
   */
  GetInstanceBufferBoundingBox(_bufferIndex, out)
  {
    vec3.copy(out.min, this.aabbMin);
    vec3.copy(out.max, this.aabbMax);
    return out;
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
