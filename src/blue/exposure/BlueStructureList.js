// Source: blueexposure/include/BlueStructureList.h:36-46,48-442
// Source: blueexposure/BlueStructureList.cpp:70-652
//
// A list of plain records whose member layout is a table the owner gives the list. Carbon keeps the records packed
// in one native vector of a C++ struct T and reaches each member by byte offset. JavaScript has no struct memory, so
// each record is an instance of the item class, T's stand-in, whose `meta.struct` declarations are the table: each
// member of the table names the record's field it is held in (`key`). The record holds what the native struct holds,
// so a FLOAT16 member holds its half bits.
import { BlueStructureDataType, VARTYPE } from "#consts/blue";
import { ClassInfo } from "./ClassInfo.js";
import { ClassInfoCompile } from "./ClassInfoCompile.js";
import { VarEntry } from "./VarEntry.js";
import { IBlueStructureList } from "./interfaces/IBlueStructureList.js";
import { IBlueStructureListNotify } from "./interfaces/IBlueStructureListNotify.js";
import { ICopierCustomAssignment } from "./interfaces/ICopierCustomAssignment.js";
import { exposure as be } from "#be";

/**
 * @typedef {import("./BlueStructureDefinition.js").BlueStructureDefinition} BlueStructureDefinition
 * @typedef {Object<string, *>} BlueStructureListItem One record: an instance of the list's item class.
 * @typedef {Object<string, *>} BlueStructureListScriptItem One script record, keyed by the definition's member names.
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
 * HERE BE DRAGONS: `list[i] = item`, `list.length = n` and Array's own mutating methods (`push`, `splice`, `sort`)
 * reach the records without copying them and tell no observer, as Carbon's `operator[]` and iterators do. Change a
 * list through Carbon's methods where Carbon's owner does.
 *
 * Carbon's `BlueStructureList<T>`: a list of plain records described by a `BlueStructureDefinition` table, with one
 * observer told of insertions, removals, clears and in-place edits.
 *
 * The template parameter T gives Carbon the record (`sizeof( T )`, the value-initialised record of `resize`, the copy
 * of `push_back`) and its owner the table (`SetStructureDefinition`). JavaScript has no T: the constructor takes the
 * item class, our stand-in for T, and reads the table and size from its record (`ClassInfo.structureDefinition`,
 * `structureSize`). Carbon's exposure names the class "" (`EXPOSURE_BEGIN_IMP( ClassDef, "", GetStructureListClsid() )`,
 * class id `blue.StructureList`, InterfaceDefinitions.cpp:27); a registered name may not be empty, so it is registered
 * under the C++ template's name. `operator[]` is the array's own index.
 *
 * Carbon: BlueStructureList (blueexposure/include/BlueStructureList.h:48-442)
 *
 * @adapted Carbon's list holds its records in a vector. The JavaScript list extends Array so that indexed access
 *   uses the list itself.
 */
export class BlueStructureList extends Array
{
  /** Runtime state required by the secondary root interface, allocated on first use. @type {?import("./graph/CjsGraphState.js").CjsGraphState} */
  __cjs = null;

  /** The name Carbon's template registers its exposure under (BlueStructureList.h:379, GetStructureListClsid); never Function.name. */
  static className = "StructureList";

  /**
   * Carbon's `m_structureDefinition`: the member table.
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

  /** The item class, T's stand-in. Set by the constructor. */
  _itemClass = null;

  /** `sizeof( T )`, the item class's record size. Set by the constructor. */
  _structureSize = 0;

