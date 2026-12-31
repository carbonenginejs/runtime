import { CjsGraphState } from "#exposure/graph/CjsGraphState";
import { CjsBlueTraversalWalk } from "./CjsBlueTraversalWalk.js";
import { BlueOS } from "./BlueOS.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";

// The scheduler's own costs (ours), reset each frame.
const wholeWalkTime = new CcpStaticStatisticsEntry("Blue/scheduler/wholeWalkTime", true, CcpStatisticsType_t.CST_TIME,
  "Time spent this frame in whole walks: Run's (the desMan's claims) and queued keep-alive roots.");
const wholeWalks = new CcpStaticStatisticsEntry("Blue/scheduler/wholeWalks", true, CcpStatisticsType_t.CST_COUNTER_LOW,
  "Roots walked whole this frame.");

/**
 * A manager whose budget member the scheduler sets.
 *
 * @typedef {object} CjsBlueSchedulerManager
 * @property {object} manager The manager.
 * @property {string} member The manager's own budget member.
 * @property {number} slice The manager's own slice of the frame, in milliseconds; above 0.
 * @property {number} unit Milliseconds in one unit of `member`: 1 for a member in milliseconds, 1000 for seconds.
 */

/**
 * A manager whose claims round the scheduler starts when the waiting entries are due.
 * @typedef {object} CjsBlueSchedulerClaims
 * @property {object} manager The manager, which reports `GetClaimsWaiting` and `GetClaimsWaitAge` and runs `ProcessClaims`.
 * @property {number} maxWait Milliseconds the oldest waiting entry may wait before a round starts.
 * @property {number} maxWaiting How many may wait before a round starts.
 */

/**
 * A manager's job the scheduler runs once a frame.
 * @typedef {object} CjsBlueSchedulerJob
 * @property {object} manager The manager.
 * @property {string} method The method it runs, with no arguments.
 */

/**
 * A manager whose automatic purge the scheduler runs every `interval` milliseconds of the manager's purge clock.
 * @typedef {object} CjsBlueSchedulerPurge
 * @property {object} manager The manager, which reports `IsAutoPurgeEnabled` and `GetAutoPurgeTime` and runs
 *   `RunAutoPurge`.
 * @property {number} interval Milliseconds between sweeps; 0 or less, or Infinity: none.
 * @property {?number} last The purge clock's time at the last sweep, or null before the first.
 */

/**
 * A walk that runs in the scheduler's own time.
 *
 * @typedef {object} CjsBlueSchedulerWalk
 * @property {CjsBlueWalkPlan} plan The walk's plan.
 * @property {Iterable<object>} roots The roots a pass walks, read again at the start of each pass.
 * @property {number} slice The most of the frame the walk may take, in milliseconds: the ceiling on its share.
 * @property {number} deadline Milliseconds a pass is spread over, from when it began. A pass not done by then is
 *   forced; the next pass begins only once it has run.
 * @property {number} share The milliseconds of its slice the walk's pass may take this frame (`_Share`).
 * @property {number} used Milliseconds the walk has spent this frame.
 * @property {number} passStart When the walk's current pass began, or the walk was added, in `BlueOS.monotonic()`
 *   milliseconds.
 * @property {number} passes Passes the walk has completed.
 * @property {number} passCount Objects the current pass has reached.
 * @property {number} passUsed Milliseconds the current pass has taken.
 * @property {number} lastCount Objects the last completed pass reached; 0 before one has.
 * @property {number} lastUsed Milliseconds the last completed pass took.
 * @property {CjsBlueTraversalWalk} walk The walk of the root it is on, resumed frame to frame.
 * @property {?Array<object>} pass The roots of the current pass, or null between passes.
 * @property {number} index The current pass's root being walked.
 * @property {boolean} started Whether `walk` has started on that root.
 * @property {CcpStaticStatisticsEntry} time `Blue/scheduler/<name>/time`: milliseconds the walk ran this frame.
 * @property {CcpStaticStatisticsEntry} objects `Blue/scheduler/<name>/objects`: objects it reached this frame.
 */

/**
 * What the scheduler reads from a walk plan; blue.traversal owns plans, and a merged plan is resumable only if
 * all the plans merged into it are.
 *
 * @typedef {object} CjsBlueWalkPlan
 * @property {boolean} resumable Whether the walk may stop and carry on in a later frame; false by default.
 */

