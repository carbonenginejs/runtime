// Source: blueexposure/include/BlueStructureList.h:36-46,48-442
// Source: blueexposure/BlueStructureList.cpp:70-652
//
// A list of plain records whose member layout is a table the owner gives each list (SetStructureDefinition).
// Carbon keeps the records packed in one native vector of a C++ struct T and reaches each member by byte offset.
// JavaScript has no struct memory, so each record is a plain object keyed by the definition's member names: a
// member of one component holds a number, a boolean or a string; a member of several holds an array of them, as
// Python sees a tuple. The record holds what the native struct holds, so a FLOAT16 member holds its half bits.
import { BlueStructureDataType, VARTYPE } from "#consts/blue";
import { VarEntry } from "../../global/blueexposure/VarEntry.js";
import { IBlueStructureList } from "./IBlueStructureList.js";
import { IBlueStructureListNotify } from "./IBlueStructureListNotify.js";
import { ICopierCustomAssignment } from "./ICopierCustomAssignment.js";
import { exposure as be } from "#be";

/**
 * @typedef {import("../../global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition} BlueStructureDefinition
 * @typedef {Object<string, *>} BlueStructureListItem One record, keyed by the definition's member names.
 */

const {
  DT_INT8, DT_INT16, DT_INT32, DT_FLOAT16, DT_FLOAT32, DT_SHAREDSTRING, DT_FLOAT32x4, DT_BOOL8,
  DT_TYPE_MASK, DT_UNSIGNED_BIT, DT_SIZE_OFFSET, DT_SIZE_MASK, BOOL8_1
} = BlueStructureDataType;

const {
  BLUE_STRUCTURE_LIST_INSERTED, BLUE_STRUCTURE_LIST_REMOVED, BLUE_STRUCTURE_LIST_CLEARED, BLUE_STRUCTURE_LIST_ITEM_CHANGED
} = IBlueStructureListNotify.Event;

/** `std::numeric_limits<float>::max()`. */
const FLT_MAX = 3.4028234663852886e38;

/** The range of each native integer member: `[min, max]` by type, then by the unsigned bit. */
const INTEGER_RANGES = {
  [DT_INT8]: [ [ -128, 127 ], [ 0, 255 ] ],
  [DT_INT16]: [ [ -32768, 32767 ], [ 0, 65535 ] ],
  [DT_INT32]: [ [ -2147483648, 2147483647 ], [ 0, 4294967295 ] ]
};

/**
 * Carbon's `BlueStructureList<T>`: a list of plain records described by a `BlueStructureDefinition` table, with one
 * observer told of insertions, removals, clears and in-place edits.
 *
 * The template parameter T gives Carbon the record's size (`sizeof( T )`) and its value-initialised record
 * (`resize`). JavaScript has no T: the size is given to the constructor, and a new record is built from the
 * definition. Carbon's exposure names the class "" (`EXPOSURE_BEGIN_IMP( ClassDef, "", GetStructureListClsid() )`,
 * class id `blue.StructureList`, InterfaceDefinitions.cpp:27); a registered name may not be empty, so it is
 * registered under the C++ template's name. `operator[]` has no JavaScript form; `GetAt` reads the same record.
 *
 * Carbon: BlueStructureList (blueexposure/include/BlueStructureList.h:48-442)
 */
export class BlueStructureList extends IBlueStructureList
{

  /**
   * Carbon's `m_structureDefinition`: the member table, or null until `SetStructureDefinition`.
   *
   * @type {BlueStructureDefinition[]|null}
   *
   * @carbon
   */
  _structureDefinition = null;

  /**
   * Carbon's `m_memberCount`.
   *
   * @carbon
   */
  _memberCount = 0;

  /**
   * Carbon's `m_items`.
   *
   * @type {BlueStructureListItem[]}
   *
   * @carbon
   */
  _items = [];

  /**
   * Carbon's `m_defaultValue`: a record the list does not own, or null.
   *
   * @type {BlueStructureListItem|null}
   *
   * @carbon
   */
  _defaultValue = null;

  /**
   * Carbon's `m_notify`.
   *
   * @type {IBlueStructureListNotify|null}
   *
   * @carbon
   */
  _notify = null;

  /** `sizeof( T )`, the native record size. Set by the constructor. */
  _structureSize = 0;

