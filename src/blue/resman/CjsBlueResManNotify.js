import { assertNonNegativeNumber } from "#utils/validation";
import { CjsGraphState } from "#exposure/graph/CjsGraphState";

/**
 * Tracks which owners listen to which resources, and dispatches their cached-data callbacks.
 *
 *   A link is an owner and a resource, as Carbon's AddNotifyTarget takes only the
 *   owner. Where the owner holds the resource is its own business: expiry calls
 *   RemoveCachedData and trusts the owner to clear its slots and derived data.
 *
 *   Expiry drops resources, never paths: a path is part of an object's values.
 *   The owner clears its own reference through RemoveCachedData, beside Carbon's
 *   ReleaseCachedData and RebuildCachedData (IBlueAsyncResNotifyTarget,
 *   blue/include/BlueAsyncRes.h:23-28), and reloads at use. An expired Map slot
 *   keeps its key with a null value, as Carbon's m_secondaryGrannyRes holds a path
 *   with nullptr (Tr2GrannyAnimation.cpp:1274).
 *
 * Native review: BlueAsyncRes.h:23-56 and BlueAsyncRes.cpp:261-368 provide
 * per-resource callbacks; MotherLode.cpp:329-401 handles native last-reference
 * lifetime. BlueResMan.h and IBlueResMan.h have no owner/resource link registry.
 * Native notification methods stay on BlueAsyncRes; this is the browser tracking
 * mechanism exposed as resMan.notify, not another native type.
 *
 * Only BlueAsyncRes uses it, as TriDevice's registration is used only by device
 * resources. An owner never calls resMan.notify; it calls the resource, so what
 * sits behind that API can change without touching owners:
 * `res.AddNotifyTarget(this)`, `res.IsGood(this)` to renew, and
 * `res.RemoveNotifyTarget(this)`, in its `_Destructor` where Carbon's destructor
 * makes that call.
 *
 * JavaScript has no deterministic destructor or last-reference notification. One helper belongs to each BlueResMan; the helper reads activity time and link expiry from its owning manager. It owns links, not resource loading or eviction. Explicit owner teardown still unregisters immediately.
 */
export class CjsBlueResManNotify
{

  /** Owning manager supplies the activity clock and link expiry. */
  _resMan = null;

  /** Persistent owner/resource links, compacted during Update. */
  _targets = [];

  /** Resource index, so dispatch and Clear(resource) never scan every link. */
  _targetsByResource = new Map();

  /**
   * Retains the owning manager for activity time and expiry policy.
   * @implemented
   * @param {BlueResMan} resMan Owning resource manager.
   */
  constructor(resMan)
  {
    this._resMan = resMan;
  }

  /**
   * Registers an owner for a resource's cached-data callbacks and rebuilds at once if prepared.
   * Registering an owner that is already registered renews its link.
   *
   * Carbon: BlueAsyncRes::AddNotifyTarget (blue/src/BlueAsyncRes.cpp:261-290).
   * @adapted Links live on the manager and expire because JavaScript cannot
   *   guarantee native destructor unregistration. Explicit teardown must still
   *   remove them. Revisit manager ownership once OnDestruct is guaranteed. A
   *   repeated Add renews the link; Carbon asserts on it (cpp:265-273). The owner
   *   keeps its links on its graph state (`CjsGraphState.resourceLinks`), where
   *   KeepAlive renews them; each names the manager that made it, and a manager
   *   reads only its own.
   * @param {object} owner Owner implementing Carbon's two cached-data handlers and RemoveCachedData.
   * @param {BlueAsyncRes} resource Resource the owner holds.
   * @returns {void}
   */
  Add(owner, resource)
  {
    const state = owner.__cjs ??= new CjsGraphState();
    const links = state.resourceLinks ??= [];
    const now = this._Now();

    for (let i = 0; i < links.length; i++)
    {
      if (links[i].resource === resource && links[i].notify === this)
      {
        links[i].lastUsed = now;
        return;
      }
    }

    const entry = { owner, resource, notify: this, lastUsed: now, active: true };
    links.push(entry);
    this._targets.push(entry);

    const byResource = this._targetsByResource.get(resource);
    if (byResource)
    {
      byResource.push(entry);
    }
    else
    {
      this._targetsByResource.set(resource, [ entry ]);
    }

    if (resource.IsPrepared())
    {
      owner.RebuildCachedData(resource);
    }
  }

