import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { getRegisteredConstructor } from "../../global/blueexposure/registry.js";
import { isPlainObject } from "../../global/blueexposure/type.js";
// Source: blue/src/IRootReader.h
// Source: blue/src/IRootReader.cpp
//
// The half of Blue's persistence every reader shares: given a member name and
// an instance, find the member and read one value into it by the member's
// type, then tell the instance, if the member is NOTIFY. DictReader supplies
// the value source; this decides what a value becomes. A member is its class's
// compiled row (`VarEntry`), found along the exposure chain as FindEntry finds it.
//
// HOW A MEMBER IS READ, by the row's type name (`VarEntry.typeNameOf`, through
// the B2 descriptor `carbonTypeOfEntry`), following HandleAttribute's table
// (IRootReader.cpp:14-45, 57-214):
//
// | type | Carbon VarType | read |
// |---|---|---|
// | scalars, strings, enum, path, expression | LONG, FLOAT, CSTRING, ... | `ReadValue` |
// | vectors, matrices, color, typedArray | FLOATARRAY | into the existing buffer (`ReadFloatArray`), a new one only when the member has none of that shape |
// | root | IROOT (embedded) | `ReadIRoot` into the EXISTING object |
// | rootRef | IROOTPTR | `ReadIRootClass`: an anchor's object, or a new one |
// | list, array | IROOT BlueList | `ReadList` |
// | map | IROOT BlueDict | `ReadDict`: each value an object, when the map's values declare a class; else by value |
// | set, rawStruct | IROOT BlueDict | by value |
// | structList | IROOT BlueStructureList | `ReadStructureList`: records by value, into instances of the item class |
// | binary | BINARYBLOCK | `ReadBinaryBlock`: the reader hands the bytes to the instance's ICustomPersist |
//
// WHICH MEMBERS A KEY MAY NAME. Carbon's base finds PERSIST rows only
// (IRootReader.cpp:304-321), its DictReader also WRITE rows without a getter
// (DictReader.cpp:687-717), and an unknown name throws `InvalidAttributeException`
// (:64-69). Ours finds any row by name along the chain, ours included, the
// nearest first (`getEntries`), and skips one that is not writable: our values
// export every member, read-only ones included, so a round trip must read back
// what it wrote. ClassInfo's `entries` and `entriesWithOurs` hold only PERSIST
// rows, which is fewer than the values path reads.
import { meta } from "#schema";
import { carbonTypeOfEntry, coerceCarbonMathInto, coerceCarbonTypedArrayInto, normalizeCarbonValue } from "../schema/types/index.js";
import { EDITFLAGS, VARTYPE } from "../../global/consts/blue.js";
import { GraphMemberFlags } from "../../global/blueexposure/graphTypes.js";
import { mappedInterfaces } from "../compose/interface.js";
import { ICustomPersist } from "../exposure/ICustomPersist.js";
import { IRootReaderException } from "./IRootReaderException.js";
import { InvalidAttributeException } from "./InvalidAttributeException.js";


/** Kinds read as an object reference (IROOTPTR). */
const OBJECT_KINDS = new Set([ "rootRef" ]);

/** Kinds holding several values, where a `_type` bag is an item rather than the member. */
const CONTAINER_KINDS = new Set([ "list", "array", "map", "set" ]);

/** Kinds read as a list of objects or values (BlueList). */
const LIST_KINDS = new Set([ "list", "array" ]);

/** `getEntries` for a class with no compiled rows. */
const NO_ENTRIES = { entries: [], byName: new Map() };

/** `getEntries` per compile: a recompile replaces `ClassInfo.compiled`, so the table goes with it. */
const VALUES_ENTRIES = new WeakMap();

/**
 * `IRootReaderBase` - reads one member of an instance by the member's type.
 * Subclasses provide the value source (`ReadValue`, `ReadList`, `ReadIRoot`,
 * `ReadIRootClass`).
 *
 * @carbon
 */