/**
 * Allocates frame time for managers and object walks. Carbon's BlueOS pump ticks managers that spend their own
 * time slices. The scheduler writes each registered manager's slice to its existing budget member at frame start
 * and counts reported time over that slice against the walks. Blue's Tick starts each frame with Tick. The desMan is
 * a manager, and its claims walks run through `Run`; nothing reports usage yet. The walks
 * share a time allowance whose
 * initial value is `max(0, walks' slices - overrun so far this frame)`. Each walk can spend up to what is left of its
 * share from the shared balance. A whole walk runs when the root's last walk
 * cost, kept in the root's `__cjs`, fits; a resumable one while anything is left. Each walk spreads a pass over its
 * deadline: its share each frame keeps the pass where one the size of the last would be, so a small pass ends near
 * the deadline rather than in a few frames, and its slice is only the ceiling. No pass begins before the last one's
 * deadline has run. A pass still running at its deadline is forced until it completes.
 *
 * Modelled on: BlueOS::PumpOSInternal (blue/src/BlueOS.cpp:647-779)
 */
export class CjsBlueScheduler
{
  /**
   * The walker, supplied by Blue's composition.
   * @type {?import("./CjsBlueTraversal.js").CjsBlueTraversal}
   */
  traversal = null;

  /**
   * The managers, in the order they were added.
   * @type {CjsBlueSchedulerManager[]}
   */
  _managers = [];

  /**
   * The managers whose claims rounds it starts.
   * @type {CjsBlueSchedulerClaims[]}
   */
  _claims = [];

  /**
   * The managers' jobs it runs once a frame, in the order they were added.
   * @type {CjsBlueSchedulerJob[]}
   */
  _jobs = [];

  /**
   * The managers whose automatic purge it runs.
   * @type {CjsBlueSchedulerPurge[]}
   */
  _purges = [];

  /**
   * The walks, in the order they were added.
   * @type {CjsBlueSchedulerWalk[]}
   */
  _walks = [];

  /**
   * Milliseconds the managers have spent past their slices this frame.
   * @type {number}
   */
  _overrun = 0;

  /**
   * The scheduler's own time: every walk's slice together, in milliseconds.
   * @type {number}
   */
  _walkSlice = 0;

  /**
   * Roots asked to be kept alive this frame (`QueueKeepAlive`); each is walked once, then the set is cleared.
   * @type {Set<object>}
   */
  _keepAliveRoots = new Set();

  /**
   * When this frame began, in `BlueOS.monotonic()` milliseconds.
   * @type {number}
   */
  _now = 0;

  /**
   * Milliseconds from the previous frame's start to this one's.
   * @type {number}
   */
  _frameTime = 0;

  /**
   * Milliseconds the walks have spent this frame.
   * @type {number}
   */
  _walkUsed = 0;

  /**
   * Adds a manager with its own slice of the frame. Its budget member is set at the next Tick.
   *
   * @param {object} manager The manager.
   * @param {string} member Its budget member, such as the desMan's `maxTimeForPendingDeletes`.
   * @param {number} slice Its slice in milliseconds, above 0, such as Carbon's 1 ms for pending deletes
   *   (BlueClasses.cpp:241) or 5 ms for resMan's main thread (BlueResMan.cpp:78).
   * @param {number} unit Milliseconds in one unit of `member`: 1 for milliseconds, 1000 for seconds.
   * @returns {CjsBlueSchedulerManager} Its entry, whose `slice` a setting may own.
   */
  AddManager(manager, member, slice, unit)
  {
    const entry = {
      manager,
      member,
      slice,
      unit
    };
    this._managers.push(entry);
    return entry;
  }

  /**
   * Adds a manager whose claims round the scheduler starts: when the oldest waiting entry reaches `maxWait`, or
   * `maxWaiting` entries wait. The limits are applied as given.
   *
   * @param {object} manager The manager, such as the desMan.
   * @param {number} maxWait Milliseconds the oldest entry may wait.
   * @param {number} maxWaiting How many may wait.
   * @returns {CjsBlueSchedulerClaims} Its entry, whose limits settings may own.
   */
  AddClaims(manager, maxWait, maxWaiting)
  {
    const entry = { manager, maxWait, maxWaiting };
    this._claims.push(entry);
    return entry;
  }