  /**
   * `BlueStructureList( IRoot* lockobj = nullptr )` (BlueStructureList.h:65-72): an empty list with no definition.
   * Carbon ignores `lockobj`, so it is not taken.
   *
   * @param {number} [structureSize=0] `sizeof( T )`: the byte size of one native record, which only the Black
   *   reader and writer compare. C++ fixes it in the template type; JavaScript has none.
   */
  constructor(structureSize = 0)
  {
    super();
    this._structureSize = structureSize;
  }

  /**
   * `~BlueStructureList` (BlueStructureList.h:74-75) has an empty body, and destroying `m_items` tells no one.
   *
   * Carbon: ~BlueStructureList (blueexposure/include/BlueStructureList.h:74-75)
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
  }

  /**
   * Takes the member table and counts its members (BlueStructureList.h:77-88).
   *
   * @carbon
   * @adapted Carbon walks the C array to its terminating record with a null name; a JavaScript array carries its length.
   * @param {BlueStructureDefinition[]} sd The member table, held, not copied.
   * @returns {void}
   */
  SetStructureDefinition(sd)
  {
    this._structureDefinition = sd;
    this._memberCount = sd.length;
  }

  /**
   * Holds the record the list treats as its default item (BlueStructureList.h:90-93). It is held, not copied.
   *
   * @carbon
   * @implemented
   * @param {BlueStructureListItem|null} defaultValue The record, or null.
   * @returns {void}
   */
  SetDefaultValue(defaultValue)
  {
    this._defaultValue = defaultValue;
  }

  /**
   * @carbon
   * @implemented
   * @returns {BlueStructureDefinition[]|null} The member table.
   */
  GetStructureDefinition()
  {
    return this._structureDefinition;
  }

  /**
   * @carbon
   * @implemented
   * @returns {number} The number of members.
   */
  GetMemberCount()
  {
    return this._memberCount;
  }

  /**
   * @carbon
   * @adapted Carbon returns sizeof( T ); JavaScript has no T, so the constructor gives the size.
   * @returns {number} The native record size.
   */
  GetStructureSize()
  {
    return this._structureSize;
  }

  /**
   * @carbon
   * @implemented
   * @returns {number} The number of records.
   */
  GetSize()
  {
    return this._items.length;
  }

  /**
   * @carbon
   * @implemented
   * @returns {BlueStructureListItem|null} The default record, or null.
   */
  GetDefaultValue()
  {
    return this._defaultValue;
  }

  /**
   * Returns the stored record itself, so a caller edits it in place and then calls `ItemChanged`. Like Carbon's
   * `&m_items[ix]` it does not check the index; out of range reads undefined where Carbon's is undefined behaviour.
   *
   * @carbon
   * @implemented
   * @param {number} ix Record index.
   * @returns {BlueStructureListItem} The stored record.
   */
  GetAt(ix)
  {
    return this._items[ix];
  }

  /**
   * Appends a copy of the record, then notifies INSERTED with the caller's record and the new last index
   * (BlueStructureList.h:128-134).
   *
   * @carbon
   * @adapted the record is copied with structuredClone, as Carbon copies the struct by value.
   * @param {BlueStructureListItem} val The record to copy in.
   * @returns {boolean} Always true.
   */
  Append(val)
  {
    this._items.push(structuredClone(val));
    this._Notify(BLUE_STRUCTURE_LIST_INSERTED, val, this._items.length - 1);
    return true;
  }

  /**
   * Inserts a copy of the record at `ix`, then notifies INSERTED with the caller's record (BlueStructureList.h:136-143).
   * Carbon does not check `ix`; past the end is undefined behaviour there and appends here.
   *
   * @carbon
   * @adapted the record is copied with structuredClone, as Carbon copies the struct by value.
   * @param {number} ix Insertion index.
   * @param {BlueStructureListItem} val The record to copy in.
   * @returns {boolean} Always true.
   */
  Insert(ix, val)
  {
    this._items.splice(ix, 0, structuredClone(val));
    this._Notify(BLUE_STRUCTURE_LIST_INSERTED, val, ix);
    return true;
  }

  /**
   * Removes the record at `ix`, then notifies REMOVED with it (BlueStructureList.h:145-152). Carbon does not check `ix`.
   *
   * @carbon
   * @implemented
   * @param {number} ix Record index.
   * @returns {boolean} Always true.
   */
  Remove(ix)
  {
    const [ item ] = this._items.splice(ix, 1);
    this._Notify(BLUE_STRUCTURE_LIST_REMOVED, item, ix);
    return true;
  }