export class IRootReaderBase
{
  /** Native readers select PERSIST storage independently of script WRITE. */
  _nativePersistence = false;

  /**
   * Reads one member (IRootReader.cpp:57-119): finds it, reads the current
   * source value into it by its kind, and then calls `notify.OnModified` with
   * the member's name when the member is NOTIFY - one member per call, as
   * INotify.h specifies.
   *
   * @adapted returns whether the member's value changed, which `SetValues`
   *   reports and Carbon does not compute.
   * @param {string} attributeName The key.
   * @param {object} instance The object being read into.
   * @param {object|null} notify The INotify to tell, or null.
   * @returns {boolean} Whether the member changed; false for a skipped read-only one.
   * @carbon
   */
  HandleAttribute(attributeName, instance, notify)
  {
    const entry = this.FindEntry(attributeName, instance.constructor);
    if (!entry)
    {
      throw new InvalidAttributeException(`Invalid attribute: ${attributeName} on ${ClassInfo.exposeToBlue(instance.constructor).classId}`);
    }
    // Native persistence writes PERSIST storage independently of script WRITE flags.
    if (!this._nativePersistence && !IRootReaderBase.isWritableEntry(entry)) return false;

    // Declared reads may defer a direct reference assignment until anchors
    // resolve. Keep its mapped notification with that write, not its parsing.
    const notification = this._options?.declarations === true && notify && entry.notify
      ? { target: notify, deferred: false } : null;
    let changed;
    try
    {
      if (entry.type === VARTYPE.BINARYBLOCK)
      {
        // BINARYBLOCK (IRootReader.cpp:78-89): the instance decodes the bytes,
        // and one that does not map ICustomPersist is not given them.
        const persist = this._nativePersistence
          ? (mappedInterfaces(instance.constructor).has(ICustomPersist) ? instance : null)
          : CjsGraph.cast(instance, ICustomPersist);
        if (persist) this.ReadBinaryBlock(persist, attributeName);
        changed = persist !== null;
      }
      else changed = this._ReadMember(instance, entry, notification);
    }
    catch (error)
    {
      if (error instanceof IRootReaderException) throw new IRootReaderException(`${attributeName}: ${error.message}`);
      throw error;
    }

    if (notify && entry.notify && !notification?.deferred) notify.OnModified(entry.name);
    return changed;
  }

  /**
   * Reads the current source value into one member by the member's type; the
   * property handler table (IRootReader.cpp:14-45).
   *
   * @param {object} instance Destination object.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The member's row.
   * @param {object|null} [notification=null] Declared-read notification retained with a deferred assignment.
   * @returns {boolean} Whether the member changed.
   */
  _ReadMember(instance, entry, notification = null)
  {
    const type = carbonTypeOfEntry(entry);
    const kind = type.kind;
    const current = IRootReaderBase.readDictionaryValue(instance, entry);

    // A BlueStructureList holds records by value; it is never a list of objects.
    if (kind === "structList")
    {
      return this.ReadStructureList(instance, entry);
    }

    // A declared embedded slot owns its existing storage even when a values
    // bag also carries _type. Generic typed-bag pointer dispatch comes later.
    if (this._options?.declarations === true && kind === "root")
    {
      return this.HandlePropertyIRoot(instance, entry);
    }
    if (this._options?.declarations === true && CONTAINER_KINDS.has(kind))
    {
      const changed = this._ReadDeclaredCollection(instance, entry);
      if (changed !== undefined) return changed;
    }

    // An alias names an object whatever the member's declared kind, and a bag
    // naming its class builds one in any single-valued member: our interchange
    // lets any member hold an object (`{ _ref }`, `_type`).
    // A live object of a registered class is assigned as a reference in any
    // member but a root, which copies (values transport ruling 3).
    if (OBJECT_KINDS.has(kind) || this.IsReferenceSource() || (!CONTAINER_KINDS.has(kind) && this.IsTypedSource())
      || (kind !== "root" && this.IsObjectSource()))
    {
      return this.ReadIRootPtr(instance, entry, notification);
    }
    if (kind === "root")
    {
      return this.HandlePropertyIRoot(instance, entry);
    }
    if (LIST_KINDS.has(kind))
    {
      return this.ReadList(instance, entry);
    }
    // An IBlueDict member (IRootReader.cpp:170-173).
    if (kind === "map")
    {
      const changed = this.ReadDict(instance, entry);
      if (changed !== undefined) return changed;
    }

    const source = IRootReaderBase.omitRuntimeValues(this.ReadValue(), type);

    // Objects nested inside a value (a raw struct's records): resolved in
    // place and assigned as read, since normalizing would copy the records a
    // pending `{ _ref }` still has to fill.
    if (this.HasNestedObjects(source))
    {
      IRootReaderBase.writeDictionaryValue(instance, entry, this.ReadNestedObjects(source));
      return true;
    }

    // FLOATARRAY: into the existing buffer, so anything holding it keeps
    // seeing live values.
    const inPlace = coerceCarbonMathInto(current, source, type) ?? coerceCarbonTypedArrayInto(current, source, type);
    if (inPlace !== null) return inPlace;

    const next = normalizeCarbonValue(source, type);
    IRootReaderBase.writeDictionaryValue(instance, entry, next);
    return !IRootReaderBase.areEquivalent(current, next);
  }

