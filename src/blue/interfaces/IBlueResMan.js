import { IRoot } from "#exposure/IRoot";
// Source: blue/include/IBlueResMan.h
//
// The resource manager as its CONSUMERS see it. Carbon publishes this
// interface and the extern `BeResMan` that points at one (`:135`); the
// implementation, `BlueResMan`, is never visible outside blue. Trinity takes
// this one header through `StdAfx.h:54` and calls it at 94 sites.
//
// That split is the point. `BlueResMan` has 68 public methods - configuration,
// queue driving, diagnostics and internals alongside the verbs a caller
// actually uses - and publishing all of it to everybody is why nothing can
// tell which methods are the interface. Twenty-one are.
//
// The narrow and wide forms (`GetResource` / `GetResourceW`, `SaveObject` /
// `SaveObjectW`, and `LoadObject`'s `const char*` / `const wchar_t*`
// overloads) are identical in JavaScript, whose strings carry no encoding;
// every one exists, and one forwards to the other.
import { meta } from "#schema";
import { exposure as be } from "#be";

/** `BlueResManQueue` - the queues the manager runs work on. */
export const BlueResManQueue = Object.freeze({
  BRMQ_MAIN: 0,
  BRMQ_BACKGROUND: 1,
  BRMQ_COUNT: 2
});

/** `IBlueResMan` - the resource manager a consumer sees, per blue/include/IBlueResMan.h. */
export class IBlueResMan extends IRoot
{
  /**
   * `GetResource( const std::string& path, const std::string& ex, const Be::IID& iid,
   * void** resource, IBlueResManNotifications* notifications = nullptr )` - the
   * resource at this path, created or taken from the cache. Carbon writes the
   * resource to its `resource` output parameter and returns whether it did;
   * the output parameter is the return value here.
   *
   * Adapted: a resource-options object carries Carbon's `ex` and the
   * requested interface (`iid`) with the browser's own request settings.
   * `notifications` stays its own argument with Carbon's default.
   *
   * @abstract
   * @param {string} _path Resource path.
   * @param {object} [_options] Resource options.
   * @param {IBlueResManNotifications|null} [_notifications=null] Told whether the resource came from the cache or was created.
   * @returns {*} The resource.
   * @carbon
   */
  GetResource(_path, _options, _notifications = null) {}

  /**
   * `GetResourceW` - `GetResource` for a wide-character path; identical in
   * JavaScript.
   *
   * @abstract
   * @param {string} _path Resource path.
   * @param {object} [_options] Resource options, as `GetResource`.
   * @param {IBlueResManNotifications|null} [_notifications=null] As `GetResource`.
   * @returns {*} The resource.
   * @carbon
   */
  GetResourceW(_path, _options, _notifications = null) {}

  /**
   * `LoadObject( const char* name, Be::LOADOBJECT_INIT_FLAG init = Be::LDOBJ_INITIALIZE )`
   * - an object built from a blue or red file, chosen by extension.
   *
   * @abstract
   * @param {string} _path Object file path.
   * @param {number} [_init] `Be::LOADOBJECT_INIT_FLAG` (`LOADOBJECT_INIT_FLAG`, `#consts/blue`).
   * @param {object} [_options] Ours, after Carbon's: identity, source, format, loader and queue options.
   * @returns {*} The object.
   * @carbon
   */
  LoadObject(_path, _init, _options) {}

  /**
   * `LoadObject( const wchar_t* name, Be::LOADOBJECT_INIT_FLAG init = Be::LDOBJ_INITIALIZE )`
   * - `LoadObject` for a wide-character path; identical in JavaScript.
   *
   * @abstract
   * @param {string} _path Object file path.
   * @param {number} [_init] As `LoadObject`.
   * @param {object} [_options] As `LoadObject`.
   * @returns {*} The object.
   * @carbon
   */
  LoadObject__WChars(_path, _init, _options) {}

  /**
   * `SaveObject( IRoot* obj, const char* name )` - write an object to a blue or
   * red file, chosen by extension.
   *
   * @abstract
   * @param {object} _object The object.
   * @param {string} _path File path.
   * @returns {boolean} Whether it was written.
   * @carbon
   */
  SaveObject(_object, _path) {}

  /**
   * `SaveObjectW( IRoot* obj, const wchar_t* name )` - `SaveObject` for a
   * wide-character path; identical in JavaScript.
   *
   * @abstract
   * @param {object} _object The object.
   * @param {string} _path File path.
   * @returns {boolean} Whether it was written.
   * @carbon
   */
  SaveObjectW(_object, _path) {}

