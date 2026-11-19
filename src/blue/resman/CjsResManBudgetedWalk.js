import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { resourceSelection } from "../getResources.js";

/**
 * The keep-alive job of a budgeted walk: renews every resource the walk reaches.
 *
 * Ours. A walk job has three methods, documented here rather than declared as an interface:
 * `matchClass(classInfo)` says whether the job wants a class's instances, `Visit(object)` handles one, and
 * `EndCycle()` runs when a cycle over every root has finished. The job holds no state, so one instance on each
 * resource manager (`BlueResMan.keepAlive`) serves every walk.
 */
export class CjsResManKeepAlive
{

  /** The registered name; a plain class, never hydrated. */
  static className = "CjsResManKeepAlive";

  /**
   * Whether a class's instances are resources: `GetResources`' own predicate. Device resources are not matched,
   * so they idle out as before; widening this test is the one change that would renew them.
   *
   * @param {object} classInfo The class's graph record.
   * @returns {boolean} Whether the walk should hand its instances to `Visit`.
   */
  matchClass(classInfo)
  {
    return resourceSelection.matchClass(classInfo);
  }

  /**
   * Renews one resource: `BlueAsyncRes.KeepAlive`, one stamp of the manager's activity time.
   *
   * @param {BlueAsyncRes} resource The resource.
   */
  Visit(resource)
  {
    resource.KeepAlive();
  }

  /** Nothing to finish: renewal holds no state across a cycle. */
  EndCycle()
  {
  }
}

/**
 * Renews what a set of roots reaches, a little each frame, inside the resource manager's time slice.
 *
 * Ours. JavaScript cannot see an object's last reference go, so Carbon's `MotherLode::WeakRefNotify`
 * (blue/src/MotherLode.cpp:329-401), which keeps a resource while anything references it, has no port.
 * Reachability from roots, renewed more often than the inactivity sweep expires, stands in for it. Carbon has no
 * such gather: none in blue, blueexposure or trinity. What follows Carbon's shape is the drive: `BlueResMan.Update`
 * runs each walk after its prepare loop, inside what is left of the same slice, and a walk always runs at least
 * one step, as Carbon's prepare do-while runs at least one callback (BlueResMan.cpp:447-464).
 *
 * A step is one direct child of one root, walked whole with `CjsGraph.select`, so an edit between frames never
 * splits a step. A cycle visits every root once and starts at most once per half the inactivity expiry, so a
 * reached resource is renewed before it can expire while a cycle takes less than that. Roots are leases:
 * `AddLease` stamps a root, and a root not renewed within the expiry lapses when the next cycle starts. A walk
 * with no roots left leaves the resource manager. `resMan.CreateBudgetedWalk()` makes one.
 */
export class CjsResManBudgetedWalk
{

  /** The registered name; a plain class, never hydrated. */
  static className = "CjsResManBudgetedWalk";

  /** Activity milliseconds the last finished cycle took, from its start to its last step. */
  lastCycleMilliseconds = 0;

  /** Cycles finished. */
  cycles = 0;

  /** The resource manager this walk renews for, and whose clock and policy it reads. */
  _resMan = null;

  /** The jobs every match is handed to. */
  _jobs = null;

  /** One compiled selection: the classes any job matches, entered as `GetResources` enters them. */
  _selection = null;

  /** `CjsGraph.traverse` options for collecting a root's direct children: the selection's edges and filter. */
  _entryOptions = null;

  /** Each root, to the activity time of its last lease. */
  _roots = new Map();

  /** Whether the manager runs this walk. */
  _registered = false;

  /** The roots of the cycle in progress, empty between cycles. Reused. */
  _cycleRoots = [];

  /** The index of the cycle's current root in `_cycleRoots`. */
  _rootIndex = -1;

  /** The current root's direct children, one step each. Reused. */
  _entries = [];

  /** The next entry to walk. */
  _entryIndex = 0;

  /** The activity time before which no new cycle starts. */
  _nextCycleTime = 0;

  /** The activity time the cycle in progress started. */
  _cycleStartTime = 0;

  /** A step's selection output, emptied after each step. Reused. */
  _matches = [];

  /** The traverse visitor for `_entries`, made once: enters the root, collects each child without entering it. */
  _collectEntry = (object, classInfo) =>
  {
    if (object !== this._cycleRoots[this._rootIndex])
    {
      this._entries.push(object);
      return false;
    }

    if (this._selection.matchClass(classInfo)) this._Visit(object);
    return true;
  };