  /**
   * An embedded object member (`HandlePropertyIRoot`, IRootReader.cpp:161-188):
   * read into the member's existing object. Adapted: a root member that holds
   * nothing yet is given a new object of its declared class, since a JavaScript
   * member is not storage the object already owns. A member that holds nothing
   * and reads null (or nothing) stays empty, and the values writer writes that
   * null: an owning pointer (Carbon's `std::unique_ptr`) may be null, and a
   * by-value member JavaScript holds as null for "not created" (an unallocated
   * Tr2SuballocatedBuffer::Allocation) stays so.
   *
   * @adapted a JavaScript member holds its object by reference, so an empty one is null and a read creates it
   * @param {object} instance The owner.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The member's row.
   * @returns {boolean} Whether the member changed.
   * @carbon
   */
  HandlePropertyIRoot(instance, entry)
  {
    const current = IRootReaderBase.readDictionaryValue(instance, entry);
    if (current && typeof current === "object")
    {
      return this.ReadIRoot(current, entry);
    }
    const source = this._currentSource;
    if ((source === null || source === undefined) && (current === null || current === undefined)) return false;

    const created = this.ReadIRootClass(entry);
    IRootReaderBase.writeDictionaryValue(instance, entry, created);
    return created !== current;
  }

  /**
   * A BlueStructureList member (`ReadStructureList`, IRootReader.cpp:180,
   * DictReader.cpp:533-661): records held by value, each an instance of the
   * declared struct class. Records already held are filled in place, index by
   * index; missing ones are created and surplus ones dropped. A live record is
   * copied, never shared.
   *
   * @adapted Carbon appends each record to one packed buffer with notification
   *   muted, and its dictionary form is `{ items: [[member, ...], ...] }`. Ours
   *   holds one instance of the item class per record instead of packed memory,
   *   and reads our values format, one record per item.
   * @param {object} instance The owner.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The struct-list row; `structClass` names its records' class.
   * @returns {boolean} Whether the member changed.
   * @carbon
   */
  ReadStructureList(instance, entry)
  {
    const source = this.ReadValue();
    const current = IRootReaderBase.readDictionaryValue(instance, entry);
    if (source === current) return false;
    const className = entry.structClass;
    const Item = getRegisteredConstructor(className);
    if (!Item) throw new TypeError(`Struct list ${entry.name}: class ${className} is not registered`);
    const records = source ?? [];
    if (!Array.isArray(records)) throw new TypeError(`Struct list ${entry.name} requires an array`);

    const list = Array.isArray(current) ? current : [];
    let changed = list !== current || list.length !== records.length;
    const next = new Array(records.length);
    for (let i = 0; i < records.length; i++)
    {
      const record = records[i];
      if (record === null || typeof record !== "object") throw new TypeError(`Struct list ${entry.name}[${i}] requires a record`);
      const reuse = CjsGraph.isType(list[i], className);
      const item = reuse ? list[i] : new Item();
      if (!reuse) changed = true;
      // Flat (refs: false): this export is read into the document being read,
      // whose anchor table its own _id/_ref numbering would collide with.
      const values = CjsGraph._findTypeInfo(record.constructor) !== null ? CjsGraph.get(record, { full: true, persistOnly: false, refs: false }) : record;
      if (CjsGraph.set(item, values) !== false) changed = true;
      next[i] = item;
    }
    if (list === current)
    {
      list.length = 0;
      for (const item of next) list.push(item);
    }
    else IRootReaderBase.writeDictionaryValue(instance, entry, next);
    return changed;
  }

