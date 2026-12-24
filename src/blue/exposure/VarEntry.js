// Source: blueexposure/include/BlueTypes.h:321-375 (Be::VarEntry)
// Source: blueexposure/include/BlueExposureMacros.h:141-169 (MAP_MEMBER, MAP_ATTRIBUTE, MAP_ATTRIBUTE_WITH_CHOOSER)
// Source: blueexposure/include/BlueExposureMacrosPython.h:182-230 (MAP_PROPERTY, _READONLY, _PERSISTED)
import { EDITFLAGS, VARTYPE } from "./consts/index.js";
import { blueEnums } from "./enums/CjsBlueEnumRegistry.js";
import { BlueVariable } from "./BlueVariable.js";
import { ClassInfo } from "./ClassInfo.js";
import { GRAPH_TRAITS } from "./graphTraits.js";
import { getRegisteredConstructor } from "./registry.js";
import { OURS_ROW_PREFIX, PROPERTY_MACROS, ROW, STRUCT_TYPES, exposureName } from "./meta.js";
import { memberFacts, normalizeEnumDefinition } from "./type.js";

/** The value type of an element of a float, double or int array member: decltype( m[ i ] ). */
const ELEMENT_TYPES = { [VARTYPE.FLOATARRAY]: "float32", [VARTYPE.DOUBLEARRAY]: "float64", [VARTYPE.INTARRAY]: "int32" };

/**
 * The accessor descriptor for a key, wherever it is on the prototype chain.
 *
 * @param {object} prototype The class prototype.
 * @param {string} key The property key.
 * @returns {PropertyDescriptor|null} The descriptor, or null.
 */
function findDescriptor(prototype, key)
{
  for (let target = prototype; target; target = Object.getPrototypeOf(target))
  {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor) return descriptor;
  }
  return null;
}

/**
 * One row of a class's member table: Carbon's `Be::VarEntry`, which
 * `MAP_ATTRIBUTE` and `MAP_PROPERTY*` push into the table `EXPOSURE_BEGIN`
 * starts (BlueExposureMacrosPython.h:35). Filled by `create__Member` when its
 * class is defined (`ClassInfo.define`).
 *
 * Adapted: Carbon's `mOffset` and `mSize` locate the member's bytes in the
 * object; a JavaScript member is located by its property key, so `key` stands
 * in for both. Carbon's table holds only Blue rows; ours also holds the rows
 * our own classes declare with `meta` row kinds, and `origin` distinguishes them.
 *
 * Ours, on the same row: what Carbon reads from the C++ member type and a
 * JavaScript property cannot say - the element index, the sign, the float
 * count, what an IROOT member is, and the classes it may hold. The readers read
 * them here; names the compile cannot resolve yet resolve on first read. And what
 * the graph's value operations and walks need: its BlueVariable (`variable`) and
 * how the member holds another object. A row belongs to one class; every table
 * built from rows lists the same objects.
 *
 * Carbon: Be::VarEntry (blueexposure/include/BlueTypes.h:321-375)
 *
 * @adapted `key` stands in for `mOffset` and `mSize`, and the table also carries our own `meta` rows, told apart by `origin`.
 */
export class VarEntry
{

  /**
   * `mName`: the exposed name.
   *
   * @implemented
   */
  name = "";

  /**
   * `mType`: the member's VARTYPE, from its declared type; INVALID for a type with none.
   *
   * @implemented
   */
  type = VARTYPE.INVALID;

  /**
   * The member's JavaScript key.
   *
   * Stands in for mOffset: a JavaScript member is found by its key, not a byte offset.
   */
  key = "";

  /**
   * Whose row this is, a `ClassInfo.Origin` value: BLUE when Carbon's exposure macro wrote it,
   * BLUE_IMPOSTER when one of our `meta` row kinds did. CJS on an unexposed typed member. Null until its declaration assigns an origin.
   *
   * Carbon's table holds only Carbon's rows.
   *
   * @type {string|null}
   */
  origin = null;

  /**
   * `mIID`: the interface or class a reference member holds, the interface a container member is (`IList`,
   * `IBlueDict`, `IBlueStructureList`), or the Blue math wrapper a wrapped member is persisted as, by registered
   * name; or the IID of a value member's type, Carbon's `Rotation`, `Color` and `Matrix` (BlueTypeTraits.h:432-457)
   * and our `Path` and `Expression`; or null.
   *
   * @implemented
   */
  iid = null;

  /**
   * `mDescription`: Carbon's doc string. Ours live in JSDoc, so it is empty unless the row's `ui` gives a
   * `description` (`ClassInfoUI.setData`).
   *
   * @implemented
   */
  description = "";

