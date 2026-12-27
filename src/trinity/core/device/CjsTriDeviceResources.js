// Modelled on: CjsBlueResManNotify (runtime/src/blue/resman/CjsBlueResManNotify.js), resMan's helper for what is
// ours in resource lifetime. This one holds what is ours in device-resource lifetime, so TriDevice keeps only
// Carbon's registry API (TriDevice.h:135-136,266; TriDevice.cpp:1061-1106).
import { meta, SettingApplies, SettingCategory } from "#schema";
import { TriStorageFlags } from "#consts/graphics";
import * as CcpLog from "#logging";
import { blue } from "#blue";
import { BeClasses } from "#exposure/registry";
import { Tr2DeviceResourceState, TICKS_PER_SECOND } from "./deviceResourceState.js";
// A cycle (Tr2DeviceResource imports TriDevice, which imports this): the class is read only when GetResourcesStored runs.
import { Tr2DeviceResource } from "./Tr2DeviceResource.js";

/**
 * TriDevice's device-resource lifecycle: the registry, use stamps, tick preparation and idle purge.
 *
 * Modelled on: TriDevice::RegisterResource (trinity/trinity/TriDevice.cpp:1084-1106)
 *
 * Carbon keeps a static set of raw pointers: a resource registers in its constructor and unregisters in its
 * destructor (Tr2DeviceResource.cpp:10-18), and the device prepares and releases the set only on device
 * creation, reset and loss. Here a resource registers on use (KeepAlive), the tick prepares what is pending,
 * and what nobody used for `resourceIdleRule` seconds is unregistered and released; its next use registers it
 * again. This class only prepares and releases device objects; it never deletes a resource. The holder declares
 * the resource as a member and the desMan's member release deletes it (FinalDelete only for Carbon's mid-life
 * deletes and for statics with no holder); Tr2DeviceResource's `_Destructor` then unregisters it here.
 *
 * The registry is two parallel arrays, the resource and its generation when it registered. Unregistering
 * advances the resource's generation, which leaves its entry stale; GetResourcesRegistered drops stale entries
 * as it compacts, so nothing searches the arrays.
 *
 * One instance, held statically by TriDevice (`TriDevice.resources`), as Carbon's registry is static. It reads
 * the active-frame clock and the renderer from the device class it is given.
 */
export class CjsTriDeviceResources
{

  /**
   * The device class: its active-frame clock (`activeTime`) and the renderer the Trinity index supplied.
   * @type {typeof import("./TriDevice.js").TriDevice}
   */
  _device = null;

  /** Registered resources, parallel to `_registeredGenerations`; stale entries wait for compaction. */
  _resourcesRegistered = [];

  /** Each entry's generation when it registered. */
  _registeredGenerations = [];

  /**
   * Registered resources the tick may still have to prepare, each with its generation when it became pending, in
   * the order the tick visits them. A prepared or stale entry leaves when the tick passes it, so a frame with
   * nothing to prepare walks nothing.
   * @type {Map<Tr2DeviceResource, number>}
   */
  _resourcesPending = new Map();

  /** Blue frame time of the last idle purge. */
  _lastResourceSweep = 0;

  /**
   * Retains the device class for its clock and renderer.
   * @implemented
   * @param {typeof import("./TriDevice.js").TriDevice} device The device class.
   */
  constructor(device)
  {
    this._device = device;
  }

  /**
   * Idle scene-content lifetime, in seconds of Blue frame time: a registered resource unused for longer is released
   * at the next purge. 0 or less: off, the purge releases nothing. Read at every purge (PurgeInactive), so a change
   * applies at the next one. Ours: Carbon has no idle purge.
   * @type {number}
   */
  @meta.setting({
    name: "resourceIdleRule",
    category: SettingCategory.RESOURCES,
    applies: SettingApplies.ALWAYS
  })
  static resourceIdleRule = 300;

  /**
   * Seconds of Blue frame time between idle purges. 0 or less: off, the purge does not run. Read at every tick
   * (Update), so a change applies from the next tick. Ours: Carbon has no idle purge.
   * @type {number}
   */
  @meta.setting({
    name: "resourceSweepInterval",
    category: SettingCategory.RESOURCES,
    applies: SettingApplies.ALWAYS
  })
  static resourceSweepInterval = 60;