  /**
   * Finds the row a name names (`FindEntry`, IRootReader.cpp:304-321): the
   * class's table, then each parent's along the exposure chain.
   *
   * @adapted any row of the name, ours included, where Carbon's base takes PERSIST rows only; HandleAttribute
   *   then skips one that is not writable. A name is the nearest row's (`getEntries`).
   * @param {string} name The key.
   * @param {Function} Constructor The instance's class.
   * @returns {import("../../global/blueexposure/VarEntry.js").VarEntry|null} The row.
   * @carbon
   */
  FindEntry(name, Constructor)
  {
    return IRootReaderBase.getEntries(Constructor).byName.get(name) ?? null;
  }

  /** Whether the current source is a live object of a registered class; a subclass provides it. */
  IsObjectSource()
  {
    return false;
  }

  /** Whether the current source is a bag naming its class (`_type`); a subclass provides it. */
  IsTypedSource()
  {
    return false;
  }

  /** Whether the current source is an alias (`{ _ref }`); a subclass provides it. */
  IsReferenceSource()
  {
    return false;
  }

  /**
   * Reads the current source value (`ReadValue`); a subclass provides it.
   *
   * @abstract
   * @carbon
   */
  ReadValue() {}

  /** Whether a value holds objects below its top level; a subclass that reads them says so. */
  HasNestedObjects(_value)
  {
    return false;
  }

  /** Reads a value whose records hold objects; a subclass provides it. */
  ReadNestedObjects(_value)
  {
    throw new Error("IRootReaderBase.ReadNestedObjects is provided by a reader.");
  }

  /**
   * Reads an object pointer member (`HandlePropertyIRootPtr`); a subclass provides it.
   *
   * @notImplemented
   * @renamed HandlePropertyIRootPtr
   * @carbon
   */
  ReadIRootPtr(_instance, _entry)
  {
    throw new Error("IRootReaderBase.ReadIRootPtr is provided by a reader.");
  }

  /**
   * Reads into an existing object (`ReadIRoot`); a subclass provides it.
   *
   * @abstract
   * @carbon
   */
  ReadIRoot(_instance, _entry) {}

  /**
   * Reads a new object (`ReadIRootClass`); a subclass provides it.
   *
   * @abstract
   * @carbon
   */
  ReadIRootClass(_entry) {}

  /**
   * Reads a list member (`ReadList`); a subclass provides it.
   *
   * @abstract
   * @carbon
   */
  ReadList(_instance, _entry) {}

  /**
   * Reads a dictionary member (`ReadDict`, IRootReader.h:118); a subclass provides it.
   *
   * @adapted Carbon's is pure virtual; undefined here leaves the map to the value read.
   * @returns {boolean|undefined} Whether the member changed, or undefined to read it by value.
   * @carbon
   */
  ReadDict(_instance, _entry)
  {
    return undefined;
  }

