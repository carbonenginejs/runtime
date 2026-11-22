// Source: blueexposure/include/Copier.h
// Source: blueexposure/Copier.cpp
// Source: blueexposure/BlueVariable.cpp (the per-type Copy<VarType> arms)
//
// Carbon's object copier: copies one object into another, or into a new
// instance of its class, through the members its class exposes as PERSIST.
// `blue.classes.CopyTo`/`CloneTo` construct one per call, as
// BlueClasses.cpp:498-516 does.
//
// TOPOLOGY IS PRESERVED. The first time a source object is copied its new
// destination is recorded before the copier recurses into it
// (Copier.cpp:73-98), so a child the source graph shares is shared in the copy,
// and a cycle closes on itself. The map clears when the outermost CopyTo
// returns. `CloneTo` is `CopyTo` (Copier.cpp:36-40); IBlueClasses.h:81-83
// still describes an older CopyTo that duplicated shared children, and is
// stale.
//
// HOW A MEMBER IS COPIED, by schema kind, following BlueVariable.cpp's arms:
//
// | kind | Carbon VarType | copy |
// |---|---|---|
// | scalars, strings, enum, path | LONG, FLOAT, CSTRING, ... | assign |
// | vectors, matrices, typedArray | FLOATARRAY, DOUBLEARRAY, INTARRAY | written into the existing buffer by SetValues' own in-place writers; a new buffer only when the destination has none of that shape |
// | rootRef | IROOTPTR | recursive CopyTo into a NEW object (the old one is released) |
// | root | IROOT (embedded) | recursive CopyTo into the EXISTING object |
// | list, array of objects | IROOT BlueList + AssignTo | cleared, each item CopyTo'd (BlueListUtil.h:506-540) |
// | map of objects | IROOT BlueDict + AssignTo | cleared, each entry CopyTo'd, failures skipped (BlueDict.h:334-356) |
// | list, array, map, set of values; rawStruct | by value | copied by value |
// | structList | IROOT BlueStructureList + AssignTo | records copied by value (BlueStructureList.h:185-195): each into the destination's record at that index, or a new one |
// | binary | BINARYBLOCK | never copied: its member size is 0, so the `memcmp` below always finds it unchanged |
//
// "UNCHANGED" IS A PER-KIND TEST. Carbon skips a member whose bytes are
// identical (`memcmp`, Copier.cpp:141-150) so that OnModified fires only for
// real changes; the skip never affects success. JavaScript has no member
// bytes. Vectors, matrices and typed arrays go through the same in-place
// writers SetValues uses, which report whether anything changed; scalars
// compare with `Object.is`, object references by identity, and containers
// match only when both are empty - two distinct containers' bytes match in
// Carbon only then.
import * as CcpLog from "../../global/logging/ccpLog.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { getRegisteredClassName } from "../compose/className.js";
import { createInstance, getRegisteredConstructor } from "../../global/blueexposure/registry.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { carbonTypeOfEntry, cloneCarbonValue, coerceCarbonMathInto, coerceCarbonTypedArrayInto, coerceCarbonValuesInto } from "../schema/types/index.js";
import { EDITFLAGS, VARTYPE } from "../../global/consts/blue.js";
import { GraphMemberFlags } from "../../global/blueexposure/graphTypes.js";
import { ICopier } from "./ICopier.js";
import { IInitialize } from "./IInitialize.js";
import { INotify } from "./INotify.js";
import { ICopierCustomAssignment } from "./ICopierCustomAssignment.js";
import { hasOwnInterfaceTable, mappedInterfaces } from "../compose/interface.js";
import { exposure as be } from "#be";

const { OverrideResult } = ICopier;

const OBJECT_KINDS = new Set([ "rootRef" ]);
const CONTAINER_KINDS = new Set([ "list", "array", "map", "set", "structList" ]);


/** `Copier` - Blue's object copy mechanism, per blueexposure/Copier.cpp. */
export class Copier extends ICopier
{
  /**
   * m_override: the copy-override callback, or null.
   *
   * @carbon
   */
  _override = null;

  /**
   * m_overrideContext: passed to the copy-override callback.
   *
   * @carbon
   */
  _overrideContext = null;

  /**
   * m_postCopy: the post-copy callback, or null.
   *
   * @carbon
   */
  _postCopy = null;

  /**
   * m_postCopyContext: passed to the post-copy callback.
   *
   * @carbon
   */
  _postCopyContext = null;

  /**
   * mLevel: the recursion depth of the CopyTo in progress.
   *
   * @carbon
   */
  _level = 0;

