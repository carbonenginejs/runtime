// Source: trinity/trinity/Tr2DeviceResource.h
// Source: trinity/trinity/Tr2DeviceResource.cpp
//
// Carbon's base for objects that own device resources. TriDevice's
// device-resource lifecycle (TriDevice.resources) holds the registry and
// prepares registered resources on the device tick. IsGood renews use without
// preparing; idle scene content is released, while explicitly flagged
// infrastructure stays prepared until it is deleted. Its holder deletes it,
// through the desMan. A class that takes this as a second
// C++ base lists it in its bag's inherit and declares this class's methods
// (delegations) and fields itself.
import { meta } from "#schema";
import { Tr2DeviceResourceState } from "./deviceResourceState.js";
import { TriDevice } from "./TriDevice.js";



/**
 * Carbon Tr2DeviceResource (Tr2DeviceResource.h:27-63).
 *
 * Carbon's constructor registers with the device (Tr2DeviceResource.cpp:10-13). Ours has none: a resource
 * registers on its first KeepAlive, so one built and never used never enters the registry.
 */

export class Tr2DeviceResource
{
  /**
   * When set, the idle sweep skips this resource and it lives until explicit teardown. Only shared Trinity infrastructure sets it, never scene content; everything else expires when idle.
   */
  _neverPurge = false;


  /**
   * Carbon: ~Tr2DeviceResource (trinity/trinity/Tr2DeviceResource.cpp:15-18): unregisters this resource, which
   * also leaves it unprepared. It runs when the resource is deleted: its holder declares it as a member and the
   * desMan's member release deletes it, or FinalDelete where Carbon deletes one mid-life or a static has no holder.
   *
   * @adapted Unregisters without releasing (TriDevice.resources.Unregister): this runs after the derived levels'
   *   destructors and member release, and Carbon's base destructor never reaches the derived ReleaseResources either.
   */
  _Destructor()
  {
    TriDevice.resources.Unregister(this);
  }

  /**
   * Carbon GetDescription (h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   */
  GetDescription()
  {
    return "<Unknown>";
  }

  /**
   * Carbon ReleaseResources (h:40-45): the device asks the resource to drop
   * what the storage flags name - TRISTORAGE_ALL before the device itself is
   * released, TRISTORAGE_VIDEOMEMORY before a reset.
   *
   * @abstract
   * @param {number} _s TriStorageFlags.
   */
  ReleaseResources(_s)
  {
  }

  /**
   * Carbon PrepareResources (cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @adapted keeps the state IsGood answers from, and a failure goes back on the device tick's pending list to be tried again
   * @returns {boolean} False when OnPrepareResources fails.
   */
  PrepareResources()
  {
    if (TriDevice.Tr2Renderer.IsResourceCreationAllowed())
    {
      const prepared = this._OnPrepareResources() === true;
      // Ours: the state IsGood answers from.
      this._state = prepared ? Tr2DeviceResourceState.PREPARED : Tr2DeviceResourceState.NONE;
      if (!prepared)
      {
        // Ours: one the tick dropped as prepared goes back on its pending list (CjsTriDeviceResources.Pend).
        TriDevice.resources.Pend(this);
        return false;
      }
    }
    return true;
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   *
   * @returns {boolean} True when the resource state is `PREPARED`.
   */
  IsGood()
  {
    this.KeepAlive();
    return this._state === Tr2DeviceResourceState.PREPARED;
  }

  /**
   * Stamps use and registers for device-tick preparation (TriDevice.resources.KeepAlive).
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   */
  KeepAlive()
  {
    TriDevice.resources.KeepAlive(this);
  }

  /**
   * `NONE` or `PREPARED` (`Tr2DeviceResourceState`).
   *
   * @type {number}
   */
  _state = Tr2DeviceResourceState.NONE;

  /**
   * The whole second of Blue frame time of the last use (CjsTriDeviceResources.KeepAlive). Whole seconds keep it a
   * small integer, which the registry reads across every resource class without boxing; ticks would box each read.
   *
   * @type {number}
   */
  _stamp = 0;

  /**
   * Moves on whenever this resource's registration stops being
   * valid (unregistered, or released by the idle purge), so the old entry is dropped.
   *
   * @type {number}
   */
  _generation = 0;

  /**
   * The generation of its entry in Carbon's registry, so it is registered once
   * per generation.
   *
   * @type {number}
   */
  _registeredGeneration = -1;

  /**
   * Accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again.
   *
   * @type {number}
   */
  _retryAt = 0;

  /**
   * Carbon OnPrepareResources (h:56-62): creates only the device objects that
   * are missing, since a release may have dropped only some of them. Called
   * from PrepareResources, never directly.
   *
   * @abstract
   * @returns {boolean} Whether preparation succeeded.
   */
  _OnPrepareResources()
  {
  }
}

// Imperative metadata keeps native resource source imports valid ESM.
meta.define({ name: "Tr2DeviceResource", carbon: "Tr2DeviceResource" })(Tr2DeviceResource);
meta.decorateMethod(Tr2DeviceResource, "ReleaseResources", meta.abstract);
meta.decorateMethod(Tr2DeviceResource, "_OnPrepareResources", meta.abstract);