  /**
   * `BlueStructureList( IRoot* lockobj = nullptr )` (BlueStructureList.h:65-72), with the owner's
   * `SetStructureDefinition` from the item class's table. Carbon ignores `lockobj`, so it is not taken.
   *
   * @adapted the item class stands in for the template parameter T, and its record gives the table each Carbon owner
   *   passes to SetStructureDefinition in its constructor (EveLocatorSets.cpp:48).
   * @param {Function} ItemClass The item class: a class declaring `meta.struct.define({ size })` and its fields.
   */
  constructor(ItemClass)
  {
    super();
    const info = ClassInfo.exposeToBlue(ItemClass);
    this._itemClass = ItemClass;
    this._structureSize = info.structureSize;
    this.SetStructureDefinition(info.structureDefinition);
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
   * @adapted Carbon returns sizeof( T ); the item class's record gives the size.
   * @returns {number} The native record size.
   */
  GetStructureSize()
  {
    return this._structureSize;
  }

  /**
   * The item class's table compiled for the readers and writers: each member as an entry the property handlers read
   * as a member, under its `key` (`ClassInfoCompile.structureLayout`).
   *
   * Ours: Carbon's readers and writers reach a member at its offset in the record (BlackReader.cpp:574-598).
   *
   * @returns {{size: number, boundaries: number[], Item: Function, fields: object[]}} The layout.
   */
  GetItemLayout()
  {
    return ClassInfoCompile.structureLayout(this._itemClass);
  }

  /**
   * @carbon
   * @implemented
   * @returns {number} The number of records.
   */
  GetSize()
  {
    return this.length;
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
    return this[ix];
  }

  /**
   * Appends a copy of the record, then notifies INSERTED with the caller's record and the new last index
   * (BlueStructureList.h:128-134).
   *
   * @carbon
   * @adapted the record is copied into a new item-class instance, as `push_back( *p )` copies the struct by value.
   * @param {BlueStructureListItem} val The record to copy in.
   * @returns {boolean} Always true.
   */
  Append(val)
  {
    this[this.length] = BlueStructureList._CopyRecord(this._itemClass, val);
    this._Notify(BLUE_STRUCTURE_LIST_INSERTED, val, this.length - 1);
    return true;
  }

  /**
   * Inserts a copy of the record at `ix`, then notifies INSERTED with the caller's record (BlueStructureList.h:136-143).
   * Carbon does not check `ix`; past the end is undefined behaviour there and appends here.
   *
   * @carbon
   * @adapted the record is copied into a new item-class instance, as `insert( it, *p )` copies the struct by value.
   * @param {number} ix Insertion index.
   * @param {BlueStructureListItem} val The record to copy in.
   * @returns {boolean} Always true.
   */
  Insert(ix, val)
  {
    const at = Math.min(ix, this.length);
    for (let i = this.length; i > at; i--) this[i] = this[i - 1];
    this[at] = BlueStructureList._CopyRecord(this._itemClass, val);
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
    const item = this[ix];
    for (let i = ix + 1; i < this.length; i++) this[i - 1] = this[i];
    this.length--;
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
    this.length = 0;
    this._Notify(BLUE_STRUCTURE_LIST_CLEARED, null, 0);
  }

  /**
   * Sets the record count without telling the observer (BlueStructureList.h:160-163): surplus records are dropped,
   * and each new one is value-initialised, a new instance of the item class.
   *
   * @carbon
   * @implemented
   * @param {number} numItems The new record count.
   * @returns {void}
   */
  Resize(numItems)
  {
    if (numItems < this.length)
    {
      this.length = numItems;
      return;
    }

    while (this.length < numItems) this[this.length] = new this._itemClass();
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
    this._Notify(BLUE_STRUCTURE_LIST_ITEM_CHANGED, this[ix], ix);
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
   * (BlueStructureList.h:185-195). The definition, default and observer stay the destination's, and no one is told.
   *
   * @carbon
   * @adapted as the vector assignment does, the destination's records are assigned in place, each further record is a
   *   new item-class instance and surplus records go.
   * @param {BlueStructureList} other The destination.
   * @param {import("./interfaces/ICopier.js").ICopier} copier The copier running this copy.
   * @returns {boolean} Always true.
   */
  AssignTo(other, copier)
  {
    if (other.length > this.length) other.length = this.length;
    for (let i = 0; i < this.length; i++)
    {
      if (i < other.length) BlueStructureList._AssignRecord(other[i], this[i]);
      else other[i] = BlueStructureList._CopyRecord(other._itemClass, this[i]);
    }
    return true;
  }

  /**
   * @carbon
   * @implemented
   * @returns {number} The number of records.
   */
  size()
  {
    return this.length;
  }

  /**
   * @carbon
   * @implemented
   * @returns {boolean} Whether the list holds no record.
   */
  empty()
  {
    return this.length === 0;
  }

  /**
   * Empties the list, then notifies CLEARED (BlueStructureList.h:240-244); the same as `Clear`. Also the script
   * `clear`: Carbon maps it to the glue `PyClear` (:255-262), which only calls this.
   *
   * @implemented
   * @returns {void}
   */
  clear()
  {
    this.length = 0;
    this._Notify(BLUE_STRUCTURE_LIST_CLEARED, null, 0);
  }

  /**
   * The script `append` (BlueStructureList.h:264-287): converts the script record into a new record, then appends it.
   *
   * @adapted the receiver stands in for `self`, and a conversion failure is a TypeError, as Carbon's PyErr_Format( PyExc_TypeError ).
   * @param {BlueStructureListScriptItem} obj The script record.
   * @returns {void}
   * @throws {TypeError} When the record cannot be converted.
   */
  PyAppend(obj)
  {
    const item = new this._itemClass();
    try
    {
      BlueStructureList.blueStructureList_PyObjectToStructure(this, obj, item);
      this.Append(item);
    }
    catch (e)
    {
      throw new TypeError(e.message);
    }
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
   * @param {BlueStructureListScriptItem} obj The script record.
   * @returns {void}
   * @throws {TypeError} When the record cannot be converted.
   */
  PyInsert(index, obj)
  {
    const length = this.GetSize();
    if (index > length) index = length;
    if (index < 0) index = length + Number(BigInt.asUintN(64, BigInt(index)) % BigInt(length));

    const item = new this._itemClass();
    try
    {
      BlueStructureList.blueStructureList_PyObjectToStructure(this, obj, item);
      this.Insert(index, item);
    }
    catch (e)
    {
      throw new TypeError(e.message);
    }
  }

  /**
   * Carbon `PyRemoveAt` (BlueStructureList.h:324-345), exposed as removeAt: removes the record at an index in the list.
   *
   * @adapted the receiver stands in for `self`; Python's IndexError is a RangeError.
   * @param {number} index Record index.
   * @returns {void}
   * @throws {RangeError} When the index is outside the list.
   */
  removeAt(index)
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
   * @returns {BlueStructureListScriptItem|null} The default as a script record, or null when the list has none.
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
   * Ends this object, once: its OnDestruct, then its C++ destruction.
   *
   * Thin forward to the graph, which holds the steps and the state.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call, or if OnDestruct refused.
   * @delegates IBlueStructureList#Destruct
   */
  Destruct(options)
  {
    return IBlueStructureList.prototype.Destruct.call(this, options);
  }

  /**
   * Whether this object is being destructed or has been.
   *
   * Thin forward to the graph.
   *
   * @returns {boolean} False for an object with no state.
   * @delegates IBlueStructureList#IsDestructed
   */
  IsDestructed()
  {
    return IBlueStructureList.prototype.IsDestructed.call(this);
  }

  /**
   * Whether this list is waiting for the destruction manager's claims check.
   * @returns {boolean} Whether it is pending.
   * @delegates IBlueStructureList#IsPendingDestruct
   */
  IsPendingDestruct()
  {
    return IBlueStructureList.prototype.IsPendingDestruct.call(this);
  }

  /**
   * This object's guid, as a graph root's (IRoot.GetGuid).
   *
   * @returns {number} The guid, 1 or more.
   * @delegates IBlueStructureList#GetGuid
   */
  GetGuid()
  {
    return IBlueStructureList.prototype.GetGuid.call(this);
  }

  /**
   * Copies a live source into this object through its root base.
   * @adapted explicit root delegation because the Carbon base is outside the JavaScript superclass chain
   * @delegates IBlueStructureList#Copy
   * @param {object} source A live object of this object's class.
   * @param {object} [options] Graph copy row mask.
   * @returns {?object} This object, or null when copying fails.
   */
  Copy(source, options)
  {
    return IBlueStructureList.prototype.Copy.call(this, source, options);
  }

  /**
   * Creates a copy through this object's root base.
   * @adapted explicit root delegation because the Carbon base is outside the JavaScript superclass chain
   * @delegates IBlueStructureList#Clone
   * @param {object} [options] Graph copy row mask.
   * @returns {?object} A new object of this object's class, or null when copying fails.
   */
  Clone(options)
  {
    return IBlueStructureList.prototype.Clone.call(this, options);
  }

  /**
   * Creates a copy of the supplied live source through the root base.
   * @adapted explicit static root delegation because the Carbon base is outside the JavaScript superclass chain
   * @param {object} source The live source; its class determines the new object.
   * @param {object} [options] Graph copy row mask.
   * @returns {?object} A new object of the source's class, or null when copying fails.
   */
  static clone(source, options)
  {
    return IBlueStructureList.clone(source, options);
  }

  /**
   * Tells this object about selected member changes through its explicit root base.
   * @delegates IBlueStructureList#OnModified
   * @adapted JavaScript declares the secondary root's notification door explicitly.
   * @param {string|string[]} [keys] Explicit keys, or all declared NOTIFY members.
   * @param {object} [options] Passed unchanged.
   * @returns {*} The root notification result.
   */
  OnModified(keys, options)
  {
    return IBlueStructureList.prototype.OnModified.call(this, keys, options);
  }

  /**
   * Returns this object's values through its root interface.
   * @delegates IBlueStructureList#GetValues
   * @param {object} [options] The values options.
   * @returns {object} The values.
   */
  GetValues(options)
  {
    return IBlueStructureList.prototype.GetValues.call(this, options);
  }

  /**
   * Writes values through this object's root interface.
   * @delegates IBlueStructureList#SetValues
   * @param {?object} values Plain values.
   * @param {object} [options] The values options.
   * @returns {boolean} True when a member of any object changed, else false.
   */
  SetValues(values, options)
  {
    return IBlueStructureList.prototype.SetValues.call(this, values, options);
  }

  /**
   * Visits this object and its declared children through its root interface.
   * @delegates IBlueStructureList#Traverse
   * @param {Function} visit The visit callback.
   * @param {object} [options] The traversal options.
   * @returns {number} The number of objects visited.
   */
  Traverse(visit, options)
  {
    return IBlueStructureList.prototype.Traverse.call(this, visit, options);
  }

  /**
   * `ClassType()`: the class's Blue type information, from the class-info store (`ClassInfo.exposeToBlue`), as
   * Carbon's `ClassType_()` returns the `Be::ClassInfo` its exposure macros built.
   *
   * @carbon
   * @adapted Carbon's is generated per class by `EXPOSE_TO_BLUE`; one body serves every class here, keyed by the
   *   object's constructor.
   * @returns {ClassInfo} The concrete class's information.
   * @delegates IBlueStructureList#ClassType
   */
  ClassType()
  {
    return IBlueStructureList.prototype.ClassType.call(this);
  }

  /**
   * `QueryInterface( riid, ppv, options )`: `RootQIImpl` forwards to
   * `BeClasses->QueryThisInterface( this, riid, ppv, ClassType_(), options )` (BlueClass.h:38-40), and so does this.
   *
   * @carbon
   * @adapted the object or null is the return value in place of Carbon's out-pointer and bool, and the class itself
   *   stands for `ClassType_()`, as `BlueClasses.QueryThisInterface` takes it.
   * @param {Function} riid Requested interface identity.
   * @param {number} [options=0] `BLUEQIOPT` flags; `BEQI_SILENT` suppresses the miss log.
   * @returns {object|null} The object, or null.
   * @delegates IBlueStructureList#QueryInterface
   */
  QueryInterface(riid, options = 0)
  {
    return IBlueStructureList.prototype.QueryInterface.call(this, riid, options);
  }

  /**
   * `Lock()`: `RootRefLock` adds a reference (BlueClass.h:85-89).
   *
   * @carbon
   * @notImplemented No reference counting or destruction is performed; this is a no-op until lifetime policy is implemented.
   * @returns {void}
   * @delegates IBlueStructureList#Lock
   */
  Lock()
  {
    return IBlueStructureList.prototype.Lock.call(this);
  }

  /**
   * `Unlock()`: `RootRefLock` releases a reference and deletes the object at zero (BlueClass.h:91-98).
   *
   * @carbon
   * @notImplemented No reference counting or destruction is performed; this is a no-op until lifetime policy is implemented.
   * @returns {void}
   * @delegates IBlueStructureList#Unlock
   */
  Unlock()
  {
    return IBlueStructureList.prototype.Unlock.call(this);
  }

  /**
   * `GetFlags()`: the reference-lock flags (BlueClass.h:100-103).
   *
   * @carbon
   * @notSupported the flags belong to the reference count, which garbage collection replaces.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IBlueStructureList#GetFlags
   */
  GetFlags()
  {
    return IBlueStructureList.prototype.GetFlags.call(this);
  }

  /**
   * `GetRefCount()` (BlueClass.h:105-108).
   *
   * @carbon
   * @notSupported JavaScript garbage collection decides an object's lifetime and reports no reference count.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IBlueStructureList#GetRefCount
   */
  GetRefCount()
  {
    return IBlueStructureList.prototype.GetRefCount.call(this);
  }

  /**
   * `GetRootObject()`: the object's base pointer (BlueClass.h:42-45).
   *
   * @carbon
   * @adapted JavaScript has one object identity, without base-pointer offsets.
   * @returns {IRoot} This object.
   * @delegates IBlueStructureList#GetRootObject
   */
  GetRootObject()
  {
    return IBlueStructureList.prototype.GetRootObject.call(this);
  }

  /**
   * `FinalDelete()` (protected): the delayed delete `BlueClasses` runs once a reference count reaches zero
   * (BlueClass.h:146-161).
   *
   * @carbon
   * @notSupported JavaScript garbage collection frees objects; nothing reaches a zero count to delete.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IBlueStructureList#_FinalDelete
   */
  _FinalDelete()
  {
    return IBlueStructureList.prototype._FinalDelete.call(this);
  }

  /**
   * Builds the script record for one stored record (BlueStructureList.cpp:352-394).
   *
   * @carbon
   * @adapted the script value is a record keyed by member name, not a tuple, and a structure of one member is a
   *   record too, where Carbon returns the bare value. Each member is converted by `_GetStructureElement`.
   * @param {IBlueStructureList} structureList The list whose definition describes the record.
   * @param {BlueStructureListItem} item The stored record.
   * @returns {BlueStructureListScriptItem} A new script record.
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
   * Converts a script record into a stored record (BlueStructureList.cpp:396-499), checking each member's type and
   * range as Carbon's `ExtractItem` and `SafeCastToType` do.
   *
   * @carbon
   * @adapted the script value is a record keyed by member name, not a tuple; each member is written into the record's
   *   field for it, component by component, where Carbon writes at its offset. Carbon's runtime_error is an Error with
   *   the same message.
   * @param {IBlueStructureList} structureList The list whose definition describes the record.
   * @param {BlueStructureListScriptItem} value The script record.
   * @param {BlueStructureListItem} item The record written into.
   * @returns {void}
   * @throws {Error} "value can not be converted to structure", "value out of range for structure element" or
   *   "type is not supported".
   */
  static blueStructureList_PyObjectToStructure(structureList, value, item)
  {
    if (value === null || typeof value !== "object") throw new Error("value can not be converted to structure");

    for (const memberDef of structureList.GetStructureDefinition())
    {
      const memberObject = value[memberDef.name];
      const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
      const vector = (memberDef.dataType & DT_TYPE_MASK) === DT_FLOAT32x4;

      if (size > 1)
      {
        if (!Array.isArray(memberObject) || memberObject.length !== size) throw new Error("value can not be converted to structure");

        const held = item[memberDef.key];
        for (let compIx = 0; compIx < size; ++compIx)
        {
          const component = BlueStructureList._ExtractItem(memberObject[compIx], memberDef.dataType);
          if (vector) for (let j = 0; j < 4; j++) held[compIx * 4 + j] = component[j];
          else held[compIx] = component;
        }
      }
      else if (vector)
      {
        const component = BlueStructureList._ExtractItem(memberObject, memberDef.dataType);
        const held = item[memberDef.key];
        for (let j = 0; j < 4; j++) held[j] = component[j];
      }
      else
      {
        item[memberDef.key] = BlueStructureList._ExtractItem(memberObject, memberDef.dataType);
      }
    }
  }

  /**
   * Ours: a stored record's JSON form, each declared field through its existing JSON variable.
   * Carbon's script converter above remains the Python form (BlueStructureList.cpp:352-394).
   *
   * @param {BlueStructureList} structureList The list whose item layout describes the record.
   * @param {BlueStructureListItem} item The stored record.
   * @returns {object} A new JSON record, keyed by the layout's member names.
   */
  static blueStructureList_StructureJSONObject(structureList, item)
  {
    const result = {};
    for (const field of structureList.GetItemLayout().fields)
    {
      result[field.name] = field.variable.ConvertToJSON(field, item[field.key]);
    }
    return result;
  }

  /**
   * Ours: a JSON record into the item's declared storage through each field's existing JSON variable.
   * Carbon's script converter remains unchanged (BlueStructureList.cpp:396-499).
   *
   * @param {BlueStructureList} structureList The list whose item layout describes the record.
   * @param {object} value The JSON record.
   * @param {BlueStructureListItem} item The record written into.
   * @returns {void}
   * @throws {TypeError} When a field refuses its JSON value.
   */
  static blueStructureList_JSONObjectToStructure(structureList, value, item)
  {
    for (const field of structureList.GetItemLayout().fields)
    {
      if (!field.variable.ConvertFromJSON(field, item, field.key, value[field.name]))
        throw new TypeError(`BlueStructureList: ${field.name} refuses its JSON value`);
    }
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
   * @adapted the row is returned in place of Carbon's output argument. `key` stands in for `mOffset`: the record's
   *   field the member is held in; `length` (the component count) and `bits` stand in for `mSize`. The Matrix IID is
   *   its registered name.
   * @param {BlueStructureDefinition} record One member.
   * @returns {VarEntry} The row.
   */
  static convertStructureDefinitionToBeVar(record)
  {
    const v = new VarEntry();
    v.name = record.name;
    v.key = record.key;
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
   * @adapted 0xffff decodes as NaN, without the sign Carbon gives it: ECMAScript lets a typed-array write choose any NaN encoding, and V8 drops a NaN's sign once the caller is optimised.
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
   * 0x7fff (0xffff when negative) and rounds half to even. `num.toHalfFloat` ports math's identical Float_16.
   *
   * Quirk (BlueStructureList.cpp:633-643; Carbon known defect CE-347): a denormal half is rounded from
   * truncated bits, so a value just above a tie rounds down.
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
   * @adapted a new array stands in for Carbon's new tuple, and the member is read from the record's field for it
   *   (`key`), not at its offset; Vector4 components are held flat, four to a component.
   * @param {BlueStructureListItem} item The stored record.
   * @param {BlueStructureDefinition} memberDef The member.
   * @returns {*} The script value.
   */
  static _GetStructureElement(item, memberDef)
  {
    const type = memberDef.dataType & DT_TYPE_MASK;
    const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
    const member = item[memberDef.key];
    if (type === DT_FLOAT32x4)
    {
      if (size === 1) return Array.from(member);
      const vectors = new Array(size);
      for (let compIx = 0; compIx < size; ++compIx) vectors[compIx] = Array.from(member.subarray(compIx * 4, compIx * 4 + 4));
      return vectors;
    }

    const convert = type === DT_FLOAT16 ? BlueStructureList.blueFloat16To32 : value => value;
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
   * A copy of a record in a new item-class instance, the stand-in for C++ copy-constructing the struct.
   *
   * @param {Function} ItemClass The item class.
   * @param {BlueStructureListItem} source The record.
   * @returns {BlueStructureListItem} The copy.
   */
  static _CopyRecord(ItemClass, source)
  {
    return BlueStructureList._AssignRecord(new ItemClass(), source);
  }

  /**
   * Copies every field of one record into another, the stand-in for C++ assigning the struct by value: a typed array
   * the record holds is written in place from an array of its length, any other array is copied, never shared.
   *
   * @param {BlueStructureListItem} record The record written into.
   * @param {BlueStructureListItem} source The record copied.
   * @returns {BlueStructureListItem} The record.
   */
  static _AssignRecord(record, source)
  {
    for (const key of Object.keys(source))
    {
      const value = source[key], held = record[key];
      if (ArrayBuffer.isView(held) && (ArrayBuffer.isView(value) || Array.isArray(value)) && held.length === value.length) held.set(value);
      else record[key] = ArrayBuffer.isView(value) ? value.slice() : Array.isArray(value) ? structuredClone(value) : value;
    }
    return record;
  }

}

// Array methods create ordinary arrays, never pass a result length as ItemClass.
Object.defineProperty(BlueStructureList, Symbol.species, { value: Array });
be.define({
  name: "StructureList",
  // BlueStructureList.h:49-51, then the table at :379-425, in Carbon's order.
  inherit: [ IBlueStructureList, ICopierCustomAssignment ],
  interfaces: [ IBlueStructureList, ICopierCustomAssignment ],
  members: [
    [ be.METHOD, "clear" ],
    [ be.METHOD, "append", undefined, "PyAppend" ],
    [ be.METHOD, "insert", undefined, "PyInsert" ],
    [ be.METHOD, "removeAt" ],
    [ be.METHOD, "GetStructureDefinition", undefined, "PyGetStructureDefinition" ],
    [ be.METHOD, "GetDefaultValue", undefined, "PyGetDefaultValue" ]
  ]
})(BlueStructureList);