  /**
   * Ours: the member's editor facts (`meta.ui`, `ClassInfoUI.setData`), or null when it has none. Carbon writes them
   * as `:jessica-*:` lines in `mDescription` (BlueTypes.h:329); ours are VarEntryUI's fields. Set once.
   *
   * @type {import("./VarEntryUI.js").VarEntryUI|null}
   */
  ui = null;

  /**
   * `mEditFlags`: `Be::EDITFLAGS` bits, the row's only flag word. A Carbon row's are its macro's; a property row on
   * an accessor's are READ, WRITE when it has a setter, and PERSIST when persisted; a CJS row's are its type's editor
   * bits (ENUM, FLAGS).
   *
   * @implemented
   */
  editFlags = 0;

  /**
   * The element of an array member this row names, or -1 for the whole member.
   *
   * Carbon's row is a byte offset, so an element is just another offset.
   */
  index = -1;

  /**
   * Ours: the key of the member's value in the holder `beMapMemberOffset` returns (blueUtil.js): `index` for an
   * element row, else `key`.
   *
   * Carbon's `mOffset` locates the value in one step; JavaScript needs the holder and a key in it.
   *
   * @returns {string|number} The key in the holder.
   */
  get slot()
  {
    return this.index < 0 ? this.key : this.index;
  }

  /**
   * Whether an integer member is signed.
   *
   * Carbon reads the sign from the C++ member type (IRootReader.cpp:131-139).
   */
  signed = false;

  /**
   * Whether a null item stays in the member's collection.
   *
   * Ours only: Carbon always drops a null list item (BlackReader.cpp:498-503).
   */
  keepsNulls = false;

  /**
   * Ours: a structure list's declared item class, or its registered name, or null. The list a member holds carries its
   * own item class and table, which the formats read (BlackReader.cpp:547); a reader with no list to read into (the
   * record reader) reads the declared class's.
   */
  structClass = null;

  /**
   * Ours: a wrapped member's wrapper class by registered name (`type.mat4.wrapped("TriMatrix")`), or null. Its
   * `readWrapped` and `writeWrapped` statics translate the embedded record to and from the member's storage.
   *
   * Carbon's member is the wrapper object itself, so it needs no translation.
   *
   * @type {string|null}
   */
  wrappedClass = null;

  /**
   * Whether the row is an attribute or a property.
   *
   * Carbon tells them apart by mGetProperty and mSetProperty; the graph's tables ask before either is set.
   *
   * @type {"attribute"|"property"}
   */
  role = "attribute";

  /**
   * The member's `BlueVariable` (BlueVariable.js): its VARTYPE's AreEqual, conversions and Copy, resolved once when
   * the row compiles, so a call is `entry.variable.AreEqual(entry, a, b)` with no table lookup.
   *
   * Carbon looks it up per call (`GetBlueVariableFromVarType(entry->mType)`, BlueMemberIterator.cpp:146).
   *
   * @type {import("./BlueVariable.js").BlueVariable|null}
   */
  variable = null;

  /**
   * Whether a value operation may assign the value with no handler call.
   *
   * A JavaScript primitive needs no copy; Carbon copies mSize bytes either way.
   *
   * @type {boolean}
   */
  direct = false;

  /**
   * An array member's element count, 0 for any length. Carbon's GetFloatArraySize, GetDoubleArraySize and
   * GetIntArraySize read it.
   *
   * Carbon divides mSize; a JavaScript member has no byte size.
   *
   * @type {number}
   */
  length = 0;

  /**
   * An integer member's width in bits.
   *
   * Carbon has mSize.
   *
   * @type {number}
   */
  bits = 0;

  /**
   * The typed-array class an array member stores, or null.
   *
   * Carbon's member is a C++ array of a known element type.
   *
   * @type {Function|null}
   */
  ctor = null;

  /**
   * A check a value must pass, or null.
   *
   * C++ refuses a wrongly typed value at compile time; a JavaScript member takes anything.
   *
   * @type {((value: *) => boolean)|null}
   */
  check = null;

  /**
   * The compiled row for the items of a values list or of a ported std::vector (values or objects), or null.
   *
   * Carbon's list knows its own item type.
   *
   * @type {VarEntry|null}
   */
  item = null;

  /**
   * Anything rare the member's definition carries, or null: a path's `accepts`; a binary block's `storage`, its
   * member's own variable, through which values convert it.
   *
   * Ours only: a slot, so a rare fact does not widen every row.
   *
   * @type {object|null}
   */
  options = null;

