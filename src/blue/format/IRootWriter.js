// Source: blue/src/IRootWriter.h
// Source: blue/src/IRootWriter.cpp
//
// The half of Blue's persistence every writer shares: walk an object's members
// and hand each value to the writer's primitives by the member's type. A
// writer subclass decides what a value becomes on the way out (`DictWriter`
// builds a values bag).
//
// WHICH MEMBERS ARE WRITTEN. Carbon writes PERSIST members through
// `BlueMemberIterator` and, with `m_skipDefaults` (on by default), leaves out
// any member equal to a freshly constructed instance's (IRootWriter.cpp:25-37).
// Ours writes the rows of every member, or the persisted ones when
// `options.persistOnly` asks, and only Blue's own (origin BLUE with Carbon's
// PERSIST bit, ClassInfo's `entries`) when `options.allowedOrigins` leaves out
// BLUE_IMPOSTER. DictWriter retains the full shape: graph values keep our rows.
// YamlWriter opts into Carbon's persisted-only traversal, its own rows only, and
// default comparison.
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { IRootReaderBase } from "./IRootReaderBase.js";
import { VARTYPE } from "../../global/consts/blue.js";
import { exposure as be } from "#be";
import { CjsSchema, meta } from "#schema";
import { IRoot } from "../exposure/IRoot.js";
import { omitRuntimeValues } from "../schema/CjsSchema.js";
import { carbonTypeOfEntry, exportCarbonValue } from "../schema/types/index.js";
import { ICustomPersist } from "../exposure/ICustomPersist.js";
import { BeClasses, createInstance } from "../../global/blueexposure/registry.js";
import { BlueClasses } from "../exposure/BlueClasses.js";
import { BeObjectMetadata } from "../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../interfaces/IBlueObjectMetadata.js";

/** Kinds written as an object that may be shared (IROOTPTR). */
const OBJECT_KINDS = new Set([ "rootRef" ]);

/** Kinds written as a list (BlueList). */
const LIST_KINDS = new Set([ "list", "array" ]);

/**
 * `IRootWriter` - writes an object's members through a writer's primitives.
 *
 * @abstract
 */
export class IRootWriter extends IRoot
{
  /** Shared second-sight reference bookkeeping, with writer-owned representations. */
  _written = new Map();
  /** References written only in members which readers skip. */
  _writtenReadOnly = new Map();
  /** Current read-only member nesting. */
  _readOnlyDepth = 0;
  /**
   * m_skipDefaults: off; see the head comment.
   *
   * @carbon
   */
  _skipDefaults = false;

