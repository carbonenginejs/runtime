import { CjsGraphState } from "./graph/CjsGraphState.js";
import { ClassInfo } from "./ClassInfo.js";
import { BlueList } from "./BlueList.js";
import { BlueStructureList } from "./BlueStructureList.js";
import { BeClasses } from "./registry.js";
import { BlueClasses } from "./BlueClasses.js";
import { INotify } from "./interfaces/INotify.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";

// BlueClasses.cpp:19, :21: Carbon's pending-delete statistics, which it declares but has commented out; revived here
// (the scheduler's statistics entries).
const pendingDeletes = new CcpStaticStatisticsEntry("Blue/Classes/PendingDeletes", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of pending object deletes per frame");
const performedDeletes = new CcpStaticStatisticsEntry("Blue/Classes/PerformedDeletes", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of objects deleted per frame");
// Ours (a scheduler statistics entry): the pass's time each frame, which Carbon marks only
// with a zone (BlueClasses.cpp:520).
const pendingDeletesTime = new CcpStaticStatisticsEntry("Blue/Classes/PendingDeletesTime", true, CcpStatisticsType_t.CST_TIME, "Time the pending-delete pass took per frame");

/** @import { CjsBlue } from "../services/CjsBlue.js" */

/**
 * One removal from an owning member. A boundary limits the subsequent claims check to that trusted tree.
 * @typedef {object} CjsDestructItemOptions
 * @property {object} parent The holder.
 * @property {string} member The JavaScript member key.
 * @property {?object} item The current target, or null for an already absent link.
 * @property {number} [index] Known collection position or declared fixed element; a mismatch throws rather than searching elsewhere.
 * @property {object} [boundary] The exclusive tree within which remaining owners can exist.
 * @property {boolean} [skipNotify=false] Suppress scalar holder notification; native per-item list notification remains.
 */

/**
 * An object waiting to end.
 *
 * @typedef {object} CjsBlueDesManEntry
 * @property {object} object The object, marked PENDING.
 * @property {?CjsDestructItemOptions} options The removal arguments, for its OnDestruct.
 * @property {number} claimsWalk How many claims walks had begun when it was marked.
 * @property {?object} boundary A trusted exclusive claims root, or null for the scene-wide claims pass.
 */

/**
 * Queues removed objects for teardown. Carbon queues pending deletes after reference release and drains them from
 * BlueOS's frame pump (blue/src/BlueOS.cpp:763). JavaScript does not expose reference counts, so this manager marks a
 * removed object PENDING and waits for a claims walk that started after the mark to complete. `Claim` clears the mark
 * and removes the object from the queue. A pending-delete pass ends unclaimed objects subject to its time and
 * backlog limits. FinalDelete runs each native destructor body followed by its own member release. Residual
 * JavaScript cleanup stays in OnDestruct. Owners unregister their own resource links; this manager never calls resMan.
 * Blue's Tick calls this manager's Tick after the OS pump; it registers no tick.
 *
 * Modelled on: BlueClasses::ProcessPendingDeletes (blueexposure/BlueClasses.cpp:518-561)
 */
export class CjsBlueDesMan
{
  /**
   * The states an object's `__cjs.state` holds: the graph state's, one set for both.
   * @enum {number}
   */
  static State = CjsGraphState.State;

  /**
   * Milliseconds a pass may spend, as Carbon's `m_maxTimeForPendingDeletes` (1 ms, BlueClasses.cpp:241). Zero or
   * less is no limit. The scheduler sets it.
   * @type {number}
   */
  maxTimeForPendingDeletes = 1;

  /**
   * Above this many waiting, a pass keeps ending past its time, as Carbon's `m_maxPendingDeletes` (10000,
   * BlueClasses.cpp:242).
   * @type {number}
   */
  maxPendingDeletes = 10000;

  /**
   * The objects marked PENDING, one entry each, in the order they were marked. Each object's state holds its slot
   * (`pendingIndex`); an entry taken off leaves null in its slot until the pass compacts the list, so the order holds.
   * @type {Array<?CjsBlueDesManEntry>}
   */
  _pending = [];

  /**
   * How many entries the list holds, its nulls left out.
   * @type {number}
   */
  _pendingCount = 0;

  /**
   * How many scene-wide entries were marked since the last claims round began and still wait: the round's job,
   * which `GetClaimsWaiting` reports.
   * @type {number}
   */
  _waiting = 0;

  /**
   * When the first of those was marked, in `performance.now()` milliseconds.
   * @type {number}
   */
  _waitingSince = 0;

  /**
   * How many claims walks have begun.
   * @type {number}
   */
  _claimsWalksBegun = 0;

  /**
   * How many claims walks have gone whole over every scene.
   * @type {number}
   */
  _claimsWalksEnded = 0;

  /** Non-root native values have no __cjs field; remember their ending without retaining them. @type {WeakSet<object>} */
  _endedValues = new WeakSet();

  /** The scheduler, supplied by Blue composition: the claims walks run through it. @type {?import("../services/CjsBlueScheduler.js").CjsBlueScheduler} */
  _scheduler = null;

  /** Scene list supplied by Blue composition: the claims pass's roots. @type {?import("./CjsBlueScenes.js").CjsBlueScenes} */
  _scenes = null;

  /** Scoped claims visit descendants, never the supplied boundary itself. @type {?import("../services/CjsBlueTraversalPlan.js").CjsBlueTraversalPlan} */
  _claimsPlan = null;

  /**
   * Receives the services used by this manager; it neither constructs nor starts them.
   * @param {CjsBlue} blue The composed Blue services.
   * @returns {Promise<void>}
   */
  async Initialize(blue)
  {
    this._scheduler = blue.scheduler;
    this._scenes = blue.scenes;
    this._claimsPlan = blue.traversal.CreateClaimsPlan((object, parent) =>
    {
      if (parent !== null) this.Claim(object);
    });
  }

  /**
   * Removes an item through its holder's setter or native list door. Embedded values cannot be removed separately.
   * An item of a boundary member ends immediately; other owned targets wait for claims after the removal.
   * Modelled on: BlueSmartPtr assignment (blueexposure/include/BlueSmartPtr.h:118-132) and BlueList_Impl::Remove.
   * @adapted Scalar removal invokes the JavaScript setter directly so higher-level values conversion can delegate removal without recursion.
   * @adapted skipNotify suppresses only scalar notice for a caller that owns the final notification batch; clearing, release and native list notices remain.
   * @adapted Fixed element rows address their array storage while ownership and notification remain on the declaring parent (BlueUtil.cpp:70-82).
   * @adapted A list member that stores a plain JavaScript array has no BlueList Remove; its item is spliced out as an array member's is.
   * @param {CjsDestructItemOptions} options The exact link and optional claims boundary.
   * @returns {boolean} Whether the link was removed; resources leave their slots but are never queued or ended.
   * @throws {TypeError} For a member that cannot hold removable references, or a refused member write.
   * @throws {RangeError} When the supplied index does not hold this item.
   */
  DestructItem(options)
  {
    const { parent, member, item, index, boundary = null, skipNotify = false } = options;
    if (item === null) return false;
    const info = ClassInfo.exposeToBlue(parent.constructor);
    const mask = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
    const rows = info.GetAllObjectMembers(mask);
    const indexed = index !== undefined && rows.some(entry => entry.key === member && entry.index >= 0);
    const row = rows.find(entry => entry.key === member && entry.index === (indexed ? index : -1));
    if (row === undefined) throw new TypeError(`DestructItem: ${member} is not an object member.`);
    // This is the one place to change if embeds may ever end independently: holders currently expect them to exist.
    if (row.edgeKind === "embed") throw new TypeError("DestructItem cannot remove an embedded member.");
    const held = parent[member];
    if (row.index >= 0)
    {
      if (held[row.index] !== item) throw new RangeError("DestructItem index does not hold the supplied item.");
      held[row.index] = null;
    }
    else if (row.collection === null)
    {
      if (held !== item) return false;
      parent[member] = null;
    }
    else
    {
      if (row.collection !== "list" && row.collection !== "array") throw new TypeError(`DestructItem: ${member} is not an object list or array.`);
      // A list member may store a plain array in place of a BlueList; its item leaves as an array's does.
      const nativeList = row.collection === "list" && held.constructor !== Array;
      let position = index;
      if (position !== undefined)
      {
        if ((nativeList ? held.GetAt(position) : held[position]) !== item)
          throw new RangeError("DestructItem index does not hold the supplied item.");
      }
      else position = nativeList ? held.FindKey(item) : held.indexOf(item);
      if (position === -1) return false;
      if (nativeList) held.Remove(position);
      else held.splice(position, 1);
    }
    this.ReleaseChild(row, item, boundary, options);
    // BlueVariable.cpp:353-361 releases the old pointer during conversion, before BluePyWrap.cpp:937-952
    // tells INotify. A false/throwing notification therefore cannot cancel a successfully removed reference.
    if (row.collection === null && row.notify && !skipNotify)
    {
      const notify = BeClasses.QueryThisInterface(parent, INotify, parent.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (notify !== null && notify.OnModified(member) === false) throw new TypeError(member);
    }
    return true;
  }

  /**
   * Hands over a child its holder has let go: the slot no longer holds it, or is about to be written. A member that
   * owns it queues it to wait for claims, a boundary member ends it now, and a weak or not-owned member's child is
   * left alone. The caller writes the slot and notifies; this does neither. Carbon's smart pointer unlocks its old
   * target, which queues itself at zero (RootRefLock::destroy, blueexposure/include/BlueClass.h:147-155).
   * Modelled on: BlueSmartPtr assignment (blueexposure/include/BlueSmartPtr.h:118-132)
   * @param {import("./VarEntry.js").VarEntry} row The row that held it: the member's, or for
   *   an item, its list's or container's item row.
   * @param {object} child The child let go.
   * @param {?object} [boundary=null] DestructItem's claims boundary.
   * @param {?CjsDestructItemOptions} [options=null] DestructItem's removal arguments, for the child's OnDestruct.
   * @returns {void}
   */
  ReleaseChild(row, child, boundary = null, options = null)
  {
    if (row.notOwned || row.edgeKind === "weak") return;
    this._ReleaseValue(child, row.edgeKind, row.boundaries, boundary, options);
  }

  /**
   * Hands over an item let go by a BlueList that no member holds: a subclass that fixes its template's item type, such
   * as `SliceList` (`BlueList<IRoot>`, blueexposure/BluePyWrap.cpp:1186). Carbon's list releases the item through its
   * smart pointer, which queues the item once its count reaches zero (RootRefLock::destroy,
   * blueexposure/include/BlueClass.h:147-155); here the item waits for the claims walk, which decides, unless its
   * ending does nothing (`_ReleaseValue`). A list a member holds releases through `ReleaseChild` and that member's row.
   * Modelled on: RootRefLock::destroy (blueexposure/include/BlueClass.h:147-155)
   * @param {object} item The item the list let go.
   * @returns {void}
   */
  ReleaseListItem(item)
  {
    this._ReleaseValue(item, "ref", false, null);
  }

  /**
   * Runs C++ destruction in class-declaration order: each level's explicit body, its own members in reverse
   * order, then its bases. Embedded values end here; released pointers wait for the ordinary claims pass.
   * Carbon: RootRefLock::FinalDelete (blueexposure/include/BlueClass.h:157-161).
   * @adapted JavaScript retains ordered member declarations and executes their implicit release explicitly.
   * @param {object} object The object Carbon deletes outright, or whose pending release was confirmed.
   * @returns {boolean} Whether ending ran. Resources and objects already ended or held indefinitely do not end.
   */
  FinalDelete(object)
  {
    if (this._IsResource(object)) return false;
    if (object.__cjs != null && object.__cjs.state === CjsGraphState.State.PENDING) this.Claim(object);
    return this._FinalDelete(object, false, null);
  }

  /**
   * Executes the ordered release, carrying the caller's exclusive-tree context through owned members.
   * @param {object} object The object to end.
   * @param {boolean} immediate Whether reference descendants belong only to this ending tree.
   * @param {?object} boundary The root for any pending descendant's claims check.
   * @returns {boolean} Whether ending ran.
   */
  _FinalDelete(object, immediate, boundary)
  {
    const info = ClassInfo.exposeToBlue(object.constructor);
    const hasState = Object.hasOwn(object, "__cjs");
    const state = hasState ? object.__cjs ??= new CjsGraphState() : null;
    if (state !== null)
    {
      if (state.state === CjsGraphState.State.DESTRUCTED || state.state === CjsGraphState.State.INDESTRUCTIBLE) return false;
      state.state = CjsGraphState.State.DESTRUCTED;
    }
    else
    {
      if (this._endedValues.has(object)) return false;
      this._endedValues.add(object);
    }

    const teardown = info.compiled.teardown;
    for (const level of teardown.levels)
    {
      // These two native templates store their vector in the JavaScript Array itself, not a field.
      // BlueList_Impl's body clears it through Remove(-1), so capture at this level, after derived bodies, and release
      // each item with this ending's context before its bases.
      const listItems = level.owner.ctor === BlueList ? Array.from(object) : null;
      if (level.destructor !== null) level.destructor.call(object);
      for (const row of level.members) this._ReleaseMember(object, row, immediate, boundary);

      if (listItems !== null)
        for (let i = listItems.length - 1; i >= 0; i--) this._ReleaseValue(listItems[i], "ref", immediate, boundary);

      // BlueStructureList.h:439 owns a vector<T>; its empty body does not remove or notify.
      // Destroy the by-value records as implicit storage release, before the native base levels.
      if (level.owner.ctor === BlueStructureList)
      {
        for (let i = object.GetSize() - 1; i >= 0; i--) this._End(object.GetAt(i), null, immediate, boundary);
        object.length = 0;
      }
    }

    if (state !== null)
    {
      if (state.weak !== null) { state.weak.NotifyWeakRefs(object); state.weak = null; }
      if (state.wrapper !== null) { state.wrapper.Destroy(); state.wrapper = null; }
    }
    return true;
  }

  /**
   * Releases one physical storage field, never a property alias or an element exposure.
   * @param {object} owner The ending owner.
   * @param {import("./VarEntry.js").VarEntry} row Its own typed declaration.
   * @param {boolean} immediate Whether owned reference descendants end immediately.
   * @param {?object} boundary The root for a pending descendant's claims check.
   * @returns {void}
   */
  _ReleaseMember(owner, row, immediate, boundary)
  {
    if (row.edgeKind === null || row.edgeKind === "weak" || row.notOwned) return;
    const value = owner[row.key];
    if (value === null) return;
    immediate = immediate || row.boundaries;
    if (row.collection !== null)
    {
      if (row.collection === "list" && ClassInfo.findNearest(value.constructor) !== null)
      {
        this._End(value, null, immediate, boundary);
        owner[row.key] = null;
        return;
      }
      if (row.collection === "list" || row.collection === "array")
      {
        for (let i = value.length - 1; i >= 0; i--) this._ReleaseValue(value[i], row.edgeKind, immediate, boundary);
        value.length = 0;
      }
      else if (value instanceof Map)
      {
        for (const item of value.values()) this._ReleaseValue(item, row.edgeKind, immediate, boundary);
        value.clear();
      }
      else
      {
        for (const key of Object.keys(value))
        {
          this._ReleaseValue(value[key], row.edgeKind, immediate, boundary);
          delete value[key];
        }
      }
      return;
    }

    this._ReleaseValue(value, row.edgeKind, immediate, boundary);
    owner[row.key] = null;
  }

  /**
   * Ends a by-value member or hands a released pointer to the pending-delete queue. A released pointer whose ending
   * does nothing (`_endsEmpty`) ends at once with no walk, as a boundary member's child does. If another holder still
   * has it, that holder keeps plain data: the object owns nothing, holds no resource link, and no weak reference or
   * wrapper sees it end. It reads as ended from then on, so walks stop at it.
   * @param {?object} value Its stored value.
   * @param {string} edge The storage kind, embed or ref.
   * @param {boolean} immediate Whether owned references end immediately.
   * @param {?object} boundary The root for a pending target's claims check.
   * @param {?CjsDestructItemOptions} [options=null] Explicit removal arguments, or null for implicit member release.
   * @returns {void}
   */
  _ReleaseValue(value, edge, immediate, boundary, options = null)
  {
    if (value === null) return;
    if (edge === "embed")
    {
      // Raw native storage (a handle or typed math array) has no JavaScript class destructor.
      if (ClassInfo.findNearest(value.constructor) !== null) this._End(value, null, immediate, boundary);
    }
    else if (immediate || CjsBlueDesMan._endsEmpty(value)) this._End(value, options, immediate, boundary);
    else this._QueueDelete(value, options, boundary);
  }

  /**
   * Whether ending an object does nothing: its class's teardown is empty (`endsEmpty`, compiled with its record) and
   * no weak reference or script wrapper is registered on it.
   * @param {object} object A released pointer's target.
   * @returns {boolean} Whether it can end at once.
   */
  static _endsEmpty(object)
  {
    if (!ClassInfo.exposeToBlue(object.constructor).compiled.teardown.endsEmpty) return false;
    const state = object.__cjs;
    return state == null || (state.weak === null && state.wrapper === null);
  }

  /**
   * Ours: BlueAsyncRes, looked up by name once it is registered, when the desMan asks whether an object is a resource,
   * as layers.json keeps blue/exposure from importing blue/resman.
   *
   * @type {?Function}
   */
  _asyncResClass = null;

  /**
   * Ours: whether an object is a resource, a BlueAsyncRes, which its manager ends and the desMan never does.
   *
   * @param {object} object The object.
   * @returns {boolean} Whether it is a resource.
   */
  _IsResource(object)
  {
    if (this._asyncResClass === null)
    {
      // Exposure loaded without Blue's resource manager has no resources.
      const info = ClassInfo.getData("BlueAsyncRes");
      if (info === null) return false;
      this._asyncResClass = info.ctor;
    }
    return BeClasses.DynamicCast(object, this._asyncResClass) !== null;
  }

  /**
   * Records a released reference after its holder has let go. Shared members are not ended until claimed or checked.
   * @param {object} child The released target.
   * @param {?object} options Arguments retained for residual cleanup.
   * @param {?object} [boundary=null] A trusted exclusive claims root.
   * @returns {void}
   */
  _QueueDelete(child, options, boundary = null)
  {
    if (this._IsResource(child)) return;
    const state = child.__cjs ??= new CjsGraphState();
    if (state.state !== CjsGraphState.State.ACTIVE) return;
    state.state = CjsGraphState.State.PENDING;
    state.pendingIndex = this._pending.length;
    this._pendingCount++;
    this._pending.push({ object: child, options, boundary, claimsWalk: this._claimsWalksBegun });
    if (boundary === null && this._waiting++ === 0) this._waitingSince = performance.now();
  }

  /**
   * Takes a pending object's entry off the list in constant time, keeping the order: its slot holds null until the
   * pass compacts the list.
   * @param {CjsGraphState} state The state of an object the list holds.
   * @returns {void}
   */
  _Unqueue(state)
  {
    const entry = this._pending[state.pendingIndex];
    if (entry.boundary === null && entry.claimsWalk === this._claimsWalksBegun) this._waiting--;

    this._pending[state.pendingIndex] = null;
    state.pendingIndex = -1;
    this._pendingCount--;
  }

  /**
   * Closes the list's nulls up, keeping the order, and moves each entry's slot with it.
   * @returns {void}
   */
  _Compact()
  {
    const pending = this._pending;
    let kept = 0;

    for (let i = 0; i < pending.length; i++)
    {
      const entry = pending[i];
      if (entry === null) continue;
      entry.object.__cjs.pendingIndex = kept;
      pending[kept++] = entry;
    }
    pending.length = kept;
  }

  /**
   * Clears an object's pending mark and takes it off the list: a walk reached it, or a holder in a scene took it.
   * The manager trusts whoever calls this. An object in any other state is left alone; one never asked about, or of a
   * class with no state field (a plain value a list may hold), has no state and is ACTIVE.
   *
   * @param {object} object The object reached.
   * @returns {void}
   */
  Claim(object)
  {
    const state = object.__cjs;
    if (state == null || state.state !== CjsGraphState.State.PENDING) return;

    state.state = CjsGraphState.State.ACTIVE;
    this._Unqueue(state);
  }

  /**
   * Says that a claims walk over every scene begins. An object marked from now on waits for the next one: this walk
   * may already have passed where it went.
   *
   * @returns {void}
   */
  BeginClaimsWalk()
  {
    this._claimsWalksBegun++;
    this._waiting = 0;
  }

  /**
   * The claims round's job: how many scene-wide entries were marked since the last round began and still wait.
   * The scheduler reads it to decide when to start a round.
   *
   * @returns {number} The count.
   */
  GetClaimsWaiting()
  {
    return this._waiting;
  }

  /**
   * How long those have waited: since the first of them was marked, 0 when none waits. It is the first one's age even
   * when that one has been claimed and later ones still wait.
   *
   * @param {number} now The time, in `performance.now()` milliseconds.
   * @returns {number} Milliseconds.
   */
  GetClaimsWaitAge(now)
  {
    return this._waiting === 0 ? 0 : now - this._waitingSince;
  }

  /**
   * Says that the claims walk begun last has gone whole over every scene: everything marked before it began and
   * still marked may now end.
   *
   * @returns {void}
   */
  EndClaimsWalk()
  {
    this._claimsWalksEnded++;
  }

  /**
   * Marks an object to live the whole session. Only global managers call it; several may, and nothing resets it.
   *
   * @param {object} object The object.
   * @returns {void}
   */
  SetIndestructible(object)
  {
    (object.__cjs ??= new CjsGraphState()).state = CjsGraphState.State.INDESTRUCTIBLE;
  }

  /**
   * One frame: the pending deletes. The scheduler starts the claims round when it is due (`ProcessClaims`).
   * @adapted Carbon's pump calls BeClasses->ProcessPendingDeletes() after TickTickers (BlueOS.cpp:731, :763); here the library tick calls it after the pump.
   * @returns {void}
   */
  Tick()
  {
    this.ProcessPendingDeletes();
  }

  /**
   * The claims round: the scene list drops ended scenes, then the scheduler walks every scene whole between
   * BeginClaimsWalk and EndClaimsWalk. The scheduler starts it when its limits say the waiting entries are due
   * (`GetClaimsWaiting`, `GetClaimsWaitAge`). It is apart from ProcessPendingDeletes, so the walk does not spend that
   * pass's time; the walk is whole, never sliced. Carbon has no claims round, so the name is ours.
   *
   * @adapted Carbon has no claims pass: an object's reference count reaching 0 queues it (blueexposure/include/BlueClass.h:146-155).
   * @returns {void}
   */
  ProcessClaims()
  {
    this._scenes.Update();
    this.BeginClaimsWalk();
    this._scheduler.Run(this._claimsPlan, this._scenes);
    this.EndClaimsWalk();
  }

  /**
   * The pass: ends eligible objects in the order they were marked. Scene-wide entries wait for claims; scoped entries
   * run their own whole walk and can pass waiting scene-wide entries. It stops when
   * `maxTimeForPendingDeletes` has run out, unless more than `maxPendingDeletes` still wait; what it did not reach waits
   * for the next pass. As Carbon's, it ends at least one, and takes each object off the list before ending it
   * (BlueClasses.cpp:535-538), so one whose ending throws does not hold up the rest. It counts each object it ends
   * into `Blue/Classes/PerformedDeletes`, leaves what still waits in `Blue/Classes/PendingDeletes` (:546), and adds
   * its own time to `Blue/Classes/PendingDeletesTime`.
   *
   * @adapted Carbon ends its queue's objects, oldest first, within the same limits (BlueClasses.cpp:518-547); this
   *   waits for a completed scene-wide walk or runs a whole scoped claims walk, then calls OnDestruct and FinalDelete.
   *   An entry taken off leaves null until the pass compacts the list, so taking one off costs the same at any size.
   * @adapted Carbon counts PerformedDeletes as each object's memory is freed (BlueInternalFreeObject, :710); this
   *   counts the objects a pass ends, not those ended at once (a boundary, Destruct).
   * @adapted a budget of 0 or less is no time limit, still waiting for claims, as JavaScript has no reference count to
   *   tell that nothing else uses an object. Quirk (BlueClasses.cpp:522-525; Carbon known defect CE-394): Carbon's
   *   calls ProcessAllPendingDeletes and then, with no return, runs its timed loop over the list it emptied; with no
   *   ProcessAllPendingDeletes call here, the quirk has no site.
   * @returns {void}
   */
  ProcessPendingDeletes()
  {
    this._ProcessPendingDeletes(this.maxTimeForPendingDeletes);
  }

  /**
   * The pass, with its time limit given: ProcessPendingDeletes gives the desMan's, ProcessAllPendingDeletes none.
   * @param {number} maxTime Milliseconds the pass may spend; zero or less is no limit.
   * @returns {number} How many objects it ended.
   */
  _ProcessPendingDeletes(maxTime)
  {
    const pending = this._pending;
    let ended = 0;
    // Carbon times the loop with a BeTimer (BlueClasses.cpp:527) on core's CcpGetTimestamp. blue/exposure sits below
    // the Blue services, so the host clock is read here, not through BlueOS.monotonic().
    const start = performance.now();

    let index = 0;
    while (index < pending.length)
    {
      const entry = pending[index++];
      if (entry === null || (entry.boundary === null && entry.claimsWalk >= this._claimsWalksEnded)) continue;

      // A scoped walk can claim this entry.
      if (entry.boundary !== null) this._ClaimBoundary(entry.boundary);
      if (pending[index - 1] !== entry) continue;

      // An entry whose object ended or became indestructible meanwhile goes too, unended.
      const state = entry.object.__cjs;
      this._Unqueue(state);
      if (state.state === CjsGraphState.State.PENDING)
      {
        state.state = CjsGraphState.State.ACTIVE;
        if (this._End(entry.object, entry.options, false, entry.boundary))
        {
          performedDeletes.Inc();
          ended++;
        }
      }

      if (maxTime > 0 && this._pendingCount < this.maxPendingDeletes && performance.now() - start > maxTime) break;
    }

    if (this._pendingCount < pending.length) this._Compact();
    pendingDeletes.Set(this._pendingCount);
    pendingDeletesTime.Add__double((performance.now() - start) / 1000);
    return ended;
  }

  /**
   * `ProcessAllPendingDeletes` (blueexposure/BlueClasses.cpp:549-560): ends every pending object nothing claims, with
   * no time limit, and what ending them hands over. Carbon's list holds only objects whose reference count reached
   * zero: destroy() asserts no lock is left before BlueAddPendingDelete queues the object
   * (blueexposure/include/BlueClass.h:146-155, BlueClasses.cpp:730-750). So its loop FinalDeletes each one with no
   * check, and drains in the same loop the members those deletes release.
   *
   * @adapted JavaScript has no reference count: an entry is known unclaimed only after a claims walk that began after
   *   its mark. So each round walks the claims (`ProcessClaims`) and then runs the pass with no time limit, and the
   *   rounds repeat while a pass ends something, as an ended object hands its owned members to the list to wait for
   *   the next walk. A claimed object stays live, and nothing unclaimed is left waiting.
   * @adapted each object's residual OnDestruct runs before its FinalDelete, as in the pass.
   * @returns {void}
   */
  ProcessAllPendingDeletes()
  {
    while (this._pendingCount > 0)
    {
      this.ProcessClaims();
      if (this._ProcessPendingDeletes(0) === 0) break;
    }
  }

  /**
   * Runs the existing claims plan whole inside a caller-supplied exclusive tree. It is not a scene-wide epoch.
   * @param {object} boundary The trusted root.
   * @returns {void}
   */
  _ClaimBoundary(boundary)
  {
    this._scheduler.Run(this._claimsPlan, [ boundary ]);
  }

  /**
   * Runs residual JavaScript cleanup before the ordered native/member ending. A pending object is ACTIVE again
   * while OnDestruct runs; an exception leaves it ACTIVE. An embedded native value need not have state.
   * Only two things keep an object from ending (see ICjsGraphRoot#Destruct): a resource and a manager's
   * INDESTRUCTIBLE object, both skipped below.
   * @param {object} object The object.
   * @param {?CjsDestructItemOptions} options What it was handed over with.
   * @param {boolean} [immediate=false] Whether owned reference descendants are exclusive to this ending tree.
   * @param {?object} [boundary=null] The claims root for pending descendants.
   * @returns {boolean} Whether the object ended.
   */
  _End(object, options, immediate = false, boundary = null)
  {
    if (this._IsResource(object)) return false;
    const state = object.__cjs;
    if (state != null)
    {
      if (state.state === CjsGraphState.State.DESTRUCTED || state.state === CjsGraphState.State.INDESTRUCTIBLE) return false;
      if (state.state === CjsGraphState.State.PENDING) this.Claim(object);
    }
    else if (this._endedValues.has(object)) return false;
    const info = ClassInfo.exposeToBlue(object.constructor);
    if (info.compiled.teardown.onDestruct) object.OnDestruct(options);
    return this._FinalDelete(object, immediate, boundary);
  }
}