  /**
   * How the member holds another object: "embed", "ref", "weak", or null for a value.
   *
   * Carbon reads it from the member's C++ type: a value member, a smart pointer or a weak one.
   *
   * @type {string|null}
   */
  edgeKind = null;

  /**
   * Ours: true when this member's target is owned elsewhere, from the declaring class's notOwned bag.
   * Undefined means owned. This does not change the member's Carbon type or value conversion.
   * @type {true|undefined}
   */
  notOwned = undefined;

  /**
   * Ours: children removed from this member end as boundary roots, from the declaring class's boundaries bag.
   * The flag does not change the member's native type or its ownership.
   * @type {boolean}
   */
  boundaries = false;

  /**
   * The class name an object member holds, as a list of one; empty means any, and a value member holds none. Null
   * only on a row `create__Member` did not fill.
   *
   * Carbon's row has one mIID (IRootReader.cpp:203); the list holds that one class.
   *
   * @type {string[]|null}
   */
  edgeType = null;

  /**
   * How JavaScript stores a container member: "list" (a BlueList or a plain array, and a structure list's
   * records), "array" (a ported std::vector), or null.
   *
   * Carbon casts the live member to find out (IRootReader.cpp:161-188); a plain JavaScript array cannot be cast, so the row says.
   *
   * @type {string|null}
   */
  collection = null;

  /**
   * A list member's `LISTOPS` flags (IList.h:16-25), from `type.list`; 0 for any other member.
   *
   * Carbon's are the list's template argument (`BlueList<T, long ops = 0>`, BlueListUtil.h:455-458).
   *
   * @type {number}
   */
  listOps = 0;

  /**
   * The class record that declares this row; null on an item row.
   *
   * Carbon's row sits in its class's own table and needs no pointer back.
   *
   * @type {import("./ClassInfo.js").ClassInfo|null}
   */
  owner = null;

  /** The wrapper class, once asked for. */
  _wrapped = undefined;

  /**
   * Whether `mEditFlags` has NOTIFY.
   *
   * @returns {boolean} True when it has.
   */
  get notify()
  {
    return (this.editFlags & EDITFLAGS.NOTIFY) !== 0;
  }

  /**
   * Whether an accessor takes the value.
   *
   * @returns {boolean} True when the row has a getter or a setter.
   */
  get isProperty()
  {
    return this.getProperty !== null || this.setProperty !== null;
  }

  /**
   * Carbon: VarEntry::GetFloatArraySize (blueexposure/include/BlueTypes.h:339-349)
   *
   * @adapted Carbon divides mSize by sizeof(float); ours returns the element count the row holds.
   * @returns {number} The float count of a FLOATARRAY member, else 1.
   */
  GetFloatArraySize()
  {
    return this.type === VARTYPE.FLOATARRAY ? this.length : 1;
  }

  /**
   * Carbon: VarEntry::GetDoubleArraySize (blueexposure/include/BlueTypes.h:351-361)
   *
   * @adapted Carbon divides mSize by sizeof(double); ours returns the element count the row holds.
   * @returns {number} The double count of a DOUBLEARRAY member, else 1.
   */
  GetDoubleArraySize()
  {
    return this.type === VARTYPE.DOUBLEARRAY ? this.length : 1;
  }

  /**
   * Carbon: VarEntry::GetIntArraySize (blueexposure/include/BlueTypes.h:363-373)
   *
   * @adapted Carbon divides mSize by sizeof(int); ours returns the element count the row holds.
   * @returns {number} The int count of an INTARRAY member, else 1.
   */
  GetIntArraySize()
  {
    return this.type === VARTYPE.INTARRAY ? this.length : 1;
  }

  /**
   * The class in `edgeType`, as a list of one; only an explicitly untyped edge returns an empty list.
   * Resolve names on each access so declarations can precede registration and observe removal or replacement.
   *
   * @returns {Function[]} The declared class, or none.
   * @throws {TypeError} When a declared edge type is not registered at access time.
   */
  get iids()
  {
    const found = [];
    for (const accepted of this.edgeType ?? [])
    {
      const Class = typeof accepted === "function" ? accepted : getRegisteredConstructor(accepted);
      if (!Class) throw new TypeError(`Graph edge type '${accepted}' is not registered.`);
      found.push(Class);
    }
    return found;
  }

