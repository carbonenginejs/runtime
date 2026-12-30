import * as CcpLog from "#logging";
import { meta } from "#schema";
import { TriDevice } from "../device/TriDevice.js";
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

import { Failed, Tr2BitmapDimensions, Tr2BufferAL, Tr2TextureAL } from "../../../trinityal/index.js";
import { PixelFormat, TextureType, Tr2CpuUsage } from "#consts/render-context";
import { isFunction } from "#utils/is";
import { TriStorageFlags } from "#consts/graphics";
import { GpuResourceHandle } from "./GpuResourceHandle.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";

const allPools = new Set();

/**
 * Throws a resource-pool error with the supplied diagnostic.
 *
 * @param {string} message The diagnostic, prefixed with `Tr2GpuResourcePool: `.
 * @throws {Error} Always, with code `CJS_GPU_POOL_INVALID`.
 */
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
export class Tr2GpuResourcePool extends Tr2DeviceResource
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

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /**
   * @param {Tr2GpuResourcePool} [outer] A pool to fall through to on a miss.
   */
  constructor(outer = null)
  {
    super();
    this._outer = outer;
    allPools.add(this);
    TriDevice.RegisterResource(this);
  }

  /**
   * Ours, and no longer has a job: the pool creates and ages its resources on the main-thread context, as Carbon's
   * does (USE_MAIN_THREAD_RENDER_CONTEXT, Tr2GpuResourcePool.cpp:127, :164, :206, :276). Kept until its last caller
   * is removed.
   *
   * @param {object} _renderContext Not read.
   * @returns {Tr2GpuResourcePool} This pool, for chaining.
   */
  SetRenderContext(_renderContext)
  {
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
    if (!IsValid(desc))
    {
      CcpLog.CCP_LOGERR("Invalid texture description for a temporary texture %s (%s)", name, ToString(desc));
      return new GpuResourceHandle();
    }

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
    if (!IsValid(desc))
    {
      CcpLog.CCP_LOGERR("Invalid texture description for a persistent texture %s (%s)", name, ToString(desc));
      return new GpuResourceHandle();
    }

    const description = { desc, gpuUsage };
    const existing = this._Find(this._persistentTextures, name, description, SameTexture, false);

    if (existing) return new GpuResourceHandle(existing);

    const initFunc = isFunction(initializer) ? initializer : null;
    const texture = this._CreateTexture(name, desc, gpuUsage, initFunc ? null : initializer, true);

    if (!texture)
    {
      CcpLog.CCP_LOGERR("Failed to create a persistent texture %s (%s usage=%u)", name, ToString(desc), gpuUsage);
      return new GpuResourceHandle();
    }

    if (initFunc) initFunc(texture, Tr2RenderContext_GetMainThreadRenderContext());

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

    if (!buffer)
    {
      // Quirk (Tr2GpuResourcePool.cpp:243; Carbon known defect CE-516) logs temporary buffer for a persistent buffer.
      CcpLog.CCP_LOGERR("Failed to create a temporary buffer %s (elements=%u, stride=%u, format=%u)",
        name, description.count, description.stride, description.format);
      return new GpuResourceHandle(null, Tr2BufferAL);
    }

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
    const currentFrame = Tr2RenderContext_GetMainThreadRenderContext().GetRecordingFrameNumber();

    dropped += Tr2GpuResourcePool._ClearUnusedIn(this._tempTextures, currentFrame, frameThreshold);
    dropped += Tr2GpuResourcePool._ClearUnusedIn(this._persistentTextures, currentFrame, frameThreshold);
    dropped += Tr2GpuResourcePool._ClearUnusedIn(this._tempBuffers, currentFrame, frameThreshold);
    dropped += Tr2GpuResourcePool._ClearUnusedIn(this._persistentBuffers, currentFrame, frameThreshold);
    return dropped;
  }

  /**
   * Drops the records of one list last used more than frameThreshold frames before currentFrame, destroying the
   * resource of each the pool alone holds.
   *
   * @param {Array<object>} list The records.
   * @param {number} currentFrame The main context's recording frame.
   * @param {number} frameThreshold How many frames a record may go unused.
   * @returns {number} How many records were dropped.
   */
  static _ClearUnusedIn(list, currentFrame, frameThreshold)
  {
    let dropped = 0;
    for (let index = list.length - 1; index >= 0; index -= 1)
    {
      const record = list[index];

      if (currentFrame < frameThreshold + record.lastAccessFrame) continue;

      record.poolOwned = false;
      if (record.lockCount === 0) record.resource.Destroy();
      list.splice(index, 1);
      dropped += 1;
    }
    return dropped;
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
    this._outer = null;
  }

  /**
   * Clears every pool once per device tick by the main-thread context's frame clock.
   *
   * @param {number} [frameThreshold=3] How many frames of disuse to allow, passed to each pool's `ClearUnusedResources`.
   * @carbon
   */
  static ClearAllUnusedResources(frameThreshold = 3)
  {
    for (const pool of allPools) pool.ClearUnusedResources(frameThreshold);
  }

  /**
   * Native preparation succeeds without allocating pooled resources.
   *
   * @returns {boolean} Always true.
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Only the exact all-storage request drops native pool membership.
   *
   * @param {number} storage The `TriStorageFlags` being released; anything but `TRISTORAGE_ALL` is ignored.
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
   *
   * @param {string} name The debug name set on the texture.
   * @param {Tr2BitmapDimensions} desc The texture description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {Array|null} initialData Initial subresource data for a persistent texture, or null.
   * @param {boolean} persistent Whether to create it the persistent way, with initial data.
   * @returns {Tr2TextureAL|null} The named texture, or null when the backend refuses.
   */
  _CreateTexture(name, desc, gpuUsage, initialData, persistent)
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const texture = new Tr2TextureAL();
    const result = persistent
      ? texture.Create__GpuUsageCpuUsageInitialData(desc, gpuUsage, Tr2CpuUsage.NONE, initialData ?? null, renderContext)
      : texture.Create__GpuUsage(desc, gpuUsage, renderContext);

    if (Failed(result)) return null;
    texture.SetName(name);

    return texture;
  }

  /**
   * Creates a buffer from the description on the main-thread context.
   *
   * @param {object} description The buffer description.
   * @param {*} [initialData=null] Initial buffer contents, or null.
   * @returns {*} The buffer the render context created.
   */
  _CreateBuffer(description, initialData = null)
  {
    // Through the context, which chooses the backend (see _CreateTexture). The
    // previous form also passed the context as `initialData`, leaving
    // renderContext undefined and throwing a TypeError on the first line of
    // Create that touched it - which is why neither buffer accessor had ever
    // run. Both faults go together.
    return Tr2RenderContext_GetMainThreadRenderContext().CreateBuffer(description, initialData);
  }

  /**
   * Borrows a matching free resource from this pool or its outer pool,
   * allocating when necessary.
   *
   * @param {Array<object>} list The temp texture or temp buffer record list to search.
   * @param {string} name The debug name to match.
   * @param {object} description The description to match.
   * @param {Function} same Compares a record's description with `description`.
   * @param {Function} create Creates the resource when nothing matches.
   * @returns {GpuResourceHandle} A handle on the matched or new record.
   */
  _Borrow(list, name, description, same, create)
  {
    const free = this._Find(list, name, description, same, true);

    if (free) return new GpuResourceHandle(free);

    if (this._outer) return this._outer._Borrow(list === this._tempTextures
      ? this._outer._tempTextures
      : this._outer._tempBuffers, name, description, same, create);

    const record = this._Add(list, name, description, create());
    if (!record)
    {
      if (list === this._tempBuffers)
      {
        CcpLog.CCP_LOGERR("Failed to create a temporary buffer %s (elements=%u, stride=%u, format=%u)",
          name, description.count, description.stride, description.format);
        return new GpuResourceHandle(null, Tr2BufferAL);
      }

      CcpLog.CCP_LOGERR("Failed to create a temporary texture %s (%s usage=%u)", name, ToString(description.desc), description.gpuUsage);
      return new GpuResourceHandle();
    }

    return new GpuResourceHandle(record);
  }

  /**
   * Finds a matching pool record and updates its last-access frame.
   *
   * @param {Array<object>} list The record list to search.
   * @param {string} name The debug name to match.
   * @param {object} description The description to match.
   * @param {Function} same Compares a record's description with `description`.
   * @param {boolean} freeOnly When true, only records with no live lock match.
   * @returns {object|null} The first matching record, or null.
   */
  _Find(list, name, description, same, freeOnly)
  {
    const match = list.find(record =>
      record.name === name
      && same(record.description, description)
      && (!freeOnly || record.lockCount === 0));

    if (match) match.lastAccessFrame = Tr2RenderContext_GetMainThreadRenderContext().GetRecordingFrameNumber();

    return match ?? null;
  }

  /**
   * Adds an unlocked resource record stamped with the current frame.
   *
   * @param {Array<object>} list The record list to add to.
   * @param {string} name The debug name.
   * @param {object} description The description the record is matched by.
   * @param {*} resource The texture or buffer; when null nothing is added.
   * @returns {object|null} The new record, or null when `resource` is null.
   */
  _Add(list, name, description, resource)
  {
    if (!resource) return null;
    const record = { resource, name, description, lockCount: 0, lastAccessFrame: Tr2RenderContext_GetMainThreadRenderContext().GetRecordingFrameNumber(), poolOwned: true };

    list.push(record);

    return record;
  }
}