  /**
   * Adds a manager's job the scheduler runs once a frame, first in `RunWalks`: resMan's byte-cache housekeeping
   * (`HousekeepCaches`, as Carbon's MotherLode housekeeps on its own tick, MotherLode.cpp:320-323) and its file watch
   * (`UpdateWatched`).
   *
   * @param {object} manager The manager.
   * @param {string} method The method to run, with no arguments.
   * @returns {CjsBlueSchedulerJob} Its entry.
   */
  AddJob(manager, method)
  {
    const entry = { manager, method };
    this._jobs.push(entry);
    return entry;
  }

  /**
   * Adds a manager whose automatic purge the scheduler runs in `RunWalks`, once every `interval` milliseconds of the
   * manager's purge clock, while the manager says its purge is on. The manager keeps no timing. The first due frame
   * sweeps at once; a clock that runs back rebases the cadence and skips that frame.
   *
   * @param {object} manager The manager, such as resMan.
   * @param {number} interval Milliseconds between sweeps.
   * @returns {CjsBlueSchedulerPurge} Its entry, whose `interval` a setting may own.
   */
  AddPurge(manager, interval)
  {
    const entry = { manager, interval, last: null };
    this._purges.push(entry);
    return entry;
  }

  /**
   * Walks a plan whole from each root, now. It is the one place a manager's walk runs: a manager hands the scheduler
   * its walk and never walks the graph itself. Merging other due
   * walks of the same root into it comes with keep-alive.
   * @param {import("./CjsBlueTraversalPlan.js").CjsBlueTraversalPlan} plan The plan, such as the desMan's claims plan.
   * @param {Iterable<object>} roots The roots, such as the scene list.
   * @returns {void}
   */
  Run(plan, roots)
  {
    for (const root of roots) this._RunWhole(root, plan);
  }

  /**
   * One whole walk, counted in `Blue/scheduler/wholeWalkTime` and `wholeWalks`: a plan's, or with none a keep-alive.
   * @param {object} root The root.
   * @param {?import("./CjsBlueTraversalPlan.js").CjsBlueTraversalPlan} plan The plan, or null for `KeepGraphAlive`.
   * @returns {void}
   */
  _RunWhole(root, plan)
  {
    const start = BlueOS.monotonic();
    if (plan === null) this.traversal.KeepGraphAlive(root);
    else this.traversal.Walk(root, plan);
    wholeWalkTime.Add__double((BlueOS.monotonic() - start) / 1000);
    wholeWalks.Inc();
  }

  /**
   * Adds a walk with its roots, its slice of the scheduler's time and its deadline; `RunWalks` runs it each frame.
   * Its first pass begins at the next `RunWalks`.
   *
   * @param {CjsBlueWalkPlan} plan The walk's plan, such as the keep-alive walk's.
   * @param {Iterable<object>} roots The roots each pass walks, such as the scene list.
   * @param {number} slice The most of a frame it may take, in milliseconds.
   * @param {number} deadline Milliseconds a pass is spread over and must complete in, after which it is forced: a
   *   time, not frames, so a low frame rate cannot stretch a pass past the window it serves.
   * @param {string} name The walk's name in its statistics entries, `Blue/scheduler/<name>/time` and `/objects`.
   * @returns {CjsBlueSchedulerWalk} Its entry, whose `slice` a setting may own.
   */
  AddWalk(plan, roots, slice, deadline, name)
  {
    const entry = {
      plan,
      roots,
      slice,
      deadline,
      share: slice,
      used: 0,
      passStart: BlueOS.monotonic(),
      passes: 0,
      passCount: 0,
      passUsed: 0,
      lastCount: 0,
      lastUsed: 0,
      walk: new CjsBlueTraversalWalk(),
      pass: null,
      index: 0,
      started: false,
      time: new CcpStaticStatisticsEntry(`Blue/scheduler/${name}/time`, true, CcpStatisticsType_t.CST_TIME,
        "Time the scheduler's walk ran this frame."),
      objects: new CcpStaticStatisticsEntry(`Blue/scheduler/${name}/objects`, true, CcpStatisticsType_t.CST_COUNTER_HIGH,
        "Objects the scheduler's walk reached this frame.")
    };
    this._walks.push(entry);
    return entry;
  }