  /**
   * The TriStorageFlags mask the idle purge passes to ReleaseResources.
   *
   * The default is TRISTORAGE_ALL, so an idle resource frees whatever it owns. TRISTORAGE_VIDEOMEMORY is
   * Carbon's device-reset mask (TriDevice.cpp:888): with it a texture the backend reports as managed memory,
   * which the stub and WebGL2 do, is unregistered by the purge without being freed. A resource in use is
   * never purged, whatever the mask: use renews it.
   *
   * Carbon has no idle purge; its two masks are for reset and for full release.
   *
   * @type {number}
   */
  static resourceSweepStorage = TriStorageFlags.TRISTORAGE_ALL;

  /** Maximum preparation attempts per tick, with round-robin fairness. */
  static resourcePrepareBudget = 32;

  /**
   * Seconds of Blue frame time a resource waits after a failed prepare before the tick tries it again, so a broken
   * resource does not re-run its prepare every frame.
   *
   * @type {number}
   */
  static resourcePrepareRetrySeconds = 1;

  /**
   * Registers a resource once per generation.
   *
   * Carbon: TriDevice::RegisterResource (trinity/trinity/TriDevice.cpp:1086-1090).
   * @adapted An array entry with the resource's generation replaces the native set, so a use registers without
   *   searching (no Set iteration on the per-frame path).
   * @param {Tr2DeviceResource} resource The resource.
   * @returns {void}
   */
  Add(resource)
  {
    const generation = resource._generation;
    if (resource._registeredGeneration === generation) return;
    resource._registeredGeneration = generation;
    this._resourcesRegistered.push(resource);
    this._registeredGenerations.push(generation);
    this.Pend(resource);
  }

  /**
   * Puts a registered resource on the tick's pending list, once per generation: a new registration, a use of one
   * that is not prepared (KeepAlive), or one whose prepare failed (Tr2DeviceResource.PrepareResources).
   *
   * Ours: Carbon prepares only on device creation and reset.
   * @param {Tr2DeviceResource} resource The resource.
   * @returns {void}
   */
  Pend(resource)
  {
    const generation = resource._generation;
    if (resource._registeredGeneration !== generation) return;
    if (this._resourcesPending.get(resource) !== generation) this._resourcesPending.set(resource, generation);
  }

  /**
   * Unregisters a resource, without releasing it.
   *
   * Carbon: TriDevice::UnregisterResource (trinity/trinity/TriDevice.cpp:1092-1104).
   * @adapted Advancing the generation leaves the entry stale instead of erasing it from a set, and leaves the
   *   resource unprepared.
   * @param {Tr2DeviceResource} resource The resource.
   * @returns {void}
   */
  Unregister(resource)
  {
    resource._state = Tr2DeviceResourceState.NONE;
    resource._generation++;
  }

  /**
   * Unregisters a resource, then has it release its device objects: the idle purge, and
   * `TriDevice.UnregisterResource`. It does not delete the resource; the resource frees what it owns.
   *
   * Ours: Carbon's holder deletes the resource, whose destructor frees what it owns. Unregistering first means a
   * release callback that renews the resource registers a new generation.
   * @param {Tr2DeviceResource} resource The resource.
   * @param {number} [storage] The TriStorageFlags mask to release.
   * @returns {void}
   */
  Remove(resource, storage = TriStorageFlags.TRISTORAGE_ALL)
  {
    this.Unregister(resource);
    resource.ReleaseResources(storage);
  }

  /**
   * Stamps a resource's use with the whole second of Blue frame time and registers it for tick preparation.
   *
   * Ours: Carbon's resource is registered from construction to destruction and has no use stamp. The stamp is a
   * whole second, a small integer, because this read sees every resource class: V8 boxes a double read from a field
   * through such a site, which at thousands of uses a frame was the frame's largest allocation.
   * @param {Tr2DeviceResource} resource The resource in use.
   * @returns {void}
   */
  KeepAlive(resource)
  {
    const second = Math.floor(this._device.activeTime / TICKS_PER_SECOND);
    if (resource._stamp !== second) resource._stamp = second;
    this.Add(resource);
    // A use of one that dropped back to NONE outside a prepare (a texture array's new element, a device release).
    if (resource._state !== Tr2DeviceResourceState.PREPARED) this.Pend(resource);
  }

  /**
   * The device tick's resource work: prepares pending registrations within the budget, then purges idle ones
   * once `resourceSweepInterval` has passed.
   *
   * Ours: Carbon prepares only on device creation and reset, and purges nothing.
   * @returns {void}
   */
  Update()
  {
    this._PreparePendingResources();

    const now = this._device.activeTime;
    const interval = CjsTriDeviceResources.resourceSweepInterval;
    if (interval > 0 && now - this._lastResourceSweep >= interval * TICKS_PER_SECOND)
    {
      this._lastResourceSweep = now;
      this.PurgeInactive();
    }
  }