/**
 * Rejects invalid texture descriptions before asking the backend to create them.
 * Carbon: Tr2GpuResourcePool.cpp:34-53,113,155.
 *
 * @param {Tr2BitmapDimensions} desc The requested dimensions and format.
 * @returns {boolean} Whether the pool can request this texture.
 * @carbon
 */
function IsValid(desc)
{
  if (desc.GetFormat() === PixelFormat.PIXEL_FORMAT_UNKNOWN) return false;

  switch (desc.GetType())
  {
    case TextureType.TEX_TYPE_1D:
      return desc.GetWidth() > 0;
    case TextureType.TEX_TYPE_2D:
      return desc.GetWidth() > 0 && desc.GetHeight() > 0;
    case TextureType.TEX_TYPE_3D:
      return desc.GetWidth() > 0 && desc.GetHeight() > 0 && desc.GetDepth() > 0;
    case TextureType.TEX_TYPE_CUBE:
      return desc.GetWidth() > 0 && desc.GetHeight() === desc.GetWidth();
    default:
      return false;
  }
}

/**
 * Formats the dimensions and format for pool errors (Tr2GpuResourcePool.cpp:55-76).
 *
 * @param {Tr2BitmapDimensions} desc The texture description.
 * @returns {string} The description for the log.
 * @carbon
 */
function ToString(desc)
{
  switch (desc.GetType())
  {
    case TextureType.TEX_TYPE_1D:
      return `1D ${desc.GetWidth()} fmt=${desc.GetFormat() >>> 0}`;
    case TextureType.TEX_TYPE_2D:
      return `2D ${desc.GetWidth()}x${desc.GetHeight()} fmt=${desc.GetFormat() >>> 0}`;
    case TextureType.TEX_TYPE_3D:
      return `3D ${desc.GetWidth()}x${desc.GetHeight()}x${desc.GetDepth()} fmt=${desc.GetFormat() >>> 0}`;
    case TextureType.TEX_TYPE_CUBE:
      return `Cube ${desc.GetWidth()}x${desc.GetHeight()} fmt=${desc.GetFormat() >>> 0}`;
    default:
      return "Invalid type";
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
 * Carbon's `GetGlobalGpuResourcePool` (Tr2GpuResourcePool.cpp:331-335): a function-local static that lives until
 * the process exits. Its constructor registers it with TriDevice, so the device's release reaches it.
 *
 * @returns {Tr2GpuResourcePool} The process-wide pool.
 */
export function GetGlobalGpuResourcePool()
{
  globalPool ??= new Tr2GpuResourcePool();

  return globalPool;
}