  /**
   * Ours: a wrapped member's wrapper class, resolved from `wrappedClass` on first read (the class may register after
   * the member is declared), or null for a member that is not wrapped.
   *
   * @returns {Function|null} The wrapper class.
   * @throws {TypeError} When the wrapper class is not registered.
   */
  get wrapped()
  {
    if (this._wrapped !== undefined) return this._wrapped;
    if (this.wrappedClass === null) return (this._wrapped = null);
    const Class = getRegisteredConstructor(this.wrappedClass);
    if (!Class) throw new TypeError(`Wrapper class '${this.wrappedClass}' is not registered.`);
    return (this._wrapped = Class);
  }

  /**
   * `mChooserTable`: `[name, value, description]` rows, or null. A chooser that
   * names its enum is resolved on first read: the enum may register after the class.
   * An unregistered name throws on that read and is tried again on the next; a miss is not cached.
   *
   * @implemented
   * @returns {Array<Array<*>>|null} The rows.
   */
  get chooserTable()
  {
    if (this._chooserSource !== null)
    {
      const { entries, enumType, required } = this._chooserSource;
      const resolved = entries ?? (enumType === null ? null : VarEntry._enumChooser(enumType, required));
      this._chooserTable = resolved ? resolved.map(item => [ item.name, item.value, item.description || "" ]) : null;
      this._chooserSource = null;
    }
    return this._chooserTable;
  }

  /**
   * Replaces chooser rows and clears deferred enum resolution.
   *
   * @param {Array<Array<*>>|null} rows Chooser rows.
   * @returns {void}
   */
  set chooserTable(rows)
  {
    this._chooserTable = rows;
    this._chooserSource = null;
  }

  /**
   * Ours: the rows, once resolved.
   *
   * @type {Array<Array<*>>|null}
   */
  _chooserTable = null;

  /**
   * Ours: where the rows come from until first read: given entries, or an enum by name.
   *
   * @type {{entries: (object[]|null), enumType: (string|null), required: boolean}|null}
   */
  _chooserSource = null;

  /**
   * Ours: records where `chooserTable` comes from, resolved on its first read.
   *
   * @param {object[]|null} entries The chooser's `{ name, value, description }` entries, when declared inline.
   * @param {string|null} enumType Otherwise the registered enum that supplies them.
   * @param {boolean} required Whether that enum must register a chooser.
   */
  setChooserSource(entries, enumType, required)
  {
    this._chooserSource = { entries, enumType, required };
  }

  /**
   * Ours: the enum a `type.enum` member names, as declared: a registered enum's qualified name, or the name of a
   * static of the declaring class. Null for a member with no enum. It leaves `chooserTable` alone, which only a
   * chooser declaration fills, as only `MAP_ATTRIBUTE_WITH_CHOOSER` fills `mChooserTable` (BlueExposureMacros.h:163-167).
   *
   * Carbon's row has the ENUM edit flag and its chooser table, and no enum name.
   *
   * @type {string|null}
   */
  enumType = null;

  /**
   * Ours: a registered enum's chooser entries, which `chooserTable` turns into rows on its first read. Carbon's
   * choosers are `BLUE_REGISTER_ENUM_EX` tables, so the registry holds them.
   *
   * Carbon's macro takes the table itself (BlueExposureMacros.h:163-169); ours names the enum, which may register after
   * the class.
   *
   * @param {string} enumType The enum's registered name.
   * @param {boolean} required Whether a missing chooser is an error, as for a `chooser` declaration.
   * @returns {object[]|null} The `{ name, value, description }` entries, or null.
   * @throws {TypeError} When a required chooser is not registered.
   */
  static _enumChooser(enumType, required)
  {
    const info = blueEnums.GetEnumInfo(enumType);
    if (info.chooser === undefined)
    {
      if (required) throw new TypeError(`Enum ${enumType} registers no chooser.`);
      return null;
    }
    return info.chooser;
  }

  /**
   * Ours: the readable type name of a row, derived from its VARTYPE, iid, sign and length. A row stores no type name:
   * an object member is named by its VARTYPE, a container by the interface Carbon's member has
   * (`IList`, `IBlueDict`, `IBlueStructureList`), a member persisted through a Blue math wrapper (an IROOT with
   * any other iid and a count) by the float type of that count, and a value member by the first type name whose
   * VARTYPE, sign and count agree, the one whose iid is the row's first. A row whose iid no name holds (a
   * reference's class) takes a name that holds none. Where two names agree on all four, the first is returned
   * (the type table's order, graphTraits.js).
   *
   * Carbon switches on mType and needs no name. The sign is ours: Carbon reads it from the C++ member type.
   *
   * @param {VarEntry} row A compiled row.
   * @returns {string} The type name, or "invalid" when no name agrees.
   */
  static typeNameOf(row)
  {
    const { type, iid, length, signed } = row;
    if (type === VARTYPE.IROOT && iid !== null)
    {
      if (Object.hasOwn(VarEntry._containerIids, iid)) return VarEntry._containerIids[iid];
      // The wrapper's iid is not the value's: any float type of that count, the first if several.
      if (length > 0) return VarEntry._firstTypeName(VARTYPE.FLOATARRAY, length, undefined, false);
    }
    return VarEntry._firstTypeName(type, length, iid, signed);
  }

