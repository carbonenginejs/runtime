// Source: blueexposure/include/BlueDict.h:16-369 (BlueDict)
// Source: blueexposure/InterfaceDefinitions.cpp:26 (GetDictClsid: blue.Dict)
// Source: blue/src/blue.cpp:42-44 (BlueDict<IRoot>, registered as GenericDict under that class id)
import { IRoot } from "./IRoot.js";
import { ICopierCustomAssignment } from "./interfaces/ICopierCustomAssignment.js";
import { exposure as be } from "#be";
import { IBlueDict } from "./IBlueDict.js";

// GetDictClsid() is blue.Dict (InterfaceDefinitions.cpp:26). EXPOSURE_BEGIN_IMP names the class's own table entry by
// stringizing its first argument (BlueExposureMacrosPython.h:30), so Carbon's entry is "ClassDef" where the define
// writes "Dict"; nothing asks a dictionary for either.

/**
 * `BlueDict`: a dictionary of objects by name, which Python reads and writes as a dict.
 *
 * Deprecated: do not use in new classes. Use a list of name and value item classes, as SOF's `EveSOFDataParameter*` do.
 * The desMan is not wired here, for what it takes or lets go. The Incarna material classes (Tr2MaterialRes, Tr2MaterialMesh,
 * Tr2MaterialParameterStore) hold one, as Carbon's do.
 *
 * Carbon: BlueDict (blueexposure/include/BlueDict.h:18-369)
 *
 * Carbon's constructor (:25-30) ignores `lockobj` and names its containers for memory tracking; the field defaults
 * here are its initializers, so the class writes no constructor.
 *
 * @adapted JavaScript has no templates, and the class is `BlueDict<IRoot>`, the one Carbon registers (blue.cpp:42-44)
 *   and Blue's factory creates by name. Carbon's T only types the stored pointers (:37, :62-65, :125-128, :353); no
 *   method checks it at run time, so no stand-in for T is taken.
 */
@be.define({
  name: "Dict",
  inherit: [ IBlueDict, ICopierCustomAssignment ],
  interfaces: [ IBlueDict, ICopierCustomAssignment ],
  members: [
    [ be.METHOD, "clear" ],
    [ be.METHOD, "iterkeys" ],
    [ be.METHOD, "get" ],
    [ be.METHOD, "items" ],
    [ be.METHOD, "keys" ],
    [ be.METHOD, "values" ]
  ]
})
export class BlueDict extends IBlueDict
{
  /**
   * `m_entries`: the objects by name.
   *
   * @adapted a `Map` where Carbon has a `TrackableStdHashMap`, a `std::unordered_map` (core/include/TrackableContainer.h:209-216),
   *   whose order is unspecified; a `Map` keeps insertion order
   * @type {Map<string, IRoot>}
   */
  _entries = new Map();

  /**
   * `m_iterators`: the entries in order, so Python can reach them by index (:364-366).
   *
   * @adapted each is the entry (`[key, value]`) where Carbon keeps an iterator to it
   * @type {Array<Array<*>>}
   */
  _iterators = [];

  /**
   * `m_iteratorsValid`: whether `_iterators` holds every entry.
   *
   * @type {boolean}
   */
  _iteratorsValid = false;

  /**
   * Empties the dictionary.
   *
   * Carbon: ~BlueDict (blueexposure/include/BlueDict.h:32-35).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.clear();
  }

  /**
   * `begin()`.
   *
   * Carbon: BlueDict::begin (blueexposure/include/BlueDict.h:42-45)
   *
   * @adapted a JavaScript iterator over the entries (`[key, value]`) stands in for Carbon's first iterator; it ends
   *   itself, without `end()`
   * @returns {Iterator<Array<*>>} The entries.
   */
  begin()
  {
    return this._entries.entries();
  }

  /**
   * `end()`.
   *
   * Carbon: BlueDict::end (blueexposure/include/BlueDict.h:47-50)
   *
   * @adapted null stands for the past-the-end iterator, which is what `find` returns for a missing key; a JavaScript
   *   iterator ends itself
   * @returns {null} Null.
   */
  end()
  {
    return null;
  }

  /**
   * `size()`.
   *
   * Carbon: BlueDict::size (blueexposure/include/BlueDict.h:52-55)
   *
   * @implemented
   * @returns {number} The number of entries.
   */
  size()
  {
    return this._entries.size;
  }

  /**
   * `empty()`.
   *
   * Carbon: BlueDict::empty (blueexposure/include/BlueDict.h:57-60)
   *
   * @implemented
   * @returns {boolean} Whether there are no entries.
   */
  empty()
  {
    return this._entries.size === 0;
  }

  /**
   * `operator[]( key )`: `Subscript( key )`.
   *
   * Carbon: BlueDict::operator[] (blueexposure/include/BlueDict.h:62-65)
   *
   * @renamed operator[] JavaScript has no operator overloading.
   * @adapted the `static_cast` to T goes, as the class has no T
   * @param {string} key The name.
   * @returns {IRoot|null} The object, or null.
   */
  Get(key)
  {
    return this.Subscript(key);
  }

