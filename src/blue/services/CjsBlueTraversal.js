import { ClassInfo } from "#exposure/ClassInfo";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsGraphState } from "#exposure/graph/CjsGraphState";
import { CjsBlueTraversalPlan } from "./CjsBlueTraversalPlan.js";
import { CjsBlueTraversalWalk } from "./CjsBlueTraversalWalk.js";

/** Every kind of row. */
const ALL_ROWS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/**
 * Whether a class has `KeepAlive`: what the keep-alive plan visits.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether its instances have the method.
 */
function HasKeepAlive(info)
{
  return typeof info.ctor.prototype.KeepAlive === "function";
}

/**
 * The keep-alive plan's visit: the object renews its own links, and only those.
 *
 * @param {object} object The object.
 * @returns {void}
 */
function KeepAlive(object)
{
  object.KeepAlive();
}

/**
 * The states that stop a walk that is not a destruction walk (keep-alive, GetResources, Traverse): only an ended
 * object. Such a walk passes an INDESTRUCTIBLE object and its tree; only destruction walks stop there.
 * @type {number[]}
 */
const ENDED_STOP_STATES = [ CjsGraphState.State.DESTRUCTED ];

/**
 * Whether a class's instances are resources: what the GetResources plan visits.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether it is a BlueAsyncRes: a class the default plan does not enter.
 */
function IsResource(info)
{
  return !CjsBlueTraversalPlan.EntersClass(info);
}

/**
 * Whether a class's instances carry graph state (`__cjs`, declared by ICjsGraphRoot), so a pending mark can
 * be on them: what the claims plan visits. A structure record or a helper class has none.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether the class is, or has as a transitive base, ICjsGraphRoot.
 */
function HasGraphState(info)
{
  const { bases } = ClassInfo.ready(info).compiled;
  return info.ctor === ICjsGraphRoot || bases.includes(ICjsGraphRoot);
}

/**
 * What the claims plan visits: a class with graph state that is no resource.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether to visit it.
 */
function HasGraphStateNoResource(info)
{
  return !IsResource(info) && HasGraphState(info);
}

/**
 * Every class: what `Traverse` visits.
 *
 * @returns {boolean} True.
 */
function Every()
{
  return true;
}

/**
 * Runs compiled walks for keep-alive, resource collection, claims and custom visits. The prebuilt plans read both
 * Blue and JavaScript rows so members added in JavaScript can contribute resources or reachability. A whole walk
 * uses a reusable walker for its nesting depth. A resumable walk uses a caller-owned `CjsBlueTraversalWalk`.
 *
 * Carbon's AllReferences::Update also walks objects reachable from a root within a time budget. The native Blue
 * Find functions continue to use their own EnumerateChildren implementation (blueexposure/include/Find.h:66-148).
 *
 * Modelled on: AllReferences::Update (blue/src/AllReferences.cpp:25-136)
 */
export class CjsBlueTraversal
{
  /**
   * The keep-alive plan: calls `KeepAlive()` on each object reached whose class has it, reading every kind of row,
   * structures included; resumable. resMan's keep-alive job walks it over the scenes, drawn objects included: an
   * object's `display` is only its own flag, not whether it is drawn.
   *
   * @type {CjsBlueTraversalPlan}
   */
  keepAlivePlan = new CjsBlueTraversalPlan({
    mask: ALL_ROWS,
    resumable: true,
    stopStates: ENDED_STOP_STATES,
    match: HasKeepAlive,
    visit: KeepAlive
  });

  /**
   * The array the running `GetResources` fills, null between calls.
   *
   * @type {Array<object>|null}
   */
  _collecting = null;

  /**
   * The GetResources plan: matches each resource, reading every kind of row; runs whole. Its one visit pushes into
   * `_collecting`, so a call makes no closure: resMan's file watch runs `GetResources` every frame
   * (`BlueResMan.UpdateWatched`). The keep-alive pass is the scheduler's, spread over half the purge window.
   *
   * @type {CjsBlueTraversalPlan}
   */
  resourcesPlan = new CjsBlueTraversalPlan({
    mask: ALL_ROWS,
    stopStates: ENDED_STOP_STATES,
    match: IsResource,
    visit: resource => { this._collecting.push(resource); }
  });