  /**
   * Ours: the type name a container's interface gives its row; the interfaces the compile gives a container
   * member (BlueTypeTraits.h:376-389) and a structure list.
   *
   * @type {Object<string, string>}
   */
  static _containerIids = { IList: "list", IBlueStructureList: "structList" };

  /**
   * Ours: the first type name with this VARTYPE and sign whose iid and count agree. A name with the row's iid comes
   * before one with none, and a name with the row's count before one with no fixed count, which takes any.
   *
   * @param {number} type A VARTYPE.
   * @param {number} length The row's count.
   * @param {string|null|undefined} iid The row's iid; undefined takes a name with any iid.
   * @param {boolean} signed The row's sign.
   * @returns {string} The name, or "invalid".
   */
  static _firstTypeName(type, length, iid, signed)
  {
    let found = "invalid", rank = 4;
    for (const name in GRAPH_TRAITS)
    {
      const trait = GRAPH_TRAITS[name];
      if (trait.storage !== type || (trait.signed === true) !== signed) continue;

      const traitIid = trait.iid ?? null, fixed = trait.length ?? 0;
      const sameIid = iid === undefined || traitIid === iid;
      if ((!sameIid && traitIid !== null) || (fixed !== 0 && fixed !== length)) continue;

      // 0: iid and count agree; 1: iid agrees, any count; 2: the name has no iid; 3: no iid, any count.
      const at = (sameIid ? 0 : 2) + (fixed === length ? 0 : 1);
      if (at < rank)
      {
        found = name;
        rank = at;
      }
    }
    return found;
  }

  /**
   * `mGetProperty`: the property's getter, or null for an attribute.
   *
   * @implemented
   */
  getProperty = null;

  /**
   * `mSetProperty`: the property's setter, or null for an attribute or a read-only property.
   *
   * @implemented
   */
  setProperty = null;

