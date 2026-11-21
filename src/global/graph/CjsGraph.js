import { BLUELISTEVENT, EDITFLAGS } from "../consts/blue.js";
import { ClassInfo } from "../blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../blueexposure/ClassInfoCompile.js";
import { beMapMemberOffset } from "../blueexposure/blueUtil.js";
import { BlueVariable } from "../blueexposure/BlueVariable.js";
import { BeClasses, getClassRegistration, getRegisteredConstructor } from "../blueexposure/registry.js";
import { VarEntry } from "../blueexposure/VarEntry.js";
import { CjsGraphState } from "./CjsGraphState.js";
import { GRAPH_METADATA_KEY, GRAPH_TYPES, GraphMemberFlags, GraphOperation, VARTYPE } from "./graphTypes.js";
import { getGraphHandler } from "./types/index.js";

/**
 * A walk's Map or Set forEach callback: one value into the frame's copied items.
 * @this {{copied: Array<*>, itemCount: number}} The frame.
 * @param {*} item The value.
 * @returns {void}
 */
function CopyItem(item)
{
  this.copied[this.itemCount++] = item;
}

/**
 * Object traversal and value operations over shared ClassInfo records.
 *
 * Independent registration, declared-edge traversal and value operations.
 */
export class CjsGraph
{

  /** One record per class: the bridge's one store, which Blue's compile fills too. */
  static _classes = ClassInfo._byType;

  /** The edgeType of a member that declares no class. */
  static _noTypes = [];

  /** Stable declared names, never inferred from Function.name. */
  static _names = ClassInfo._byName;

  /** Counts definitions: a selection compiled before the last one is rebuilt on its next use, and a walk under way fails. */
  static get _revision() { return ClassInfo._revision; }

  /** Derived selection tables, weakly keyed by immutable selection descriptions. */
  static _selections = new WeakMap();

  /** Reusable traversal storage, isolated by active call depth for nested visitors. */
  static _traversals = [];

  /** traverse's options when none are given, so an omitted bag is not a new object per call. */
  static _noOptions = {};

  /** The bit each edge kind sets in a walk's edge mask. */
  static _edgeBits = { embed: 1, ref: 2, refWeak: 4, weak: 8 };

  /** The highest pass number before the marks restart: the largest small integer, which V8 stores unboxed. */
  static _maxPass = 0x3fffffff;

  /** Number of currently active synchronous traversals. */
  static _traversalDepth = 0;

  /** A member's flags when its definition gives none. */
  static _defaultFlags = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST;

  /** The flags of a member no value operation reads. */
  static _unread = GraphMemberFlags.BINARY | GraphMemberFlags.RUNTIMEONLY;

  /** The flags that each let a value in. */
  static _accepting = EDITFLAGS.WRITE | EDITFLAGS.PERSIST | EDITFLAGS.RPERSIST;

  /** Value keys that are not members. */
  static _reserved = new Set([ "_type", "_id", "_ref", GRAPH_METADATA_KEY ]);

  /** The store that holds object metadata, supplied by whoever owns one. Null keeps none. */
  static _metadata = null;

  /** The teardown of an object whose class has no lifetime record: nothing to run. */
  static _noTeardown = { destruct: false, onDestruct: false, destructors: [] };

  /**
   * Registers or replaces a class's own definition while retaining its class-info identity.
   * Definition shape: { name, members: [{ name, key?, type?, edge?, flags? }], interfaces? }.
   * A member's type is a GRAPH_TYPES name; one with no type describes and walks, and refuses
   * every value operation. flags holds its Be::EDITFLAGS and GraphMemberFlags, READWRITE | PERSIST
   * by default. item names the type of a values list, length a length of its own, and options
   * anything rare. Rows created here are CJS; exposed declarations supply their canonical row.
   * edge is { kind, type?, collection?, map? }: type is a class, a name or a list of them, the
   * first being the declared one, and collection is true or "list", "array", "set" or "map".
   * interfaces names classes an instance also counts as without inheriting from them.
   * bases is its C++ base list and chainTo the class its exposure table continues into, or null.
   * destructor is this level's own _Destructor, its C++ destructor body, or null; a base's belongs to the base.
   * capabilities lists ClassInfoCompile.Capability names; destruct reaches every class below along the base list.
   * OnDestruct is no definition key: it is a method of the class, found by ordinary dispatch.
   * initialize, notify and listNotify say instances take Initialize, OnModified and
   * OnListModified. ownValues says instances hold values that are not members,
   * through GetOwnValues, SetOwnValues and IsOwnValues. customPersist, list, proxy and abstract are
   * facts for readers, and layout a structure record's { size, boundaries, fields }.
   * The class's record is whole when this returns: its members by name and its teardown are built here, and
   * rebuilt for every class derived from it. A base given by a name must already be defined. A class defined
   * again under another name is no longer reached by a class that chains to the old name, which loses its rows.
   * A definition that throws leaves the record, and every row handed in, as it was.
   *
   * Compiles each member to one flat object; authored default values are not cloned.
   */
  static define(ctor, definition)
  {
    if (typeof ctor !== "function") throw new TypeError("Graph class requires a constructor.");
    const name = definition.name;
    if (typeof name !== "string" || !name) throw new TypeError("Graph class requires a stable name.");
    if (definition.onDestruct !== undefined) throw new TypeError("Graph onDestruct is not a definition key: write OnDestruct on the class.");
    if (definition.destructor != null && typeof definition.destructor !== "function")
      throw new TypeError("Graph destructor must be a function or null.");
    const existing = this._classes.get(ctor);
    if (existing && existing.classId !== name) throw new TypeError("Class identity cannot be renamed by a definition update.");
    const named = this._names.get(name);
    if (named && named !== existing) throw new TypeError(`Graph class name already registered: ${name}`);

    const members = [];
    const names = new Set();
    // Each row handed in, and what it held before this definition filled it.
    const rows = [], held = [];
    const info = existing ?? new ClassInfo(ctor, definition);

    try
    {
      for (const member of definition.members ?? [])
      {
        if (typeof member.name !== "string" || !member.name) throw new TypeError("Graph member requires a name.");
        if (names.has(member.name)) throw new TypeError(`Duplicate graph member: ${name}.${member.name}`);
        if (member.index !== undefined && (!Number.isSafeInteger(member.index) || member.index < 0))
          throw new TypeError(`Graph member index must be a non-negative integer: ${name}.${member.name}`);
        names.add(member.name);

        if (member.row !== undefined)
        {
          rows.push(member.row);
          held.push({ ...member.row });
        }
        members.push(this.compileMember(member));
      }
      const declared = { ...definition, members, interfaces: definition.interfaces ?? [] };

      // A lifetime declared before the definition (defineLifetime) stays.
      const lifetime = info.lifetime ?? {
        name, bases: declared.bases ?? [], destructor: declared.destructor ?? null,
        capabilities: ClassInfoCompile.checkCapabilities(declared.capabilities ?? [], name)
      };
      // A row the record already held has its owner from the class that made it.
      for (let i = 0; i < members.length; i++) if (members[i].owner === null) members[i].owner = info;
      this._replace(info, declared, lifetime);
    }
    catch (error)
    {
      for (let i = 0; i < rows.length; i++) Object.assign(rows[i], held[i]);
      throw error;
    }

    return info;
  }

  /** Collects declarations; ClassInfo.compile resolves them after definitions are supplied. */
  static _replace(info, declared, lifetime, typeDeclaration = info._typeDeclaration)
  {
    ClassInfo.setData(info.ctor, { declared, lifetime, _typeDeclaration: typeDeclaration });
  }

  /**
   * Publishes own type facts without claiming values or lifecycle behavior. Values definitions keep these facts.
   *
   * Hosts normalize their declarations here; the graph imports no schema or exposure decorators.
   *
   * @param {Function} ctor The constructor.
   * @param {{classId?: string|null, name?: string|null, bases?: Function[], interfaces?: (string|Function)[]|null, chainTo?: Function|string|null}} definition
   *   Own facts; classId names the record when it has none yet, name is the registered IID.
   * @returns {ClassInfo} The shared record, with closures built atomically for it and its dependents.
   */
  static _defineType(ctor, { classId = null, name = null, bases = [], interfaces = null, chainTo = null })
  {
    if (typeof ctor !== "function") throw new TypeError("Graph type requires a constructor.");
    if (name !== null && (typeof name !== "string" || !name)) throw new TypeError("Graph type name must be a stable name or null.");
    if (!Array.isArray(bases) || bases.some(base => typeof base !== "function")) throw new TypeError("Graph type bases must be constructors.");
    if (interfaces !== null && (!Array.isArray(interfaces) || interfaces.some(item => typeof item !== "function" && (typeof item !== "string" || !item))))
      throw new TypeError("Graph interfaces must be registered IID names or constructor references.");
    if (chainTo !== null && typeof chainTo !== "function" && (typeof chainTo !== "string" || !chainTo))
      throw new TypeError("Graph exposure parent must be a constructor or registered name.");
    if (interfaces === null && chainTo !== null) throw new TypeError("Graph exposure parent requires an own interface table.");
    const info = this._record(ctor, classId ?? name);
    const previous = info._typeDeclaration;
    if (previous && previous.name === name && previous.chainTo === chainTo
      && previous.bases.length === bases.length && previous.bases.every((base, index) => base === bases[index])
      && (previous.interfaces === null ? interfaces === null : interfaces !== null
        && previous.interfaces.length === interfaces.length && previous.interfaces.every((item, index) => item === interfaces[index]))) return info;
    this._replace(info, info.declared, info.lifetime, { name, bases: bases.slice(), interfaces: interfaces?.slice() ?? null, chainTo });
    return info;
  }

  /**
   * Returns a value when its native or declared base ancestry contains the contract.
   *
   * JavaScript lacks C++ multiple-inheritance casts. An undeclared subclass answers with its nearest declared ancestor's bases.
   *
   * @param {*} value The value to test.
   * @param {Function} Contract The base constructor.
   * @returns {*} The value on a match, otherwise null.
   */
  static cast(value, Contract)
  {
    if (value === null || value === undefined) return null;
    if (typeof Contract !== "function" || !Contract.prototype)
      throw new TypeError("CjsGraph.cast requires a contract class.");
    if (value instanceof Contract) return value;
    const Constructor = value.constructor;
    if (typeof Constructor !== "function") return null;
    return this._findTypeInfo(Constructor)?.compiled.bases.includes(Contract) ? value : null;
  }

  /**
   * Retrieves compiled type information for the nearest declared class; lookup never creates a class definition.
   *
   * An undeclared subclass answers as its nearest declared ancestor, as an unexposed C++ subclass inherits its parent's virtual QueryInterface.
   */
  static _getTypeInfo(Constructor)
  {
    const info = this._findTypeInfo(Constructor);
    if (info === null) throw new TypeError("Missing class definition.");
    return info;
  }

  /**
   * As _getTypeInfo, but null for a class with no declared class in its ancestry, which has no interfaces or bases.
   *
   * A value of a class that is not Blue answers no interface, as Carbon's QueryInterface answers E_NOINTERFACE.
   */
  static _findTypeInfo(Constructor)
  {
    for (let type = Constructor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      const info = ClassInfo.getData(type);
      if (info !== null) return ClassInfo.ready(info);
    }
    return null;
  }

  /**
   * A class's record; a declaration that names its class makes it when there is none yet.
   *
   * Only a named declaration creates a record; nothing is made for an unknown class. A defined class's record is
   * made first by its define, so the compose declarations and lifetimes inside the define find it here.
   *
   * @param {Function} ctor The constructor.
   * @param {string|null} name The declared name.
   * @returns {ClassInfo} The record.
   */
  static _record(ctor, name)
  {
    const info = ClassInfo.getData(ctor);
    if (info !== null) return info;
    if (!name) throw new TypeError("Missing class definition: a declaration must name its class.");
    return new ClassInfo(ctor, { name });
  }