  /**
   * `IsOnMainThread` - whether the caller shares the main-thread queue's thread.
   *
   * @abstract
   * @carbon
   */
  IsOnMainThread() {}

  /**
   * `AddToQueue` - queue a callback on one of the manager's queues. Carbon
   * writes the request id to its `id` output parameter; the output parameter
   * is the return value here.
   *
   * @abstract
   * @param {*} _queue The queue.
   * @param {Function} _callback The callback.
   * @param {*} _context The callback's context.
   * @param {number} _flags `IBlueCallbackMan` flags.
   * @returns {number} The request id.
   * @carbon
   */
  AddToQueue(_queue, _callback, _context, _flags) {}

  /**
   * `CancelFromQueue` - cancel a previously queued callback.
   *
   * @abstract
   * @param {number} _queue `BlueResManQueue`.
   * @param {number} _id The request id `AddToQueue` returned.
   * @carbon
   */
  CancelFromQueue(_queue, _id) {}

  /**
   * `GetNextIdForQueue` - the id a queue would issue next, so a caller can tell whether anything was added.
   *
   * @abstract
   * @param {number} _queue `BlueResManQueue`.
   * @carbon
   */
  GetNextIdForQueue(_queue) {}

  /**
   * `PumpMainThreadQueue` - run one main-thread item; false when the queue was empty.
   *
   * @abstract
   * @carbon
   */
  PumpMainThreadQueue() {}

  /**
   * `PauseQueue` - stop a queue running work.
   *
   * @abstract
   * @param {number} _queue `BlueResManQueue`.
   * @carbon
   */
  PauseQueue(_queue) {}

  /**
   * `ResumeQueue` - let a paused queue run again.
   *
   * @abstract
   * @param {number} _queue `BlueResManQueue`.
   * @carbon
   */
  ResumeQueue(_queue) {}

  /**
   * `SetUrgentResourceLoads` - mark subsequent loads urgent.
   *
   * @abstract
   * @param {boolean} _urgent Whether subsequent loads are urgent.
   * @carbon
   */
  SetUrgentResourceLoads(_urgent) {}

  /**
   * `IsUrgentResourceLoads` - whether loads are currently marked urgent.
   *
   * @abstract
   * @carbon
   */
  IsUrgentResourceLoads() {}

  /**
   * `ReserveBackgroundLoadMemory` - claim background-load memory, blocking while over budget.
   *
   * @abstract
   * @param {number} _size Bytes to claim.
   * @carbon
   */
  ReserveBackgroundLoadMemory(_size) {}

  /**
   * `ReleaseBackgroundLoadMemory` - return claimed background-load memory.
   *
   * @abstract
   * @param {number} _size Bytes to return.
   * @carbon
   */
  ReleaseBackgroundLoadMemory(_size) {}

  /**
   * `GetPendingLoads` - how many loads have not finished.
   *
   * @abstract
   * @carbon
   */
  GetPendingLoads() {}

  /**
   * `GetPendingPrepares` - how many prepares have not finished.
   *
   * @abstract
   * @carbon
   */
  GetPendingPrepares() {}

  /**
   * `RegisterResourceConstructor` - bind a `dynamic:/<name>` factory, as the gradient and colour textures do for themselves.
   *
   * @abstract
   * @param {string} _name The `<name>` of `dynamic:/<name>` paths.
   * @param {object} _constructor An object implementing IBlueDynamicResourceConstructor.
   * @carbon
   */
  RegisterResourceConstructor(_name, _constructor) {}

  /**
   * `UnregisterResourceConstructor` - remove a `dynamic:/<name>` factory.
   *
   * @abstract
   * @param {string} _name The `<name>` of `dynamic:/<name>` paths.
   * @carbon
   */
  UnregisterResourceConstructor(_name) {}

  /** BlueResManQueue (IBlueResMan.h:12) */
  static Queue = BlueResManQueue;
}

for (const method of [
  "GetResource", "GetResourceW", "LoadObject", "LoadObject__WChars", "SaveObject", "SaveObjectW",
  "IsOnMainThread", "AddToQueue", "CancelFromQueue",
  "GetNextIdForQueue", "PumpMainThreadQueue", "PauseQueue", "ResumeQueue", "SetUrgentResourceLoads",
  "IsUrgentResourceLoads", "ReserveBackgroundLoadMemory", "ReleaseBackgroundLoadMemory",
  "GetPendingLoads", "GetPendingPrepares", "RegisterResourceConstructor", "UnregisterResourceConstructor"
])
{
  meta.decorateMethod(IBlueResMan, method, meta.abstract);
}

be.interface("IBlueResMan")(IBlueResMan);
