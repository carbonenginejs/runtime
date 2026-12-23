import { ClassInfo } from "#exposure/ClassInfo";
import { VARTYPE } from "#consts/blue";
import { BeClasses } from "#exposure/registry";
import { BlueAsyncRes } from "../resman/BlueAsyncRes.js";
import { CjsGraphState } from "#exposure/graph/CjsGraphState";

/**
 * One member a part reads, compiled from its row.
 *
 * @typedef {object} CjsBlueTraversalMember
 * @property {import("#exposure/VarEntry").VarEntry} row The row, handed to a visit.
 * @property {string} key The member's key on the object.
 * @property {number} index The element of an array member the row names, or -1 (`VarEntry.index`).
 * @property {string|number} slot The value's key in its holder (`VarEntry.slot`).
 * @property {string|null} collection How the member stores its objects (`VarEntry.collection`); null for one object.
 * @property {ClassInfo|null} plainInfo The declared class, which a plain object in the member takes; null for none.
 * @property {Map<Function, boolean>} admits Whether the member admits a value, by the value's constructor; filled by
 *   the walk.
 */

/**
 * What a plan does with one class: the members its walk reads, and which of the plan's plans visit the class.
 *
 * @typedef {object} CjsBlueTraversalPart
 * @property {CjsBlueTraversalMember[]} members The members to read; empty for a class without children.
 * @property {number} matches Bit k set when `plans[k]` visits the class.
 */

/**
 * Compiles which member rows a walk follows, which classes it visits or enters, and which states stop it. A plan can
 * also merge several plans so they share one walk. It compiles each class on first encounter, indexing the result by
 * `ClassInfo.index`, and drops the cache when a built class changes (`ClassInfo._revision`) or a record is made or
 * discarded (`ClassInfo._recordRevision`). A plan follows only the rows that can
 * lead its walk to a class it visits (`_ComputeReach`), so a walk never enters a subtree where its visit has nothing
 * to do.
 *
 * Carbon's EnumerateChildren picks the rows that hold children: IROOT and IROOTPTR attributes with a size, and the
 * list and dict interfaces.
 *
 * Modelled on: EnumerateChildren (blueexposure/include/Find.h:66-137)
 */
export class CjsBlueTraversalPlan
{
  /**
   * The kinds of row the walk reads, `ClassInfo.RowMask` bits; a merged plan's is its plans' together.
   *
   * @type {number}
   */
  mask = ClassInfo.RowMask.BLUE;

  /**
   * The edges the walk follows, by a row's `edgeKind`: `embed`, `ref`, `weak`. Weak and notOwned rows are
   * always skipped: their targets belong to another object, a manager or infrastructure. A resource an object uses
   * is a plain `ref`.
   *
   * @type {string[]}
   */
  edges = [ "embed", "ref" ];

  /**
   * Whether the walk reads the members of a class's objects. By default every class but a resource: a walk visits a
   * resource and never enters it, as what a resource holds is resMan's.
   *
   * @type {(info: ClassInfo) => boolean}
   */
  enter = CjsBlueTraversalPlan.EntersClass;

  /**
   * The `__cjs` states that stop the walk at an object, which it then neither visits nor enters: by default one that
   * lives the whole session (INDESTRUCTIBLE, which covers its subtree) and one that has ended (DESTRUCTED), as one can
   * between a resumable walk's slices.
   *
   * @type {number[]}
   */
  stopStates = [ CjsGraphState.State.INDESTRUCTIBLE, CjsGraphState.State.DESTRUCTED ];

  /**
   * `edges` compiled: bit `CjsBlueTraversalPlan.Edge[kind]` for each.
   *
   * @type {number}
   */
  _edgeBits = 0;

  /**
   * `stopStates` compiled: bit `state + 1` for each, read by the walk for each object it takes.
   *
   * @type {number}
   */
  _stopBits = 0;

  /**
   * Whether the walk may stop when its budget runs out and resume on its next call; a walk that may not runs whole.
   * A merged plan is resumable only if all its plans are.
   *
   * @type {boolean}
   */
  resumable = false;

  /**
   * Whether the plan visits a class; null on a merged plan, whose plans answer.
   *
   * @type {((info: ClassInfo) => boolean)|null}
   */
  match = null;