  /**
   * Compiles one member definition to the row every walk reads. A definition that names a `row`
   * the record already holds has that row filled, not copied: its maker's name, key, index,
   * VARTYPE, IID and sign stay, and only the graph's own fields are written.
   * Modelled on: Be::VarEntry (blueexposure/include/BlueTypes.h:326-376).
   *
   * One shape: the type's data copied flat, then name, flags and edge. JS keys replace offsets.
   */
  static compileMember(member)
  {
    const entry = member.type === undefined ? GRAPH_TYPES.invalid : GRAPH_TYPES[member.type];
    const flags = member.flags ?? this._defaultFlags;
    if (!entry) throw new TypeError(`Unknown graph type: ${member.type}`);

    const edge = member.edge ? this._compileEdge(member.edge) : null;

    let row = member.row;
    if (row === undefined)
    {
      row = new VarEntry();
      row.origin = ClassInfo.Origin.CJS;
      row.name = member.name;
      row.key = member.key ?? member.name;
      row.index = member.index ?? -1;
      // Checked once here, as the compile checks Blue's rows; beMapMemberOffset trusts it.
      if (!Number.isInteger(row.index)) throw new TypeError(`Member ${row.name} has an invalid storage index.`);
      row.type = (flags & GraphMemberFlags.BINARY) !== 0 ? VARTYPE.BINARYBLOCK : entry.storage;
      row.signed = entry.signed === true;
      // The IID the definition gives (a container's interface, a reference's class), else the type's own.
      row.iid = member.iid ?? entry.iid ?? null;
      row.enumType = member.enumType ?? null;
    }
    row.role = member.role ?? "attribute";
    // A value Carbon persists through a Blue math wrapper (an IROOT row whose type stores a value) is held as that value:
    // its variable is the value's type's.
    row.variable = BlueVariable.getBlueVariableFromVarType(row.type === VARTYPE.IROOT && entry.storage !== VARTYPE.IROOT ? entry.storage : row.type);
    row.direct = entry.direct === true;
    row.length = member.length ?? entry.length ?? 0;
    row.bits = entry.bits ?? 0;
    row.ctor = entry.ctor ?? null;
    row.check = entry.check ?? null;
    row.item = this._compileItem(member);
    row.flags = flags;
    row.options = member.options ?? null;
    row.edgeKind = edge === null ? null : edge.kind;
    row.edgeType = edge === null ? this._noTypes : edge.types;
    row.collection = edge === null ? member.collection ?? null : edge.collection;
    return row;
  }

  /** The compiled row for a member's items, or null; the declaration is a type name, or { type, item } for a nested list. */
  static _compileItem(member)
  {
    if (member.item === undefined) return null;

    return this.compileMember(typeof member.item === "string" ? { name: member.name, type: member.item } : { ...member.item, name: member.name });
  }

  /**
   * Supplies the object metadata store: GetMetadata(object) and Set(object, key, value).
   *
   * The graph imports nothing of Blue; Blue hands over BeObjectMetadata.
   */
  static setMetadataStore(store)
  {
    this._metadata = store;
  }

  /**
   * Whether a constructor already has a definition.
   */
  static isDefined(ctor)
  {
    return this._classes.get(ctor)?.declared != null;
  }

  /**
   * Whether a constructor has a lifetime record.
   *
   * A class with nothing to end has none: see defineLifetime's caller.
   *
   * @param {Function} ctor The constructor.
   * @returns {boolean} True when defineLifetime or define has recorded one.
   */
  static hasLifetime(ctor)
  {
    const info = this._classes.get(ctor);
    return info !== undefined && info.lifetime !== null;
  }

  /**
   * Declares ancestry, an own destructor and own capabilities without claiming a value/member definition.
   *
   * A host can register lifetime before opting into graph value operations, in the same record.
   *
   * @param {Function} ctor The constructor.
   * @param {{name?: string|null, bases?: Function[], destructor?: Function|null, capabilities?: string[]}} definition
   *   The class's stable name for messages, its own ancestry, _Destructor and declared capabilities.
   * @returns {ClassInfo} The shared record, retained by subsequent full definitions.
   */
  static defineLifetime(ctor, { name = null, bases = [], destructor = null, capabilities = [], onDestruct })
  {
    if (typeof ctor !== "function") throw new TypeError("Graph lifetime requires a constructor.");
    if (onDestruct !== undefined) throw new TypeError("Graph onDestruct is not a definition key: write OnDestruct on the class.");
    if (destructor !== null && typeof destructor !== "function") throw new TypeError("Graph destructor must be a function or null.");
    if (!Array.isArray(bases) || bases.some(base => typeof base !== "function"))
      throw new TypeError("Graph lifetime bases must be constructors.");
    ClassInfoCompile.checkCapabilities(capabilities, name ?? "Graph lifetime");
    const info = this._record(ctor, name);
    const previous = info.lifetime;
    const same = previous && previous.destructor === destructor && previous.name === name
      && previous.bases.length === bases.length && previous.bases.every((base, i) => base === bases[i])
      && previous.capabilities.length === capabilities.length
      && previous.capabilities.every((capability, i) => capability === capabilities[i]);
    if (!same)
    {
      this._replace(info, info.declared, { name, bases: bases.slice(), destructor, capabilities: capabilities.slice() });
    }
    return info;
  }

  /**
   * Returns a class's record, which define built. A class with no definition of its own answers with its nearest
   * defined ancestor's, as a C++ subclass with no exposure inherits its parent's ExposeToBlue.
   *
   * Accepts a registered constructor or stable declared name; unknown classes fail.
   */
  static getClassInfo(type)
  {
    let info = null;
    if (typeof type === "string") info = this._names.get(type);
    else for (let ctor = type; typeof ctor === "function" && ctor !== Function.prototype && !info?.declared; ctor = Object.getPrototypeOf(ctor)) info = this._classes.get(ctor);
    if (!info?.declared) throw new TypeError(typeof type === "string" ? `Unknown graph class: ${type}` : "Unknown graph class.");
    return ClassInfo.ready(info);
  }

  /**
   * The check a class static adds to a door: the object is exactly that class, never a subclass.
   *
   * CjsGraph's own doors take any registered object; Foo.get(object) takes a Foo only.
   *
   * @param {Function} ctor The class whose static was called.
   * @param {object} object The object handed in.
   * @returns {object} The same object.
   */
  static door(ctor, object)
  {
    if (object === null || typeof object !== "object" || object.constructor !== ctor)
      throw new TypeError(`${this.getClassInfo(ctor).declared.name} takes exactly its own class.`);
    return object;
  }

  /**
   * The check a class static adds to values: a _type they name is that class's.
   *
   * Values with no _type pass; whether they are plain is the door's own check.
   *
   * @param {Function} ctor The class whose static was called.
   * @param {*} values The values handed in.
   * @returns {*} The same values.
   */
  static doorValues(ctor, values)
  {
    const name = this.getClassInfo(ctor).declared.name;
    if (values !== null && values !== undefined && values._type !== undefined && values._type !== name)
      throw new TypeError(`${name} takes values of its own class, not _type ${values._type}.`);
    return values;
  }

  /**
   * Returns an object's runtime state, creating it on the first ask. Nothing else creates one.
   *
   * An object that is never asked keeps `__cjs` null and costs nothing.
   *
   * @param {object} object The object.
   * @returns {CjsGraphState} Its state.
   */
  static getState(object)
  {
    return object.__cjs ??= new CjsGraphState();
  }

  /**
   * Whether an object is being destructed or has been: its state is above ALIVE.
   *
   * Creates nothing and checks no class, so any object may be asked.
   *
   * @param {object} object The object.
   * @returns {boolean} False for an object with no state.
   */
  static isDestructed(object)
  {
    const state = object.__cjs;
    return state != null && state.state > CjsGraphState.State.ALIVE;
  }

  /**
   * Ends a registered object, once, and says whether it ran. In order:
   * 0. Its class, or a class in its base list, must declare the destruct capability; otherwise this throws.
   * 1. An object that is being destructed or has been answers false; nothing runs again.
   * 2. Its OnDestruct(options) runs while the object still reads as alive. If it answers false the
   *    object refuses: no state changes and no destructor runs. One that throws leaves it alive.
   * 3. The state becomes DESTRUCTING, each level's _Destructor runs (finalDelete), and the state
   *    becomes DESTRUCTED.
   *
   * JavaScript ends nothing by itself, so the graph holds the state. OnDestruct is one method, the most derived, found by ordinary dispatch. No member is entered and no reference is cleared. A _Destructor that throws still leaves the object DESTRUCTED, and the error is rethrown: a C++ destructor that throws ends the program, so Carbon has no half-destroyed object to copy, and one left DESTRUCTING would read as alive to nothing and destructed to nothing. Only an answer of exactly false refuses. An object with no __cjs field gains one here.
   *
   * @param {object} target The registered object.
   * @param {*} [options] Whatever the caller gave Destruct, handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call or a refusal.
   */
  static destruct(target, options)
  {
    const teardown = this._getTeardown(target);
    if (!teardown.destruct) throw new TypeError(`${this._lifetimeName(target.constructor)} does not declare the destruct capability.`);
    if (this.isDestructed(target)) return false;
    if (teardown.onDestruct && target.OnDestruct(options) === false) return false;

    const state = this.getState(target);
    state.state = CjsGraphState.State.DESTRUCTING;
    try
    {
      for (let i = 0; i < teardown.destructors.length; i++) teardown.destructors[i].call(target);
    }
    finally
    {
      state.state = CjsGraphState.State.DESTRUCTED;
    }
    return true;
  }

  /**
   * Runs an object's C++ destruction: each level's own _Destructor, most derived first, along
   * the class's base list, a shared ancestor once.
   * Modelled on: RootRefLock::FinalDelete (blueexposure/include/BlueClass.h:157-161), which runs
   * the destructor.
   *
   * JavaScript runs no destructor, so the graph calls each level's body in C++'s order. It reads no state, sets none, checks no capability and enters no member, so it runs for any object, more than once if asked; each _Destructor owns its repeat safety. An object whose class has no record has no destructor to run. Nothing is freed.
   *
   * @param {object} object The object.
   * @returns {void}
   */
  static finalDelete(object)
  {
    const { destructors } = this._getTeardown(object);
    for (let i = 0; i < destructors.length; i++) destructors[i].call(object);
  }

  /**
   * The name a message gives a class: its lifetime record's or its definition's.
   *
   * Never Function.name, which a minifier rewrites.
   *
   * @param {Function} ctor The constructor.
   * @returns {string} The name.
   */
  static _lifetimeName(ctor)
  {
    const info = this._classes.get(ctor);
    return info?.lifetime?.name ?? info?.declared?.name ?? "A class with no graph record";
  }

  /**
   * An object's teardown, which its class's definition built: whether its class is
   * destruct-capable, whether it has an OnDestruct, and its destructors in destruction order.
   *
   * An object whose class has no lifetime record gets the empty teardown.
   *
   * @param {object} object The object.
   * @returns {{destruct: boolean, onDestruct: boolean, destructors: Function[]}} The teardown.
   */
  static _getTeardown(object)
  {
    const info = this._classes.get(object.constructor);
    return info ? ClassInfo.ready(info).compiled.teardown ?? this._noTeardown : this._noTeardown;
  }

  /**
   * Visits registered objects once, depth-first, in eligible declaration/list order.
   * visit(object, classInfo, parent, member, index) may return false to skip that object's children. parent and
   * member say where the object was found (null for the root), and index its position in that member's collection
   * (-1 for a direct member), as Carbon's EnumerateChildren callbacks do (Find.h:66-137).
   * options.revisit(object, classInfo, parent, member, index) is told of every later sighting of an object already
   * visited in this walk; the walk does not enter it again.
   * options.edges selects embed/ref/refWeak/weak edges (default embed and ref);
   * options.acceptMember(member, classInfo) filters BEFORE inherited name resolution.
   *
   * Synchronous and read-only. Each call depth keeps the member lists of its last walk, so a repeat walk with the same
   * edges and acceptMember allocates nothing; acceptMember must answer the same for a class for as long as it is
   * passed. Nested calls have their own marks and stack; no graph objects survive in idle frames.
   */
  static traverse(root, visit, options = this._noOptions)
  {
    return this._traverse(root, visit, options, null);
  }

  /**
   * Compiles the plan a targeted walk follows, once, without reading any instance: which classes match, and which of
   * each class's members can lead to a match. A walk that repeats (GetResources) compiles its plan once and reuses it.
   * definition: { matchClass(classInfo), edges?, acceptMember(member, classInfo)? }, the last two as traverse takes
   * them. The predicates must answer the same for a class for the plan's lifetime; a define recompiles it.
   *
   * Ours: Carbon walks its member tables every time (Find.h:66-137) and has no compiled plan.
   *
   * @param {{matchClass: function(object): boolean, edges?: string[], acceptMember?: function(object, object): boolean}} definition The plan.
   * @param {?Array<object>} [diagnostics=null] Receives a record per member whose target class is unknown or dynamic.
   * @returns {object} The plan, for select.
   */
  static compileSelection(definition, diagnostics = null)
  {
    if (typeof definition.matchClass !== "function") throw new TypeError("Selection requires matchClass.");
    const selection = {
      matchClass: definition.matchClass,
      acceptMember: definition.acceptMember ?? null,
      edges: Array.from(definition.edges ?? ["embed", "ref"])
    };
    this._selections.set(selection, this._compileSelection(selection, diagnostics));
    return selection;
  }

