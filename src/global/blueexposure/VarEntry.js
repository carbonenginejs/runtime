// Source: blueexposure/include/BlueTypes.h:321-375 (Be::VarEntry)
import { EDITFLAGS, VARTYPE } from "../consts/blue.js";

/**
 * One row of a class's member table: Carbon's `Be::VarEntry`, which
 * `MAP_ATTRIBUTE` and `MAP_PROPERTY*` push into the table `EXPOSURE_BEGIN`
 * starts (BlueExposureMacrosPython.h:35). Filled once per class by the
 * compile at registration (compileRecord.js).
 *
 * Adapted: Carbon's `mOffset` and `mSize` locate the member's bytes in the
 * object; a JavaScript member is located by its property key, so `key` stands
 * in for both. Carbon's table holds only Blue rows; ours also holds the rows
 * our own classes declare with `meta.map*`, and `origin` says which a row is
 * (`be` is `meta` plus Blue, decorator-upgrade.md § 6.8).
 *
 * Ours, on the same row: what Carbon reads from the C++ member type and a
 * JavaScript property cannot say - the element index, the sign, the float
 * count, what an IROOT member is, and the classes it may hold. The readers read
 * them here; names the compile cannot resolve yet resolve on first read. And what
 * the graph's value operations and walks need: the type name, its handler, and
 * how the member holds another object. A row belongs to one class; every table
 * built from rows lists the same objects.
 *
 * Carbon: Be::VarEntry (blueexposure/include/BlueTypes.h:321-375)
 *
 * @adapted `key` stands in for `mOffset` and `mSize`, and the table also carries our own `meta.map*` rows, told apart by `origin`.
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
   * BLUE_IMPOSTER when ours (`meta.map*`) did. CJS on an unexposed typed member. Null until its declaration assigns an origin.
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
   * and our `Path` and `Expression` (graph plan § 2.2); or null.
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
   * as `:jessica-*:` lines in `mDescription` (BlueTypes.h:329); ours are VarEntryUI's fields. A recompile keeps them,
   * as it keeps the row.
   *
   * @type {import("./VarEntryUI.js").VarEntryUI|null}
   */
  ui = null;

  /**
   * `mEditFlags`: `Be::EDITFLAGS` bits.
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
   * A structure list's item class, or its registered name, or null.
   *
   * Carbon's list object answers GetStructureDefinition() itself (BlackReader.cpp:547).
   */
  structClass = null;

  /**
   * Whether the row is an attribute or a property.
   *
   * Carbon tells them apart by mGetProperty and mSetProperty; the graph's tables ask before either is set.
   *
   * @type {"attribute"|"property"}
   */
  role = "attribute";

  /**
   * The graph handler for the member's storage kind, or null on a row no value operation reads.
   *
   * Carbon's readers switch on mType; a handler is that switch's case, found once.
   *
   * @type {object|null}
   */
  handler = null;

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
   * The member's Be::EDITFLAGS with ours merged in, and the graph's own bits (GraphMemberFlags).
   *
   * `editFlags` above keeps what Carbon's macro wrote.
   *
   * @type {number}
   */
  flags = 0;

  /**
   * Anything rare the member's definition carries, or null.
   *
   * Ours only: a slot, so a rare fact does not widen every row.
   *
   * @type {object|null}
   */
  options = null;

  /**
   * How the member holds another object: "embed", "ref", "refWeak", "weak", or null for a value.
   *
   * Carbon reads it from the member's C++ type: a value member, a smart pointer or a weak one.
   *
   * @type {string|null}
   */
  edgeKind = null;

  /**
   * The class names an object member may hold, the declared one first; empty means any, and a value member
   * holds none. The schema's compile writes it and the graph's writes it again; null only on a row neither
   * compiled.
   *
   * Carbon's row has one mIID; ours may accept several.
   *
   * @type {string[]|null}
   */
  edgeType = null;

  /**
   * How JavaScript stores a container member: "list" (a BlueList or a plain array, and a structure list's
   * records), "array" (a ported std::vector), "set", "map", or null. The schema's compile writes it, and the
   * graph's compile writes it again when it compiles the row, which it does last. For every persisted row the two
   * agree (graph-definitions-match-black.test.js).
   *
   * Carbon casts the live member to find out (IRootReader.cpp:161-188); a plain JavaScript array cannot be cast, so the row says.
   *
   * @type {string|null}
   */
  collection = null;

  /**
   * The class record that declares this row; null on an item row.
   *
   * Carbon's row sits in its class's own table and needs no pointer back.
   *
   * @type {import("./ClassInfo.js").ClassInfo|null}
   */
  owner = null;

  /** The structure layout, once asked for. */
  _structure = undefined;

  /**
   * The compile's class lookup by registered name, or null before the schema loads.
   *
   * @type {((name: string) => Function|null)|null}
   */
  static classResolver = null;

  /**
   * The compile's structure-list layout for an item class, or null before the schema loads.
   *
   * @type {((item: string|Function) => object)|null}
   */
  static structureResolver = null;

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
   * The classes in `edgeType`; only an explicitly untyped edge returns an empty list.
   * Resolve names on each access so declarations can precede registration and observe removal or replacement.
   *
   * @returns {Function[]} The declared classes.
   * @throws {TypeError} When a declared edge type is not registered at access time.
   */
  get iids()
  {
    const found = [];
    for (const accepted of this.edgeType ?? [])
    {
      const Class = typeof accepted === "function" ? accepted : VarEntry.classResolver(accepted);
      if (!Class) throw new TypeError(`Graph edge type '${accepted}' is not registered.`);
      found.push(Class);
    }
    return found;
  }

  /**
   * A structure list's layout: the item class's `meta.struct` record, each
   * field as an entry the handlers read as a member, or null.
   *
   * @returns {{size: number, boundaries: number[], Item: Function, fields: object[], definition: object}|null} The layout.
   * @throws {TypeError} When the item class is unregistered or declares no structure.
   */
  get structure()
  {
    if (this._structure !== undefined) return this._structure;
    this._structure = this.structClass ? VarEntry.structureResolver(this.structClass) : null;
    return this._structure;
  }

  /**
   * `mChooserTable`: `[name, value, description]` rows, or null. A chooser that
   * names its enum is resolved on first read: the enum may register after the class.
   *
   * @implemented
   * @returns {Array<Array<*>>|null} The rows.
   */
  get chooserTable()
  {
    if (this._chooserSource !== null)
    {
      const { entries, enumType, required } = this._chooserSource;
      const resolved = entries ?? (enumType === null ? null : VarEntry.chooserResolver(enumType, required));
      this._chooserTable = resolved ? resolved.map(item => [ item.name, item.value, item.description || "" ]) : null;
      this._chooserSource = null;
    }
    return this._chooserTable;
  }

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
   * Ours: the schema's lookup of an enum's chooser entries by name. Null until the schema loads.
   *
   * @type {((enumType: string, required: boolean) => (object[]|null))|null}
   */
  static chooserResolver = null;

  /**
   * Ours: the type names a row's VARTYPE, iid, sign and length are read back to: each name with its `storage`
   * VARTYPE, its `iid`, whether it is `signed` and its fixed `length`, in the order the first of two names that agree
   * is returned. The graph's type table, handed in when the schema loads, since this layer imports nothing of the
   * graph. Null before.
   *
   * @type {Object<string, {storage: number, iid?: string, signed?: boolean, length?: number}>|null}
   */
  static typeNames = null;

  /**
   * Ours: the readable type name of a row, derived from its VARTYPE, iid, sign and length. A row stores no type name
   * (graph plan § 2.2): an object member is named by its VARTYPE, a container by the interface Carbon's member has
   * (`IList`, `IBlueDict`, `IBlueStructureList`), a member persisted through a Blue math wrapper (an IROOT with
   * any other iid and a count) by the float type of that count, and a value member by the first type name whose
   * VARTYPE, sign and count agree, the one whose iid is the row's first. A row whose iid no name holds (a
   * reference's class) takes a name that holds none. Where two names agree on all four, the first is returned.
   *
   * Carbon switches on mType and needs no name. The sign is ours: Carbon reads it from the C++ member type.
   *
   * @param {VarEntry} row A compiled row.
   * @returns {string} The type name, or "invalid" when no name agrees.
   * @throws {TypeError} Before the type names are handed in.
   */
  static typeNameOf(row)
  {
    if (VarEntry.typeNames === null) throw new TypeError("VarEntry.typeNameOf: the type names are not loaded.");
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
  static _containerIids = { IList: "list", IBlueDict: "map", IBlueStructureList: "structList" };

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
    for (const name in VarEntry.typeNames)
    {
      const trait = VarEntry.typeNames[name];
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
   * Ours: the registered name, which minification cannot change.
   *
   * @implemented
   */
  static className = "VarEntry";

}