  /**
   * What the plan calls for an object of a class it visits: `visit(object, parent, row, index)`, the parent, row and
   * index null, null and -1 for the root. Returning false skips the object's children. Null on a merged plan, and on
   * a plan whose walk supplies its own (`CjsBlueTraversal.Traverse`).
   *
   * @type {((object: object, parent: (object|null), row: (object|null), index: number) => (boolean|void))|null}
   */
  visit = null;

  /**
   * The plans the walk serves, in bit order: the plan itself, or a merged plan's plans.
   *
   * @type {CjsBlueTraversalPlan[]}
   */
  plans = [ this ];

  /**
   * The parts compiled so far, by `ClassInfo.index`.
   *
   * @type {CjsBlueTraversalPart[]}
   */
  _parts = [];

  /**
   * The `ClassInfo._revision` the parts were compiled under.
   *
   * @type {number}
   */
  _revision = -1;

  /**
   * The `ClassInfo._recordRevision` the parts were compiled under: a class added can change which rows reach.
   *
   * @type {number}
   */
  _records = -1;

  /**
   * The classes whose objects can lead the walk to an object of a class it visits, and the declared types a row may
   * name to lead there, by registered name, worked out once under the parts' revisions (`_ComputeReach`); null until a
   * part is compiled.
   *
   * @type {{ classes: Set<string>, types: Set<string> }|null}
   */
  _reach = null;

  /**
   * Makes a plan.
   *
   * @param {object} [options] The plan.
   * @param {number} [options.mask=ClassInfo.RowMask.BLUE] The kinds of row to read.
   * @param {string[]} [options.edges=[ "embed", "ref" ]] The edges to follow.
   * @param {(info: ClassInfo) => boolean} [options.enter=CjsBlueTraversalPlan.EntersClass] Whether to read a class's members.
   * @param {number[]} [options.stopStates=[ INDESTRUCTIBLE, DESTRUCTED ]] The states that stop the walk at an object.
   * @param {boolean} [options.resumable=false] Whether the walk may stop and resume.
   * @param {((info: ClassInfo) => boolean)|null} [options.match=null] Whether the plan visits a class.
   * @param {Function|null} [options.visit=null] What the plan calls for an object it visits.
   */
  constructor({
    mask = ClassInfo.RowMask.BLUE,
    edges = [ "embed", "ref" ],
    enter = CjsBlueTraversalPlan.EntersClass,
    stopStates = [ CjsGraphState.State.INDESTRUCTIBLE, CjsGraphState.State.DESTRUCTED ],
    resumable = false,
    match = null,
    visit = null
  } = {})
  {
    this.mask = mask;
    this.edges = edges;
    this.enter = enter;
    this.stopStates = stopStates;
    this.resumable = resumable;
    this.match = match;
    this.visit = visit;
    for (const kind of edges) this._edgeBits |= CjsBlueTraversalPlan.Edge[kind];
    for (const state of stopStates) this._stopBits |= 1 << (state + 1);
  }

  /** A bit for each edge a row can hold its objects on, by `VarEntry.edgeKind`. */
  static Edge = { embed: 1, ref: 2, weak: 8 };

  /**
   * The default `enter`: every class but a resource.
   *
   * @param {ClassInfo} info The class.
   * @returns {boolean} Whether it is not a BlueAsyncRes. The class's prototype stands for its instances, and BlueAsyncRes
   *   itself is asked by name, as its prototype is no instance of it.
   */
  static EntersClass(info)
  {
    return info.ctor !== BlueAsyncRes && BeClasses.DynamicCast(info.ctor.prototype, BlueAsyncRes) === null;
  }

  /**
   * One plan serving several: it visits a class for each plan that visits it, and is resumable only if all of them
   * are. A visit returning false skips the object's children for all of them. The plans must walk alike (the same
   * rows, edges, entered classes and stopping states), so that no plan's visit sees an object only another plan's
   * walk reaches.
   *
   * @param {CjsBlueTraversalPlan[]} plans The plans, at most 32, alike in all but `match`, `visit` and `resumable`.
   * @returns {CjsBlueTraversalPlan} The merged plan.
   * @throws {TypeError} When the plans walk differently.
   */
  static merge(plans)
  {
    const first = plans[0];
    const merged = new CjsBlueTraversalPlan({
      mask: first.mask,
      edges: first.edges,
      enter: first.enter,
      stopStates: first.stopStates,
      resumable: true
    });
    for (const plan of plans)
    {
      if (plan.mask !== merged.mask || plan._edgeBits !== merged._edgeBits || plan.enter !== merged.enter
        || plan._stopBits !== merged._stopBits) throw new TypeError("CjsBlueTraversalPlan.merge: plans that read different rows cannot share a walk.");
      merged.resumable = merged.resumable && plan.resumable;
    }
    merged.plans = plans;
    return merged;
  }