  /**
   * Starts a frame: no overrun yet, each manager's slice written to its budget member, and each walk's time
   * renewed with its share for the frame; the walks' allowance is their slices together. The OS pump calls it first
   * (`BlueOS._PumpOSInternal`).
   *
   * @returns {void}
   */
  Tick()
  {
    this._overrun = 0;
    this._walkUsed = 0;

    for (let i = 0; i < this._managers.length; i++)
    {
      const entry = this._managers[i];
      entry.manager[entry.member] = entry.slice / entry.unit;
    }

    const now = BlueOS.monotonic();
    this._frameTime = now - this._now;
    this._now = now;
    this._walkSlice = 0;
    for (let i = 0; i < this._walks.length; i++)
    {
      const walk = this._walks[i];
      walk.used = 0;
      walk.share = this._Share(walk);
      this._walkSlice += walk.slice;
    }
  }

  /**
   * Runs one manager's automatic purge when it is due: its interval is set, its purge is on, and the interval has run
   * on the manager's purge clock since the last sweep. A clock that runs back rebases the cadence and skips the frame.
   *
   * @param {CjsBlueSchedulerPurge} entry The purge.
   * @returns {void}
   */
  _RunPurge(entry)
  {
    const interval = entry.interval;
    if (!(interval > 0 && interval < Infinity) || !entry.manager.IsAutoPurgeEnabled()) return;

    const time = entry.manager.GetAutoPurgeTime();
    if (entry.last !== null)
    {
      if (time < entry.last)
      {
        entry.last = time;
        return;
      }
      if (time - entry.last < interval) return;
    }
    entry.last = time;
    entry.manager.RunAutoPurge(time);
  }

  /**
   * The milliseconds of its slice a walk's pass may take this frame. A pass is spread over the walk's deadline: by
   * now it should have reached as many objects as the last pass did, times the share of the deadline that has run.
   * The share is what it lacks of that, at the last pass's cost per object; a pass ahead of that gets nothing. A pass
   * that has outgrown the last one goes on at the last one's average rate per frame, as does a pass's first frame,
   * whose share is sized before it begins. Before any pass has completed there is nothing to size by, so the share is
   * the slice. A share shorter than the clock's resolution still runs until the clock moves on, because the walk
   * checks the time before each object it takes; the pass then goes in short bursts with frames between them, and is
   * still spread over the deadline.
   *
   * @param {CjsBlueSchedulerWalk} walk The walk.
   * @returns {number} Milliseconds, at most the walk's slice.
   */
  _Share(walk)
  {
    if (walk.lastCount === 0) return walk.slice;

    const objects = walk.passCount < walk.lastCount
      ? walk.lastCount * (this._now - walk.passStart) / walk.deadline - walk.passCount
      : walk.lastCount * this._frameTime / walk.deadline;
    return Math.min(walk.slice, Math.max(0, objects) * walk.lastUsed / walk.lastCount);
  }

  /**
   * Records what a manager spent this frame; what goes past its slice is overrun, taken from the walks' time.
   *
   * @param {object} manager An added manager.
   * @param {number} used Milliseconds spent.
   * @returns {void}
   */
  RecordUse(manager, used)
  {
    let i = 0;
    while (this._managers[i].manager !== manager) i++;
    const slice = this._managers[i].slice;
    if (used > slice) this._overrun += used - slice;
  }

  /**
   * The milliseconds a walk of a root may take now, for the walk's `Run(budget)`; 0 means not now. A walk past its
   * deadline gets Infinity. A resumable walk gets what is left of its share, within the walks' allowance. Any other
   * walk runs whole, so it
   * gets Infinity when allowance is positive and the root's last walk cost fits in what is left, else 0. A root
   * never walked has cost 0, so its first whole walk runs while allowance remains.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @adapted The root's lazy JavaScript state holds its previous walk cost.
   * @param {object} root The root to walk.
   * @returns {number} Milliseconds, 0, or Infinity.
   */
  GetWalkTime(plan, root)
  {
    const walk = this._GetWalk(plan);
    if (this._now - walk.passStart > walk.deadline) return Infinity;

    const left = Math.max(0, Math.min(walk.share - walk.used, this._walkSlice - this._overrun - this._walkUsed));
    if (left === 0 || plan.resumable) return left;
    return (root.__cjs ??= new CjsGraphState()).walkCost <= left ? Infinity : 0;
  }

  /**
   * Records a whole walk of a root: its cost becomes the root's last walk cost and is spent from the walk's time.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @adapted The root's lazy JavaScript state holds its previous walk cost.
   * @param {object} root The root walked.
   * @param {number} cost Milliseconds the walk took.
   * @returns {void}
   */
  RecordWalk(plan, root, cost)
  {
    (root.__cjs ??= new CjsGraphState()).walkCost = cost;
    this.RecordWalkPart(plan, cost);
  }

