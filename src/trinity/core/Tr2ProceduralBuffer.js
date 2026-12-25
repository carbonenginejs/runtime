import { TriDevice } from "./device/TriDevice.js";
// Source: trinity/trinity/Tr2ProceduralResources.h
// Source: trinity/trinity/Tr2ProceduralResources.cpp
import { meta } from "#schema";
import { Tr2Renderer } from "./Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "./context/Tr2RenderContext.js";
import { Tr2DeviceResourceState } from "./device/deviceResourceState.js";
import { Tr2DeviceResource } from "./device/Tr2DeviceResource.js";


/**
 * Carbon's anonymous-namespace `Tr2ProceduralResourceRegistry<Tr2ProceduralBuffer>`
 * (cpp:10-56) and its function-local static instance `GetBuffers`
 * (cpp:58-62): one allocation per name for the process, remade on device
 * prepare while invalid. A module-private object rather than a class, because
 * Carbon's is file-private too. It is a `Tr2DeviceResource` in Carbon, so it
 * registers with the device when first reached.
 */
const s_buffers = {
  /** m_resources (std::map<BlueSharedString, Resource*>) */
  resources: new Map(),

  registered: false,

  // Tr2DeviceResource's fields: Carbon's registry derives from it (cpp:10-11), and this plain object declares them
  // itself, as it writes its methods. Ours: Carbon's Tr2DeviceResource has no data members (Tr2DeviceResource.h:27-63).

  /** Process infrastructure is exempt from idle purge. */
  _neverPurge: true,

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state: Tr2DeviceResourceState.NONE,

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp: 0,

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation: 0,

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration: -1,

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt: 0,

  /** Carbon GetResource (cpp:14-28): the named entry, made now when a device allows it. */
  GetResource(name, factory)
  {
    if (!this.registered)
    {
      TriDevice.RegisterResource(this);
      this.registered = true;
    }

    const found = this.resources.get(name);
    if (found) return found;

    const resource = { resource: null, factory };
    if (Tr2Renderer.IsResourceCreationAllowed())
    {
      resource.resource = resource.factory(Tr2RenderContext_GetMainThreadRenderContext());
    }
    this.resources.set(name, resource);
    return resource;
  },

  /**
   * Carbon's registry inherits Tr2DeviceResource::PrepareResources unchanged (cpp:10-11), so this delegates, and its
   * state is PREPARED again after a device change remade its allocations.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  },

  /** Carbon's override is empty (cpp:31-33): the allocations outlive a release. */
  ReleaseResources(_storage)
  {
  },

  /** Carbon OnPrepareResources (cpp:35-46): remake every invalid allocation. */
  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    for (const resource of this.resources.values())
    {
      if (!resource.resource || !resource.resource.IsValid())
      {
        resource.resource = resource.factory(renderContext);
      }
    }
    return true;
  }
};


/**
 * A named procedural vertex or index allocation shared by every holder of the
 * same name, made once a device exists.
 *
 * @carbon
 */
@meta.define("Tr2ProceduralBuffer")
export class Tr2ProceduralBuffer
{
  /**
   * m_resource (h:19): the registry entry every same-named buffer shares.
   *
   * @carbon
   */
  _resource = null;

  /**
   * @param {string} name Registry key (Carbon's BlueSharedString).
   * @param {function(object): (object|null)} factory Makes the allocation
   *   through the given render context.
   */
  constructor(name, factory)
  {
    this._resource = s_buffers.GetResource(name, factory);
  }

  /**
   * The shared allocation. Carbon's factory fills an out parameter and the
   * reference is never null; `Tr2SuballocatedBuffer.Allocate` returns the
   * allocation instead, so this is null until a device has run the factory.
   *
   * @adapted Carbon's factory fills an out-parameter allocation that is never null; ours
   *   returns the allocation, so there is none before a device has run the factory.
   * @returns {object|null} A `Tr2SuballocatedBufferAllocation`, or null.
   * @carbon
   */
  GetSharedResource()
  {
    return this._resource.resource;
  }
}