  /**
   * The targeted walk: traverse's walk, entering only the members of a compiled plan that can lead to a match, and
   * calling visit(object, classInfo, parent, member, index) for a matching object only, with where it was found as
   * traverse gives it. A later sighting of a visited object is not reported. visit may return false to skip that object's
   * children, as Carbon's Find skips below a match with prune (Find.cpp:230-231). A define since the plan was
   * compiled recompiles it first.
   *
   * The walk does not read a branch the plan skips, so it does not check that branch's storage; traverse does.
   *
   * @param {?object} root Where the walk starts.
   * @param {object} selection A plan from compileSelection.
   * @param {function(object, object, ?object, ?object, number): (boolean|void)} visit Called per matching object.
   * @returns {number} How many objects were visited, matching or not.
   */
  static select(root, selection, visit)
  {
    let compiled = this._selections.get(selection);
    if (!compiled) throw new TypeError("Selection must come from compileSelection.");
    if (compiled.revision !== this._revision)
    {
      compiled = this._compileSelection(selection, null);
      this._selections.set(selection, compiled);
    }
    return this._traverse(root, visit, null, compiled);
  }

  /**
   * Carbon's EnumerateChildren(obj, onAttribute, onListItem, onDictItem, filter) (Find.h:66-137): one object's
   * children, with where each was found. filter(row) decides each member, as Carbon's does for every IROOT and
   * IROOTPTR member, collections included. A direct member's object goes to onAttribute(child, class, row, 0), a list
   * or set item to onListItem(child, index, row, collection), a map value to onDictItem(child, key, row, map). A null
   * child is skipped, as Carbon skips a null IROOTPTR and a null item. The Find ports' walks are built on it, with
   * Carbon's own stacks and seen sets. It reads storage as Carbon reads a member at its offset: a data value, never an
   * accessor (_readStorage), where traverse reads by key.
   *
   * Rows are walked as Carbon walks them: the class's own table, then each exposure parent's (Find.h:72-94), so a
   * class whose exposure ends without EXPOSURE_CHAINTO walks none of its JavaScript parent's rows. allowedOrigins
   * picks them by origin: Carbon's alone by default, BLUE_IMPOSTER adds our exposed rows. Origins that include CJS
   * (ClassInfo.typedOrigins) walk instead every typed member of the JavaScript class and its parents, exposed or not,
   * once per key and slot, for a caller of ours that needs them.
   *
   * @adapted Carbon tests mType for IROOT and IROOTPTR. A JavaScript member's object edge is its edgeKind: embed, ref
   *   or refWeak, while weak is Carbon's IROOTWEAKREF and is no child. Its container is the row's collection, since a
   *   plain array cannot be cast to IList. A property has no storage (Carbon's mSize 0). A raw struct and a structure
   *   list hold records, not objects, and an embedded member of no declared class is opaque storage: none is entered.
   *   The class is the row's owner where Carbon passes its ClassInfo, and the offset is 0; the item callbacks also get
   *   the row and the collection, which Carbon reaches through the list object, and a map value's key where Carbon
   *   passes its position. A null object, or one with no class, has no children. An unset member or slot is skipped like
   *   a null one: a C++ member always exists, a JavaScript field may not.
   * @param {?object} obj Object whose immediate children are enumerated.
   * @param {function(object, ?Function, object, number): void} onAttribute Direct member child.
   * @param {function(object, number, object, (Array<*>|Set<*>)): void} onListItem List or set item.
   * @param {function(object, *, object, (Map<*, *>|object)): void} onDictItem Map value.
   * @param {function(object): boolean} filter Row test, given each member's row.
   * @param {string[]} [allowedOrigins=ClassInfo.blueOrigins] The rows walked, by origin.
   * @returns {void}
   */
  static enumerateChildren(obj, onAttribute, onListItem, onDictItem, filter, allowedOrigins = ClassInfo.blueOrigins)
  {
    if (obj === null || typeof obj !== "object") return;

    if (ClassInfo.allowsUnexposed(allowedOrigins))
    {
      // Ours: every typed row of each record along the JavaScript `extends` chain, the derived class's first; a
      // member is walked once, by its key and slot.
      const walked = new Set();
      for (let type = obj.constructor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
      {
        const record = ClassInfo.getData(type);
        if (record === null || record.declared === null) continue;
        for (const row of record.declared.members)
        {
          const at = `${row.key}\u0000${row.index}`;
          if (walked.has(at)) continue;
          walked.add(at);
          this._enumerateRow(obj, row, onAttribute, onListItem, onDictItem, filter);
        }
      }
      return;
    }

    for (let type = ClassInfo.exposeToBlue(obj.constructor); type !== null; type = type.parentClassInfo)
    {
      for (const row of type.memberTable)
      {
        // A Carbon exposure names its macro (a row of origin BLUE); ours does not (BLUE_IMPOSTER).
        if (allowedOrigins.includes(row.origin)) this._enumerateRow(obj, row, onAttribute, onListItem, onDictItem, filter);
      }
    }
  }

  /**
   * The body of enumerateChildren's loop for one row: the objects it holds, as Find's walk does for one IROOT or
   * IROOTPTR row (Find.h:76-91).
   * @param {object} obj The object holding the member.
   * @param {object} row The member's row.
   * @param {function(object, ?Function, object, number): void} onAttribute Direct member child.
   * @param {function(object, number, object, (Array<*>|Set<*>)): void} onListItem List or set item.
   * @param {function(object, *, object, (Map<*, *>|object)): void} onDictItem Map value.
   * @param {function(object): boolean} filter Row test.
   * @returns {void}
   */
  static _enumerateRow(obj, row, onAttribute, onListItem, onDictItem, filter)
  {
    const edge = row.edgeKind;
    if (row.role === "property" || !filter(row)) return;
    if (edge === null || edge === "weak" || row.type === VARTYPE.RAWSTRUCT || row.iid === "IBlueStructureList" || (edge === "embed" && row.edgeType.length === 0)) return;

    let value = this._readStorage(obj, row.key);
    if (row.index >= 0) value = this._readStorage(value, row.index);
    if (value === null || typeof value !== "object") return;
    switch (row.collection)
    {
      case null:
        onAttribute(value, row.owner?.ctor ?? null, row, 0);
        return;

      case "list":
      case "array":
      case "set":
      {
        if (value instanceof Set)
        {
          let index = 0;
          for (const item of value)
          {
            if (item !== null && typeof item === "object") onListItem(item, index, row, value);
            index++;
          }
          return;
        }
        if (!Array.isArray(value)) return;
        for (let i = 0; i < value.length; i++)
        {
          const entry = Object.getOwnPropertyDescriptor(value, i);
          if (entry && entry.value !== null && typeof entry.value === "object") onListItem(entry.value, i, row, value);
        }
        return;
      }

      case "map":
      {
        if (value instanceof Map)
        {
          for (const [ key, item ] of value) if (item !== null && typeof item === "object") onDictItem(item, key, row, value);
          return;
        }
        for (const key of Object.keys(value))
        {
          const item = Object.getOwnPropertyDescriptor(value, key).value;
          if (item !== null && typeof item === "object") onDictItem(item, key, row, value);
        }
      }
    }
  }

  /**
   * Reads a member's storage as Carbon reads a member at its offset: a data value, never a JavaScript accessor, own or
   * inherited.
   * @param {*} value The owner.
   * @param {string|number} key Storage key or index.
   * @returns {*} The stored value, or undefined.
   */
  static _readStorage(value, key)
  {
    for (let current = value; current !== null && typeof current === "object"; current = Object.getPrototypeOf(current))
    {
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (descriptor) return descriptor.value;
    }
    return undefined;
  }

  /**
   * Returns an object's values as a plain bag, written from its compiled members. A member equal
   * to a new instance's is left out, as a writer's m_skipDefaults does (IRootWriter.cpp:10,41).
   * options: full includes constructor defaults; persistOnly defaults to true and writes PERSIST members; roundTrip writes only
   * members a read takes back; refs (default true) writes a shared object once, then _ref, while false
   * writes it at every reference and a cycle never ends; typeTags writes _type where the class
   * differs from the declared one; forceTypeTags writes it always; copyOverride(object) may
   * return an object to hold in place of writing a held one, which set then keeps as a reference.
   * allowedOrigins restricts rows to the supplied ClassInfo origins. Omitted, it selects Blue and meta exposure rows.
   * Modelled on: YamlWriter::WriteIRoot (blue/src/YamlWriter.cpp:322-376).
   *
   * Plain values replace YAML events. A second sight anchors the first bag, as YamlWriter does.
   */
  static get(object, options = {})
  {
    return this._writeObject(object, this._noTypes, this._beginGet(options));
  }

  /**
   * Writes values into an existing object: IsEqual skips what already matches, and each changed
   * member is recorded. A nested object read in place records a nested bag, a replaced reference
   * records the live object, and a changed list records its whole new plain array, so the
   * record can be replayed through set. Returns that record, or false when nothing changed.
   * Then, children first and once references resolve, each changed object is told
   * commitValues(changedNames). Set never calls Initialize.
   * options: validate (default true) runs each handler's IsValidValue on the incoming value;
   * skipEquality writes every value; skipEvents tells nothing and writes lists raw; idMap, a Map
   * of id to object, is this set's _id table: its entries resolve _ref, and a record then holds
   * _ref in place of a live object, with the map holding the object.
   * allowedOrigins restricts rows as in get, including on nested objects.
   * A nested object is the child's own set, so its owner is told only of its own members.
   * A failure rolls nothing back and tells nothing.
   * Modelled on: Blue::DictReader::ReadMembers, without its notification during the walk.
   *
   * The door's rules (the graph README), not Carbon's reader.
   */
  static set(object, values, options = {})
  {
    if (!this._isValues(values, "set")) return false;

    const operation = this._beginSet(options, GraphOperation.SET);
    this._shareContext(operation, options.importContext);
    try
    {
      const changes = this.setObject(object, values, this._noTypes, operation);
      if (!operation.importContext) this._finish(operation);
      else operation.importContext.deferValuesCompletion(() =>
      {
        for (const entry of operation.completions.values()) this._settleCompletion(entry, operation);
        this._recordChanges(operation);
        for (const entry of operation.completions.values()) this._complete(entry, operation);
      });
      return operation.completions.get(object)?.changes ?? changes;
    }
    catch (error)
    {
      if (operation.importContext) operation.importContext.cancelListEdits();
      throw error;
    }
  }

  /**
   * Tells an object about its own members; it never reaches children. Calls OnModified once per
   * NOTIFY member, in member-table order: every one when names is null, otherwise those named.
   * A named member without NOTIFY is skipped. An unknown name throws unless
   * options.skipValidation, which SetValues passes for names it has already checked.
   *
   * Our helper over Carbon's per-member INotify, for SetValues and for direct writes. It keeps no baseline and compares nothing. Options are opt-outs (skip...). Engine code never calls it.
   *
   * @param {object} object The object whose members changed.
   * @param {string|string[]|null} [names=null] One member, several, or null for all.
   * @param {{skipValidation?: boolean}} [options={}] Opt-outs.
   * @returns {void}
   */
  static commitValues(object, names = null, options = {})
  {
    const info = this._getObjectInfo(object, this._noTypes);
    const list = typeof names === "string" ? [ names ] : names;

    if (list !== null && !options.skipValidation)
    {
      for (let i = 0; i < list.length; i++)
      {
        if (!this._FindEntry(info, list[i])) throw new TypeError(`Unknown graph member: ${info.declared.name}.${list[i]}`);
      }
    }

    this._notify(object, info, list);
  }

  /**
   * Returns what set would change, as values, or false, and writes nothing. A held object's
   * differences nest, as set's record does; anything else is the value it would write.
   *
   * A list is one whole value: its items are only matched once they carry a _guid or a declared key, neither of which exists yet.
   */
  static diff(object, values, options = {})
  {
    if (!this._isValues(values, "diff")) return false;

    return this._diffObject(object, values, this._noTypes, this._beginSet(options, GraphOperation.SET));
  }

  /** The differences of one object. Reads only. */
  static _diffObject(object, values, type, options)
  {
    const info = this._getObjectInfo(object, type);
    if (values._id !== undefined) this._setAnchor(values._id, object, options);

    const members = this._getMemberTable(info, GraphOperation.SET, options).byName;
    let changes = false;

    for (const name of Object.keys(values))
    {
      const member = members[name];

      if (!member)
      {
        if (this._reserved.has(name) || this._FindEntry(info, name) || info.declared.ownValues === true) continue;
        throw new TypeError(`Unknown graph member: ${info.declared.name}.${name}`);
      }

      const value = values[name], stored = this._readMember(object, member);
      if (this._isValueLike(stored, member, value, options)) continue;

      if (changes === false) changes = {}; // alloc: only once something differs.

      if (member.edgeKind !== null && member.collection === null && stored !== null && value !== null
        && this.isPlain(value) && value._ref === undefined && (value._type === undefined || this.isType(stored, value._type)))
        changes[name] = this._diffObject(stored, value, member.edgeType, options);
      else changes[name] = value;
    }

    return changes;
  }

  /**
   * Creates an object and writes every value, with no comparison and no change tracking, then
   * returns it. Once references resolve each created object gets Initialize if it has one,
   * and otherwise OnModified per NOTIFY member: Carbon's readers make it either or
   * (DictReader.cpp:163-169, BlackReader.cpp:415-421, YamlReader.cpp:1348-1353). A mapped list
   * still gets LOADFINISHED, as ReadList sends it on a fresh load (DictReader.cpp:473-476).
   * type is a constructor, a registered name, or null when values names its own _type.
   * options as set; valuesMode returns plain values instead, leaving _type as data.
   *
   * Create + set + complete. An unknown class is an error, never a plain object.
   */
  static from(type, values, options = {})
  {
    if (!this._isValues(values, "from")) values = {};
    if (options.valuesMode === true) return this._copyValues(values);
    if (values._ref !== undefined) throw new TypeError("Graph from cannot construct a root from _ref.");

    const operation = this._beginSet(options, GraphOperation.CREATE);
    const context = options.importContext;
    this._shareContext(operation, context);
    try
    {
      const object = this.createObject(values, type === null ? this._noTypes : [ type ], operation);
      if (!context) this._finish(operation, object);
      return object;
    }
    catch (error)
    {
      if (context) context.cancelListEdits();
      throw error;
    }
  }

  /**
   * Copies PERSIST members into an existing target, keeping its identity, as Carbon's Copier
   * does. Every member is written, and one AreEqual calls equal is not reported changed (valueSet); Carbon's
   * Copier skips a member whose bytes match (memcmp, Copier.cpp:170-180), so ours differs only inside AreEqual's
   * tolerance and its NaN quirk. There is no skipEquality.
   * An object reference gets a new object, and a list is rebuilt, as BlueVariable.cpp:430
   * recurses. An object with Initialize gets it at the end, even an existing target, with no
   * OnModified (Copier.cpp:141-145, :209); otherwise OnModified per changed member (:190).
   * Nothing outside the source is shared; options.copyOverride shares more, as m_override does.
   *
   * Get then set, not a port of Copier's walk.
   */
  static copy(source, target, options = {})
  {
    const values = this.get(source, { persistOnly: true, ...options, typeTags: true, full: true, metadata: false });
    const operation = this._beginSet({ ...options, validate: false }, GraphOperation.COPY);
    const changes = this.setObject(target, values, this._noTypes, operation);
    this._finish(operation);
    return changes;
  }

  /**
   * Creates a separate graph with the same values and topology, using copy's rules.
   * Modelled on: Copier::CloneTo delegates to CopyTo (blueexposure/Copier.cpp:37-40).
   *
   * Get then create under COPY: constructor structure-list rows are replaced, as BlueStructureList::AssignTo assigns its vector (blueexposure/include/BlueStructureList.h:185-195).
   */
  static clone(source, options = {})
  {
    const values = this.get(source, { persistOnly: true, ...options, typeTags: true, full: true, metadata: false });
    if (options.valuesMode === true) return this._copyValues(values);

    const operation = this._beginSet({ ...options, validate: false }, GraphOperation.COPY);
    const object = this.createObject(values, this._noTypes, operation);
    this._finish(operation);
    return object;
  }

  /**
   * Writes one object, or an alias to one already written, inside a running get.
   * Object handlers re-enter here; options is the operation get began.
   * Modelled on: YamlWriter::WriteIRoot (blue/src/YamlWriter.cpp:349-376).
   *
   * _id and _ref replace YAML anchors and aliases. The override is Copier::m_override (Copier.cpp:47-58): undefined continues, and a failure throws.
   */
  static getObject(object, type, options)
  {
    if (options.copyOverride !== null)
    {
      const held = options.copyOverride(object);
      if (held !== undefined) return held;
    }

    return this._writeObject(object, type, options);
  }

  /** Writes an object's bag, or an alias to one already written. */
  static _writeObject(object, type, options)
  {
    const info = this._getObjectInfo(object, type);

    if (options.refs)
    {
      const written = options.written.get(object) ?? (options.readOnly ? options.writtenReadOnly.get(object) : null);
      if (written)
      {
        written._id ??= options.anchor++;
        return { _ref: written._id };
      }
    }

    const bag = {};
    if (options.refs) (options.readOnly ? options.writtenReadOnly : options.written).set(object, bag);
    if (options.forceTypeTags || (options.typeTags && (type.length === 0 || this.getClassInfo(type[0]) !== info))) bag._type = info.declared.name;

    if (this._metadata !== null && options.metadata)
    {
      const metadata = this._metadata.GetMetadata(object);
      if (metadata) bag[GRAPH_METADATA_KEY] = { ...metadata };
    }

    const members = this._getMemberTable(info, GraphOperation.GET, options).members;
    const defaults = options.full ? null : this._getWriteDefaults(info, options);

    for (let i = 0; i < members.length; i++)
    {
      const member = members[i];
      if (member.index >= 0 && object[member.key][member.index] === null) continue;
      if (defaults !== null)
      {
        if (this._isDefault(object, member, defaults, options)) continue;
        options.heldDefault = defaults.get(member);
      }

      bag[member.name] = this._getMember(object, member, options);
    }

    if (info.declared.ownValues === true) Object.assign(bag, object.GetOwnValues());

    return bag;
  }

  /**
   * Reads values into an existing object inside a running set.
   *
   * Object handlers re-enter here; options is the operation set began.
   */
  static setObject(object, values, type, options)
  {
    const info = this._getObjectInfo(object, type);

    if (values._type !== undefined && !this.isType(object, values._type))
      throw new TypeError(`Expected ${info.declared.name} but got _type ${values._type}`);

    const initialize = options.initialize, declined = options.declined;
    const initializing = options.creating || options.operation === GraphOperation.COPY;
    // Carbon's reader initializes an object it reads into as one it creates (DictReader.cpp:143-152), under the one
    // flag; `initialize: false` declines both.
    options.initialize = options.initializeCreated && initializing;
    options.declined = !options.initializeCreated && initializing;
    const changes = this._setMembers(object, info, values, options);
    options.initialize = initialize;
    options.declined = declined;

    return changes;
  }

  /**
   * Creates the object a bag describes inside a running set, and reads the bag into it.
   *
   * An object read into under a creation gets Initialize too, as Copier gives one to every object it fills. CREATE decides this, not Set. An operation begun with `initialize: false` initializes nothing it creates or reads into, as a reader told SetDoInitialize(false) does.
   */
  static createObject(values, type, options)
  {
    const declared = type[0] ?? null;
    const typeName = values._type ?? (typeof declared === "function" ? this.getClassInfo(declared).declared.name : declared);
    if (!typeName) throw new TypeError("Graph value names no class: it has no _type, and its member declares none.");

    const object = this._create(typeName);
    if (options.importContext)
    {
      // Capture ownership before validation or population can fail.
      options.importContext.registerCreated(object, () =>
      {
        const entry = options.completions.get(object);
        if (entry && !options.skipEvents) this._complete(entry, options);
      });
    }
    const info = this._getObjectInfo(object, type);
    const creating = options.creating, initialize = options.initialize, declined = options.declined;

    if (info.compiled.defaults === null) this.captureDefaults(object);

    options.creating = true;
    options.initialize = options.initializeCreated;
    options.declined = !options.initializeCreated;
    this._setMembers(object, info, values, options);
    options.creating = creating;
    options.initialize = initialize;
    options.declined = declined;

    return object;
  }

  /**
   * Records what a new instance holds, for leaving defaults out of a bag. A reader calls this on
   * the first object it creates of a class, straight after the constructor and before any value.
   * Modelled on: IRootWriter::WriteMembers's default instance (blue/src/IRootWriter.cpp:25-37).
   *
   * The first real construction stands in for Carbon's spare instance. A class with none by the time a writer needs it gets one spare, once, without Initialize, so a bag does not depend on what was built before it.
   */
  static captureDefaults(object)
  {
    const info = this._getObjectInfo(object, this._noTypes);
    info.compiled.defaults = this._captureValues(object, info);
  }

  /**
   * Whether an object is an instance of a named class.
   *
   * Resolves through the class libraries; an unknown name is an error.
   */
  static isType(object, typeName)
  {
    return this._getClass(typeName).prototype.isPrototypeOf(object);
  }

  /** Whether a value is a plain object, a bag rather than a live object. */
  static isPlain(value)
  {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null
      || (Object.getPrototypeOf(prototype) === null && Object.prototype.toString.call(value) === "[object Object]");
  }

  /**
   * Records a reference to an _id not seen yet, written once references resolve.
   *
   * JS forward aliases postpone the write. record and recordKey name where the change record keeps this object.
   */
  static deferReference(holder, key, id, type, record, recordKey, options)
  {
    const entry = { holder, key, id, type, record, recordKey, fill: null };
    options.pending.push(entry);
    return entry;
  }

  /**
   * Records an embedded object to fill by value from an _id.
   *
   * A struct has no identity to alias, so the fixup copies once every source is read, even for a known _id: its object can still be waiting, or part read. The value's own _id names the held object, so another waiter can chain through it.
   */
  static deferValues(fill, value, type, options)
  {
    if (value._id !== undefined) this._setAnchor(value._id, fill, options);

    const entry = { holder: null, key: null, id: value._ref, type, record: null, recordKey: null, fill, creating: options.creating };
    if (options.importContext) entry.readOptions = options;
    options.pending.push(entry);
    return entry;
  }

  /** Whether this write compares nothing: a creation, a copy, or skipEquality. */
  static isWritingAll(options)
  {
    return options.skipEquality || options.creating || options.operation === GraphOperation.COPY;
  }

  /**
   * Whether a list is being loaded, which sends LOADFINISHED even when it is empty.
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:472-476).
   *
   * A copy is AssignTo, which only sends it for items (BlueListUtil.h:542).
   */
  static isLoadingList(options)
  {
    return options.creating && options.operation !== GraphOperation.COPY;
  }

  /** Whether an update reads a bag into a held reference; construction and copy create one. */
  static isReadingInto(options)
  {
    return options.operation === GraphOperation.SET;
  }

  /** Whether a changed list waits for the end of the operation, for its events. */
  static isListStaged(list, owner, options)
  {
    if (options.skipEvents) return false;
    if (Object.getPrototypeOf(list) !== Array.prototype) return true;

    if (options.creating) return false;
    const info = this._getObjectInfo(owner, this._noTypes);
    return info._typeDeclaration !== null ? info.compiled.interfaces.has("IListNotify") : info.declared.listNotify;
  }

  /** Whether a value is a _ref. */
  static isReference(value)
  {
    return this.isPlain(value) && value._ref !== undefined;
  }

  /**
   * Tests whether a value already describes an object, writing nothing.
   *
   * Compares only what the value names. An _id is recorded as it is read, because a later _ref in the same value names it; a _ref not yet known is no match.
   */
  static isObjectLike(object, value, type, options)
  {
    if (object === null || value === null) return object === value;
    if (!this.isPlain(value)) return object === value;
    if (value._ref !== undefined)
    {
      const referenced = options.anchors.get(value._ref);
      if (referenced !== undefined) this._getObjectInfo(referenced, type);
      return referenced === object;
    }
    if (value._type !== undefined && !this.isType(object, value._type)) return false;

    const info = this._getObjectInfo(object, type);
    if (value._id !== undefined) this._setAnchor(value._id, object, options);

    const members = this._getMemberTable(info, GraphOperation.SET, options).byName;
    for (const name of Object.keys(value))
    {
      const member = members[name];

      if (!member)
      {
        if (this._reserved.has(name) || this._FindEntry(info, name)) continue;
        if (info.declared.ownValues === true) return object.IsOwnValues(value);
        return false;
      }

      const holder = member.index < 0 ? object : object[member.key];
      const key = member.index < 0 ? member.key : member.index;
      if (!this._isValueLike(holder[key], member, value[name], options)) return false;
    }

    return true;
  }

  /** Tests whether a list already holds what a plain array describes, writing nothing. */
  static isListLike(list, values, type, options)
  {
    if (list.length !== values.length) return false;

    for (let i = 0; i < list.length; i++)
    {
      if (!this.isObjectLike(list[i], values[i], type, options)) return false;
    }

    return true;
  }

  /**
   * Returns the bag an embedded object is read from.
   *
   * Embedded storage keeps its identity, so a live object is copied by its values. A _ref goes through deferValues instead.
   */
  static getEmbeddedValues(value, options)
  {
    if (this.isPlain(value)) return value;
    const read = this._beginGet({ refs: false, full: true, persistOnly: false, allowedOrigins: options.allowedOrigins });
    // Embedded copies see the pending contents without publishing list notifications early.
    read.listEdits = options.listEdits;
    return this._writeObject(value, this._noTypes, read);
  }

  /**
   * The defaults to write an object against. An embedded object is written against the default
   * instance's own (IRootWriter.cpp:134).
   *
   * A referenced one is too, where Carbon uses its class's (:149): a bag here reads into the object held, which a constructor may have set, and Carbon's reader makes a new one.
   */
  static _getWriteDefaults(info, options)
  {
    const held = options.heldDefault;
    options.heldDefault = null;

    return held !== null && held !== undefined && held.info === info && held.compiled === info.compiled
      ? held.values : this._getDefaults(info);
  }

  /** What each member row of a new instance holds; shadowed names retain their own defaults. */
  static _captureValues(object, info, seen = new Set())
  {
    const values = new Map(); // alloc: once per class, keyed by the canonical member rows.
    seen.add(object);

    for (const member of info.compiled.members)
    {
      const stored = this._readMember(object, member);
      values.set(member, this._captureValue(stored, member, seen));
    }

    return values;
  }

  /**
   * One member's default. A list is only compared with nothing, as AreEqual does
   * (BlueVariable.cpp:274-349), so it keeps its size.
   *
   * A held object keeps its values and class: _isDefault recurses into an embedded one, and _getWriteDefaults writes a referenced one against them.
   */
  static _captureValue(stored, member, seen)
  {
    if (stored === null || stored === undefined) return null;

    if (member.edgeKind === null) return this._copyDefault(stored);

    if (member.collection === "map") return stored.size;
    if (member.collection !== null) return stored.length;
    if ((member.flags & EDITFLAGS.PERSIST) === 0 || typeof stored !== "object" || seen.has(stored)) return true;

    const info = this._getObjectInfo(stored, member.edgeType);
    return { info, compiled: info.compiled, values: this._captureValues(stored, info, seen) };
  }

  /**
   * A copy of a value member's default, down to its elements: a write fills the storage an object holds, so a
   * default that shared it would change with the object it was captured from.
   *
   * Once per class, at capture.
   */
  static _copyDefault(stored)
  {
    if (ArrayBuffer.isView(stored)) return stored.slice(); // alloc: the class's default.
    if (Array.isArray(stored))
    {
      const copy = new Array(stored.length); // alloc: the class's default.
      for (let i = 0; i < stored.length; i++) copy[i] = stored[i] === null ? null : this._copyDefault(stored[i]);
      return copy;
    }
    if (stored instanceof Map)
    {
      const copy = new Map(); // alloc: the class's default; a load refills the Map it finds.
      for (const [ key, value ] of stored) copy.set(key, value === null ? null : this._copyDefault(value));
      return copy;
    }
    return stored;
  }

  /** The defaults of a class, from one spare instance if nothing has been built yet. */
  static _getDefaults(info)
  {
    const { compiled } = info;

    if (compiled.defaults === null) compiled.defaults = this._captureValues(this._create(info.declared.name), info);

    return compiled.defaults;
  }

  /** Reads a member's storage: its slot in the holder BLUEMAPMEMBEROFFSET gives (blueUtil.js). */
  static _readMember(object, member)
  {
    return beMapMemberOffset(object, member)[member.slot];
  }

  /**
   * Whether a member holds what a new instance does, within Carbon's tolerance.
   * Modelled on: BlueMemberIterator::SkipEquals (blueexposure/BlueMemberIterator.cpp:121-148).
   * @adapted AreEqual<IROOT> gives up on an embedded object that is not an empty collection
   * (BlueVariable.cpp:274-314). This recurses into it, so an embedded object left at its
   * defaults is left out: a reader starts from the same defaults. A member that holds null is
   * compared by null alone, before its type's AreEqual. Carbon has no such test, so it always writes
   * a type that has no AreEqual (BlueVariable.cpp:111-114); here a null one is left out.
   */
  static _isDefault(object, member, defaults, options)
  {
    const stored = this._readMember(object, member), value = defaults.get(member);

    if (stored === null || value === null) return stored === value;
    if (member.edgeKind === null) return this.valueIsEqual(stored, value, member);
    if (member.collection === "map") return stored.size === 0 && value === 0;
    if (member.collection !== null) return stored.length === 0 && value === 0;
    if (member.edgeKind !== "embed" || value === true) return false;

    const info = this._getObjectInfo(stored, member.edgeType);
    if (info !== value.info || info.compiled !== value.compiled) return false;

    const { members } = this._getMemberTable(info, GraphOperation.GET, options);
    for (let i = 0; i < members.length; i++)
    {
      if (!this._isDefault(stored, members[i], value.values, options)) return false;
    }

    return true;
  }

  /** The operation record for one get. Nothing is allocated per member. */
  static _beginGet(options)
  {
    return {
      persistOnly: options.persistOnly !== false,
      allowedOrigins: options.allowedOrigins === undefined ? ClassInfo.valuesOrigins : options.allowedOrigins,
      roundTrip: options.roundTrip === true,
      refs: options.refs !== false,
      full: options.full === true,
      metadata: options.metadata !== false,
      typeTags: options.typeTags === true,
      forceTypeTags: options.forceTypeTags === true,
      copyOverride: options.copyOverride ?? null,
      written: new Map(),
      writtenReadOnly: new Map(),
      readOnly: false,
      anchor: 1,
      heldDefault: null
    };
  }

  /**
   * Reads one member through its handler; a null never reaches a handler.
   *
   * member.index selects a slot of the stored array. A direct leaf needs no call.
   */
  static _getMember(object, member, options)
  {
    const holder = member.index < 0 ? object : object[member.key];
    const key = member.index < 0 ? member.key : member.index;
    const stored = holder[key];

    if (stored === null || member.direct) return stored;

    // A reader skips READ-only members: writable aliases must never depend on their anchors.
    const readOnly = options.readOnly;
    options.readOnly = readOnly || !this._isWritable(member.flags);
    try
    {
      return this.valueGet(holder, key, member, options);
    }
    finally
    {
      options.readOnly = readOnly;
    }
  }

  /** The operation record for one set, from or copy. Nothing is allocated per member. */
  static _beginSet(options, operation)
  {
    return {
      operation,
      allowedOrigins: options.allowedOrigins === undefined ? ClassInfo.valuesOrigins : options.allowedOrigins,
      validate: options.validate !== false,
      skipEquality: options.skipEquality === true,
      skipEvents: options.skipEvents === true,
      // Carbon's reader flag (SetDoInitialize, BlueResMan.cpp:780): false builds every object without Initialize.
      initializeCreated: options.initialize !== false,
      declined: false,
      listEdits: [],
      anchors: options.idMap ?? new Map(),
      idMap: options.idMap ?? null,
      ids: null,
      nextId: 1,
      recorded: [],
      pending: [],
      completions: new Map(),
      creating: false,
      initialize: false,
      owner: null,
      deferred: null
    };
  }

  /** Shares a caller's existing reference and completion state across reads. */
  static _shareContext(operation, context)
  {
    if (!context) return;
    operation.importContext = context;
    const shared = context._graphOperation ??= { ...operation, completions: new Map() };
    operation.anchors = shared.anchors = context.byId;
    operation.pending = shared.pending;
    operation.listEdits = shared.listEdits;
    // Creation completes once per allocation; live edits retain each call's changes and event policy.
    if (operation.operation === GraphOperation.CREATE) operation.completions = shared.completions;
  }

  /**
   * Writes each named member, recording what changed unless the object is being created.
   *
   * A member the table leaves out is skipped, as DictReader skips a member it may not write, and a name the class does not declare fails. A null bypasses a leaf handler.
   */
  static _setMembers(object, info, values, options)
  {
    if (values._id !== undefined) this._setAnchor(values._id, object, options);
    if (values[GRAPH_METADATA_KEY] !== undefined && this._metadata !== null) this._readMetadata(object, values[GRAPH_METADATA_KEY]);

    const members = this._getMemberTable(info, GraphOperation.SET, options).byName;
    const names = Object.keys(values);
    const copying = options.operation === GraphOperation.COPY;
    const tracking = !options.creating || copying;
    let changes = false;
    let nested = null, deferredMembers = null, ownChanged = false;

    for (let i = 0; i < names.length; i++)
    {
      const name = names[i];
      const member = members[name];

      if (!member)
      {
        const entry = this._reserved.has(name) ? null : this._FindEntry(info, name);
        // A values bag carries no binary block: Carbon's DictReader throws on one (DictReader.cpp:719-722).
        if (entry && (entry.flags & GraphMemberFlags.BINARY) !== 0) throw new TypeError("DictReader does not support binary blocks");
        if (this._reserved.has(name) || entry || info.declared.ownValues === true) continue;
        throw new TypeError(`Unknown graph member: ${info.declared.name}.${name}`);
      }

      const value = values[name];
      if (options.validate && value !== null && !this.valueIsValid(value, member))
        throw new TypeError(`Invalid value for graph member: ${info.declared.name}.${name}`);

      const holder = member.index < 0 ? object : object[member.key];
      const key = member.index < 0 ? member.key : member.index;

      options.owner = object;
      const result = this._setMember(holder, key, value, member, options);
      if (options.importContext) options.importContext.recordRead(object, member);

      if (!tracking)
      {
        options.deferred = null;
        continue;
      }

      if (result === false) continue;
      if (changes === false) changes = {}; // alloc: only once something changed.

      if (options.deferred !== null)
      {
        const deferred = options.deferred.group ?? options.deferred;
        deferred.record = changes;
        deferred.recordKey = name;
        if (deferred.rows)
        {
          (deferredMembers ??= []).push(deferred);
          changes[name] = deferred.value ?? result;
        }
        else changes[name] = null;
        options.deferred = null;
      }
      else changes[name] = result === true ? this._getMember(object, member, options) : result;

      if (member.edgeKind === null) continue;
      if (options.idMap !== null) this._addRecorded(changes, name, member, options);

      // A nested bag is the child's own set: only the child's completion tells of it. Copier
      // tells the owner too: the embedded object's bytes differ (Copier.cpp:170-190).
      if (!copying && member.collection === null && result !== true && this.isPlain(result)) (nested ??= []).push(name);
    }

    if (info.declared.ownValues === true && !object.IsOwnValues(values))
    {
      object.SetOwnValues(values);
      ownChanged = true;
      if (tracking && changes === false) changes = {}; // alloc: only once something changed.
    }

    if (changes !== false || options.creating || options.initialize)
      this._addCompletion(object, info, changes, nested, options.creating && !copying ? values : null, options, deferredMembers, ownChanged);

    return changes;
  }

  /**
   * Reads a bag's metadata into the store: string keys to string values.
   * Modelled on: DictReader::ReadMetadata (blue/src/DictReader.cpp:203-226).
   */
  static _readMetadata(object, metadata)
  {
    for (const key of Object.keys(metadata)) this._metadata.Set(object, key, metadata[key]);
  }

  /** Writes one member, comparing as the operation requires. Returns as a handler's Set does. */
  static _setMember(holder, key, value, member, options)
  {
    if (member.edgeKind !== null) return this._handlerOf(member).Set(holder, key, value, member, options);
    if (value === null) return this._clear(holder, key);

    // A set and a copy write every value and report a change by AreEqual (valueSet); a creation or skipEquality reports
    // every value it writes (a copy compares even into an object it creates, as Copier compares every member).
    const compares = !options.skipEquality && (!options.creating || options.operation === GraphOperation.COPY);
    if (compares) return this.valueSet(holder, key, value, member, options);

    this.valueWrite(holder, key, value, member, options);
    return true;
  }

  /**
   * The graph's handler for a row that holds objects or a list, map or vector of values, by the row's type, or null
   * for a leaf value, whose row's BlueVariable does the work. Looked up per call: a row holds no handler.
   *
   * Carbon's BlueVariable has a specialisation per VARTYPE (BlueVariable.cpp:1104-1137); the graph's values of an
   * object member (a bag to build, a reference to resolve) are not its ConvertFromPython, so they stay here.
   *
   * @param {import("../blueexposure/VarEntry.js").VarEntry} member The row.
   * @returns {object|null} The handler, or null.
   */
  static _handlerOf(member)
  {
    switch (member.type)
    {
      case VARTYPE.IROOTPTR:
      case VARTYPE.IROOTWEAKREF:
        return getGraphHandler("object");
      case VARTYPE.IROOT:
        // A value persisted through a Blue math wrapper holds no object: its variable is the value's (compileMember).
        if (member.edgeKind === null && member.collection === null) return null;
        if (member.collection === "list") return getGraphHandler("list");
        if (member.collection === "map") return getGraphHandler("map");
        if (member.collection === "set") return getGraphHandler("invalid");
        return getGraphHandler("iroot");
      case VARTYPE.RAWSTRUCT:
        return getGraphHandler("iroot");
      case VARTYPE.VALUES:
        return getGraphHandler("values");
      case VARTYPE.VALUESMAP:
        return getGraphHandler("valuesMap");
      case VARTYPE.STD_VECTOR:
        return getGraphHandler("array");
      default:
        return null;
    }
  }

  /**
   * A member's value as values hold it: the handler's, or the row's `ConvertToValues`.
   *
   * Carbon: BlueVariable::ConvertToPython (blueexposure/include/BlueVariable.h:20-31).
   *
   * @adapted values in place of Python objects.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {import("../blueexposure/VarEntry.js").VarEntry} member The row.
   * @param {object} options The operation's options.
   * @returns {*} The value.
   */
  static valueGet(holder, key, member, options)
  {
    const handler = this._handlerOf(member);
    return handler !== null ? handler.Get(holder, key, member, options) : member.variable.ConvertToValues(member, holder[key]);
  }

  /**
   * Stores a value with no comparison: the handler's, or the row's `ConvertFromValues`, which refuses a value it
   * cannot take.
   *
   * Carbon: BlueVariable::ConvertFromPython (blueexposure/include/BlueVariable.h:20-31).
   *
   * @adapted values in place of Python objects.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @param {import("../blueexposure/VarEntry.js").VarEntry} member The row.
   * @param {object} options The operation's options.
   * @returns {void}
   * @throws {TypeError} When the row's variable refuses the value.
   */
  static valueWrite(holder, key, value, member, options)
  {
    const handler = this._handlerOf(member);
    if (handler !== null) handler.Write(holder, key, value, member, options);
    else if (!member.variable.ConvertFromValues(member, holder, key, value))
      throw new TypeError(`Invalid value for graph member: ${member.owner?.classId ?? ""}.${member.name}`);
  }

  /**
   * Writes a value, always, as Carbon's setattr writes through ConvertFromPython; returns whether it changed the
   * member. A set and a copy report by this one rule.
   *
   * Carbon reports nothing; the report is ours, by BlueVariable::AreEqual (BlueVariable.cpp:111-1047) with its quirks:
   * a float within 1e-6 (FLOAT_PRECISION_ERROR, :37) and a NaN element of a float array (CE-202) report unchanged,
   * though the new value is written.
   *
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @param {import("../blueexposure/VarEntry.js").VarEntry} member The row.
   * @param {object} options The operation's options.
   * @returns {boolean} Whether the member changed.
   */
  static valueSet(holder, key, value, member, options)
  {
    const handler = this._handlerOf(member);
    if (handler !== null) return handler.Set(holder, key, value, member, options);
    const changed = !this.valueIsUnchanged(holder[key], value, member);
    this.valueWrite(holder, key, value, member, options);
    return changed;
  }

  /**
   * Whether two values of a member are equal: the handler's, or the row's `AreEqual`.
   *
   * Carbon: BlueVariable::AreEqual (blueexposure/include/BlueVariable.h:20-31).
   *
   * @param {*} a A value.
   * @param {*} b A value.
   * @param {import("../blueexposure/VarEntry.js").VarEntry} member The row.
   * @returns {boolean} Whether they are.
   */
  static valueIsEqual(a, b, member)
  {
    const handler = this._handlerOf(member);
    return handler !== null ? handler.IsEqual(a, b, member) : member.variable.AreEqual(member, a, b);
  }

  /**
   * Whether a set has nothing to do: equal, except that a stored null is always overwritten.
   *
   * @param {*} stored The stored value.
   * @param {*} value The incoming value.
   * @param {import("../blueexposure/VarEntry.js").VarEntry} member The row.
   * @param {object} [options] The operation's options, for a map's handler.
   * @returns {boolean} Whether it has.
   */
  static valueIsUnchanged(stored, value, member, options)
  {
    const handler = this._handlerOf(member);
    if (handler !== null) return handler.IsUnchanged(stored, value, member, options);
    return stored !== null && stored !== undefined && member.variable.AreEqual(member, stored, value);
  }

  /**
   * Whether a value is one the member takes, without writing it: the handler's, or the row's `ConvertFromValues`
   * into a scratch holder.
   *
   * Carbon converts and writes in one step; our values are checked whole before any is written.
   *
   * @param {*} value The value.
   * @param {import("../blueexposure/VarEntry.js").VarEntry} member The row.
   * @returns {boolean} Whether it does.
   */
  static valueIsValid(value, member)
  {
    const handler = this._handlerOf(member);
    if (handler !== null) return handler.IsValidValue(value, member);
    const scratch = this.scratch;
    scratch.value = null;
    const valid = member.variable.ConvertFromValues(member, scratch, "value", value);
    scratch.value = null;
    return valid;
  }

  /** The holder `valueIsValid` converts into, never read. */
  static scratch = { value: null };

  /**
   * Fires OnModified in member-table order for the NOTIFY members among names (every NOTIFY
   * member when names is null), or for every named member when all is set; all with no names tells every
   * member, which nothing asks for. Names that are not members are skipped; commitValues validates them first.
   * One scan of the rows per row told: a class has few NOTIFY rows.
   *
   * Carbon's per-member INotify, found as DictReader finds it: a cast to the INotify base (BlueCastPtr, DictReader.cpp:164). A class that maps INotify has that base too, as MAP_INTERFACE needs its offset. Copier takes no NOTIFY flag (Copier.cpp:190), so a copy passes all.
   */
  static _notify(object, info, names, all = false)
  {
    const INotify = this._names.get("INotify")?.ctor;
    const notify = info._typeDeclaration !== null
      ? info.compiled.interfaces.has("INotify") || (INotify !== undefined && info.compiled.bases.includes(INotify))
      : info.declared.notify;
    if (!notify) return;

    const { members } = info.compiled;

    for (let i = 0; i < members.length; i++)
    {
      const member = members[i];
      if (!all && (member.flags & EDITFLAGS.NOTIFY) === 0) continue;
      if (names !== null && names.indexOf(member.name) === -1) continue;
      // The nearest class's row answers for its name, as lookups do: one it shadows tells nothing.
      if (this._FindEntry(info, member.name) === member) object.OnModified(member.name);
    }
  }

  /**
   * The row a name finds: the class's own, else the nearest along its exposure chain; undefined for no member.
   * Modelled on: IRootReaderBase::FindEntry (blue/src/IRootReader.cpp:304-320), without its PERSIST test.
   *
   * A scan of the rows, as Carbon's is. A map by name was measured against it and bought nothing: the value operations read the per-operation tables.
   *
   * @param {ClassInfo} info The class.
   * @param {string} name A member name.
   * @returns {VarEntry|undefined} The row.
   */
  static _FindEntry(info, name)
  {
    const { members } = info.compiled;

    for (let i = 0; i < members.length; i++)
    {
      if (members[i].name === name) return members[i];
    }

    return undefined;
  }

  /** Notes where a record holds live objects, for _recordReferences. idMap only. */
  static _addRecorded(record, name, member, options)
  {
    if (member.collection !== "map" || record[name] === null)
    {
      options.recorded.push(record, name);
      return;
    }

    for (const key of Object.keys(record[name])) options.recorded.push(record[name], key);
  }

  /**
   * The members an object changed itself, without its nested bags, or false.
   *
   * Runs once references resolve, so a forward reference is already in the record.
   */
  static _getOwnChanges(changes, nested)
  {
    if (nested === null || changes === false) return changes;

    const names = Object.keys(changes);
    if (names.every(name => nested.includes(name))) return false;

    const own = {}; // alloc: only when an object changed both itself and a child.
    for (const name of names)
    {
      if (!nested.includes(name)) own[name] = changes[name];
    }

    return own;
  }

  /** Records an _id, keeping the reverse table current once it exists. */
  static _setAnchor(id, object, options)
  {
    if (options.operation === GraphOperation.CREATE && options.anchors.has(id) && options.anchors.get(id) !== object) throw new TypeError(`Duplicate _id: ${id}`);
    options.anchors.set(id, object);
    if (options.ids !== null) options.ids.set(object, id);
  }

  /**
   * The id of an object in the _id table, adding it when it has none.
   *
   * Runs at the end of a set, so a new id cannot collide with one the values name.
   */
  static _getId(object, options)
  {
    if (options.ids === null)
    {
      options.ids = new Map(); // alloc: only an idMap caller builds the reverse table.
      for (const [ id, known ] of options.anchors) options.ids.set(known, id);
    }

    let id = options.ids.get(object);
    if (id !== undefined) return id;

    do id = options.nextId++;
    while (options.anchors.has(id));

    this._setAnchor(id, object, options);
    return id;
  }

  /** Replaces a record's live object, or those in its list, with _ref. idMap only. */
  static _recordReferences(record, name, options)
  {
    const value = record[name];

    if (Array.isArray(value))
    {
      for (let i = 0; i < value.length; i++)
      {
        if (value[i] !== null) value[i] = { _ref: this._getId(value[i], options) };
      }
    }
    else if (value !== null && !this.isPlain(value)) record[name] = { _ref: this._getId(value, options) };
  }

  /** Writes a null over a leaf value. */
  static _clear(holder, key)
  {
    if (holder[key] === null) return false;

    holder[key] = null;
    return true;
  }

  /**
   * Compares one stored value with incoming input, as set would.
   *
   * Runs IsValidValue itself: this input has not been through _setMembers.
   */
  static _isValueLike(stored, member, value, options)
  {
    if (stored === null || value === null) return stored === value;

    if (options.validate && !this.valueIsValid(value, member))
      throw new TypeError(`Invalid value for graph member: ${member.owner.classId || member.owner.declared.name}.${member.name}`);

    if (member.edgeKind === null) return this.valueIsUnchanged(stored, value, member);
    if (member.collection === "map") return this.valueIsUnchanged(stored, value, member, options);
    if (member.collection !== null) return this.isListLike(stored, value, member.edgeType, options);

    return this.isObjectLike(stored, value, member.edgeType, options);
  }

  /** Records an object for completion, once, children before parents. */
  static _addCompletion(object, info, changes, nested, values, options, deferredMembers = null, ownChanged = false)
  {
    const entry = options.completions.get(object);

    if (!entry)
    {
      options.completions.set(object, { object, info, changes, nested, values, deferredMembers, ownChanged, initialize: options.initialize, declined: options.declined, readOptions: options.importContext ? options : null });
      return;
    }

    if (deferredMembers !== null) entry.deferredMembers = entry.deferredMembers === null ? deferredMembers : entry.deferredMembers.concat(deferredMembers);
    entry.ownChanged ||= ownChanged;
    if (changes !== false) entry.changes = entry.changes === false ? changes : Object.assign(entry.changes, changes);
    if (nested !== null) entry.nested = entry.nested === null ? nested : entry.nested.concat(nested);
    // A deferred embedded fill supplies the bag a newly created placeholder did not have yet.
    if (values !== null) entry.values = Object.assign({}, entry.values, values);
  }

  /**
   * Resolves forward references, then completes every changed or created object.
   *
   * Nothing is told before references resolve, so a failure here notifies nothing.
   */
  static _finish(options, root = null)
  {
    const settle = options.operation === GraphOperation.SET && options.pending.some(entry => entry.fill !== null);
    this._resolveReferences(options);

    for (const edit of options.listEdits)
      this._replaceList(edit.owner, edit.list, edit.items, options, options.operation === GraphOperation.SET && !edit.creating);

    if (settle) for (const entry of options.completions.values()) this._settleCompletion(entry, options);

    this._recordChanges(options);

    if (options.skipEvents) return;

    if (options.operation === GraphOperation.CREATE)
    {
      this._completeCreated(options, root);
      return;
    }
    for (const entry of options.completions.values()) this._complete(entry, options);
  }

  /** Replaces live references in returned changes with caller-owned IDs. */
  static _recordChanges(options)
  {
    for (let i = 0; i < options.recorded.length; i += 2)
    {
      if (Object.hasOwn(options.recorded[i], options.recorded[i + 1]))
        this._recordReferences(options.recorded[i], options.recorded[i + 1], options);
    }
  }

  /**
   * Completes creation dependencies before their users, including through borrowed objects.
   *
   * Forward references extend Carbon's recursive reader completion; cycles complete once. Starts at the created root; list siblings retain their order. Only populated properties may run getters.
   */
  static _completeCreated(options, root)
  {
    const visited = new Set();
    const IList = getClassRegistration("IList")?.type;
    const visit = (object, type = this._noTypes) =>
    {
      if (object === null || typeof object !== "object" || ArrayBuffer.isView(object) || visited.has(object)) return;
      visited.add(object);
      const completion = options.completions.get(object);
      const found = completion?.info ?? this._classes.get(Object.getPrototypeOf(object)?.constructor);
      const registered = found ? ClassInfo.ready(found) : found;
      const list = IList && BeClasses && registered?.compiled.interfaces.has("IList")
        ? BeClasses.QueryThisInterface(object, IList, object.constructor, BeClasses.constructor.BLUEQIOPT.BEQI_SILENT) : null;

      if (list)
      {
        for (let index = 0; index < list.GetSize(); index++) visit(list.GetAt(index), type);
      }
      else if (Array.isArray(object) || object instanceof Map || object instanceof Set)
      {
        for (const item of object.values()) visit(item, type);
      }
      else
      {
        const info = registered ?? (type.length ? this._getObjectInfo(object, type) : null);
        if (info?.declared)
        {
          // Dependency discovery is a walk, so typed-only rows participate too.
          const table = this._getMemberTable(info, GraphOperation.GET, {});
          const values = completion?.values, names = values ? Object.keys(values) : [];
          // Preserve population order for independent fields, then inspect untouched stored dependencies.
          for (let index = 0; index < names.length + table.members.length; index++)
          {
            const member = index < names.length ? table.byName[names[index]] : table.members[index - names.length];
            if (!member || (index >= names.length && values && Object.hasOwn(values, member.name))) continue;
            const populated = values && Object.hasOwn(values, member.name)
              && this._getMemberTable(info, GraphOperation.SET, options).byName[member.name] === member;
            if (member.role === "property")
            {
              if (populated) visit(this._readMember(object, member), member.edgeType ?? this._noTypes);
              continue;
            }
            // Stored fields do not authorize invoking unrelated accessors on borrowed objects.
            for (let owner = object; owner !== null; owner = Object.getPrototypeOf(owner))
            {
              const descriptor = Object.getOwnPropertyDescriptor(owner, member.key);
              if (!descriptor) continue;
              if (Object.hasOwn(descriptor, "value"))
              {
                const value = member.index < 0 ? descriptor.value : descriptor.value?.[member.index];
                visit(value, member.edgeType ?? this._noTypes);
              }
              else if (populated) visit(this._readMember(object, member), member.edgeType ?? this._noTypes);
              break;
            }
          }
        }
        else
        {
          for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(object)))
            if (Object.hasOwn(descriptor, "value")) visit(descriptor.value);
        }
      }

      if (completion) this._complete(completion, options);
    };
    visit(root);
    for (const entry of options.completions.values()) visit(entry.object);
  }

  /**
   * Resolves aliases and embedded fills before publishing lists or completing objects.
   *
   * The reference phase uses the operation's existing anchors and pending records.
   */
  static _resolveReferences(options)
  {
    for (const entry of options.pending)
    {
      const object = options.anchors.get(entry.id);
      if (object === undefined) throw new TypeError(`Unresolved _ref: ${entry.id}`);

      if (!entry.assign) this._getObjectInfo(object, entry.type);
      if (entry.fill !== null) continue;

      if (entry.holder instanceof Map) entry.holder.set(entry.key, object);
      else entry.holder[entry.key] = object;

      if (entry.record !== null) entry.record[entry.recordKey] = object;
    }

    // Fills read references, so they run after every write above.
    for (const entry of options.pending)
    {
      if (entry.fill !== null) this._fill(entry, options);
    }
  }

  /**
   * Settles deferred embedded writes before notifications and returned changes are published.
   *
   * Forward references cannot be compared until their source rows are completely populated.
   */
  static _settleCompletion(entry, options)
  {
    options = entry.readOptions ?? options;
    if (entry.settled) return entry.changes;
    entry.settled = true;
    for (const list of entry.deferredMembers ?? [])
    {
      let changed = list.definite;
      for (const row of list.rows)
      {
        if (row.changes === false) continue;
        const completion = options.completions.get(row.object);
        if (!completion || this._settleCompletion(completion, options) !== false) changed = true;
      }
      if (!changed) delete list.record[list.recordKey];
    }
    for (const name of entry.nested ?? [])
    {
      const member = this._getMemberTable(entry.info, GraphOperation.SET, options).byName[name];
      const object = member.index < 0 ? entry.object[member.key] : entry.object[member.key][member.index];
      const child = options.completions.get(object);
      if (child && this._settleCompletion(child, options) === false) delete entry.changes[name];
    }
    if (entry.changes !== false && !entry.ownChanged && Object.keys(entry.changes).length === 0) entry.changes = false;
    return entry.changes;
  }

  /**
   * Tells one object what happened: Initialize, or OnModified per member, never both.
   * Carbon: "If IInitialize is provided, don't do individual notifications"
   * (DictReader.cpp:163-169, Copier.cpp:140-146).
   *
   * On a live set, only members it changed are told.
   */
  static _complete(entry, options)
  {
    options = entry.readOptions ?? options;
    if (options.importContext)
    {
      if (entry.completed || options.skipEvents) return;
      entry.completed = true;
    }
    const { object, info } = entry;

    // Independently declared exposure owns event eligibility; graph-only definitions keep their explicit flags.
    const initialize = info._typeDeclaration !== null ? info.compiled.interfaces.has("IInitialize") : info.declared.initialize;
    if (entry.initialize && initialize)
    {
      object.Initialize();
      return;
    }
    // An IInitialize object whose Initialize `initialize: false` declined is not told per member either: Carbon's
    // reader and Copier drop the notifications of any class that provides IInitialize (DictReader.cpp:163-169,
    // Copier.cpp:140-146).
    if (entry.declined && initialize) return;

    const changes = entry.values ?? this._getOwnChanges(entry.changes, entry.nested);
    if (changes !== false) this._notify(object, info, this._getMemberNames(changes), options.operation === GraphOperation.COPY);
  }

  /** The member names in a bag, without _type, _id and _ref. */
  static _getMemberNames(values)
  {
    const names = [];

    for (const name of Object.keys(values))
    {
      if (!this._reserved.has(name)) names.push(name);
    }

    return names;
  }

  /**
   * Writes a list that waited: a mapped list through its own ReplaceItems, and an ordinary array on
   * a list-notified owner with the owner's events. A copy sends what AssignTo does: the removal,
   * then LOADFINISHED only for items. A live set edits a mapped list item by item.
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:428-477).
   * Modelled on: BlueList_Impl::AssignTo (blueexposure/include/BlueListUtil.h:506-545).
   *
   * UNLOADSTART runs with the old items still in the list.
   *
   * @param {boolean} [live=false] A set on an existing object: Remove(-1), then Append per item
   *   (BlueListUtil.h:621-660, :594-618). ReadList's LOADFINISHED links no child and set never calls
   *   Initialize; registered in non-carbon-extensions.md, "Live list edits through Values".
   */
  static _replaceList(owner, list, items, options, live = false)
  {
    const copying = options.operation === GraphOperation.COPY;

    if (Object.getPrototypeOf(list) !== Array.prototype)
    {
      if (copying && items.length === 0) list.Remove(-1);
      else if (live)
      {
        list.Remove(-1);
        for (let i = 0; i < items.length; i++) if (items[i] !== null) list.Append(items[i]);
      }
      else list.ReplaceItems(items);
      return;
    }

    if (list.length) owner.OnListModified(BLUELISTEVENT.BELIST_UNLOADSTART, 0, 0, null, list);

    list.length = 0;

    if (copying)
    {
      for (let i = 0; i < items.length; i++) list.push(items[i]);
      if (items.length) owner.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, list);
      return;
    }

    for (let i = 0; i < items.length; i++)
    {
      list.push(items[i]);
      if (items[i] !== null) owner.OnListModified(BLUELISTEVENT.BELIST_INSERTED, list.length, 0, items[i], list);
    }
  }

  /**
   * Copies a forward _ref's values into an embedded object.
   *
   * A source that is itself waiting fills first. The cleared fill ends a cycle. Restore the read's creation context so setObject applies DictReader's Initialize rule (DictReader.cpp:143-169).
   */
  static _fill(entry, options)
  {
    options = entry.readOptions ?? options;
    const target = entry.fill;
    if (target === null) return;
    entry.fill = null;

    const source = options.anchors.get(entry.id);
    for (const other of options.pending)
    {
      if (other.fill === source) this._fill(other, options);
    }

    if (entry.assign)
    {
      entry.assign(source);
      return;
    }
    if (source === target) return;

    const completion = options.completions.get(target);
    const creating = options.creating;
    // A null embedded member or a new structure-list row was created from an empty bag,
    // even when its owner is live. Its fill completes that creation, including default-valued members.
    options.creating = entry.creating || (completion !== undefined && completion.values !== null);
    entry.changes = this.setObject(target, this.getEmbeddedValues(source, options), entry.type, options);
    options.creating = creating;
    if (entry.record !== null) entry.record[entry.recordKey] = target;
  }

  /** Applies the top-level values rule: a plain object, or null for no values. */
  static _isValues(values, operation)
  {
    if (values === null) return false;

    if (typeof values !== "object" || Array.isArray(values) || !this.isPlain(values))
      throw new TypeError(`Graph ${operation} requires plain values.`);

    return true;
  }

  /** Resolves a named registration, or a standalone graph definition. */
  static _getClass(typeName)
  {
    const ctor = getRegisteredConstructor(typeName) ?? this._names.get(typeName)?.ctor;
    if (ctor) return ctor;
    throw new TypeError(`Unknown graph class: ${typeName}`);
  }

  /**
   * Creates through the named registration's factory, including an alias's own factory.
   * @adapted BlueClasses.cpp:429-464 calls the selected registration without falling back on refusal;
   *   standalone graph definitions retain their record factory or ordinary constructor.
   */
  static _create(typeName)
  {
    const registration = getClassRegistration(typeName);
    if (registration !== null) return registration.createFn();
    const info = this._names.get(typeName);
    if (info === undefined) throw new TypeError(`Unknown graph class: ${typeName}`);
    return info.createFn === null ? new info.ctor() : info.createFn();
  }

  /** Copies plain values, leaving _type, _id and _ref as data. Values mode. */
  static _copyValues(value)
  {
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(item => this._copyValues(item));
    if (ArrayBuffer.isView(value)) return Array.from(value);
    if (!this.isPlain(value)) throw new TypeError("Graph values mode requires plain values.");

    const copy = {};
    for (const name of Object.keys(value)) copy[name] = this._copyValues(value[name]);
    return copy;
  }

  /**
   * Whether a member takes a value from a set or a from. WRITE, PERSIST and RPERSIST each let one
   * in, as DictReader::FindEntry does (blue/src/DictReader.cpp:691-714).
   *
   * A member with no access flags stays open to JavaScript.
   */
  static _isWritable(flags)
  {
    return (flags & this._accepting) !== 0 || (flags & EDITFLAGS.READ) === 0;
  }

  /**
   * The members one operation sees, resolved once per class and choice of flags.
   *
   * Lives on the compiled record, so a registration change discards it with the rest. Resolves names after filtering, as _selectEdges does.
   */
  static _getMemberTable(info, operation, options)
  {
    const reading = operation === GraphOperation.GET;
    const persistOnly = reading && options.persistOnly, roundTrip = reading && options.roundTrip;
    const origins = options.allowedOrigins;
    let index = reading ? (persistOnly ? 1 : 0) + (roundTrip ? 2 : 0) : 4;
    if (origins !== undefined)
    {
      const imposters = ClassInfo.allowsImposters(origins), unexposed = ClassInfo.allowsUnexposed(origins);
      const blue = origins.includes(ClassInfo.Origin.BLUE);
      const originIndex = (blue ? 1 : 0) + (imposters ? 2 : 0) + (unexposed ? 4 : 0);
      index += 5 * (1 + originIndex);
    }

    let table = info.compiled.tables[index];
    if (table) return table;

    const members = [], byName = Object.create(null);
    for (const member of info.compiled.members)
    {
      // A supplied raw row may still have no origin; treat it as an unexposed typed member.
      if (origins !== undefined && !origins.includes(member.origin === null ? ClassInfo.Origin.CJS : member.origin)) continue;
      if (byName[member.name] || (member.flags & this._unread) !== 0) continue;
      if ((!reading || roundTrip) && !this._isWritable(member.flags)) continue;
      if (persistOnly && (member.flags & EDITFLAGS.PERSIST) === 0) continue;

      byName[member.name] = member;
      members.push(member);
    }

    table = { members, byName };
    info.compiled.tables[index] = table;
    return table;
  }

  /**
   * The one iterative walk behind traverse (options) and select (a compiled plan).
   *
   * Each call depth keeps its state between walks: its frames, a pass mark per object and, for traverse, the member
   * lists of its last edges and acceptMember. A mark is the pass number in a WeakMap, overwritten in place by the next
   * walk, so a repeat walk allocates nothing and no visited object is kept alive. A plain struct also records the class
   * it was declared as, so one struct declared as two classes throws; a class instance's class is its own.
   */
  static _traverse(root, visit, options, selection)
  {
    const depth = this._traversalDepth++;
    const state = this._traversals[depth] ??= {
      frames: [], seen: new WeakMap(), types: new WeakMap(), pass: 0,
      classes: new Map(), revision: -1, mask: 0, acceptMember: null
    };
    if (state.pass === this._maxPass)
    {
      state.seen = new WeakMap();
      state.types = new WeakMap();
      state.pass = 0;
    }
    const pass = ++state.pass;
    const revision = this._revision;

    // An ad hoc walk keeps the last walk's member lists while its edges, acceptMember and the declarations are the same.
    if (!selection)
    {
      const mask = this._edgeMask(options.edges ?? this._defaultEdges);
      const acceptMember = options.acceptMember ?? null;
      if (state.revision !== revision || state.mask !== mask || state.acceptMember !== acceptMember)
      {
        state.classes.clear();
        state.revision = revision;
        state.mask = mask;
        state.acceptMember = acceptMember;
      }
    }

    const revisit = selection ? null : options.revisit ?? null;
    let top = 0, count = 0;
    this._setFrame(state.frames, top, root, this._noTypes, null, null, -1);

    try
    {
      while (top >= 0)
      {
        if (revision !== this._revision) throw new Error("Graph declarations changed during traversal.");
        const frame = state.frames[top];

        if (!frame.members)
        {
          const object = frame.object;
          if (object === null)
          {
            this._clearFrame(frame);
            top--;
            continue;
          }

          const info = this._getObjectInfo(object, frame.type);
          const plain = this._isPlain(object);
          if (state.seen.get(object) === pass)
          {
            if (plain && state.types.get(object) !== info) throw new TypeError("Shared graph struct has conflicting declared types.");
            if (revisit !== null) revisit(object, info, frame.parent, frame.member, frame.index);
            this._clearFrame(frame);
            top--;
            continue;
          }
          state.seen.set(object, pass);
          if (plain) state.types.set(object, info);
          count++;

          if (selection)
          {
            const row = selection.classes.get(info);
            if (row.matches && visit(object, info, frame.parent, frame.member, frame.index) === false)
            {
              this._clearFrame(frame);
              top--;
              continue;
            }
            frame.members = row.selected;
          }
          else if (visit(object, info, frame.parent, frame.member, frame.index) === false)
          {
            this._clearFrame(frame);
            top--;
            continue;
          }

          else
          {
            let members = state.classes.get(info);
            if (!members)
            {
              members = this._selectEdges(info, options);
              state.classes.set(info, members);
            }
            frame.members = members;
          }
        }

        if (revision !== this._revision) throw new Error("Graph declarations changed during traversal.");

        // Continue a collection before reading the next declared member.
        if (frame.itemIndex < frame.itemCount)
        {
          const index = frame.itemIndex++;
          this._setFrame(state.frames, ++top, frame.items[index], frame.type, frame.object, frame.collection, index);
          continue;
        }
        this._clearItems(frame);

        if (frame.memberIndex === frame.members.length)
        {
          this._clearFrame(frame);
          top--;
          continue;
        }

        const member = frame.members[frame.memberIndex++];
        const value = this._readEdge(frame.object, member);
        if (member.collection !== null)
        {
          this._setItems(frame, value, member);
          frame.type = member.edgeType;
        }
        else
        {
          this._setFrame(state.frames, ++top, value, member.edgeType, frame.object, member, -1);
        }
      }

      if (revision !== this._revision) throw new Error("Graph declarations changed during traversal.");
      return count;
    }
    finally
    {
      for (; top >= 0; top--) this._clearFrame(state.frames[top]);
      this._traversalDepth--;
    }
  }

  /** The edges traverse follows when its options name none: what an object holds strongly. */
  static _defaultEdges = [ "embed", "ref" ];

  /**
   * One bit per edge kind named; a kind the graph does not know adds none.
   * @param {string[]} edges Edge kinds.
   * @returns {number} The mask.
   */
  static _edgeMask(edges)
  {
    let mask = 0;
    for (let i = 0; i < edges.length; i++) mask |= this._edgeBits[edges[i]] ?? 0;
    return mask;
  }

  /**
   * Whether an object is a plain struct: no class of its own, so it takes the class its slot declares.
   * @param {object} object The object.
   * @returns {boolean} Whether its prototype is Object's or null.
   */
  static _isPlain(object)
  {
    const prototype = Object.getPrototypeOf(object);
    return prototype === Object.prototype || prototype === null;
  }

  /**
   * Starts a frame's collection. An array is read in place; a Map's or Set's values are copied into the frame's own
   * items array, which keeps its length between walks, so a repeat walk allocates nothing.
   * @param {object} frame The frame.
   * @param {*} value The member's value.
   * @param {object} member The member.
   * @returns {void}
   */
  static _setItems(frame, value, member)
  {
    frame.collection = member;
    frame.itemIndex = 0;
    if (Array.isArray(value))
    {
      frame.items = value;
      frame.itemCount = value.length;
      return;
    }
    if (!(value instanceof Map) && !(value instanceof Set)) throw new TypeError(`Graph collection must be an array, Map or Set: ${member.name}`);
    frame.items = frame.copied;
    frame.itemCount = 0;
    value.forEach(CopyItem, frame);
  }

  /**
   * Ends a frame's collection, releasing what its copied items held.
   * @param {object} frame The frame.
   * @returns {void}
   */
  static _clearItems(frame)
  {
    if (frame.items === frame.copied)
    {
      for (let i = 0; i < frame.itemCount; i++) frame.items[i] = null;
    }
    frame.items = null;
    frame.collection = null;
    frame.itemIndex = 0;
    frame.itemCount = 0;
  }

  /**
   * Reads one edge member's value: its field, or one slot of it.
   * @param {object} object The object holding the member.
   * @param {object} member The member's row.
   * @returns {*} The value; null is an absent edge.
   * @throws {TypeError} When the slot is outside its storage or the value is undefined.
   */
  static _readEdge(object, member)
  {
    const stored = object[member.key];
    if (member.index >= 0 && (!Array.isArray(stored) || member.index >= stored.length))
      throw new TypeError(`Graph member index is outside its storage: ${member.name}`);
    const value = member.index < 0 ? stored : stored[member.index];
    if (value === undefined) throw new TypeError(`Graph edge is undefined: ${member.name}`);
    return value;
  }

  /**
   * Snapshots an explicit object/struct edge; an empty type list is dynamic.
   *
   * Ownership is retained independently of collection shape and target class.
   */
  static _compileEdge(edge)
  {
    if (edge.kind !== "embed" && edge.kind !== "ref" && edge.kind !== "refWeak" && edge.kind !== "weak")
      throw new TypeError("Graph edge requires embed, ref, refWeak or weak ownership.");

    const types = edge.type == null ? this._noTypes : Array.isArray(edge.type) ? edge.type.slice() : [ edge.type ];
    for (const type of types)
    {
      if (typeof type !== "function" && typeof type !== "string")
        throw new TypeError("Graph edge type requires a constructor or registered name.");
    }

    const collection = edge.map === true ? "map" : edge.collection === true ? "list" : edge.collection || null;
    if (collection !== null && collection !== "list" && collection !== "array" && collection !== "set" && collection !== "map")
      throw new TypeError("Graph edge collection must be list, array, set or map.");

    return { kind: edge.kind, types, collection };
  }

  /**
   * Resolves actual classes, using the declared type only for plain struct storage.
   * Modelled on: IRootReaderBase::HandlePropertyIRootPtr (blue/src/IRootReader.cpp:203).
   * @adapted JavaScript accepts exact records and explicit member-chain parents without a self IID; interface targets use the compiled IID set.
   */
  static _getObjectInfo(object, types)
  {
    if (typeof object !== "object") throw new TypeError("Graph edge requires an object.");
    const prototype = Object.getPrototypeOf(object);
    const plain = prototype === Object.prototype || prototype === null;

    if (types.length !== 0)
    {
      if (plain) return this.getClassInfo(types[0]);

      const info = this.getClassInfo(prototype.constructor);
      for (let i = 0; i < types.length; i++)
      {
        const declared = this.getClassInfo(types[i]);
        if (info === declared || info.compiled.interfaces.has(declared.declared.name)) return info;
        if (!declared.compiled.interfaces.has(declared.declared.name) && info.compiled.chain.includes(declared)) return info;
      }

      throw new TypeError(`Graph edge is not assignable to ${this.getClassInfo(types[0]).declared.name}: holds ${info.declared.name}.`);
    }

    if (plain) throw new TypeError("Graph edge has no declared type for a plain object.");
    return this.getClassInfo(prototype.constructor);
  }

  /**
   * Derives reachability by propagating matches/dynamic edges through reverse dependencies.
   *
   * Cycles need no recursion or repeated whole-registry fixed-point scan. Classes exposing a declared IID are possible targets too. Unknown targets remain conservative until registration.
   */
  static _compileSelection(selection, diagnostics)
  {
    const revision = this._revision;
    const classes = new Map(), descendants = new Map();
    const queue = [];

    for (const info of this._classes.values())
    {
      if (!info.declared) continue;
      ClassInfo.ready(info);
      const full = this._selectEdges(info, selection);
      const matches = !!selection.matchClass(info);
      if (revision !== this._revision) throw new Error("Graph declarations changed during selection compilation.");

      const row = { info, full, matches, reachable: matches, parents: [], dependencies: [], selected: [] };
      classes.set(info, row);
      if (matches) queue.push(row);

      // Exact records, plain structs and explicit member-chain parents without a self IID need no QI.
      // Interface targets use exactly the same flat interface closure as runtime admission.
      const admitted = new Set([ info ]);
      // A chain parent with no graph definition (a Carbon exposure record only) is never an edge's declared type:
      // getClassInfo resolves a type to its nearest defined record, as _getObjectInfo admits it.
      for (const parent of ClassInfoCompile.getExposureChain(info))
      {
        if (parent.declared && !ClassInfo.ready(parent).compiled.interfaces.has(parent.declared.name)) admitted.add(parent);
      }
      for (const name of info.compiled.interfaces)
      {
        const base = this._names.get(name);
        if (base) admitted.add(base);
      }
      for (const base of admitted)
      {
        let targets = descendants.get(base);
        if (!targets) descendants.set(base, targets = []);
        targets.push(row);
      }
    }

    for (const row of classes.values())
    {
      for (const member of row.full)
      {
        const types = member.edgeType;
        const known = types.map(type =>
        {
          const target = typeof type === "string" ? this._names.get(type) : this._classes.get(type);
          return target?.declared ? target : null;
        });
        const targets = types.length !== 0 && known.every(Boolean) ? known.flatMap(target => descendants.get(target) ?? []) : null;
        row.dependencies.push({ member, targets });
        if (targets)
        {
          for (const child of targets) child.parents.push(row);
        }
        else
        {
          if (!row.reachable)
          {
            row.reachable = true;
            queue.push(row);
          }
          if (diagnostics) diagnostics.push({
            className: row.info.declared.name, member: member.name,
            reason: types.length === 0 ? "dynamic" : "unregistered target"
          });
        }
      }
    }

    for (let i = 0; i < queue.length; i++)
    {
      for (const parent of queue[i].parents)
      {
        if (parent.reachable) continue;
        parent.reachable = true;
        queue.push(parent);
      }
    }

    for (const row of classes.values())
    {
      for (const dependency of row.dependencies)
      {
        let reachable = !dependency.targets;
        if (dependency.targets)
        {
          for (const target of dependency.targets)
          {
            if (target.reachable) { reachable = true; break; }
          }
        }
        if (reachable) row.selected.push(dependency.member);
      }
      // Only the warm execution data survives; discard compilation's dependency graph.
      row.parents = null;
      row.dependencies = null;
    }
    return { revision, classes };
  }

  /** Resolves eligible names before edge filtering, once per class per traversal. */
  static _selectEdges(info, options)
  {
    const selected = new Map();
    const edges = options.edges ?? ["embed", "ref"];
    for (const member of info.compiled.members)
    {
      if (selected.has(member.name)) continue;
      if (options.acceptMember && !options.acceptMember(member, info)) continue;
      selected.set(member.name, member);
    }

    const members = [];
    for (const member of selected.values())
    {
      if (member.edgeKind !== null && edges.includes(member.edgeKind)) members.push(member);
    }
    return members;
  }

  /**
   * Reuses a depth frame rather than allocating one per visited object.
   * @param {object[]} frames The depth's frames.
   * @param {number} index The frame's position.
   * @param {?object} object The object the frame enters.
   * @param {Array<Function|string>} type The classes its slot declares.
   * @param {?object} parent The object it was found in; null for the root.
   * @param {?object} member The member it was found in; null for the root.
   * @param {number} position Its position in that member's collection; -1 for a direct member or the root.
   * @returns {void}
   */
  static _setFrame(frames, index, object, type, parent, member, position)
  {
    const frame = frames[index] ??= {
      object: null, type: null, parent: null, member: null, index: -1, members: null, memberIndex: 0,
      collection: null, items: null, itemIndex: 0, itemCount: 0, copied: []
    };
    frame.object = object;
    frame.type = type;
    frame.parent = parent;
    frame.member = member;
    frame.index = position;
    frame.memberIndex = 0;
    frame.itemIndex = 0;
    frame.itemCount = 0;
  }

  /** Releases all graph/declaration references when a frame completes or fails. */
  static _clearFrame(frame)
  {
    this._clearItems(frame);
    frame.object = null;
    frame.type = null;
    frame.parent = null;
    frame.member = null;
    frame.members = null;
  }

  /** Stable class identity. */
  static className = "CjsGraph";

}