  /**
   * Removes the link between an owner and a resource.
   *
   * Carbon: BlueAsyncRes::RemoveNotifyTarget (blue/src/BlueAsyncRes.cpp:292-347).
   * @adapted Manager ownership replaces the native per-resource target list.
   * @param {object} owner Owner replacing or destroying its resource slot.
   * @param {BlueAsyncRes} resource Previously held resource.
   * @returns {void}
   */
  Remove(owner, resource)
  {
    const state = owner.__cjs;
    if (state == null || state.resourceLinks === null) return;

    const links = state.resourceLinks;
    for (let i = 0; i < links.length; i++)
    {
      if (links[i].resource === resource && links[i].notify === this)
      {
        this._RemoveLink(links[i]);
        return;
      }
    }
  }

  /**
   * Renews an owner's link to a resource without allocating: a scan of the owner's few links on its graph state.
   *
   * Per-target activity replaces native destructor certainty.
   *
   * @implemented
   * @param {object} owner Resource user.
   * @param {BlueAsyncRes} resource Resource being used.
   * @returns {boolean} Whether a registered link was renewed.
   */
  KeepAlive(owner, resource)
  {
    const state = owner.__cjs;
    if (state == null || state.resourceLinks === null) return false;

    const links = state.resourceLinks;
    for (let i = 0; i < links.length; i++)
    {
      if (links[i].resource === resource && links[i].notify === this)
      {
        links[i].lastUsed = this._Now();
        return true;
      }
    }
    return false;
  }

  /**
   * Whether any owner holds a link to a resource.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource to ask about.
   * @returns {boolean} Whether a link exists.
   */
  HasOwner(resource)
  {
    return this._targetsByResource.has(resource);
  }

  /**
   * Returns a detached diagnostic snapshot of links for an owner.
   *
   * Debugging manager-owned retention without exposing mutable link records.
   *
   * @implemented
   * @param {object} owner Owner to inspect.
   * @returns {object[]} Its active resource links.
   */
  GetByOwner(owner)
  {
    return this._targets.filter(entry => entry.active && entry.owner === owner)
      .map(entry => ({ owner: entry.owner, resource: entry.resource, lastUsed: entry.lastUsed }));
  }

  /**
   * Returns a detached diagnostic snapshot of links for a resource.
   *
   * Debugging manager-owned retention without exposing mutable link records.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource to inspect.
   * @returns {object[]} Its active owner links.
   */
  GetByResource(resource)
  {
    return (this._targetsByResource.get(resource) ?? [])
      .map(entry => ({ owner: entry.owner, resource: entry.resource, lastUsed: entry.lastUsed }));
  }

  /**
   * Removes an indexed link before callbacks can re-enter its owner's setter.
   *
   * A removed record releases its strong references before array compaction.
   *
   * @implemented
   * @param {object} entry Active link.
   * @returns {void}
   */
  _RemoveLink(entry)
  {
    if (!entry.active)
    {
      return;
    }

    const links = entry.owner.__cjs.resourceLinks;
    links.splice(links.indexOf(entry), 1);

    const byResource = this._targetsByResource.get(entry.resource);
    byResource.splice(byResource.indexOf(entry), 1);
    if (!byResource.length)
    {
      this._targetsByResource.delete(entry.resource);
    }

    entry.active = false;
    entry.owner = entry.resource = entry.notify = null;
  }

  /**
   * Releases an expired link and has its owner let go of the resource.
   *
   * Carbon never expires a resource, so it has no RemoveCachedData. Explicit teardown removes links; expiry is the safety net. An ended owner receives no callback. A live or pending owner clears its own slots and derived data.
   *
   * @implemented
   * @param {object} entry Link to expire.
   * @returns {void}
   * @throws {Error} Propagates an owner's callback failure immediately.
   */
  _ExpireLink(entry)
  {
    const owner = entry.owner;
    const resource = entry.resource;
    this.Remove(owner, resource);
    if (!owner.IsDestructed()) owner.RemoveCachedData(resource);
  }