  /**
   * Prepares pending registrations outside draw-time readiness checks, at most `resourcePrepareBudget` a tick,
   * round robin, retrying a failure after `resourcePrepareRetrySeconds`. A prepared or stale entry leaves the
   * pending list.
   *
   * Ours: bounded, retrying preparation supplements Carbon's device-reset walk (TriDevice.cpp:1038-1059).
   * @returns {void}
   */
  _PreparePendingResources()
  {
    if (!this._device.Tr2Renderer.IsResourceCreationAllowed()) return;
    const pending = this._resourcesPending;
    const count = pending.size, now = this._device.activeTime;
    const budget = CjsTriDeviceResources.resourcePrepareBudget;
    let visited = 0, attempts = 0;

    // Each visited entry leaves the front, and goes to the back while it still needs preparing: a round robin.
    for (const [ resource, generation ] of pending)
    {
      if (visited++ === count || attempts === budget) break;
      pending.delete(resource);

      // Prepared, or stale: it leaves.
      if (resource._generation !== generation || resource._state === Tr2DeviceResourceState.PREPARED) continue;

      if (!(now < resource._retryAt))
      {
        attempts++;
        let prepared = false;
        try { prepared = resource.PrepareResources() === true; }
        catch (error)
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Device resource preparation failed: %s", error.message);
        }
        // A callback may unregister the resource. Never resurrect it here.
        if (resource._generation !== generation) continue;
        resource._state = prepared ? Tr2DeviceResourceState.PREPARED : Tr2DeviceResourceState.NONE;
        resource._retryAt = prepared ? 0 : now + CjsTriDeviceResources.resourcePrepareRetrySeconds * TICKS_PER_SECOND;
        if (prepared) continue;
      }

      pending.set(resource, generation);
    }
  }

  /**
   * Removes every idle scene-content resource, releasing it by the `resourceSweepStorage` mask; infrastructure
   * (`_neverPurge`) is exempt.
   *
   * Ours: timer eviction supplements Carbon's explicit destruction and device reset.
   * @returns {void}
   */
  PurgeInactive()
  {
    const rule = CjsTriDeviceResources.resourceIdleRule;
    if (rule <= 0) return;
    const expiry = Math.floor(this._device.activeTime / TICKS_PER_SECOND) - rule;
    const storage = CjsTriDeviceResources.resourceSweepStorage;
    const registered = this.GetResourcesRegistered();
    for (let i = 0; i < registered.length; i++)
    {
      const resource = registered[i];
      if (resource._neverPurge || !(resource._stamp < expiry)) continue;
      this.Remove(resource, storage);
    }
    this.GetResourcesRegistered();
  }

  /**
   * The registered resources, compacting stale entries out of the registry as it lists them.
   *
   * Carbon: TriDevice::GetResourcesRegistered (trinity/trinity/TriDevice.cpp:1061-1065).
   * @adapted Returns a fresh array, so a caller may unregister while it walks; Carbon returns the set itself and
   *   defers removal while iterating (s_iteratingForRelease).
   * @returns {Tr2DeviceResource[]} The registered resources.
   */
  GetResourcesRegistered()
  {
    const resources = this._resourcesRegistered;
    const generations = this._registeredGenerations;
    const listed = [];
    let write = 0;
    for (let i = 0; i < resources.length; i++)
    {
      if (resources[i]._generation !== generations[i]) continue;
      resources[write] = resources[i];
      generations[write++] = generations[i];
      listed.push(resources[i]);
    }
    resources.length = write;
    generations.length = write;
    return listed;
  }

  /**
   * The effects, textures and geometry resMan stores, which a device release and prepare reach besides the registry.
   *
   * @adapted Carbon's register in their constructor and leave in their destructor, as every Tr2DeviceResource does
   *   (Tr2DeviceResource.cpp:10-18). Here resMan's store is the list of those alive, and resMan decides when one goes:
   *   they are not in the registry, so the idle purge never releases one that is in use.
   * @returns {Tr2DeviceResource[]} The stored resources that own device objects.
   */
  GetResourcesStored()
  {
    return blue.resMan.motherLode.GetValues().filter(resource => BeClasses.DynamicCast(resource, Tr2DeviceResource) !== null);
  }

  /** Stable identity for this internal, non-serializable helper. */
  static className = "CjsTriDeviceResources";

}
