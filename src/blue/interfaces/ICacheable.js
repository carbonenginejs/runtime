import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/ICacheable.h:8-18
//
// An object that can say how much memory it holds. MotherLode asks for it when
// a resource stops being used and keeps the resource in its byte-budgeted cache
// while it fits (MotherLode.cpp:329-401); a class without it is dropped instead.
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";

/** `ICacheable` - reports an object's memory use to the cache. */
export class ICacheable extends IRoot
{
  /**
   * `IsMemoryUsageKnown` - whether `GetMemoryUsage` can be asked yet. An
   * asynchronously loaded resource does not know until its load has finished.
   *
   * @abstract
   * @returns {boolean}
   * @carbon
   */
  IsMemoryUsageKnown() {}

  /**
   * `GetMemoryUsage` - the object's memory use in bytes. Once
   * `IsMemoryUsageKnown` returns true, this should not change.
   *
   * @abstract
   * @returns {number}
   * @carbon
   */
  GetMemoryUsage() {}
}

CjsSchema.decorateMethod(ICacheable, "IsMemoryUsageKnown", meta.abstract);
CjsSchema.decorateMethod(ICacheable, "GetMemoryUsage", meta.abstract);

be.interface("ICacheable")(ICacheable);