  /**
   * Empties the list, then notifies CLEARED (BlueStructureList.h:154-158).
   *
   * @carbon
   * @implemented
   * @returns {void}
   */
  Clear()
  {
    this._items.length = 0;
    this._Notify(BLUE_STRUCTURE_LIST_CLEARED, null, 0);
  }

  /**
   * Sets the record count without telling the observer (BlueStructureList.h:160-163): surplus records are dropped,
   * and new ones are value-initialised.
   *
   * @carbon
   * @adapted Carbon value-initialises T; JavaScript has no T, so each new record holds the zero of each member the
   *   definition lists (0, false, "", or an array of them).
   * @param {number} numItems The new record count.
   * @returns {void}
   */
  Resize(numItems)
  {
    if (numItems < this._items.length)
    {
      this._items.length = numItems;
      return;
    }

    while (this._items.length < numItems) this._items.push(BlueStructureList._ValueInitialize(this._structureDefinition));
  }

  /**
   * Tells the observer the record at `ix` was edited in place: ITEM_CHANGED with the stored record
   * (BlueStructureList.h:165-168).
   *
   * @carbon
   * @implemented
   * @param {number} ix Record index.
   * @returns {void}
   */
  ItemChanged(ix)
  {
    this._Notify(BLUE_STRUCTURE_LIST_ITEM_CHANGED, this._items[ix], ix);
  }

  /**
   * @carbon
   * @implemented
   * @param {IBlueStructureListNotify|null} notify The observer, or null.
   * @returns {IBlueStructureListNotify|null} The previous observer.
   */
  SetNotify(notify)
  {
    const old = this._notify;
    this._notify = notify;
    return old;
  }

  /**
   * Copies this list's records into another list of the same class, through `CloneTo` or `CopyTo`
   * (BlueStructureList.h:185-195). The definition, default and observer stay the destination's.
   *
   * @carbon
   * @adapted the records are copied with structuredClone, as Carbon's vector assignment copies each struct.
   * @param {BlueStructureList} other The destination.
   * @param {import("./ICopier.js").ICopier} copier The copier running this copy.
   * @returns {boolean} Always true.
   */
  AssignTo(other, copier)
  {
    other._items = structuredClone(this._items);
    return true;
  }

  /**
   * `begin()` and `end()` (BlueStructureList.h:200-218): iterates the stored records.
   *
   * @carbon
   * @adapted a JavaScript iterator stands in for the begin and end iterator pair.
   * @returns {IterableIterator<BlueStructureListItem>} The records.
   */
  [Symbol.iterator]()
  {
    return this._items[Symbol.iterator]();
  }

  /**
   * @carbon
   * @implemented
   * @returns {number} The number of records.
   */
  size()
  {
    return this._items.length;
  }

  /**
   * @carbon
   * @implemented
   * @returns {boolean} Whether the list holds no record.
   */
  empty()
  {
    return this._items.length === 0;
  }

  /**
   * Empties the list, then notifies CLEARED (BlueStructureList.h:240-244); the same as `Clear`.
   *
   * @carbon
   * @implemented
   * @returns {void}
   */
  clear()
  {
    this._items.length = 0;
    this._Notify(BLUE_STRUCTURE_LIST_CLEARED, null, 0);
  }

  /**
   * The script `clear` (BlueStructureList.h:255-262).
   *
   * @adapted Carbon's static Python thunk takes the list as `self`; here it is the receiver.
   * @returns {void}
   */
  PyClear()
  {
    this.clear();
  }

  /**
   * The script `append` (BlueStructureList.h:264-287): converts the script record, then appends it.
   *
   * @adapted the receiver stands in for `self`, and a conversion failure is a TypeError, as Carbon's PyErr_Format( PyExc_TypeError ).
   * @param {BlueStructureListItem} obj The script record.
   * @returns {void}
   * @throws {TypeError} When the record cannot be converted.
   */
  PyAppend(obj)
  {
    let item;
    try
    {
      item = BlueStructureList.blueStructureList_PyObjectToStructure(this, obj);
    }
    catch (e)
    {
      throw new TypeError(e.message);
    }
    this.Append(item);
  }