  /**
   * Compiles the walk's selection once.
   *
   * @param {BlueResMan} resMan The resource manager.
   * @param {Array<CjsResManKeepAlive>} [jobs] The jobs; the manager's keep-alive job by default.
   */
  constructor(resMan, jobs = [ resMan.keepAlive ])
  {
    this._resMan = resMan;
    this._jobs = jobs;
    this._selection = CjsGraph.compileSelection({
      matchClass: classInfo => jobs.some(job => job.matchClass(classInfo)),
      edges: resourceSelection.edges,
      acceptMember: resourceSelection.acceptMember
    });
    this._entryOptions = { edges: resourceSelection.edges, acceptMember: resourceSelection.acceptMember };
  }

  /**
   * Adds a root, or renews its lease, and has the manager run this walk.
   *
   * @param {object} root A registered graph object.
   */
  AddLease(root)
  {
    this._roots.set(root, this._resMan.motherLode.GetActivityTime());
    if (this._registered) return;

    this._resMan._budgetedWalks.push(this);
    this._registered = true;
  }

  /**
   * Removes a root at once. A cycle already in progress still finishes it.
   *
   * @param {object} root The root.
   * @returns {boolean} Whether it was a root.
   */
  RemoveRoot(root)
  {
    return this._roots.delete(root);
  }

  /**
   * Runs steps until the share is spent, and always at least one while a cycle is in progress. Between cycles it
   * only checks whether the next is due; starting one lapses unrenewed roots first, and a walk left with none
   * leaves the manager.
   *
   * @param {number} timeSlice This walk's share, in milliseconds of `now`.
   * @param {function(): number} now The budget clock, in milliseconds.
   * @returns {boolean} Whether a step ran, as Carbon's `didSomething`.
   */
  Update(timeSlice, now)
  {
    if (this._cycleRoots.length === 0 && !this._StartCycle()) return false;

    const start = now();
    do
    {
      if (!this._Step())
      {
        this._EndCycle();
        break;
      }
    }
    while (now() - start < timeSlice);

    return true;
  }

  /**
   * Starts a cycle when one is due: lapses roots whose lease is older than the expiry, then snapshots the rest,
   * so a root added during the cycle joins the next one. A walk with no roots leaves the manager.
   *
   * @returns {boolean} Whether a cycle started.
   */
  _StartCycle()
  {
    const policy = this._resMan.GetAutoPurgePolicy();
    const time = this._resMan.motherLode.GetActivityTime();
    if (!policy || time < this._nextCycleTime) return false;

    const lapse = time - policy.maxIdleMilliseconds;
    for (const [ root, stamp ] of this._roots)
    {
      if (stamp < lapse) this._roots.delete(root);
    }

    if (this._roots.size === 0)
    {
      const walks = this._resMan._budgetedWalks;
      walks.splice(walks.indexOf(this), 1);
      this._registered = false;
      return false;
    }

    for (const root of this._roots.keys()) this._cycleRoots.push(root);
    this._rootIndex = -1;
    this._entries.length = 0;
    this._entryIndex = 0;
    this._cycleStartTime = time;
    this._nextCycleTime = time + policy.maxIdleMilliseconds / 2;
    return true;
  }

  /**
   * One step: the next entry of the current root, or, when its entries are done, the next root itself, which
   * collects that root's direct children as entries.
   *
   * @returns {boolean} False once every root of the cycle is done.
   */
  _Step()
  {
    if (this._entryIndex < this._entries.length)
    {
      const matches = CjsGraph.select(this._entries[this._entryIndex++], this._selection, this._matches);
      for (let i = 0; i < matches.length; i++) this._Visit(matches[i]);
      matches.length = 0;
      return true;
    }

    if (++this._rootIndex >= this._cycleRoots.length) return false;

    this._entries.length = 0;
    this._entryIndex = 0;
    CjsGraph.traverse(this._cycleRoots[this._rootIndex], this._collectEntry, this._entryOptions);
    return true;
  }

  /**
   * Hands one match to every job.
   *
   * @param {object} object The matched object.
   */
  _Visit(object)
  {
    for (let i = 0; i < this._jobs.length; i++) this._jobs[i].Visit(object);
  }

  /** Ends the cycle: tells every job, releases the cycle's references and records its statistics. */
  _EndCycle()
  {
    for (let i = 0; i < this._jobs.length; i++) this._jobs[i].EndCycle();

    this._cycleRoots.length = 0;
    this._entries.length = 0;
    this._entryIndex = 0;
    this._rootIndex = -1;
    this.lastCycleMilliseconds = this._resMan.motherLode.GetActivityTime() - this._cycleStartTime;
    this.cycles++;
  }
}