  /**
   * Drops the parts when a built class has changed or a record was made or discarded since they were compiled, a
   * merged plan's plans' too. A walk calls it before it reads parts.
   *
   * @returns {void}
   */
  Refresh()
  {
    if (this._revision !== ClassInfo._revision || this._records !== ClassInfo._recordRevision)
    {
      this._parts.length = 0;
      this._reach = null;
      this._revision = ClassInfo._revision;
      this._records = ClassInfo._recordRevision;
    }
    if (this.plans[0] !== this) for (const plan of this.plans) plan.Refresh();
  }

  /**
   * A class's part, compiled on first ask.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  GetPart(info)
  {
    return this._parts[info.index] ?? this._CompilePart(info);
  }

  /**
   * Compiles a class's part and keeps it once it is whole. A merged plan's is its plans' parts together.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompilePart(info)
  {
    const part = this.plans[0] === this ? this._CompileOwnPart(info) : this._CompileMergedPart(info);
    this._parts[info.index] = part;
    return part;
  }

  /**
   * A plan's own part: the class's rows the walk follows (`_FollowedRows`) that can lead it to a class it visits
   * (`_RowReaches`), each key and element once, and its match; no members for a class the plan does not enter. The
   * answer comes from every registered class at once (`_ComputeReach`), so it is independent of the order in which
   * class parts are compiled.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompileOwnPart(info)
  {
    const members = [];
    if (!this.enter(info)) return { members, matches: this.match(info) ? 1 : 0 };
    const reach = this._reach ??= this._ComputeReach();
    for (const row of this._FollowedRows(info))
    {
      if (members.some(member => member.key === row.key && member.index === row.index)) continue;
      if (!CjsBlueTraversalPlan._RowReaches(row, reach)) continue;
      members.push({
        row,
        key: row.key,
        index: row.index,
        slot: row.slot,
        collection: row.collection,
        plainInfo: row.edgeType.length === 0 ? null : CjsBlueTraversalPlan._resolve(row.edgeType[0]),
        admits: new Map()
      });
    }
    return { members, matches: this.match(info) ? 1 : 0 };
  }

  /**
   * The rows of the plan's mask that are or hold class instances (ClassInfo's answer), on an edge the plan follows.
   *
   * @param {ClassInfo} info The class.
   * @returns {import("#exposure/VarEntry").VarEntry[]} The rows.
   */
  _FollowedRows(info)
  {
    return info.GetAllObjectMembers(this.mask).filter(row => row.notOwned !== true && row.edgeKind !== "weak"
      && (this._edgeBits & CjsBlueTraversalPlan.Edge[row.edgeKind]) !== 0);
  }

  /**
   * The plan's reach table (`ComputeReach`) over every registered class, with its own match, entered classes and
   * followed rows.
   *
   * @returns {{ classes: Set<string>, types: Set<string> }} The table.
   */
  _ComputeReach()
  {
    const records = Array.from(ClassInfo._byName.values(), info => ClassInfo.ready(info));
    return CjsBlueTraversalPlan.ComputeReach(records, info => this.match(info), info => this.enter(info), info => this._FollowedRows(info));
  }