  /**
   * The script `insert` (BlueStructureList.h:289-322): an index past the end becomes the end, and a negative one is
   * folded as Carbon folds it.
   *
   * Quirk (BlueStructureList.h:304-307): `length + index % length` mixes a signed index with an unsigned size_t, so
   * the index is first taken modulo 2^64. -1 on a list of 5 gives 5 (an append, not "before the last"), and on a list
   * of 7 gives 8, past the end, which is undefined behaviour in Carbon and an append here. On an empty list Carbon
   * divides by zero; BigInt throws a RangeError. Reproduced, not fixed.
   *
   * @adapted the receiver stands in for `self`, and a conversion failure is a TypeError, as Carbon's PyErr_Format( PyExc_TypeError ).
   * @param {number} index Insertion index.
   * @param {BlueStructureListItem} obj The script record.
   * @returns {void}
   * @throws {TypeError} When the record cannot be converted.
   */
  PyInsert(index, obj)
  {
    const length = this.GetSize();
    if (index > length) index = length;
    if (index < 0) index = length + Number(BigInt.asUintN(64, BigInt(index)) % BigInt(length));

    let item;
    try
    {
      item = BlueStructureList.blueStructureList_PyObjectToStructure(this, obj);
    }
    catch (e)
    {
      throw new TypeError(e.message);
    }
    this.Insert(index, item);
  }

  /**
   * The script `removeAt` (BlueStructureList.h:324-345).
   *
   * @adapted the receiver stands in for `self`; Python's IndexError is a RangeError.
   * @param {number} index Record index.
   * @returns {void}
   * @throws {RangeError} When the index is outside the list.
   */
  PyRemoveAt(index)
  {
    if (index < 0 || index >= this.size()) throw new RangeError(`Structure list removeAt index ${index} out of range`);
    this.Remove(index);
  }

  /**
   * The script `GetStructureDefinition` (BlueStructureList.h:347-357).
   *
   * @adapted the receiver stands in for `self`.
   * @returns {Array<Array<*>>} One `[name, dataType, offset, chooser]` row per member.
   */
  PyGetStructureDefinition()
  {
    return BlueStructureList.blueStructureList_PyGetStructureDefinition(this);
  }

  /**
   * The script `GetDefaultValue` (BlueStructureList.h:359-374).
   *
   * @adapted the receiver stands in for `self`.
   * @returns {BlueStructureListItem|null} The default as a script record, or null when the list has none.
   */
  PyGetDefaultValue()
  {
    const defaultValue = this.GetDefaultValue();
    if (!defaultValue) return null;
    return BlueStructureList.blueStructureList_StructurePyObject(this, defaultValue);
  }

  /**
   * Tells the observer, if any (BlueStructureList.h:430-436).
   *
   * @carbon
   * @implemented
   * @param {number} event An `IBlueStructureListNotify.Event` value.
   * @param {BlueStructureListItem|null} item The record concerned.
   * @param {number} index The index acted on.
   * @returns {void}
   */
  _Notify(event, item, index)
  {
    if (this._notify) this._notify.OnStructureListModified(event, item, index, this);
  }

  /**
   * Builds the script record for one stored record (BlueStructureList.cpp:352-394).
   *
   * @carbon
   * @adapted the script value is a record keyed by member name, not a tuple, and a structure of one member is a
   *   record too, where Carbon returns the bare value. Each member is converted by `_GetStructureElement`.
   * @param {IBlueStructureList} structureList The list whose definition describes the record.
   * @param {BlueStructureListItem} item The stored record.
   * @returns {BlueStructureListItem} A new script record.
   */
  static blueStructureList_StructurePyObject(structureList, item)
  {
    const result = {};
    for (const memberDef of structureList.GetStructureDefinition())
    {
      result[memberDef.name] = BlueStructureList._GetStructureElement(item, memberDef);
    }
    return result;
  }