  /**
   * `Traverse`'s plans by row mask, made on first use; their walks supply the visit.
   *
   * @type {CjsBlueTraversalPlan[]}
   */
  _plans = [];

  /**
   * The walks of whole walks, by nesting depth, kept for reuse.
   *
   * @type {CjsBlueTraversalWalk[]}
   */
  _walks = [];

  /**
   * How many whole walks are running, one inside another's visit.
   *
   * @type {number}
   */
  _depth = 0;

  /**
   * The claims plan: calls `claim(object, parent, row, index)` on every object reached that carries graph state and
   * is no resource (resources are resMan's, outside the desMan's remit), reading every kind of row. It walks as the
   * keep-alive plan does, so the two can merge into one whole walk. The destruction
   * manager supplies the claim.
   *
   * @param {(object: object, parent: (object|null), row: (object|null), index: number) => void} claim The visit.
   * @returns {CjsBlueTraversalPlan} The plan.
   */
  CreateClaimsPlan(claim)
  {
    return new CjsBlueTraversalPlan({ mask: ALL_ROWS, match: HasGraphStateNoResource, visit: claim });
  }

  /**
   * Walks a plan whole from `root`, a merged plan included.
   *
   * @param {object} root Where the walk starts.
   * @param {CjsBlueTraversalPlan} plan The plan.
   * @returns {number} How many objects it reached.
   */
  Walk(root, plan)
  {
    return this._Run(root, plan, null);
  }

  /**
   * The generic walk, whole: `visit(object, parent, row, index)` for every object reached from `root`, the root
   * first with null, null and -1; returning false skips that object's children. It stops only at an ended
   * object, as Carbon's EnumerateChildren stops at no destruction state.
   *
   * @param {object} root Where the walk starts.
   * @param {(object: object, parent: (object|null), row: (object|null), index: number) => (boolean|void)} visit The visit.
   * @param {object} [options] The walk.
   * @param {number} [options.mask=BLUE | BLUE_IMPOSTER | CJS] The kinds of row to read: by default every typed row, so
   *   the walk reaches what `@type` declares, members never exposed included; `ClassInfo.RowMask.BLUE` or
   *   `BLUE_IMPOSTER` on request.
   * @returns {number} How many objects it reached.
   */
  Traverse(root, visit, { mask = ALL_ROWS } = {})
  {
    this._plans[mask] ??= new CjsBlueTraversalPlan({ mask, match: Every, stopStates: ENDED_STOP_STATES });
    return this._Run(root, this._plans[mask], visit);
  }

  /**
   * Calls `KeepAlive()` on every object beneath `root` that has it, whole. The scheduler's slices run
   * `keepAlivePlan` on a walk of their own.
   *
   * @param {object} root Where the walk starts.
   * @returns {number} How many objects it reached.
   */
  KeepGraphAlive(root)
  {
    return this._Run(root, this.keepAlivePlan, null);
  }

  /**
   * The resources reachable from `root`, each once, `root` included when it is one; replaces `out`'s contents.
   *
   * @param {object} root Where the walk starts.
   * @param {Array<object>} out The array to fill.
   * @returns {Array<object>} `out`.
   */
  GetResources(root, out)
  {
    out.length = 0;
    this._collecting = out;
    this._Run(root, this.resourcesPlan, null);
    this._collecting = null;
    return out;
  }

  /**
   * Runs a whole walk on the walk of this nesting depth. The walk lets go of what it holds when its `Run` ends.
   *
   * @param {object} root Where the walk starts.
   * @param {CjsBlueTraversalPlan} plan The plan.
   * @param {Function|null} visit The visit of a plan that has none of its own.
   * @returns {number} How many objects it reached.
   */
  _Run(root, plan, visit)
  {
    const walk = this._walks[this._depth] ??= new CjsBlueTraversalWalk();
    this._depth++;
    try
    {
      walk.Start(root, plan, visit);
      walk.Run();
      return walk.count;
    }
    finally
    {
      this._depth--;
    }
  }
}