  /**
   * Drops ended owners and expires unrenewed links independently of whether their resource is busy.
   *
   * JavaScript has no reliable native last-reference/destructor signal.
   *
   * @implemented
   * @param {number|null} [now=null] Explicit sweep timestamp, otherwise the manager activity clock.
   * @returns {void}
   * @throws {Error} Propagates an owner's callback failure immediately.
   */
  Update(now = null)
  {
    const time = now ?? this._Now();
    const seconds = this._resMan.GetLinkExpirySeconds();
    // A computed expiry is a positive limit or Infinity (no limit); only a host-set one needs checking.
    if (this._resMan.linkExpirySeconds !== null) assertNonNegativeNumber(seconds, "BlueResMan linkExpirySeconds");

    const expiry = time - seconds * 1000;
    const entries = this._targets;
    const count = entries.length;
    for (let i = 0; i < count; i++)
    {
      const entry = entries[i];
      if (entry.active && (entry.owner.IsDestructed() || entry.lastUsed < expiry))
      {
        this._ExpireLink(entry);
      }
    }

    let kept = 0;
    for (let i = 0; i < entries.length; i++)
    {
      if (entries[i].active)
      {
        entries[kept++] = entries[i];
      }
    }

    entries.length = kept;
  }

  /**
   * Rebuilds registered owners after a successful resource preparation.
   * Carbon: BlueAsyncRes::NotifyRebuildCachedData (blue/src/BlueAsyncRes.cpp:354-360).
   * @adapted The manager owns the links instead of the resource.
   * @param {BlueAsyncRes} resource Prepared resource.
   * @returns {void}
   */
  RebuildCachedData(resource)
  {
    this._Notify(resource, true);
  }

  /**
   * Releases registered owners' derived data before reload or after failure.
   * Carbon: BlueAsyncRes::NotifyReleaseCachedData (blue/src/BlueAsyncRes.cpp:362-368).
   * @adapted Links remain registered for the next completed attempt.
   * @param {BlueAsyncRes} resource Resource losing its prepared data.
   * @returns {void}
   */
  ReleaseCachedData(resource)
  {
    this._Notify(resource, false);
  }

  /**
   * Dispatches a stable notification walk, once per owner of the resource.
   *
   * Revisit aliveness checks once Destruct exists. Until explicit teardown removes a dead owner's links, the manager retains it until the link expires.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose state changed.
   * @param {boolean} prepared True for rebuild, false for release.
   * @returns {void}
   * @throws {Error} Propagates an owner's callback failure immediately.
   */
  _Notify(resource, prepared)
  {
    const indexed = this._targetsByResource.get(resource);
    if (!indexed)
    {
      return;
    }

    const entries = indexed.slice();
    for (let i = 0; i < entries.length; i++)
    {
      const entry = entries[i];
      if (!entry.active)
      {
        continue;
      }

      const owner = entry.owner;
      if (prepared)
      {
        owner.RebuildCachedData(resource);
      }
      else
      {
        owner.ReleaseCachedData(resource);
      }
    }
  }

  /**
   * Has every owner of one resource let go of it, or every owner during manager teardown.
   * @implemented
   * @param {BlueAsyncRes|null} [resource=null] Resource to detach; null clears every link.
   * @returns {void}
   * @throws {Error} Propagates an owner's callback failure immediately.
   */
  Clear(resource = null)
  {
    const links = resource === null
      ? this._targets.slice()
      : (this._targetsByResource.get(resource) ?? []).slice();
    for (let i = 0; i < links.length; i++)
    {
      if (links[i].active)
      {
        this._ExpireLink(links[i]);
      }
    }

    if (resource === null)
    {
      this._targets.length = 0;
    }
  }

  /**
   * The one clock for link times: the manager's per-tick time, or a direct read
   * before its first tick.
   * @implemented
   * @returns {number} Current activity time in milliseconds.
   */
  _Now()
  {
    return this._resMan.activityTime || this._resMan.motherLode.GetActivityTime();
  }

  /** Stable identity for this internal, non-serializable helper. */
  static className = "CjsBlueResManNotify";

}