  /**
   * Builds a stored record from a script record (BlueStructureList.cpp:396-499), checking each member's type and
   * range as Carbon's `ExtractItem` and `SafeCastToType` do.
   *
   * @carbon
   * @adapted the script value is a record keyed by member name, not a tuple, and the new record is returned in place
   *   of Carbon's output buffer. Carbon's runtime_error is an Error with the same message.
   * @param {IBlueStructureList} structureList The list whose definition describes the record.
   * @param {BlueStructureListItem} value The script record.
   * @returns {BlueStructureListItem} The stored record.
   * @throws {Error} "value can not be converted to structure", "value out of range for structure element" or
   *   "type is not supported".
   */
  static blueStructureList_PyObjectToStructure(structureList, value)
  {
    if (value === null || typeof value !== "object") throw new Error("value can not be converted to structure");

    const item = {};
    for (const memberDef of structureList.GetStructureDefinition())
    {
      const memberObject = value[memberDef.name];
      const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;

      if (size > 1)
      {
        if (!Array.isArray(memberObject) || memberObject.length !== size) throw new Error("value can not be converted to structure");

        const components = new Array(size);
        for (let compIx = 0; compIx < size; ++compIx) components[compIx] = BlueStructureList._ExtractItem(memberObject[compIx], memberDef.dataType);
        item[memberDef.name] = components;
      }
      else
      {
        item[memberDef.name] = BlueStructureList._ExtractItem(memberObject, memberDef.dataType);
      }
    }
    return item;
  }

  /**
   * The script view of the member table (BlueStructureList.cpp:501-526): `[name, dataType, offset, chooser]` per
   * member, the chooser read through `convertStructureDefinitionToBeVar` as Carbon's PyGetChooserInfo reads it.
   *
   * @carbon
   * @adapted rows are arrays where Carbon builds tuples, and a missing chooser is null where Carbon gives None.
   * @param {IBlueStructureList} structureList The list.
   * @returns {Array<Array<*>>} The rows.
   */
  static blueStructureList_PyGetStructureDefinition(structureList)
  {
    const memberCount = structureList.GetMemberCount();
    const memberDef = structureList.GetStructureDefinition();
    const ret = new Array(memberCount);

    for (let i = 0; i < memberCount; i++)
    {
      let chooser = null;
      if (memberDef[i].chooser)
      {
        // PyGetChooserInfo builds a new [key, value, description] list per chooser row.
        chooser = BlueStructureList.convertStructureDefinitionToBeVar(memberDef[i]).chooserTable.map(row => row.slice());
      }
      ret[i] = [ memberDef[i].name, memberDef[i].dataType, memberDef[i].offset, chooser ];
    }
    return ret;
  }