  /**
   * mPointers: source to destination for the current copy, created on first use.
   *
   * @carbon
   */
  _pointers = null;

  /**
   * Installs the copy-override callback and its context (Copier.cpp:23-27).
   * The callback receives the source, the requested destination (null to
   * create one), the copier and the context, and returns `{ result, dest }`:
   * SUCCESS with the object to use, FAILURE, or FALLBACK to let the copier
   * copy it.
   *
   * @adapted the callback returns `{ result, dest }`, where Carbon's writes
   *   the destination through its `dest` output parameter and returns the
   *   result.
   * @param {((source: object, dest: object|null, copier: Copier, context: *) => {result: number, dest?: object|null})|null} copyOverride
   * @param {*} context Passed to the callback as its last argument.
   * @carbon
   */
  SetCopyOverrideCallback(copyOverride, context)
  {
    this._override = copyOverride;
    this._overrideContext = context;
  }

  /**
   * Installs the post-copy callback and its context (Copier.cpp:29-33),
   * called with the source, the destination, the copier and the context
   * after every successful copy, nested ones included.
   *
   * @implemented
   * @param {((source: object, dest: object, copier: Copier, context: *) => void)|null} postCopy
   * @param {*} context Passed to the callback as its last argument.
   * @carbon
   */
  SetPostCopyCallback(postCopy, context)
  {
    this._postCopy = postCopy;
    this._postCopyContext = context;
  }

