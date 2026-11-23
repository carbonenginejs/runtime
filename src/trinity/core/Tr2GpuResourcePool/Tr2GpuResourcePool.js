import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { meta } from "#schema";
import { getRegisteredConstructor } from "../../../global/blueexposure/registry.js";
// Source: trinity/trinity/Tr2GpuResourcePool.h
// Source: trinity/trinity/Tr2GpuResourcePool.cpp
//
// Where a render pass gets a scratch texture or buffer, and how one is kept
// alive only as long as something holds it.
//
// THIS IS THE CLASS FOUR INVENTED ONES WERE STANDING IN FOR. Carbon's
// `Tr2ShadowMap::PrepareShadowRendering( gpuResourcePool, renderContext )` and
// the whole `EveSpaceScene` volumetrics family take a pool and do their own
// work. Ours had the methods but bounced them to an engine-supplied executor,
// because there was no pool to hand them. So an interface was invented per
// subsystem rather than porting the one class they all needed.
//
// Temporary entries can be reused once unlocked; persistent entries share by
// name and description. All entries age out of pool membership independently
// of retained handles. Explicit AL values keep their backend alive until the
// final owner releases it. The context recording clock supplies frame age.
//
// NESTING IS CARBON'S: a pool may have an OUTER pool, and a lookup that misses
// walks outward. That is how a scene-local pool shares the global one's
// resources without owning them.

import { Failed, Tr2BitmapDimensions, Tr2TextureAL } from "../../../trinityal/index.js";
import { Tr2CpuUsage } from "#consts/render-context";
import { isFunction } from "#utils/is";
import { TriStorageFlags } from "#consts/graphics";
import { GpuResourceHandle } from "./GpuResourceHandle.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";

const allPools = new Set();

/** Throws a resource-pool error with the supplied diagnostic. */
export function fail(message)
{
  const error = new Error(`Tr2GpuResourcePool: ${message}`);
  error.code = "CJS_GPU_POOL_INVALID";
  throw error;
}