  /**
   * Turns one member of a structure definition into a member row, so the ordinary chooser and value code applies
   * (BlueStructureList.cpp:308-348).
   *
   * Quirks, reproduced: the unsigned bit is not read; a FLOAT16 member has no case, so its type stays INVALID where
   * Carbon leaves `mType` uninitialised; a FLOAT32 member of several components is FLOAT, not FLOATARRAY, with the
   * whole width in its size; INT8 and INT16 take one component's width whatever the size; the boolean case is
   * written `BOOL8_1`, equal to DT_BOOL8 only because DT_SIZE_1 is 0.
   *
   * @carbon
   * @adapted the row is returned in place of Carbon's output argument. `key` stands in for `mOffset` and is the
   *   member's name, the key each record holds it under; `length` (the component count) and `bits` stand in for
   *   `mSize`. The Matrix IID is its registered name.
   * @param {BlueStructureDefinition} record One member.
   * @returns {VarEntry} The row.
   */
  static convertStructureDefinitionToBeVar(record)
  {
    const v = new VarEntry();
    v.name = record.name;
    v.key = record.name;
    v.description = "";
    v.editFlags = 0;
    v.chooserTable = record.chooser;
    v.getProperty = null;
    v.setProperty = null;
    v.iid = null;

    const count = ((record.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
    switch (record.dataType & DT_TYPE_MASK)
    {
      case DT_INT8:
        v.type = VARTYPE.BYTE;
        v.bits = 8;
        break;

      case DT_INT16:
        v.type = VARTYPE.SHORT;
        v.bits = 16;
        break;

      case DT_INT32:
        v.type = (record.dataType & DT_SIZE_MASK) ? VARTYPE.INTARRAY : VARTYPE.LONG;
        v.bits = 32;
        v.length = count;
        break;

      case DT_FLOAT32:
        v.type = VARTYPE.FLOAT;
        v.length = count;
        break;

      case DT_SHAREDSTRING:
        v.type = VARTYPE.SHAREDSTRING;
        break;

      case DT_FLOAT32x4:
        v.type = VARTYPE.FLOATARRAY;
        v.length = 16;
        v.iid = "Matrix";
        break;

      case BOOL8_1:
        v.type = VARTYPE.BOOL;
        break;
    }
    return v;
  }

  /**
   * `BlueFloat16To32` (BlueStructureList.cpp:530-557): Carbon's half to float.
   *
   * Quirk: only 0x7fff and 0xffff are NaN; any other half with an all-ones exponent is a finite value
   * (0x7c00 is 65536), so Carbon's half has no infinity. Reproduced, not fixed.
   *
   * @carbon
   * @implemented
   * @param {number} input The half bits.
   * @returns {number} The float.
   */
  static blueFloat16To32(input)
  {
    const s = input & 0x8000;
    const e = (input & 0x7c00) >> 10;
    const m = input & 0x3ff;
    const sgn = s ? -1 : 1;

    if ((input & ~0x8000) === 0x7fff) return NaN;

    if (e === 0)
    {
      if (m === 0) return sgn * 0;
      return Math.fround(sgn * 2 ** -14 * Math.fround(m / 1024));
    }
    return Math.fround(sgn * 2 ** (e - 15) * Math.fround(1 + Math.fround(m / 1024)));
  }

  /**
   * `BlueFloat32To16` (BlueStructureList.cpp:559-652): Carbon's float to half, which writes infinity and NaN as
   * 0x7fff (0xffff when negative) and rounds half to even. It is not `num.toHalfFloat`.
   *
   * @carbon
   * @adapted the sign of a NaN cannot be read from a JavaScript number, so NaN is always 0x7fff.
   * @param {number} input The float.
   * @returns {number} The half bits.
   */
  static blueFloat32To16(input)
  {
    input = Math.fround(input);
    const sign = input < 0 || Object.is(input, -0);
    let exp = 0;
    let tmp = Math.abs(input);

    // Special numbers.
    if (!Number.isFinite(input)) return sign ? 0xffff : 0x7fff;
    if (input === 0) return sign ? 0x8000 : 0x0000;

    // Normalise the mantissa to [1024, 2048); the exponent is encoded with excess 15.
    if (tmp < 1024)
    {
      do { tmp = Math.fround(tmp * 2); exp--; } while (tmp < 1024);
    }
    else if (tmp >= 2048)
    {
      do { tmp = Math.fround(tmp / 2); exp++; } while (tmp >= 2048);
    }
    exp += 10;
    exp += 15;
    const origexp = exp;

    // Round half to even.
    let mantissa = Math.trunc(tmp);
    const fraction = Math.fround(tmp - mantissa);
    if ((fraction === 0.5 && mantissa % 2 === 1) || fraction > 0.5) mantissa++;
    if (mantissa === 2048)
    {
      mantissa = 1024;
      exp++;
    }

    let ret;
    if (exp > 31)
    {
      ret = 0x7fff;
    }
    else if (exp <= 0)
    {
      // Denormalised: too small for a half is zero; the 13 extra float bits round.
      if (exp < -11) return sign ? 0x8000 : 0x0000;
      exp = origexp;
      mantissa = Math.trunc(Math.fround(tmp * 8192)) >>> 0;
      mantissa >>>= 1 - exp;
      mantissa = (mantissa - (~(mantissa >>> 13) & 1)) >>> 0;
      mantissa >>>= 12;
      const rounding = mantissa & 1;
      mantissa >>>= 1;
      ret = (mantissa + rounding) & 0xffff;
    }
    else
    {
      ret = (exp << 10) | (mantissa & 0x3ff);
    }

    return (ret | ((sign ? 1 : 0) << 15)) & 0xffff;
  }

  /**
   * One member of a stored record as the script sees it (BlueStructureList.cpp:154-219): a FLOAT16 member's half
   * bits become a float, and a member of several components is a new array.
   *
   * @carbon
   * @adapted a new array stands in for Carbon's new tuple, and the member is read by name, not at its offset.
   * @param {BlueStructureListItem} item The stored record.
   * @param {BlueStructureDefinition} memberDef The member.
   * @returns {*} The script value.
   */
  static _GetStructureElement(item, memberDef)
  {
    const type = memberDef.dataType & DT_TYPE_MASK;
    const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
    const member = item[memberDef.name];
    const convert = type === DT_FLOAT16 ? BlueStructureList.blueFloat16To32
      : type === DT_FLOAT32x4 ? vector => vector.slice()
        : value => value;

    if (size === 1) return convert(member);

    const returnValue = new Array(size);
    for (let compIx = 0; compIx < size; ++compIx) returnValue[compIx] = convert(member[compIx]);
    return returnValue;
  }

  /**
   * One component of a script record as the native struct stores it (BlueStructureList.cpp:221-306, 443-495): the
   * Python conversion for the member's type, then `SafeCastToType`'s range check.
   *
   * @carbon
   * @adapted a JavaScript value is checked by its type where Python's conversion sets an error: an integer member
   *   takes an integer number, a float member a number, a string member a string and a boolean member a boolean.
   * @param {*} src The script component.
   * @param {number} dataType The member's `BlueStructureDataType` code.
   * @returns {*} The stored component.
   * @throws {Error} When the component cannot be converted or is out of range.
   */
  static _ExtractItem(src, dataType)
  {
    const type = dataType & DT_TYPE_MASK;
    switch (type)
    {
      case DT_INT8:
      case DT_INT16:
      case DT_INT32:
      {
        const unsigned = (dataType & DT_UNSIGNED_BIT) !== 0;
        // PyLong_AsLong / PyLong_AsUnsignedLong: a non-integer, or a negative for unsigned, sets an error.
        if (!Number.isInteger(src) || (unsigned && src < 0)) throw new Error("value can not be converted to structure");
        const [ min, max ] = INTEGER_RANGES[type][unsigned ? 1 : 0];
        if (src < min || src > max) throw new Error("value out of range for structure element");
        return src;
      }

      case DT_FLOAT16:
        if (typeof src !== "number") throw new Error("value can not be converted to structure");
        return BlueStructureList.blueFloat32To16(src);

      case DT_FLOAT32:
        if (typeof src !== "number") throw new Error("value can not be converted to structure");
        if (src < -FLT_MAX || src > FLT_MAX) throw new Error("value out of range for structure element");
        return Math.fround(src);

      case DT_SHAREDSTRING:
        if (typeof src !== "string") throw new Error("value can not be converted to structure");
        return src;

      case DT_FLOAT32x4:
      {
        // PyTuple_AsVector4 reads the first four items and ignores any more (BlueStructureList.cpp:129-142).
        if (!Array.isArray(src)) throw new Error("value can not be converted to structure");
        const vector = new Array(4);
        for (let i = 0; i < 4; i++)
        {
          if (typeof src[i] !== "number") throw new Error("value can not be converted to structure");
          vector[i] = Math.fround(src[i]);
        }
        return vector;
      }

      case DT_BOOL8:
        if (typeof src !== "boolean") throw new Error("value can not be converted to structure");
        return src;

      default:
        throw new Error("type is not supported");
    }
  }

  /**
   * A new record holding the zero of each member, the stand-in for C++ value-initialising T in `resize`.
   *
   * @param {BlueStructureDefinition[]} definition The member table.
   * @returns {BlueStructureListItem} The record.
   */
  static _ValueInitialize(definition)
  {
    const item = {};
    for (const memberDef of definition)
    {
      const type = memberDef.dataType & DT_TYPE_MASK;
      const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
      const zero = type === DT_BOOL8 ? () => false
        : type === DT_SHAREDSTRING ? () => ""
          : type === DT_FLOAT32x4 ? () => [ 0, 0, 0, 0 ]
            : () => 0;

      if (size === 1)
      {
        item[memberDef.name] = zero();
        continue;
      }

      const components = new Array(size);
      for (let i = 0; i < size; i++) components[i] = zero();
      item[memberDef.name] = components;
    }
    return item;
  }

}

be.define({
  name: "BlueStructureList",
  // BlueStructureList.h:49-51, then the table at :379-425, in Carbon's order.
  inherit: [ IBlueStructureList, ICopierCustomAssignment ],
  interfaces: [ IBlueStructureList, ICopierCustomAssignment ],
  members: [
    [ be.METHOD, "clear", undefined, "PyClear" ],
    [ be.METHOD, "append", undefined, "PyAppend" ],
    [ be.METHOD, "insert", undefined, "PyInsert" ],
    [ be.METHOD, "removeAt", undefined, "PyRemoveAt" ],
    [ be.METHOD, "GetStructureDefinition", undefined, "PyGetStructureDefinition" ],
    [ be.METHOD, "GetDefaultValue", undefined, "PyGetDefaultValue" ]
  ]
})(BlueStructureList);