  /**
   * Copies `source` into `dest`, or into a new instance of its class when
   * `dest` is null (Copier.cpp:46-120).
   *
   * @adapted Carbon returns bool and writes the destination through an
   *   IRoot**; JavaScript returns the destination or null, as the Python CopyTo
   *   returns the copy. Generic lists require an existing, equally configured
   *   destination: JavaScript template arguments are instance data, not a
   *   registered native class that can be constructed without arguments. The
   *   outer operation releases its memo on failure or exception as well as
   *   success, so a later call cannot reuse a partially copied graph.
   * @param {object} source The object to copy.
   * @param {object|null} [dest=null] An existing object of the same class, or null.
   * @returns {object|null} The destination, or null when the copy failed.
   * @carbon
   */
  CopyTo(source, dest = null)
  {
    if (this._override)
    {
      const outcome = this._override(source, dest, this, this._overrideContext);
      if (outcome?.result === OverrideResult.SUCCESS) return outcome.dest ?? dest;
      if (outcome?.result === OverrideResult.FAILURE) return null;
    }

    const sourceIsList = Copier._isList(source);
    if ((sourceIsList || Copier._isList(dest)) && !Copier._sameListType(source, dest)) return null;

    const className = ClassInfo.exposeToBlue(source.constructor).classId;
    let target = dest;

    if (!target)
    {
      const existing = this._pointers?.get(source);
      if (existing) return existing;

      // Carbon creates by the source's class id (Copier.cpp:61,85), through its current registration.
      // JavaScript subclasses can inherit a name without owning its registration; they cannot construct its owner.
      target = getRegisteredConstructor(className) === source.constructor ? createInstance(className) : null;
      if (!target) return null;

      // Recorded before recursing, so shared children and cycles resolve here.
      (this._pointers ??= new Map()).set(source, target);
    }
    else if (!sourceIsList && ClassInfo.exposeToBlue(target.constructor).classId !== className)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "%s", `In CopyTo, 'source' and 'dest' must be of same type. Source is ${className}, dest is ${ClassInfo.exposeToBlue(target.constructor).classId}`);
      return null;
    }

    this._level++;
    let result;
    try
    {
      result = this._CopyToInternal(source, target);
    }
    finally
    {
      this._level--;
      if (this._level === 0) this._pointers?.clear();
    }
    if (!result) return null;

    if (this._postCopy) this._postCopy(source, target, this, this._postCopyContext);
    return target;
  }

  /**
   * Copies preserving topology - which `CopyTo` already does (Copier.cpp:36-40).
   *
   * @adapted Carbon returns bool and writes the destination through an
   *   IRoot**; JavaScript returns the destination or null.
   * @param {object} source The object to copy.
   * @param {object|null} [dest=null] An existing object of the same class, or null.
   * @returns {object|null} The destination, or null when the copy failed.
   * @carbon
   */
  CloneTo(source, dest = null)
  {
    return this.CopyTo(source, dest);
  }

  /**
   * Copies every PERSIST member, then the class's custom assignment, then
   * initializes the destination (Copier.cpp:138-213).
   *
   * A mapped IInitialize suppresses per-member INotify. Otherwise every changed
   * PERSIST member is notified, without requiring NOTIFY; false aborts the copy.
   * Source ICopierCustomAssignment runs after members, and Initialize runs last.
   *
   * @adapted native member offsets select explicit JavaScript backing keys and
   *   optional indexes. PERSIST is read from the row's merged flags, so a READ row
   *   our values path persists is copied too; a runtime-only row claims its name.
   *   Live properties are not storage, and their accessors are never invoked.
   * @carbon
   */
  _CopyToInternal(source, dest)
  {
    const initialize = Copier._mapsInterface(dest.constructor, "IInitialize", IInitialize);
    const notify = !initialize && Copier._mapsInterface(dest.constructor, "INotify", INotify);

    // Runtime-only resources stay owned by the destination. A derived stored
    // row also blocks an inherited persisted route with the same name.
    // An attribute over an accessor path (Carbon's MAP_ATTRIBUTE, no mGetProperty) is a
    // member with a non-zero size in Carbon and is copied; a property's size is
    // 0, so Copier.cpp:173-176 compares no bytes and never copies it.
    const runtimeNames = new Set();
    // Carbon copies the member tables along the exposure chain, in member-table order (Copier.cpp:151-193).
    const entries = [];
    const ci = ClassInfo.exposeToBlue(dest.constructor);
    for (let level = ci; level; level = level.parentClassInfo)
    {
      for (const entry of level.memberTable)
      {
        // Only Carbon's MAP_PROPERTY* writes mGetProperty; our own rows (BLUE_IMPOSTER) carry the accessors of an
        // attribute over an accessor path too, and are copied through their key.
        if (entry.origin === ClassInfo.Origin.BLUE && entry.isProperty) continue;
        entries.push(entry);
      }
    }
    for (const entry of entries)
    {
      if (runtimeNames.has(entry.name)) continue;
      if ((entry.flags & GraphMemberFlags.RUNTIMEONLY) !== 0)
      {
        runtimeNames.add(entry.name);
        continue;
      }
      if ((entry.flags & EDITFLAGS.PERSIST) === 0) continue;
      // MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK gives a size of 0
      // (BlueExposureMacros.h:157-161), so Copier.cpp:173-176 compares no
      // bytes and skips the member.
      if (entry.type === VARTYPE.BINARYBLOCK) continue;

      // Bridge B2: the coerce calls take the row's descriptor until step 7/8b (carbonTypeOfEntry).
      const type = carbonTypeOfEntry(entry);
      const kind = type.kind;
      const from = Copier._memberStorage(source, entry).value;
      const storage = Copier._memberStorage(dest, entry);
      const to = storage.value;

      // Template configuration is type identity even when both lists are empty.
      // An explicit list must never fall back to replacing its owned storage.
      if ((kind === "list" || kind === "array")
        && (Copier._isList(from) || Copier._isList(to))
        && !Copier._sameListType(from, to)) return false;

      // Buffers: SetValues' in-place writers copy AND report a change, or
      // answer null when the member is not a buffer of the declared shape.
      const written = coerceCarbonMathInto(to, from, type)
        ?? coerceCarbonTypedArrayInto(to, from, type)
        ?? coerceCarbonValuesInto(to, from, type);
      if (written === false) continue;
      if (written === null)
      {
        if (Copier._IsUnchanged(kind, from, to)) continue;
        if (!this._CopyMember(entry, type, from, to, storage)) return false;
      }

      if (notify && dest.OnModified(entry.name) === false) return false;
    }

    if (Copier._mapsInterface(source.constructor, "ICopierCustomAssignment", ICopierCustomAssignment)
      && source.AssignTo(dest, this) === false) return false;

    return initialize ? dest.Initialize() !== false : true;
  }

  /**
   * One member, by its row's type - the BlueVariable.cpp `Copy<VarType>` arms.
   *
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The member's row.
   * @param {object} type Its descriptor (`carbonTypeOfEntry`).
   * @param {*} from The source value.
   * @param {*} to The destination's current value.
   * @param {{target: object, key: (string|number), value: *}} storage The destination slot.
   * @returns {boolean} Whether the member copied.
   */
  _CopyMember(entry, type, from, to, storage)
  {
    const kind = type.kind;
    // Nominal IList dispatch precedes the content heuristic, including an
    // empty source whose element interface has no registered constructor.
    if ((kind === "list" || kind === "array") && Copier._isList(from))
    {
      return this._AssignList(storage, from);
    }

    if (OBJECT_KINDS.has(kind))
    {
      // Copy<IROOTPTR> (BlueVariable.cpp:417-434): the old object is released
      // first, and a NULL source FAILS the copy. That fails any copy whose
      // source cleared a member the destination still holds; it is Carbon's
      // behaviour and is kept.
      storage.target[storage.key] = null;
      if (!from) return false;
      const copy = this.CopyTo(from, null);
      if (!copy) return false;
      storage.target[storage.key] = copy;
      return true;
    }

    if (kind === "structList")
    {
      return this._AssignStructureList(storage, from, to, entry.structClass);
    }

    if (kind === "root")
    {
      // Copy<IROOT> (BlueVariable.cpp:338-343): an embedded object is copied
      // into the one the destination already holds.
      if (!from) return false;
      const copy = this.CopyTo(from, to && typeof to === "object" ? to : null);
      if (!copy) return false;
      storage.target[storage.key] = copy;
      return true;
    }

    if (CONTAINER_KINDS.has(kind) && Copier._HoldsObjects(type, from))
    {
      return kind === "map"
        ? this._AssignMap(storage, from)
        : this._AssignList(storage, from);
    }

    // Copy<IROOTWEAKREF> assigns the referent (BlueVariable.cpp:869-875).
    // This preserves identity without introducing a JavaScript lifetime policy.
    storage.target[storage.key] = kind === "rootWeak" ? from : cloneCarbonValue(from);
    return true;
  }

  /**
   * Dispatches configured IList storage through native custom assignment.
   * Adapted: unmigrated plain arrays retain their existing replacement path.
   */
  _AssignList(storage, from)
  {
    if (Copier._isList(from)) return this.CopyTo(from, storage.value) === storage.value;

    const items = [];
    storage.target[storage.key] = items;
    for (const item of from ?? [])
    {
      const copy = item ? this.CopyTo(item, null) : null;
      if (!copy) return false; // Carbon resizes to the items copied so far.
      items.push(copy);
    }
    return true;
  }

  /**
   * BlueStructureList AssignTo (BlueStructureList.h:185-195): the records are
   * copied by value. Each is copied into the record the destination already
   * holds at that index, or into a new one; a record is never shared.
   *
   * @param {object} storage The member's storage slot.
   * @param {Array} from The source records.
   * @param {Array} to The destination's current records.
   * @param {string} className The declared record class.
   * @returns {boolean} Whether every record copied.
   */
  _AssignStructureList(storage, from, to, className)
  {
    const current = Array.isArray(to) ? to : [];
    const records = [];
    for (let i = 0; i < (from?.length ?? 0); i++)
    {
      const existing = CjsGraph.isType(current[i], className) ? current[i] : null;
      const copy = this.CopyTo(from[i], existing);
      if (!copy) return false;
      records.push(copy);
    }
    storage.target[storage.key] = records;
    return true;
  }

  /** BlueDict AssignTo (BlueDict.h:334-356): cleared, entries copied, failures skipped. */
  _AssignMap(storage, from)
  {
    const entries = new Map();
    storage.target[storage.key] = entries;
    for (const [ key, item ] of from ?? [])
    {
      const copy = item ? this.CopyTo(item, null) : null;
      if (copy) entries.set(key, copy);
    }
    return true;
  }

  /**
   * Queries interface facts while retaining ordered unnamed-mapping validation and template exceptions.
   * @adapted Copier.cpp:140-146,197-198 casts registered callback interfaces; JavaScript checks their constructor ownership.
   *   IList keeps mapped template admission so a withdrawn name cannot turn configured storage into plain-array replacement.
   * @param {Function} Constructor The class whose mappings are queried.
   * @param {string} name The interface name.
   * @param {Function|null} [Required=null] The callback interface that must own the registration.
   * @returns {boolean} Whether the class admits the requested interface.
   */
  static _mapsInterface(Constructor, name, Required = null)
  {
    for (const Interface of mappedInterfaces(Constructor))
    {
      // Read from the name stamp, not the record: a contract that carries a name but has no record matches nothing,
      // where a record lookup would find no identity and throw below.
      const identity = getRegisteredClassName(Interface);
      // A table always holds its own class (EXPOSURE_BEGIN), and a chain holds the
      // classes it chains to. Those carry their own tables and may be unregistered
      // templates such as BlueList; they cannot match an interface name, so only an
      // unnamed LISTED interface is an error.
      if (!identity && hasOwnInterfaceTable(Interface)) continue;
      if (!identity) throw new TypeError("Copier interface mappings require a declared class identity.");
      if (identity === name) return (Required === null || getRegisteredConstructor(name) === Required)
        && CjsGraph._findTypeInfo(Constructor)?.compiled.interfaces.has(name) === true;
    }
    return false;
  }

  /** Queries the declared native list contract without accepting array-shaped objects. */
  static _isList(value)
  {
    return value !== null && typeof value === "object" && Copier._mapsInterface(value.constructor, "IList");
  }

  /**
   * Adapts native template-class equality for an explicitly configured list.
   * Constructor and ItemType/IID identity, optional CLSID and list-operation
   * flags must agree; observer ownership is deliberately not copied.
   * Only the source's mapped custom-assignment contract supplies the operation.
   */
  static _sameListType(source, dest)
  {
    if (!Copier._isList(source) || !Copier._isList(dest)
      || source.constructor !== dest.constructor
      || !Copier._mapsInterface(source.constructor, "ICopierCustomAssignment", ICopierCustomAssignment)) return false;
    const sourceInfo = {};
    const destInfo = {};
    source.GetInfo(sourceInfo);
    dest.GetInfo(destInfo);
    return sourceInfo.iid === destInfo.iid && sourceInfo.clsid === destInfo.clsid
      && sourceInfo.listOps === destInfo.listOps;
  }

  /**
   * Resolves a stored member's JavaScript equivalent of its native offset (`BLUEMAPMEMBEROFFSET`): the row's key,
   * and its element when the row names one (`index` 0 or more). A row read through an accessor (`role` "property":
   * an attribute over an accessor path; `_CopyToInternal` leaves Carbon's properties out) resolves to that accessor.
   *
   * @param {object} instance The source or destination.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} member The member's row.
   * @returns {{target: object, key: (string|number), value: *}} The slot and its value.
   */
  static _memberStorage(instance, member)
  {
    if (member.role === "property" && typeof member.key === "string" && member.key)
    {
      return { target: instance, key: member.key, value: instance[member.key] };
    }
    if (member.role !== "member" || typeof member.key !== "string" || !member.key)
    {
      throw new TypeError("Copier storage requires a canonical member and JavaScript key.");
    }
    let target = instance;
    let key = member.key;
    let value = Copier._dataValue(target, key);
    if (member.index >= 0)
    {
      if (!Number.isInteger(member.index))
      {
        throw new TypeError(`Copier member ${member.name} has an invalid storage index.`);
      }
      if (!Array.isArray(value) && !(ArrayBuffer.isView(value) && !(value instanceof DataView)))
      {
        throw new TypeError(`Copier member ${member.name} requires existing indexed storage.`);
      }
      if (member.index >= value.length)
      {
        throw new RangeError(`Copier member ${member.name} exceeds its indexed storage length.`);
      }
      target = value;
      key = member.index;
      value = Copier._dataValue(target, key);
    }
    return { target, key, value };
  }

  /** Reads data through the prototype chain without executing an accessor. */
  static _dataValue(target, key)
  {
    for (let current = target; current !== null; current = Object.getPrototypeOf(current))
    {
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (!descriptor) continue;
      if (!Object.hasOwn(descriptor, "value"))
      {
        throw new TypeError(`Copier storage ${String(key)} is an accessor; declare its backing key.`);
      }
      return descriptor.value;
    }
    return undefined;
  }

  /** The `memcmp` skip (Copier.cpp:171-181), asked per kind. */
  static _IsUnchanged(kind, from, to)
  {
    if (Object.is(from, to)) return true;
    if (CONTAINER_KINDS.has(kind))
    {
      return Copier._IsEmpty(from) && Copier._IsEmpty(to);
    }
    return false;
  }

  /**
   * Treats nullish values as empty and otherwise checks length, then size,
   * defaulting to zero.
   */
  static _IsEmpty(value)
  {
    if (value == null) return true;
    return (value.length ?? value.size ?? 0) === 0;
  }

  /**
   * Whether a container holds objects, not values. Carbon's member type says
   * so: a BlueList of IRoot pointers copies every item through the copier
   * (BlueListUtil.h:507-540), whatever interface it is typed by. Here the
   * declared item class may be an interface nothing registers
   * (`ITr2ValueBinding`, `ITriFunction`), so the items themselves decide
   * when the declaration cannot.
   */
  static _HoldsObjects(type, items)
  {
    const item = type?.valueType ?? type?.itemType;
    if (typeof item === "string" && getRegisteredConstructor(item) !== null) return true;
    if (OBJECT_KINDS.has(item?.kind) || item?.kind === "root") return true;
    for (const value of (items instanceof Map ? items.values() : items) ?? [])
    {
      if (value && typeof value === "object" && CjsGraph._findTypeInfo(value.constructor) !== null) return true;
    }
    return false;
  }
}

be.define({
  name: "Copier",
  // Copier.h:36: the C++ base list, in Carbon's order.
  inherit: [ ICopier ],
  interfaces: [ ICopier ]
})(Copier);