  /**
   * Reads a binary block into an ICustomPersist (`ReadBinaryBlock`, IRootReader.h:114); a subclass provides it.
   *
   * @abstract
   * @carbon
   */
  ReadBinaryBlock(_instance, _propertyName) {}

  /**
   * Whether a member's old and new values are the same, element by element for arrays. Numbers compare
   * within a relative 1e-6, the tolerance `num.equals` uses, written out here because Carbon's blue does not
   * depend on its maths library (blue/vcpkg.json); float rounding is not a change. NaN equals NaN, as
   * Object.is has it.
   */
  static areEquivalent(a, b)
  {
    if (Object.is(a, b)) return true;
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 0.000001 * Math.max(1.0, Math.abs(a), Math.abs(b));

    if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b))
    {
      if (a.constructor !== b.constructor || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!IRootReaderBase.areEquivalent(a[i], b[i])) return false;
      return true;
    }

    if (Array.isArray(a) && Array.isArray(b))
    {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!IRootReaderBase.areEquivalent(a[i], b[i])) return false;
      return true;
    }

    return false;
  }

  /**
   * The rows the values path reads and writes, by name: the class's compiled rows along its exposure chain
   * (`ClassInfo.compiled.members`, Carbon's, ours and the unexposed ones the graph holds), the nearest row of a
   * name first. The walk FindEntry makes (IRootReader.cpp:309-318),
   * kept once per compile.
   *
   * Carbon walks the member tables on every lookup and keeps no table by name.
   *
   * @param {Function} Constructor The instance's class; one with no record of its own reads its nearest ancestor's.
   * @returns {{entries: import("../../global/blueexposure/VarEntry.js").VarEntry[], byName: Map<string, import("../../global/blueexposure/VarEntry.js").VarEntry>}} The rows in order, and by name.
   */
  static getEntries(Constructor)
  {
    const info = CjsGraph._findTypeInfo(Constructor);
    const compiled = info?.compiled ?? null;
    if (compiled === null) return NO_ENTRIES;
    let view = VALUES_ENTRIES.get(compiled);
    if (view !== undefined) return view;

    const entries = [], byName = new Map();
    for (const entry of compiled.members)
    {
      if (byName.has(entry.name)) continue;
      byName.set(entry.name, entry);
      entries.push(entry);
    }
    view = { entries, byName };
    VALUES_ENTRIES.set(compiled, view);
    return view;
  }

  /**
   * Removes the runtime-only members (`type.resource`) from plain values, down through nested values a member
   * declares to hold objects: what a read or write must not carry. A value with nothing to remove is returned as it
   * is; otherwise a copy, never the source changed. A key is found as `getEntries` finds it, by exposed name, else by
   * the storage key of a row with no index.
   *
   * Ours: Carbon's members are all persisted by their flags; a runtime-only member is the values interchange's.
   *
   * @param {*} value Incoming value.
   * @param {*} type The member's type descriptor (`carbonTypeOfEntry`), or a class.
   * @returns {*} The value, or a copy with the runtime-only members left out.
   */
  static omitRuntimeValues(value, type)
  {
    const kind = type?.kind;
    const declared = IRootReaderBase._declaredClass(type);
    if (!declared && !CONTAINER_KINDS.has(kind)) return value;
    if (CONTAINER_KINDS.has(kind) && (Array.isArray(value) || value instanceof Set))
    {
      let changed = false;
      const items = Array.from(value, item =>
      {
        const next = IRootReaderBase.omitRuntimeValues(item, type.itemType);
        changed ||= next !== item;
        return next;
      });
      return changed ? value instanceof Set ? new Set(items) : items : value;
    }
    if (kind === "map" && value instanceof Map)
    {
      let changed = false;
      const items = Array.from(value, ([ key, item ]) =>
      {
        const next = IRootReaderBase.omitRuntimeValues(item, type.valueType);
        changed ||= next !== item;
        return [ key, next ];
      });
      return changed ? new Map(items) : value;
    }
    if (!isPlainObject(value)) return value;
    // An opaque source-shaped carrier is a reference (cloneCarbonValue).
    if (typeof value._sourceClassName === "string") return value;

    const Constructor = (typeof value._type === "string" && getRegisteredConstructor(value._type)) || declared;
    let descriptors = null;
    for (const key of Object.keys(value))
    {
      const row = IRootReaderBase._valuesEntry(Constructor, key);
      if (row !== null && (row.flags & GraphMemberFlags.RUNTIMEONLY) !== 0)
      {
        descriptors ||= Object.getOwnPropertyDescriptors(value);
        delete descriptors[key];
        continue;
      }
      const childType = row !== null ? carbonTypeOfEntry(row) : kind === "map" ? type.valueType : null;
      if (!IRootReaderBase._holdsRuntimeValues(childType, new Set())) continue;
      const item = value[key];
      const next = IRootReaderBase.omitRuntimeValues(item, childType);
      if (next === item) continue;
      descriptors ||= Object.getOwnPropertyDescriptors(value);
      descriptors[key] = { value: next, writable: true, enumerable: true, configurable: true };
    }
    return descriptors ? Object.create(Object.getPrototypeOf(value), descriptors) : value;
  }

  /**
   * The row a values key names on a class: `getEntries`' by exposed name, else the row with that storage key and no
   * index. Null for a class with no record, or no such row.
   *
   * @param {Function|null|undefined} Constructor The class.
   * @param {string} key The values key.
   * @returns {import("../../global/blueexposure/VarEntry.js").VarEntry|null} The row.
   */
  static _valuesEntry(Constructor, key)
  {
    if (typeof Constructor !== "function") return null;
    const { entries, byName } = IRootReaderBase.getEntries(Constructor);
    const named = byName.get(key);
    if (named !== undefined) return named;
    for (const entry of entries) if (entry.key === key && entry.index === -1) return entry;
    return null;
  }

  /**
   * Whether values of a type may hold a runtime-only member: a container's items, or a class with such a row, or a
   * row holding one, along its values rows.
   *
   * @param {*} type A type descriptor, or a class.
   * @param {Set<Function>} seen The classes already asked, for a cycle.
   * @returns {boolean} Whether they may.
   */
  static _holdsRuntimeValues(type, seen)
  {
    if (CONTAINER_KINDS.has(type?.kind)) return IRootReaderBase._holdsRuntimeValues(type.valueType ?? type.itemType, seen);
    const Constructor = IRootReaderBase._declaredClass(type);
    if (!Constructor || seen.has(Constructor)) return false;
    seen.add(Constructor);
    for (const row of IRootReaderBase.getEntries(Constructor).entries)
    {
      if ((row.flags & GraphMemberFlags.RUNTIMEONLY) !== 0 || IRootReaderBase._holdsRuntimeValues(carbonTypeOfEntry(row), seen)) return true;
    }
    return false;
  }

  /**
   * The class a type descriptor holds: a class, a registered name, or an object type's class.
   *
   * @param {*} type The type.
   * @returns {Function|null} The class, or null.
   */
  static _declaredClass(type)
  {
    if (typeof type === "function") return type;
    const className = typeof type === "string" ? type
      : type !== null && typeof type === "object" && (type.kind === "rootRef" || type.kind === "root") ? type.className ?? null : null;
    return typeof className === "function" ? className : className ? getRegisteredConstructor(className) : null;
  }

  /**
   * Whether a row accepts an incoming value: `isWritableField`'s rule (compose/fieldFlags.js), read from the row's
   * merged flags (`VarEntry.flags`, Carbon's EDITFLAGS with ours). A runtime-only row takes nothing.
   *
   * Carbon: DictReader::FindEntry takes PERSIST, or WRITE without a getter (blue/src/DictReader.cpp:707).
   *
   * @adapted RPERSIST and a row with no access flags also take a value, as `isWritableField` has it.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @returns {boolean} True when writable.
   */
  static isWritableEntry(entry)
  {
    const flags = entry.flags;
    if ((flags & GraphMemberFlags.RUNTIMEONLY) !== 0) return false;
    return (flags & (EDITFLAGS.WRITE | EDITFLAGS.PERSIST | EDITFLAGS.RPERSIST)) !== 0 || (flags & EDITFLAGS.READ) === 0;
  }

  /**
   * Whether an export writes a row under the given options: `isExportableField`'s rule, read from the row's merged
   * flags. PERSIST selects persisted output (`persistOnly`), and a round trip leaves out what a read skips.
   *
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @param {object} [options] Export options: `persistOnly`, `roundTrip`.
   * @returns {boolean} Whether the row belongs in the exported values.
   */
  static isExportedEntry(entry, options = {})
  {
    if ((entry.flags & GraphMemberFlags.RUNTIMEONLY) !== 0) return false;
    if (options.roundTrip && !IRootReaderBase.isWritableEntry(entry)) return false;
    return !options.persistOnly || (entry.flags & EDITFLAGS.PERSIST) !== 0;
  }

  /**
   * Reads a member's stored key/index data, or runs the accessor of a member read through one (`role` "property").
   * @param {object} instance Dictionary target.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The member's row.
   * @returns {*} Current value.
   */
  static readDictionaryValue(instance, entry)
  {
      const { target, key } = IRootReaderBase._dictionaryTarget(instance, entry);
      return entry.role === "property" ? target[key] : IRootReaderBase._dataValue(target, key);
  }

  /**
   * Writes the same key/index addressed by dictionary export.
   * @param {object} instance Dictionary target.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The member's row.
   * @param {*} value Decoded value.
   */
  static writeDictionaryValue(instance, entry, value)
  {
      const { target, key } = IRootReaderBase._dictionaryTarget(instance, entry);
      if (entry.role === "member") IRootReaderBase._dataValue(target, key);
      target[key] = value;
  }

  /** Resolves an existing indexed slot (a row's `index`, -1 for the whole member) without inventing storage or invoking stored accessors. */
  static _dictionaryTarget(instance, entry)
  {
      let target = instance;
      let key = entry.key;
      if (entry.index >= 0)
      {
          const value = entry.role === "property" ? target[key] : IRootReaderBase._dataValue(target, key);
          if (!Number.isInteger(entry.index))
          {
              throw new TypeError(`Dictionary member ${entry.name} has an invalid storage index.`);
          }
          if (!Array.isArray(value) && !(ArrayBuffer.isView(value) && !(value instanceof DataView)))
          {
              throw new TypeError(`Dictionary member ${entry.name} requires existing indexed storage.`);
          }
          if (entry.index >= value.length)
          {
              throw new RangeError(`Dictionary member ${entry.name} exceeds its indexed storage length.`);
          }
          target = value;
          key = entry.index;
      }
      return { target, key };
  }

  /** Stored-member reads inspect data descriptors; only the property role runs accessors. */
  static _dataValue(target, key)
  {
      for (let current = target; current !== null; current = Object.getPrototypeOf(current))
      {
          const descriptor = Object.getOwnPropertyDescriptor(current, key);
          if (!descriptor) continue;
          if (!Object.hasOwn(descriptor, "value"))
          {
              throw new TypeError(`Dictionary storage ${String(key)} is an accessor; declare its backing key.`);
          }
          return descriptor.value;
      }
      return undefined;
  }
}

meta.define("IRootReaderBase")(IRootReaderBase);
meta.decorateMethod(IRootReaderBase, "ReadValue", meta.abstract);
meta.decorateMethod(IRootReaderBase, "ReadIRoot", meta.abstract);
meta.decorateMethod(IRootReaderBase, "ReadIRootClass", meta.abstract);
meta.decorateMethod(IRootReaderBase, "ReadList", meta.abstract);
meta.decorateMethod(IRootReaderBase, "ReadBinaryBlock", meta.abstract);