  /**
   * `clear()`: unlocks each object, then empties the entries and the iterator cache.
   *
   * Carbon: BlueDict::clear (blueexposure/include/BlueDict.h:67-76)
   *
   * Also the script `clear`: Carbon maps it to the glue `PyClear` (:170-177, :287-292), which only calls this.
   *
   * Bug (BlueDict.h:71; Carbon known defect CE-301): Unlock is called on a stored null; here it throws
   * before the dictionary or iterator cache is cleared.
   *
   * @implemented
   * @returns {void}
   */
  clear()
  {
    for (const it of this._entries)
    {
      it[1].Unlock();
    }
    this._entries.clear();
    this._iterators.length = 0;
    this._iteratorsValid = false;
  }

  /**
   * `find( key )`.
   *
   * Carbon: BlueDict::find (blueexposure/include/BlueDict.h:78-81)
   *
   * @adapted the entry (`[key, value]`) stands for the iterator to it, and null (`end()`) for a missing key
   * @param {string} key The name.
   * @returns {Array<*>|null} The entry, or null.
   */
  find(key)
  {
    const value = this._entries.get(key);
    if (value === undefined)
    {
      return this.end();
    }
    return [ key, value ];
  }

  /**
   * `insert( val )`: adds the entry when its key is absent, and leaves the iterator cache as it is.
   *
   * Carbon: BlueDict::insert (blueexposure/include/BlueDict.h:83-86)
   *
   * @adapted the entry (`[key, value]`) stands for the iterator in `std::unordered_map::insert`'s result pair: the
   *   entry inserted, or the one that held the key
   * @param {Array<*>} val The entry, `[key, value]`.
   * @returns {Array<*>} `[entry, inserted]`.
   */
  insert(val)
  {
    const existing = this._entries.get(val[0]);
    if (existing !== undefined)
    {
      return [ [ val[0], existing ], false ];
    }
    this._entries.set(val[0], val[1]);
    return [ val, true ];
  }

  /**
   * `GetLength()`.
   *
   * Carbon: BlueDict::GetLength (blueexposure/include/BlueDict.h:92-95)
   *
   * @implemented
   * @returns {number} The number of entries.
   */
  GetLength()
  {
    return this._entries.size;
  }

  /**
   * `Subscript( key )`: the object under a name, or null; nothing is added for a missing name.
   *
   * Carbon: BlueDict::Subscript (blueexposure/include/BlueDict.h:97-107)
   *
   * @implemented
   * @param {string} key The name.
   * @returns {IRoot|null} The object, or null.
   */
  Subscript(key)
  {
    const it = this._entries.get(key);
    if (it !== undefined)
    {
      return it;
    }
    return null;
  }

  /**
   * `AssignSubscript( key, value )`: drops the iterator cache, unlocks the object the name held, then stores the
   * object under the name, or removes the name when the object is null.
   *
   * Carbon: BlueDict::AssignSubscript (blueexposure/include/BlueDict.h:109-136)
   *
   * Quirk (BlueDict.h:123-128): the object is asked for IRoot, not T, and stored as a
   * T unchecked, so a dictionary of any T takes any object. This class is `BlueDict<IRoot>`, where the two agree.
   *
   * Bug (BlueDict.h:117-133; Carbon known defect CE-264): null for a name the dictionary lacks erases `end()`,
   * which is undefined behaviour; here nothing is removed.
   *
   * Bug (BlueDict.h:120; Carbon known defect CE-301): replacing or deleting a stored null calls Unlock on it;
   * here it throws after cache invalidation, before changing the entry.
   *
   * @implemented
   * @param {string} key The name.
   * @param {IRoot|null} value The object, or null to remove the name.
   * @returns {boolean} True.
   */
  AssignSubscript(key, value)
  {
    if (this._iteratorsValid)
    {
      this._iterators.length = 0;
      this._iteratorsValid = false;
    }

    const it = this._entries.get(key);
    if (it !== undefined)
    {
      it.Unlock();
    }

    if (value !== null)
    {
      const tmp = value.QueryInterface(IRoot);
      this._entries.set(key, tmp);
    }
    else
    {
      // Assigning None is the same as deleting the entry
      this._entries.delete(key);
    }
    return true;
  }

  /**
   * `GetKey( index )`: the name of an entry, building the iterator cache first when it is not valid.
   *
   * Carbon: BlueDict::GetKey (blueexposure/include/BlueDict.h:138-158)
   *
   * @adapted the cache holds the entries (`[key, value]`) where Carbon's holds iterators to them
   * @param {number} index The entry.
   * @returns {string|null} The name, or null past the end.
   */
  GetKey(index)
  {
    if (!this._iteratorsValid)
    {
      // CCP_ASSERT( m_iterators.empty() ) is compiled out of the release build.
      for (const it of this._entries)
      {
        this._iterators.push(it);
      }
      this._iteratorsValid = true;
    }

    if (index >= this._iterators.length)
    {
      return null;
    }

    return this._iterators[index][0];
  }