  /**
   * Fills one row of a class's member table from one line of its bag: Carbon's MAP_* macro, which builds the row from
   * its arguments (exposed name, member, flags) and the C++ member's type. The row reads its member's facts by its
   * target JS key, the row's last entry (by default its own name), so two rows may name one member and both read its
   * facts. A member the class declares itself has its facts in the class's pending input; a member it does not takes
   * the facts of the row of that key on a record its bag relates it to (`_findRelatedRow`: chainTo, then interfaces
   * and inherit, the C++ base list), never along `extends`; one with neither is its accessor or method, with no type.
   * A row on a key the class neither has nor inherits is refused, as a MAP_* line naming a missing member does not
   * compile.
   *
   * The bag row (meta.js `exposureRowConstants`): `[ATTR, name, flags, key?]`, `[ATTR_CHOOSER, name, flags, chooser,
   * key?]`, `[ATTR_INDEX, name, flags, index, key]`, `[ATTR_BINARY, name, key?]` and `[PROP | PROP_RO |
   * PROP_PERSISTED, name, key?]`; a `meta` kind is ours (BLUE_IMPOSTER), with no macro.
   *
   * Carbon: MAP_MEMBER (blueexposure/include/BlueExposureMacros.h:141-143), which MAP_ATTRIBUTE (:149-155),
   *   MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK (:157-161) and MAP_ATTRIBUTE_WITH_CHOOSER (:163-169) fill; MAP_PROPERTY,
   *   MAP_PROPERTY_READONLY and MAP_PROPERTY_PERSISTED (BlueExposureMacrosPython.h:182-230), which also take the
   *   accessors.
   *
   * @adapted the C++ member type is the member's declared facts (its `type.*` decorators), an element row on a
   *   float vector is a float32, and the row also carries what a JavaScript property cannot say (index, sign, count,
   *   edge facts) and the graph's facts; a row of ours (`meta.*`, no macro) is BLUE_IMPOSTER.
   * @param {Function} Constructor The class.
   * @param {Array} bagRow The bag's line.
   * @param {Object<string, object>} members The class's own pending input's members, by JS key.
   * @param {import("./ClassInfo.js").ClassInfo} ci The class's record, its bag's relations set.
   * @returns {VarEntry} The row.
   * @throws {TypeError} For a malformed line, a key the class neither has nor inherits, or a property without the
   *   accessors its macro takes.
   */
  static create__Member(Constructor, bagRow, members, ci)
  {
    const blue = !bagRow[0].startsWith(OURS_ROW_PREFIX);
    const kind = blue ? bagRow[0] : bagRow[0].slice(OURS_ROW_PREFIX.length);
    const entry = new VarEntry();
    entry.name = exposureName(bagRow[1]);
    entry.origin = blue ? ClassInfo.Origin.BLUE : ClassInfo.Origin.BLUE_IMPOSTER;

    // The macro's arguments.
    let macro = "MAP_ATTRIBUTE", chooser = null;
    switch (kind)
    {
      case ROW.ATTR:
        entry.editFlags = VarEntry._requireFlags(bagRow[2]);
        entry.key = bagRow[3] ?? entry.name;
        break;
      case ROW.ATTR_CHOOSER:
        macro = "MAP_ATTRIBUTE_WITH_CHOOSER";
        entry.editFlags = VarEntry._requireFlags(bagRow[2]);
        chooser = VarEntry._chooserEnum(bagRow[3]);
        entry.key = bagRow[4] ?? entry.name;
        break;
      case ROW.ATTR_INDEX:
        entry.editFlags = VarEntry._requireFlags(bagRow[2]);
        entry.index = bagRow[3];
        entry.key = bagRow[4];
        if (typeof entry.key !== "string" || !entry.key) throw new TypeError(`Exposure row ${entry.name}: ATTR_INDEX needs the array field.`);
        if (!Number.isSafeInteger(entry.index) || entry.index < 0) throw new TypeError(`Exposure row ${entry.name}: ATTR_INDEX requires the element index.`);
        break;
      case ROW.ATTR_BINARY:
        macro = "MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK";
        entry.editFlags = EDITFLAGS.PERSISTONLY;
        entry.key = bagRow[2] ?? entry.name;
        break;
      case ROW.PROP:
      case ROW.PROP_RO:
      case ROW.PROP_PERSISTED:
        macro = PROPERTY_MACROS[kind];
        entry.editFlags = kind === ROW.PROP_RO ? EDITFLAGS.READ : kind === ROW.PROP_PERSISTED ? EDITFLAGS.READWRITE | EDITFLAGS.PERSIST : EDITFLAGS.READWRITE;
        entry.key = bagRow[2] ?? entry.name;
        break;
      default:
        throw new TypeError(`Exposure row ${entry.name}: unknown row kind ${String(kind)}.`);
    }

    // The member's facts: the class's own, else the row of its key on a related record, else none for a property's
    // accessor.
    const own = Object.hasOwn(members, entry.key) ? members[entry.key] : null;
    const ownDescriptor = Object.getOwnPropertyDescriptor(Constructor.prototype, entry.key);
    const inherited = own === null && ownDescriptor === undefined ? VarEntry._findRelatedRow(ci, entry.key, new Set([ ci ])) : null;
    // An attribute names a member, whose facts the class or a related record holds; a property names the accessors
    // MAP_PROPERTY* takes, which the class may inherit with no facts.
    const property = macro.startsWith("MAP_PROPERTY");
    if (own === null && ownDescriptor === undefined && inherited === null && !(property && entry.key in Constructor.prototype))
      throw new TypeError(`${ci.classId}: exposure row "${entry.name}" names "${entry.key}", which the class does not have or inherit.`);

    const descriptor = ownDescriptor ?? findDescriptor(Constructor.prototype, entry.key);
    const accessor = descriptor !== null && (descriptor.get !== undefined || descriptor.set !== undefined);
    // A property row's role is its accessor's; an attribute's the decorated member's, or the related row's, else the
    // accessor it names.
    entry.role = property ? (accessor ? "property" : "member") : own !== null ? own.role : inherited !== null ? inherited.role : accessor ? "property" : "member";

    // The member's facts, set as they are; two rows on one member take the same.
    VarEntry._copyMemberFacts(entry, inherited ?? VarEntry._factsOf(own ?? {}, entry.key));
    if (macro === "MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK")
    {
      // MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK's member is a BINARYBLOCK, whatever value it holds (BlueExposureMacros.h:157-161).
      // Ours: values hold a binary block as its member's storage type, so the row keeps the member's own variable.
      entry.options = { storage: entry.variable };
      entry.type = VARTYPE.BINARYBLOCK;
      entry.variable = BlueVariable.getBlueVariableFromVarType(VARTYPE.BINARYBLOCK);
      entry.signed = false;
      entry.iid = null;
      entry.structClass = null;
    }
    if (chooser !== null) entry.setChooserSource(null, chooser, true);

    // Only a MAP_PROPERTY* macro writes accessors into Carbon's row; MAP_ATTRIBUTE writes it through MAP_MEMBER, whose
    // getter and setter are nullptr (BlueExposureMacros.h:142-155). An attribute over a JavaScript accessor is still
    // reached through `key`. Our own rows have no macro and follow their role.
    if (blue ? property : entry.role === "property")
    {
      entry.getProperty = descriptor === null ? null : descriptor.get ?? null;
      // MAP_PROPERTY_READONLY writes no setter, whatever the class defines (BlueExposureMacrosPython.h:198-212).
      entry.setProperty = descriptor === null || (blue && macro === "MAP_PROPERTY_READONLY") ? null : descriptor.set ?? null;
    }
    if (property && accessor)
    {
      // A property row on an accessor: MAP_PROPERTY* takes the class's getter and setter (BlueExposureMacrosPython.h:182-230),
      // so it needs them, and its flags are the macro's: READ, WRITE with a setter, PERSIST when persisted.
      const where = `${ci.classId}.${String(entry.key)}`;
      if (typeof entry.getProperty !== "function") throw new TypeError(`${where}: a property needs a getter.`);
      if (kind === ROW.PROP_PERSISTED && typeof descriptor.set !== "function")
        throw new TypeError(`${where}: MAP_PROPERTY_PERSISTED takes a setter; a getter alone is READ only.`);
      if (blue && kind !== ROW.PROP_RO && typeof descriptor.set !== "function") throw new TypeError(`${where}: ${macro} requires a setter.`);
      entry.editFlags = EDITFLAGS.READ | (entry.setProperty !== null ? EDITFLAGS.WRITE : 0) | (kind === ROW.PROP_PERSISTED ? EDITFLAGS.PERSIST : 0);
    }
    return entry;
  }