  /**
   * Which classes can lead a walk to a class it visits, by registered name: one it matches, or one it enters with a
   * followed row whose declared types (`_RowTypes`) an object of a reaching class may sit in (`_StandsFor`). A row with
   * no declared type admits any exposed class, so it reaches when any class does. Breadth first, backwards from the
   * matched classes. A pure function of the class records (their names, rows and types) and the plan's three
   * questions: no object and no walk state, so the table can be made ahead of time.
   *
   * @param {ClassInfo[]} records Every registered class, built.
   * @param {(info: ClassInfo) => boolean} match Whether the plan visits a class.
   * @param {(info: ClassInfo) => boolean} enter Whether the plan reads a class's members.
   * @param {(info: ClassInfo) => Array<import("#exposure/VarEntry").VarEntry>} rows The rows the
   *   plan follows on a class.
   * @returns {{ classes: Set<string>, types: Set<string> }} The names of the reaching classes, and of the declared
   *   types a row may name to reach one.
   */
  static ComputeReach(records, match, enter, rows)
  {
    // Each declared type's name, the classes holding a followed row that names it; and the classes with an untyped row.
    const holders = new Map(), untyped = [];
    for (const holder of records)
    {
      if (!enter(holder)) continue;
      for (const row of rows(holder))
      {
        const types = CjsBlueTraversalPlan._RowTypes(row);
        if (types.length === 0) untyped.push(holder);
        for (const type of types)
        {
          const name = CjsBlueTraversalPlan._TypeName(type);
          if (!holders.has(name)) holders.set(name, []);
          holders.get(name).push(holder);
        }
      }
    }

    const classes = new Set(), types = new Set(), queue = records.filter(match);
    for (let i = 0; i < queue.length; i++)
    {
      const info = queue[i];
      if (classes.has(info.classId)) continue;
      classes.add(info.classId);
      if (classes.size === 1) queue.push(...untyped);
      for (const name of CjsBlueTraversalPlan._StandsFor(info))
      {
        if (types.has(name)) continue;
        types.add(name);
        const held = holders.get(name);
        if (held !== undefined) queue.push(...held);
      }
    }
    return { classes, types };
  }

  /**
   * Whether a followed row can lead the walk to a class the plan visits: one of its declared types (`_RowTypes`) is in
   * the table's types, or it declares none and any class reaches.
   *
   * @param {import("#exposure/VarEntry").VarEntry} row The row.
   * @param {{ classes: Set<string>, types: Set<string> }} reach The plan's table (`ComputeReach`).
   * @returns {boolean} Whether to follow it.
   */
  static _RowReaches(row, reach)
  {
    const types = CjsBlueTraversalPlan._RowTypes(row);
    if (types.length === 0) return reach.classes.size !== 0;
    return types.some(type => reach.types.has(CjsBlueTraversalPlan._TypeName(type)));
  }

  /**
   * A declared type's registered name: a row names a class by name or by constructor. A constructor with no record in
   * its ancestry has none: the walk admits nothing in its row (`IsAssignable`), so that row reaches nothing. The table
   * reads every class's rows, not only those a walk meets, so it meets such a row where a walk never would.
   *
   * @param {string|Function} type The declared type.
   * @returns {string|null} Its registered name, or null for a constructor with no record.
   */
  static _TypeName(type)
  {
    if (typeof type === "string") return type;
    const info = CjsBlueTraversalPlan._resolve(type);
    return info === null ? null : info.classId;
  }

  /**
   * The types a row declares for what it holds: a struct row's struct class (in a structure list or a raw struct
   * row), otherwise its `edgeType`.
   *
   * @param {import("#exposure/VarEntry").VarEntry} row The row.
   * @returns {Array<string|Function>} The declared types; empty for a row that declares none.
   */
  static _RowTypes(row)
  {
    const struct = row.structClass ?? (row.type === VARTYPE.RAWSTRUCT ? row.edgeType[0] : null);
    return struct !== null ? [ struct ] : row.edgeType;
  }

  /**
   * The declared types an object of a class may sit in, as the walk admits it (`IsAssignable`,
   * CjsBlueTraversalWalk.js): the class itself, each interface it has, and each class that is not an interface on its
   * exposure chain.
   *
   * @param {ClassInfo} info The class, built.
   * @returns {string[]} The declared types' registered names.
   */
  static _StandsFor(info)
  {
    const out = [ info.classId, ...info.compiled.interfaces ];
    for (const parent of info.compiled.chain) if (!parent.compiled.interfaces.has(parent.classId)) out.push(parent.classId);
    return out;
  }

  /**
   * A merged plan's part: its plans' members, each row once, and bit k for each plan k that visits the class.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompileMergedPart(info)
  {
    const part = { members: [], matches: 0 };
    for (let k = 0; k < this.plans.length; k++)
    {
      const own = this.plans[k].GetPart(info);
      if (own.matches !== 0) part.matches |= 1 << k;
      for (const member of own.members)
      {
        if (!part.members.some(taken => taken.row === member.row)) part.members.push(member);
      }
    }
    return part;
  }

  /**
   * A declared class, by registered name or constructor, as a row names it. A row naming a class with no record is
   * our bug, and fails where the record is read.
   *
   * @param {string|Function} type The class.
   * @returns {ClassInfo} Its record.
   */
  static _resolve(type)
  {
    return typeof type === "string" ? ClassInfo._byName.get(type) : ClassInfo.findNearest(type);
  }
}