  /**
   * The script `iterkeys`: `PySeqIter_New( self )`, an iterator that asks the dictionary for item 0, 1, and so on,
   * which Blue's wrapper answers with `GetKey`, until there is no key (BluePyWrap.cpp:1693-1705).
   *
   * Carbon: BlueDict::PyIterKeys (blueexposure/include/BlueDict.h:179-182)
   *
   * @adapted the receiver stands in for `self`, and a JavaScript generator for Python's sequence iterator.
   * @returns {Generator<string>} The keys.
   */
  *iterkeys()
  {
    for (let index = 0; ; index++)
    {
      const key = this.GetKey(index);
      if (key === null)
      {
        return;
      }
      yield key;
    }
  }

  /**
   * The script `get( key[, default] )`: the object under `key`, else `default`, which is None when not given.
   *
   * Carbon: BlueDict::PyGet (blueexposure/include/BlueDict.h:184-209)
   *
   * Bug (BlueDict.h:196-199; Carbon known defect CE-265): when the key is found, `default`, a borrowed reference
   * from `PyArg_ParseTuple`, is released, which can free it while the caller still holds it. JavaScript has no
   * reference counts, so nothing is released here.
   *
   * @adapted the receiver stands in for `self`, the call's arguments for Python's tuple, so a third is ignored where
   *   Python refuses it, and None is null; `PyArg_ParseTuple`'s checks are Python's and are not made, as in
   *   BlueStructureList
   * @param {string} key The name.
   * @param {*} [defaultValue=null] What a missing name gives.
   * @returns {*} The object, or `defaultValue`.
   */
  get(key, defaultValue = null)
  {
    const p = this.Subscript(key);
    if (p !== null)
    {
      return p;
    }

    return defaultValue;
  }

  /**
   * The script `items()`: a new list of `(key, value)` pairs, in `GetKey` order.
   *
   * Carbon: BlueDict::PyItems (blueexposure/include/BlueDict.h:211-236)
   *
   * @adapted the receiver stands in for `self`; a Python list or tuple is an array and a wrapped object the object
   * @returns {Array<Array<*>>} One `[key, value]` per entry.
   */
  items()
  {
    const len = this.GetLength();
    const returnValue = new Array(len);

    for (let i = 0; i < len; ++i)
    {
      // CCP_ASSERT( key ) and CCP_ASSERT( p ) are compiled out of the release build.
      const key = this.GetKey(i);
      const p = this.Subscript(key);
      returnValue[i] = [ key, p ];
    }

    return returnValue;
  }

  /**
   * The script `keys()`: a new list of the keys, in `GetKey` order.
   *
   * Carbon: BlueDict::PyKeys (blueexposure/include/BlueDict.h:238-254)
   *
   * @adapted the receiver stands in for `self`; a Python list is an array
   * @returns {string[]} The keys.
   */
  keys()
  {
    const len = this.GetLength();
    const returnValue = new Array(len);

    for (let i = 0; i < len; ++i)
    {
      // CCP_ASSERT( key ) is compiled out of the release build.
      returnValue[i] = this.GetKey(i);
    }

    return returnValue;
  }

  /**
   * The script `values()`: a new list of the objects, in `GetKey` order.
   *
   * Carbon: BlueDict::PyValues (blueexposure/include/BlueDict.h:256-277)
   *
   * @adapted the receiver stands in for `self`; a Python list is an array and a wrapped object the object
   * @returns {IRoot[]} The objects.
   */
  values()
  {
    const len = this.GetLength();
    const returnValue = new Array(len);

    for (let i = 0; i < len; ++i)
    {
      // CCP_ASSERT( key ) and CCP_ASSERT( p ) are compiled out of the release build.
      const key = this.GetKey(i);
      returnValue[i] = this.Subscript(key);
    }

    return returnValue;
  }

  /**
   * `AssignTo( other, copier )`: empties `other`, then gives it a copy of each object, skipping one the copier fails.
   *
   * Carbon: BlueDict::AssignTo (blueexposure/include/BlueDict.h:334-357)
   *
   * @adapted the copy is `ICopier.CopyTo`'s return value, null when it fails, where Carbon's writes it through an
   *   output pointer and returns a bool
   * @param {BlueDict} other The destination, of this class.
   * @param {import("./interfaces/ICopier.js").ICopier} copier The copier.
   * @returns {boolean} True.
   */
  AssignTo(other, copier)
  {
    const dest = other;

    dest.clear();

    for (const i of this._entries)
    {
      const tmp = copier.CopyTo(i[1], null);
      if (tmp === null)
      {
        continue;
      }
      // There's no reference counting internal to a BlueDict
      // so allow it to 'steal' the first reference we just got back
      dest.insert([ i[0], tmp ]);
    }

    return true;
  }
}