/**
 * Pooled scratch textures and buffers.
 *
 * Carbon: Tr2GpuResourcePool (trinity/trinity/Tr2GpuResourcePool.h:41-118)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2GpuResourcePool",
  inherit: [ Tr2DeviceResource ]
})
export class Tr2GpuResourcePool
{
  /** Carbon's class name; never Function.name. */
  static className = "Tr2GpuResourcePool";

  /**
   * m_outer - the pool a miss falls through to.
   *
   * @carbon
   */
  _outer = null;

  /** @carbon */
  _tempTextures = [];

  /** @carbon */
  _persistentTextures = [];

  /** @carbon */
  _tempBuffers = [];

  /** @carbon */
  _persistentBuffers = [];

  /**
   * m_debugMode
   *
   * @carbon
   */
  _debugMode = false;

  /**
   * The backend resources are created against.
   *
   * Carbon's pool is a `Tr2DeviceResource` and reaches its device that way.
   * This runtime has no process-wide device, so the context is handed in - the
   * same arrangement `Tr2EffectStateManager` uses.
   */
  _renderContext = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2GpuResourcePool.h:41).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:22-62).

  /** Infrastructure lives until explicit teardown, never idle purge. */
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
   * @param {Tr2GpuResourcePool} [outer] A pool to fall through to on a miss.
   */
  constructor(outer = null)
  {
    this._outer = outer;
    allPools.add(this);
    getRegisteredConstructor("TriDevice").RegisterResource(this);
  }

  /**
   * Binds the backend resources are created against.
   *
   * @param {object} renderContext A render-context abstraction layer.
   * @returns {Tr2GpuResourcePool} This pool, for chaining.
   */
  SetRenderContext(renderContext)
  {
    this._renderContext = renderContext;

    return this;
  }

  /**
   * Carbon's `GetTempTexture( name, width, height, pixelFormat, gpuUsage )`
   * (Tr2GpuResourcePool.h:87, cpp:97-100): a 2D texture of one mip.
   *
   * @param {string} name A debug name.
   * @param {number} width Width in pixels.
   * @param {number} height Height in pixels.
   * @param {number} pixelFormat A `PixelFormat` value.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @returns {GpuResourceHandle} The borrowed texture.
   * @carbon
   */
  GetTempTexture__WidthHeight(name, width, height, pixelFormat, gpuUsage)
  {
    return this.GetTempTexture(name, Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, pixelFormat), gpuUsage);
  }

  /**
   * Carbon's `GetTempTexture( name, size, pixelFormat, gpuUsage )`
   * (Tr2GpuResourcePool.h:88, cpp:102-105): a 2D texture of one mip.
   *
   * @param {string} name A debug name.
   * @param {TextureSize2D} size Width and height in pixels.
   * @param {number} pixelFormat A `PixelFormat` value.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @returns {GpuResourceHandle} The borrowed texture.
   * @carbon
   */
  GetTempTexture__Size(name, size, pixelFormat, gpuUsage)
  {
    return this.GetTempTexture(name, Tr2BitmapDimensions.create__WidthHeightMipCountFormat(size.width, size.height, 1, pixelFormat), gpuUsage);
  }

  /**
   * Carbon's `GetTempTexture( name, desc, gpuUsage )` (Tr2GpuResourcePool.h:89,
   * cpp:107-146), which the other two overloads forward to: borrows a scratch
   * texture, creating one only if no free match exists.
   *
   * A FREE MATCH IS ONE NOBODY HOLDS. A record with a live lock is never handed
   * out again, which is what lets two passes ask for "a 512 square" and get
   * different surfaces when both are in flight, and the same one when they are
   * not. A match is the same description and GPU usage.
   *
   * @param {string} name A debug name.
   * @param {Tr2BitmapDimensions} desc The texture description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @returns {GpuResourceHandle} The borrowed texture.
   * @carbon
   */
  GetTempTexture(name, desc, gpuUsage)
  {
    return this._Borrow(this._tempTextures, name, { desc, gpuUsage }, SameTexture, () => this._CreateTexture(name, desc, gpuUsage, null, false));
  }

  /**
   * Carbon's `GetPersistentTexture( name, width, height, pixelFormat, gpuUsage,
   * initializer )` (Tr2GpuResourcePool.h:90, cpp:148-151): a 2D texture of one
   * mip.
   *
   * @param {string} name A debug name.
   * @param {number} width Width in pixels.
   * @param {number} height Height in pixels.
   * @param {number} pixelFormat A `PixelFormat` value.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {Function|Tr2SubresourceData[]|null} initializer As `GetPersistentTexture`.
   * @returns {GpuResourceHandle} The texture.
   * @carbon
   */
  GetPersistentTexture__WidthHeight(name, width, height, pixelFormat, gpuUsage, initializer)
  {
    return this.GetPersistentTexture(name, Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, pixelFormat), gpuUsage, initializer);
  }

  /**
   * Carbon's `GetPersistentTexture( name, desc, gpuUsage, initializer )`
   * (Tr2GpuResourcePool.h:91, cpp:153-186): borrows a persistent texture,
   * matched on name, description and GPU usage, initializing it the first
   * time only.
   *
   * Carbon's TextureInitializer is a variant (h:86): initial subresource data
   * goes to `Create`, and a function runs once on the created texture with the
   * render context. JavaScript has no variant type, so the alternative is
   * selected the way `std::get_if` does, by what the value holds; null is
   * neither.
   *
   * @param {string} name A debug name.
   * @param {Tr2BitmapDimensions} desc The texture description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {Function|Tr2SubresourceData[]|null} initializer Initial
   *   subresource data, or a function called once with the new texture and
   *   the render context.
   * @returns {GpuResourceHandle} The texture.
   * @carbon
   */
  GetPersistentTexture(name, desc, gpuUsage, initializer)
  {
    const description = { desc, gpuUsage };
    const existing = this._Find(this._persistentTextures, name, description, SameTexture, false);

    if (existing) return new GpuResourceHandle(existing);

    const initFunc = isFunction(initializer) ? initializer : null;
    const texture = this._CreateTexture(name, desc, gpuUsage, initFunc ? null : initializer, true);

    if (!texture) return new GpuResourceHandle();
    if (initFunc) initFunc(texture, this._renderContext);

    return new GpuResourceHandle(this._Add(this._persistentTextures, name, description, texture));
  }

  /**
   * Borrows a scratch buffer.
   *
   * @param {string} name A debug name.
   * @param {object} description A `Tr2BufferDescriptionAL`.
   * @returns {GpuResourceHandle} The borrowed buffer.
   * @carbon
   */
  GetTempBuffer(name, description)
  {
    return this._Borrow(this._tempBuffers, name, description, SameDescription, () => this._CreateBuffer(description));
  }

  /**
   * Borrows a persistent buffer, initializing it the first time only.
   *
   * Carbon's BufferInitializer is a variant (`Tr2GpuResourcePool.cpp:240-250`):
   * initial bytes go to `Create`, which a buffer the CPU cannot write needs,
   * and a function runs on the created buffer.
   *
   * @param {string} name A debug name.
   * @param {object} description A `Tr2BufferDescriptionAL`.
   * @param {ArrayBufferView|Function|null} [initializer] Initial bytes, or a
   *   function called once with the new buffer.
   * @returns {GpuResourceHandle} The buffer.
   * @carbon
   */
  GetPersistentBuffer(name, description, initializer = null)
  {
    const existing = this._Find(this._persistentBuffers, name, description, SameDescription, false);

    if (existing) return new GpuResourceHandle(existing);

    const initialData = ArrayBuffer.isView(initializer) ? initializer : null;
    const buffer = this._CreateBuffer(description, initialData);

    if (!buffer) return new GpuResourceHandle();
    if (typeof initializer === "function") initializer(buffer);

    return new GpuResourceHandle(this._Add(this._persistentBuffers, name, description, buffer));
  }

  /**
   * Returns a borrowed resource, as Carbon's allocators do.
   *
   * @param {GpuResourceHandle} handle The handle to give back.
   * @returns {boolean} Whether a claim was dropped.
   */
  Free(handle)
  {
    if (!handle) fail("Free needs a handle");

    return handle.Detach();
  }

  /**
   * Retires aged membership from all four lists; outstanding handles keep their shares.
   *
   * @param {number} [frameThreshold] How many frames of disuse to allow.
   * @returns {number} How many resources were dropped.
   * @carbon
   */
  ClearUnusedResources(frameThreshold = 3)
  {
    let dropped = 0;
    const currentFrame = this._renderContext ? this._renderContext.GetRecordingFrameNumber() : 0;

    for (const list of [ this._tempTextures, this._persistentTextures, this._tempBuffers, this._persistentBuffers ])
    {
      for (let index = list.length - 1; index >= 0; index -= 1)
      {
        const record = list[index];

        if (currentFrame < frameThreshold + record.lastAccessFrame) continue;

        record.poolOwned = false;
        if (record.lockCount === 0) record.resource.Destroy();
        list.splice(index, 1);
        dropped += 1;
      }
    }

    return dropped;
  }

  /**
   * Ends this object, once: its C++ destruction, level by level.
   *
   * Thin public entry. Carbon's class is not an IRoot, so it does not take IRoot's Destruct.
   *
   * @param {*} [options] Handed to an OnDestruct, where a class below this one has one.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return CjsGraph.destruct(this, options);
  }

  /**
   * Explicit final-owner teardown replaces the native pool destructor.
   * Outstanding handles retain their record and their own resource value;
   * this drops the pool's membership and unregisters it from device sweeps.
   *
   * Carbon: ~Tr2GpuResourcePool (trinity/trinity/Tr2GpuResourcePool.cpp:87-95).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
    allPools.delete(this);
    this._renderContext = null;
    this._outer = null;
  }

  /**
   * Clears every pool once per device tick using each bound context clock.
   *
   * @carbon
   */
  static ClearAllUnusedResources(frameThreshold = 3)
  {
    for (const pool of allPools) pool.ClearUnusedResources(frameThreshold);
  }

  /**
   * Native preparation succeeds without allocating pooled resources.
   *
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Only the exact all-storage request drops native pool membership.
   *
   * @carbon
   */
  ReleaseResources(storage)
  {
    if (storage !== TriStorageFlags.TRISTORAGE_ALL) return;
    for (const list of [ this._tempTextures, this._persistentTextures, this._tempBuffers, this._persistentBuffers ])
    {
      for (const record of list)
      {
        record.poolOwned = false;
        if (record.lockCount === 0) record.resource.Destroy();
      }
      list.length = 0;
    }
  }

  /**
   * @param {boolean} enable Whether to keep debug detail.
   * @carbon
   */
  SetDebugMode(enable)
  {
    this._debugMode = !!enable;
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * @returns {boolean} Whether debug mode is on.
   * @carbon
   */
  GetDebugMode()
  {
    return this._debugMode;
  }

  /**
   * Every temp texture the pool holds, for a caller that must assert.
   *
   * @returns {object[]} The textures.
   * @carbon
   */
  DebugGetAllTempTextures()
  {
    return this._tempTextures.map(record => record.resource);
  }

  /**
   * How many resources are currently held by a handle.
   *
   * Not Carbon's - JavaScript has no destructor to release on, so a caller
   * needs a way to prove it released what it borrowed.
   *
   * @returns {number} The count.
   */
  GetHeldCount()
  {
    return [ this._tempTextures, this._persistentTextures, this._tempBuffers, this._persistentBuffers ]
      .reduce((total, list) => total + list.filter(record => record.lockCount > 0).length, 0);
  }

  /**
   * Creates and names a pool texture as Carbon's accessors do: a temp texture
   * with `Create( desc, gpuUsage, renderContext )` (cpp:132), a persistent one
   * with `Create( desc, gpuUsage, Tr2CpuUsage::NONE, initData, renderContext )`
   * (cpp:169). Null when the backend refuses.
   *
   * THE CONTEXT CHOOSES THE BACKEND. This used to be `new Tr2TextureALStub()`,
   * which named the backend at authoring time: every texture the pool handed
   * out was a stub no matter which backend was bound, so a WebGPU pass would
   * have been handed textures that reach no device and drawn nothing, with no
   * error anywhere. Tr2Blitter's head comment names this exact defect.
   * `Tr2TextureAL.Create` asks the bound context for its implementation.
   */
  _CreateTexture(name, desc, gpuUsage, initialData, persistent)
  {
    if (!this._renderContext) fail("a pool creates against a render context; none is bound");

    const texture = new Tr2TextureAL();
    const result = persistent
      ? texture.Create__GpuUsageCpuUsageInitialData(desc, gpuUsage, Tr2CpuUsage.NONE, initialData ?? null, this._renderContext)
      : texture.Create__GpuUsage(desc, gpuUsage, this._renderContext);

    if (Failed(result)) return null;
    texture.SetName(name);

    return texture;
  }

  /**
   * Creates a stub buffer from the description against the pool's render
   * context.
   */
  _CreateBuffer(description, initialData = null)
  {
    if (!this._renderContext) fail("a pool creates against a render context; none is bound");

    // Through the context, which chooses the backend (see _CreateTexture). The
    // previous form also passed the context as `initialData`, leaving
    // renderContext undefined and throwing a TypeError on the first line of
    // Create that touched it - which is why neither buffer accessor had ever
    // run. Both faults go together.
    return this._renderContext.CreateBuffer(description, initialData);
  }

  /**
   * Borrows a matching free resource from this pool or its outer pool,
   * allocating when necessary.
   */
  _Borrow(list, name, description, same, create)
  {
    const free = this._Find(list, name, description, same, true);

    if (free) return new GpuResourceHandle(free);

    if (this._outer) return this._outer._Borrow(list === this._tempTextures
      ? this._outer._tempTextures
      : this._outer._tempBuffers, name, description, same, create);

    return new GpuResourceHandle(this._Add(list, name, description, create()));
  }

  /** Finds a matching pool record and updates its last-access frame. */
  _Find(list, name, description, same, freeOnly)
  {
    const match = list.find(record =>
      record.name === name
      && same(record.description, description)
      && (!freeOnly || record.lockCount === 0));

    if (match) match.lastAccessFrame = (this._renderContext ? this._renderContext.GetRecordingFrameNumber() : 0);

    return match ?? null;
  }

  /** Adds an unlocked resource record stamped with the current frame. */
  _Add(list, name, description, resource)
  {
    if (!resource) return null;
    const record = { resource, name, description, lockCount: 0, lastAccessFrame: (this._renderContext ? this._renderContext.GetRecordingFrameNumber() : 0), poolOwned: true };

    list.push(record);

    return record;
  }
}

/**
 * A texture record matches on Carbon's terms (cpp:119-125, 161-163): an equal
 * description and the same GPU usage. The initializer is never compared.
 */
function SameTexture(left, right)
{
  return left.desc.Equals(right.desc) && left.gpuUsage === right.gpuUsage;
}

/** A buffer record matches when every description field is equal. */
function SameDescription(left, right)
{
  if (left === right) return true;
  if (!left || !right) return false;

  const keys = new Set([ ...Object.keys(left), ...Object.keys(right) ]);

  for (const key of keys)
  {
    if (left[key] !== right[key]) return false;
  }

  return true;
}

let globalPool = null;

/**
 * Carbon's `GetGlobalGpuResourcePool`.
 *
 * @returns {Tr2GpuResourcePool} The process-wide pool.
 */
export function GetGlobalGpuResourcePool()
{
  globalPool ??= new Tr2GpuResourcePool();

  return globalPool;
}

/** Device final shutdown releases the global pool; individual drivers never call this. */
export function DestroyGlobalGpuResourcePool()
{
  if (globalPool) globalPool.Destruct();
  globalPool = null;
}
