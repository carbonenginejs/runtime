// Source: trinity/trinity/Tr2GpuResourcePool.h
// Source: trinity/trinity/Tr2GpuResourcePool.cpp
// Nested Tr2GpuResourcePool::GpuResourceHandle (Tr2GpuResourcePool.h:54).
// Nested Tr2GpuResourcePool::GpuResourceHandle (Tr2GpuResourcePool.h:54).
// Nested Tr2GpuResourcePool::GpuResourceHandle (Tr2GpuResourcePool.h:54).
//
// Where a render pass gets a scratch texture or buffer, and how one is kept
// alive only as long as something holds it.
//
// TWO LIFETIMES, and the distinction is the whole design. A TEMP resource is
// recycled as soon as nothing holds it and it has not been touched for a few
// frames; a PERSISTENT one is initialized once and kept. Asking for a temp
// texture with the same shape twice in a frame therefore gets the same texture
// only if the first handle has been released - which is what makes a pass able
// to say "give me a working surface" without owning one.
//
// Carbon's handles count locks on copy and release. A record with a live lock
// cannot be recycled. JavaScript holders release that lock through `pool.Free`.
//
// NESTING IS CARBON'S: a pool may have an OUTER pool, and a lookup that misses
// walks outward. That is how a scene-local pool shares the global one's
// resources without owning them.

import { Tr2TextureAL } from "../../../trinityal/index.js";
import { fail } from "./Tr2GpuResourcePool.js";

/**
 * A borrowed pool resource.
 *
 * The handle locks its backing record until the holder calls `pool.Free(handle)`.
 * Carbon releases that lock in `~GpuResourceHandle`. The explicit pool operation
 * lets JavaScript release the claim without waiting for collection. The pool can
 * reuse its record once all claims have been released.
 */
export class GpuResourceHandle
{
  /** The pool record this handle locks, or null for an empty or released handle. */
  _record = null;

  /** Explicit copy of the native template value; Get borrows this handle’s value. */
  _resource = null;

  /**
   * @param {object} [record] The pool record this handle locks.
   * @param {Function} [Resource] Carbon's template type for an empty handle. Default handles are textures.
   */
  constructor(record = null, Resource = Tr2TextureAL)
  {
    this._record = record;

    if (record)
    {
      record.lockCount += 1;
      this._resource = new record.resource.constructor({ copy: record.resource });
    }
    else
    {
      // Carbon keeps a default T even without a record (Tr2GpuResourcePool.h:73,189-192).
      this._resource = new Resource();
    }
  }

  /**
   * The resource itself.
   *
   * @returns {object|null} The resource, or null once released.
   */
  Get()
  {
    return this._resource;
  }

  /**
   * Whether this handle still holds a resource.
   *
   * @returns {boolean} Whether this handle still holds a resource.
   */
  IsValid()
  {
    return this._record !== null;
  }

  /**
   * The name the resource was borrowed under.
   *
   * @returns {string} The resource's debug name.
   */
  GetName()
  {
    return this._record.name;
  }

  /**
   * Drops this handle's claim. Called by `Tr2GpuResourcePool.Free`.
   *
   * Freeing twice is a caller error rather than a silent no-op: it means the
   * lock count no longer describes who is holding what.
   *
   * @returns {boolean} Whether a claim was dropped.
   */
  Detach()
  {
    // A default handle never took a lock (Tr2GpuResourcePool.h:180-186).
    // Only releasing a real claim clears the resource as well as the record.
    if (!this._record)
    {
      if (this._resource) return false;
      fail("a handle freed twice");
    }

    const record = this._record;
    record.lockCount -= 1;
    this._resource.Destroy();
    this._resource = null;
    this._record = null;
    if (!record.poolOwned && record.lockCount === 0) record.resource.Destroy();

    return true;
  }
}