  /**
   * Ours: the CJS row of a typed member no bag row maps, which the class's compile adds to its own rows
   * (`ClassInfoCompile.ownMembers`) for our own walks: no exposure, so its edit flags are its type's editor bits alone.
   *
   * Carbon has a row only for what a macro exposes.
   *
   * @param {Function} Constructor The class, for an accessor's getter and setter.
   * @param {string} key The member's JS key, which names the row unless its struct layout names the field.
   * @param {object} member The member's facts in the class's pending input.
   * @returns {VarEntry} The row.
   */
  static create__TypedMember(Constructor, key, member)
  {
    const entry = new VarEntry();
    entry.name = member.struct === undefined ? key : member.struct.name ?? key;
    entry.key = key;
    entry.origin = ClassInfo.Origin.CJS;
    entry.role = member.role;
    const typeFlags = VarEntry._copyMemberFacts(entry, VarEntry._factsOf(member, key));
    if (entry.enumType !== null && entry.enumType.includes(".")) entry.setChooserSource(null, entry.enumType, false);
    if (entry.role === "property")
    {
      const descriptor = findDescriptor(Constructor.prototype, key);
      entry.getProperty = descriptor.get ?? null;
      entry.setProperty = descriptor.set ?? null;
    }
    // Its type's editor bits (ENUM, FLAGS) with its own, as no macro wrote any.
    entry.editFlags = (member.flags ?? 0) | typeFlags;
    return entry;
  }

  /**
   * Ours: the row of a key on a record a class's bag relates it to, the nearest first: its EXPOSURE_CHAINTO parent,
   * then its MAP_INTERFACE records, then its C++ bases (the bag's `inherit`, Carbon's base list, first base included);
   * each record's own rows (a member table's row of the whole member, else a CJS row), then that record's relations.
   * `extends` does not contribute exposure relations.
   *
   * Carbon's subclass MAP_* line names a base's member, whose C++ type comes with the base.
   *
   * @param {import("./ClassInfo.js").ClassInfo} info The record whose relations are searched.
   * @param {string} key The member's key.
   * @param {Set<import("./ClassInfo.js").ClassInfo>} visited The records searched so far.
   * @returns {VarEntry|null} The row, or null.
   */
  static _findRelatedRow(info, key, visited)
  {
    const related = [];
    if (info.parentClassInfo !== null) related.push(info.parentClassInfo);
    for (const name of info.interfaceTable) related.push(ClassInfo.getData(name));
    for (const base of info.baseList) related.push(ClassInfo.getData(base));

    const next = [];
    for (const record of related)
    {
      if (record === null || visited.has(record)) continue;
      visited.add(record);
      next.push(record);
      for (const row of record.memberTable) if (row.key === key && row.index === -1) return row;
      for (const row of record._typedFields) if (row.key === key) return row;
    }
    for (const record of next)
    {
      const row = VarEntry._findRelatedRow(record, key, visited);
      if (row !== null) return row;
    }
    return null;
  }