  /**
   * Writes each member of an object (`WriteMembers`, IRootWriter.cpp:14-157): its rows along the exposure chain,
   * switched on each row's type.
   *
   * @adapted JavaScript fields replace native member storage. Blue's own rows only (Carbon's walk, PERSIST rows of
   *   origin BLUE as BlueMemberIterator::IsInteresting takes them, BlueMemberIterator.cpp:151-175) when
   *   `options.allowedOrigins` leaves out BLUE_IMPOSTER; otherwise the values rows (`IRootReaderBase.getEntries`),
   *   less what `IRootReaderBase.isExportedEntry` leaves out. A name is written once, from its nearest row.
   * @param {object} instance The object.
   * @param {object} options `persistOnly`, `allowedOrigins`, and what the writer reads.
   * @carbon
   */
  WriteMembers(instance, options = {})
  {
    let defaults = options.skipDefaults ? options.defaultInstance ?? null : null;
    if (options.skipDefaults && defaults === null)
    {
      // Carbon creates comparison defaults from instance.ClassType()'s class ID without Initialize
      // (IRootWriter.cpp:23-30); an unexposed subclass's ClassType() is its nearest exposed ancestor's.
      defaults = createInstance(ClassInfo.exposeToBlue(instance.constructor).classId);
    }
    // Carbon's own rows with PERSIST (BlueMemberIterator.cpp:169) are ClassInfo's `entries`, walked as FindEntry
    // walks them; ours (`meta.mapAttribute`, BLUE_IMPOSTER) and a READ row our values path persists are not.
    const entries = options.allowedOrigins !== undefined && !ClassInfo.allowsImposters(options.allowedOrigins)
      ? CjsGraph._findTypeInfo(instance.constructor)?.entries.values() ?? []
      : IRootReaderBase.getEntries(instance.constructor).entries;
    for (const entry of entries)
    {
      if (!IRootReaderBase.isExportedEntry(entry, options)) continue;

      if (entry.type === VARTYPE.BINARYBLOCK)
      {
        // BINARYBLOCK (IRootWriter.cpp:56-67): the instance supplies the bytes,
        // and the writer writes the member name itself.
        const persist = BeClasses.QueryThisInterface(instance, ICustomPersist, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (persist) this.WriteBinaryBlock(persist, entry.name);
        continue;
      }

      const type = carbonTypeOfEntry(entry);
      const kind = type.kind;
      const value = IRootReaderBase.readDictionaryValue(instance, entry);
      if (defaults && IRootWriter._EqualDefault(value, IRootReaderBase.readDictionaryValue(defaults, entry), type)) continue;
      // An empty slot of a type-indexed array (an area's m_materials[type]) is
      // not written; reading leaves it null. The slot names stay the only keys.
      if (entry.index >= 0 && value === null) continue;
      this.WriteMemberName(entry.name);

      const readOnly = !IRootReaderBase.isWritableEntry(entry);
      if (readOnly) this.BeginReadOnlyMember();
      try
      {
        // An object is written as one - and so can be aliased - whatever the
        // member declares: our interchange lets any member hold one.
        if (kind === "structList")
        {
          this.WriteStructureList(value, entry);
        }
        else if (kind === "root")
        {
          this.WriteIRoot__Reference(value, defaults ? IRootReaderBase.readDictionaryValue(defaults, entry) : null, DeclaredClassName(entry));
        }
        else if (OBJECT_KINDS.has(kind) || kind === "rootWeak" || IRootWriter._IsObject(value))
        {
          this.WriteIRoot(value, DeclaredClassName(entry));
        }
        else if (Array.isArray(value) && (LIST_KINDS.has(kind) || value.some(IRootWriter._IsObject)))
        {
          this.WriteList(value, DeclaredClassName(entry), type.itemType);
        }
        else
        {
          this.WriteNestedValue(value, type);
        }
      }
      finally
      {
        if (readOnly) this.EndReadOnlyMember();
      }
    }
  }

  /**
   * Marks the start of a READ-only member's value, which a reader skips.
   * Carbon's writers have no such hook; a writer that aliases objects needs it
   * so it never anchors an object where the reader will not see the anchor.
   *
   * @returns {void}
   */
  BeginReadOnlyMember()
  {
    this._readOnlyDepth++;
  }

  /**
   * Marks the end of a READ-only member's value.
   *
   * @returns {void}
   */
  EndReadOnlyMember()
  {
    this._readOnlyDepth--;
  }

  /**
   * Shares YamlWriter's second-sight rule with DictWriter without prescribing
   * YAML nodes or dictionary markers. Adapted: JS representations replace events.
   */
  _FindWrittenObject(instance, refs = true)
  {
    if (!refs) return null;
    return this._written.get(instance)
      ?? (this._readOnlyDepth > 0 ? this._writtenReadOnly.get(instance) : null)
      ?? null;
  }

  /** Records the first mapping before visiting members, so cycles can refer to it. */
  _RememberWrittenObject(instance, representation)
  {
    (this._readOnlyDepth > 0 ? this._writtenReadOnly : this._written).set(instance, representation);
  }

  /**
   * Shares type-first and side-table metadata ordering (YamlWriter.cpp:322-345).
   * Adapted: the sink chooses its type key and encodes the returned header.
   */
  _ObjectHeader(instance, declaredClassName, options, typeKey)
  {
    const header = {};
    const className = CjsGraph._findTypeInfo(instance.constructor)?.classId ?? null;
    if (options.forceTypeTags || (options.typeTags && className && className !== declaredClassName))
    {
      header[typeKey] = className;
    }
    const metadata = BeObjectMetadata.GetMetadata(instance);
    if (metadata) header[BLUE_OBJECT_METADATA_KEY] = { ...metadata };
    return header;
  }

  /**
   * The values writer's existing struct-list representation. A textual writer
   * overrides this to emit Carbon's structure definition and packed rows.
   *
   * @adapted Carbon's takes the IBlueStructureList; ours takes the member's records and its row.
   * @param {Array|null} value The records.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The struct-list row.
   * @carbon
   */
  WriteStructureList(value, entry)
  {
    const type = carbonTypeOfEntry(entry);
    if (value === null || value === undefined) return this.WriteNestedValue(value, type);
    if (value.some(IRootWriter._IsObject)) this.WriteList(value, DeclaredClassName(entry), type.itemType);
    else this.WriteNestedValue(value, type);
  }

  /**
   * Writes a list (`WriteList`, IRootWriter.cpp:173-183): objects through
   * `WriteIRoot`, which may alias them, and values as values.
   *
   * @adapted
   * @param {Array} list The list.
   * @param {string|null} declaredClassName The list's declared item class.
   * @param {*} [itemType] Complete declared type for plain list items.
   * @carbon
   */
  WriteList(list, declaredClassName, itemType = declaredClassName)
  {
    this.WriteVectorBegin(list.length);
    for (const item of list)
    {
      if (IRootWriter._IsObject(item)) this.WriteIRoot(item, declaredClassName);
      else this.WriteNestedValue(item, itemType);
    }
    this.WriteVectorEnd(list.length);
  }

  /**
   * Writes a value. A plain record or array holding objects below its top
   * level (a raw struct's records, `Tr2EffectPassParameters.stageInput`) is
   * walked, so each object is written as one and may be aliased; anything
   * else is exported as a value. Carbon's typed members cannot nest objects in
   * a value; ours can.
   *
   * @param {*} value The value.
   * @param {*} [type] Declared type for filtering plain nested resource fields.
   */
  WriteNestedValue(value, type = null)
  {
    value = omitRuntimeValues(value, type);
    if (value instanceof Map)
    {
      this.WriteRecordBegin();
      for (const [key, item] of value)
      {
        this.WriteMemberName(String(key));
        if (IRootWriter._IsObject(item)) this.WriteIRoot(item, ItemClassName(type?.valueType));
        else this.WriteNestedValue(item, type?.valueType);
      }
      this.WriteRecordEnd();
      return;
    }
    if (value instanceof Set)
    {
      this.WriteList(Array.from(value), ItemClassName(type?.itemType), type?.itemType);
      return;
    }
    if (!IRootWriter._HasNestedObject(value))
    {
      this.WriteValue(exportCarbonValue(value));
      return;
    }
    if (Array.isArray(value))
    {
      this.WriteVectorBegin(value.length);
      for (const item of value)
      {
        if (IRootWriter._IsObject(item)) this.WriteIRoot(item, null);
        else this.WriteNestedValue(item);
      }
      this.WriteVectorEnd(value.length);
      return;
    }
    this.WriteRecordBegin();
    for (const key of Object.keys(value))
    {
      // As exportCarbonValue: underscored keys are private state.
      if (key.startsWith("_")) continue;
      this.WriteMemberName(key);
      const item = value[key];
      if (IRootWriter._IsObject(item)) this.WriteIRoot(item, null);
      else this.WriteNestedValue(item);
    }
    this.WriteRecordEnd();
  }

  /**
   * Writes a binary block from an ICustomPersist (`WriteBinaryBlock`, IRootWriter.h:52); a writer provides it.
   *
   * @abstract
   * @carbon
   */
  WriteBinaryBlock(_persist, _propertyName) {}

  /** Begins a plain record inside a value; a writer provides it. */
  WriteRecordBegin()
  {
    throw new Error("IRootWriter.WriteRecordBegin is provided by a writer.");
  }

  /** Ends the plain record being written; a writer provides it. */
  WriteRecordEnd()
  {
    throw new Error("IRootWriter.WriteRecordEnd is provided by a writer.");
  }

  /**
   * Writes the next member's name; a writer provides it.
   *
   * @abstract
   * @carbon
   */
  WriteMemberName(_name) {}

  /**
   * Writes one value. Adapted: Carbon has a primitive per C++ type
   * (`WriteInt32`, `WriteFloat`, `WriteChar`...); a JavaScript value carries its
   * own type, so one primitive takes them all.
   *
   * @adapted
   */
  WriteValue(_value)
  {
    throw new Error("IRootWriter.WriteValue is provided by a writer.");
  }

  /**
   * Writes an object, or an alias to one already written; a writer provides it.
   *
   * @abstract
   * @carbon
   */
  WriteIRoot(_instance, _declaredClassName) {}

  /**
   * Embedded-object overload. The values writer retains its pointer-style
   * representation; the YAML writer uses the supplied embedded default.
   *
   * @carbon
   */
  WriteIRoot__Reference(instance, _defaultInstance, declaredClassName)
  {
    this.WriteIRoot(instance, declaredClassName);
  }

  /**
   * Begins a list; a writer provides it.
   *
   * @abstract
   * @carbon
   */
  WriteVectorBegin(_size) {}

  /**
   * Ends a list; a writer provides it.
   *
   * @abstract
   * @carbon
   */
  WriteVectorEnd(_size) {}

  /** Whether a list item is an object rather than a value. */
  /** Whether a plain record or array holds an object at any depth. */
  static _HasNestedObject(value)
  {
    if (value instanceof Map || value instanceof Set) return Array.from(value.values()).some(item => IRootWriter._IsObject(item) || IRootWriter._HasNestedObject(item));
    if (Array.isArray(value)) return value.some(item => IRootWriter._IsObject(item) || IRootWriter._HasNestedObject(item));
    if (!value || typeof value !== "object" || ArrayBuffer.isView(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return false;
    for (const key in value)
    {
      const item = value[key];
      if (item && typeof item === "object" && (IRootWriter._IsObject(item) || IRootWriter._HasNestedObject(item))) return true;
    }
    return false;
  }

  static _IsObject(value)
  {
    return value !== null && typeof value === "object" && !Array.isArray(value) && !ArrayBuffer.isView(value)
      && CjsGraph._findTypeInfo(value.constructor) !== null;
  }

  /** Compares scalar/storage defaults without following object pointers or cycles. */
  static _EqualDefault(value, other, type)
  {
    const kind = type?.kind;
    // BlueVariable.cpp:199-203,225: scalar float subtraction is float32.
    if (kind === "float32") return Math.abs(Math.fround(Math.fround(value) - Math.fround(other))) < Math.fround(1e-6);
    if (kind === "float64") return Math.abs(value - other) < 1e-12;
    if (kind === "root") return false;
    if (value === other) return true;
    if (ArrayBuffer.isView(value) && ArrayBuffer.isView(other) &&
      /^(?:vec|vector|mat|matrix|color|quat)/.test(kind))
    {
      // Runtime float64 math descriptors retain their declared precision.
      if (type.scalar === "float64")
      {
        return value.length === other.length && value.every((item, index) => Math.abs(item - other[index]) < 1e-12);
      }
      // CE-202, BlueVariable.cpp:39-49 quirk: NaN differences do not fail this >= test.
      return value.length === other.length && value.every((item, index) =>
        !(Math.abs(Math.fround(item - other[index])) >= Math.fround(1e-6)));
    }
    // BlueVariable.cpp:274-320 only empty embedded collections compare equal.
    if (Array.isArray(value) && Array.isArray(other)) return value.length === 0 && other.length === 0;
    if (value instanceof Map && other instanceof Map) return value.size === 0 && other.size === 0;
    return false;
  }
}

/**
 * The class a member's row declares for the objects it holds, or null: its edge type, the declared class first
 * (`VarEntry.edgeType`).
 *
 * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The member's row.
 * @returns {string|null} The registered class name.
 */
export function DeclaredClassName(entry)
{
  return entry.edgeType?.[0] ?? null;
}

/**
 * The class a nested value's type descriptor (a map's value type, a set's item type) names for the objects it
 * holds, or null.
 *
 * @param {*} type The descriptor, a class name, or nothing.
 * @returns {string|Function|null} The class.
 */
function ItemClassName(type)
{
  if (!type) return null;
  if (typeof type === "string") return type;
  if (LIST_KINDS.has(type.kind))
  {
    const item = type.itemType ?? null;
    return typeof item === "string" ? item : item?.className ?? null;
  }
  return type.className ?? null;
}


be.abstract(IRootWriter);
be.define({
  name: "IRootWriter",
  inherit: [ IRoot ]
})(IRootWriter);
CjsSchema.decorateMethod(IRootWriter, "WriteBinaryBlock", meta.abstract);
CjsSchema.decorateMethod(IRootWriter, "WriteMemberName", meta.abstract);
CjsSchema.decorateMethod(IRootWriter, "WriteIRoot", meta.abstract);
CjsSchema.decorateMethod(IRootWriter, "WriteVectorBegin", meta.abstract);
CjsSchema.decorateMethod(IRootWriter, "WriteVectorEnd", meta.abstract);