  /**
   * Records part of a resumable walk, spent from the walk's time.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @param {number} used Milliseconds the part took.
   * @returns {void}
   */
  RecordWalkPart(plan, used)
  {
    this._GetWalk(plan).used += used;
    this._walkUsed += used;
  }

  /**
   * Says that a walk has completed a pass over every root: what it reached and took sizes the next pass's shares.
   * The next pass begins once this one's deadline has run.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @returns {void}
   */
  EndPass(plan)
  {
    const walk = this._GetWalk(plan);
    walk.lastCount = walk.passCount;
    walk.lastUsed = walk.passUsed;
    walk.passes++;
  }

  /**
   * Queues a whole keep-alive walk of a root for this frame's `RunWalks`: what `cjs.KeepGraphAlive` routes here, for
   * a root held outside any scene. A root asked for twice in a frame is walked once. It holds
   * nothing past the frame: when the asks stop, the root's resources fall back to resMan's cache.
   * @param {object} root The root.
   * @returns {void}
   */
  QueueKeepAlive(root)
  {
    this._keepAliveRoots.add(root);
  }

  /**
   * Runs each added walk within its time this frame, resuming where it stopped: root by root through the pass's
   * roots, each root's walk taking what `GetWalkTime` allows and recording what it used. A pass begins at the first
   * frame its walk's previous pass's deadline has run, or at once for a walk's first, and reads its roots then; it
   * ends with `EndPass` after its last root. Roots queued with `QueueKeepAlive` are walked first, whole.
   * Before them, each claims round that is due runs whole, and before those the managers' jobs (`AddJob`) and each
   * purge that is due (`AddPurge`).
   * The OS pump calls it after the ticks, in BeRecycler's slot (BlueOS.cpp:762).
   * @returns {void}
   */
  RunWalks()
  {
    for (let i = 0; i < this._jobs.length; i++)
    {
      const job = this._jobs[i];
      job.manager[job.method]();
    }
    for (let i = 0; i < this._purges.length; i++) this._RunPurge(this._purges[i]);

    for (let i = 0; i < this._claims.length; i++)
    {
      const entry = this._claims[i];
      const waiting = entry.manager.GetClaimsWaiting();
      if (waiting > 0 && (waiting >= entry.maxWaiting || entry.manager.GetClaimsWaitAge(BlueOS.monotonic()) >= entry.maxWait))
        entry.manager.ProcessClaims();
    }

    for (const root of this._keepAliveRoots) this._RunWhole(root, null);
    this._keepAliveRoots.clear();

    for (let i = 0; i < this._walks.length; i++)
    {
      const entry = this._walks[i];
      if (entry.pass === null)
      {
        if (entry.passes > 0 && this._now - entry.passStart < entry.deadline) continue;
        entry.pass = Array.from(entry.roots);
        entry.index = 0;
        entry.passStart = this._now;
        entry.passCount = 0;
        entry.passUsed = 0;
      }

      while (entry.index < entry.pass.length)
      {
        const root = entry.pass[entry.index];
        const budget = this.GetWalkTime(entry.plan, root);
        if (budget === 0) break;

        if (!entry.started) entry.walk.Start(root, entry.plan);
        entry.started = true;
        const reached = entry.walk.count;
        const start = BlueOS.monotonic();
        const ended = entry.walk.Run(budget);
        const used = BlueOS.monotonic() - start;
        entry.time.Add__double(used / 1000);
        entry.objects.Add(entry.walk.count - reached);
        entry.passCount += entry.walk.count - reached;
        entry.passUsed += used;
        if (entry.plan.resumable) this.RecordWalkPart(entry.plan, used);
        else this.RecordWalk(entry.plan, root, used);
        if (!ended) break;

        entry.started = false;
        entry.index++;
      }

      if (entry.index === entry.pass.length)
      {
        this.EndPass(entry.plan);
        entry.pass = null;
      }
    }
  }

  /**
   * An added walk's entry.
   *
   * @param {CjsBlueWalkPlan} plan The walk's plan.
   * @returns {CjsBlueSchedulerWalk} Its entry.
   */
  _GetWalk(plan)
  {
    let i = 0;
    while (this._walks[i].plan !== plan) i++;
    return this._walks[i];
  }
}