  /**
   * Ours: a member's type facts as its decorators declared them (`memberFacts`, type.js); for a member that declares
   * only its struct layout, its data type's value type's: BlueStructureDefinition's m_dataType is its type
   * (IBlueStructureList.h:116-122); for one with no type, no type's.
   *
   * @param {object} member The member's facts in its class's pending input.
   * @param {string} key The member's key.
   * @returns {object} The facts.
   */
  static _factsOf(member, key)
  {
    if (member.type !== undefined) return member;
    const facts = memberFacts(member.struct === undefined ? undefined : { kind: STRUCT_TYPES[member.struct.dataType][0] }, key);
    if ("enumType" in member) facts.enumType = member.enumType;
    return facts;
  }

  /**
   * Ours: sets a row's type facts from its member's (its decorators' values, or a related record's row of the member):
   * each value of `_memberFacts` the member holds. An element row's are its element's: an array member's item row's,
   * or the value type of a float, double or int array's element (decltype( m[ i ] ), BlueExposureMacros.h:149-155), and
   * the member's enum.
   *
   * @param {VarEntry} entry The row.
   * @param {object} from The member's facts or row.
   * @returns {number} The member's editor bits (its decorators' `flags`), 0 for a row.
   */
  static _copyMemberFacts(entry, from)
  {
    let facts = from;
    if (entry.index >= 0)
    {
      if (from.item !== null && from.item !== undefined) facts = from.item;
      else if (Object.hasOwn(ELEMENT_TYPES, from.type)) facts = memberFacts({ kind: ELEMENT_TYPES[from.type] }, entry.key);
    }
    for (const field of VarEntry._memberFacts) if (field in facts) entry[field] = facts[field];
    if (from.notOwned === true) entry.notOwned = true;
    if (from.boundaries === true) entry.boundaries = true;
    if (facts !== from && "enumType" in from) entry.enumType = from.enumType;
    // An element of an array of pointers is a pointer member: its IID is its class (GetBlueIID, BlueTypeTraits.h:391-411),
    // which the array's item row, a row of no member, does not carry; a class not named yet is named at the build
    // (ClassInfo._nameRowClasses), so the element's IID is the class's registered name.
    if (facts === from.item && facts.edgeKind !== null && entry.iid === null) entry.iid = facts.edgeType[0] ?? null;
    return from.flags ?? 0;
  }

  /** Ours: the fields a row takes from its member's type, which two rows on one member share. */
  static _memberFacts = [ "type", "signed", "keepsNulls", "structClass", "wrappedClass", "iid", "variable", "direct", "length", "bits", "ctor",
    "check", "item", "options", "edgeKind", "edgeType", "collection", "enumType", "listOps" ];

  /**
   * Ours: a bag row's flags, checked: an unsigned 32-bit Be::EDITFLAGS mask.
   *
   * @param {*} flags The flags.
   * @returns {number} The flags.
   * @throws {TypeError} When they are not.
   */
  static _requireFlags(flags)
  {
    if (!Number.isInteger(flags) || flags < 0 || flags > 0xFFFFFFFF) throw new TypeError("Attribute flags must be an unsigned 32-bit mask.");
    return flags;
  }

  /**
   * Ours: the registered enum a MAP_ATTRIBUTE_WITH_CHOOSER row names for its chooser table, or null for none. Carbon's
   * choosers are BLUE_REGISTER_ENUM_EX tables, so the argument is a registered enum: its qualified name or object.
   *
   * @param {string|object|null|undefined} chooser The row's chooser.
   * @returns {string|null} The enum's qualified name.
   * @throws {TypeError} When the row has none, or it is not a registered enum's.
   */
  static _chooserEnum(chooser)
  {
    if (chooser === undefined) throw new TypeError("ATTR_CHOOSER requires a chooser or null.");
    if (chooser === null) return null;
    const { enumType } = normalizeEnumDefinition(chooser);
    if (typeof enumType !== "string" || !enumType.includes(".")) throw new TypeError("chooser requires a registered enum's qualified name or object.");
    return enumType;
  }

  /**
   * Ours: the registered name, which minification cannot change.
   *
   * @implemented
   */
  static className = "VarEntry";

}
