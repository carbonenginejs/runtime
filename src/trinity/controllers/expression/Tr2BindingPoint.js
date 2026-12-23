// Source: trinity/trinity/Controllers/Tr2BindingPoint.h
// Source: trinity/trinity/Controllers/Tr2BindingPoint.cpp
import { beMapMemberOffset } from "#exposure/blueUtil";
import { blue, BlueClasses, IList, INotify } from "#blue";
import { meta, type } from "#schema";
import { VARTYPE } from "#consts/blue";
import { ClassInfo } from "#exposure/ClassInfo";



/** Component offsets of a one-letter swizzle (cpp:411-431). */
const SWIZZLE_OFFSETS = { x: 0, r: 0, y: 1, g: 1, z: 2, b: 2, w: 3, a: 3 };

/**
 * Resolves an authored `path`/`attribute` pair against named root objects to
 * one float, double, bool or float-array member, optionally one component of
 * it, and writes or reads it. A plain native helper embedded in the value
 * actions; it has no Blue exposure of its own.
 *
 * @carbon
 */
@meta.define({
  notOwned: [
    "object"
  ],
  name: "Tr2BindingPoint"
})
export class Tr2BindingPoint
{
  // Carbon gives Tr2BindingPoint no exposure block and no INotify: it is a plain class. Each owner maps these members
  // as its own rows, READWRITE|PERSIST|NOTIFY on the owner, which is the INotify that is told
  // (Tr2ActionSetValue_Blue.cpp:18-20, Tr2ActionAnimateValue_Blue.cpp:19-21). So NOTIFY is not on these.

  /**
   * m_path: a reference from one of the roots, or empty to use `object`.
   *
   * @carbon
   */
  @type.string
  path = "";

  /**
   * m_object: the destination object when `path` is empty.
   *
   * @carbon
   */
  @type.object.ref("IRoot")
  object = null;

  /**
   * m_attribute: the member name, optionally with a one-letter swizzle (`color.a`).
   *
   * @carbon
   */
  @type.string
  attribute = "";

  /**
   * m_resolvedObject: the object `path` resolved to.
   *
   * @carbon
   */
  _resolvedObject = null;

  /**
   * m_notifyPtr: the destination object as INotify, or null.
   *
   * @carbon
   */
  _notifyPtr = null;

  /** The destination object whose member `_entry` describes (m_destination's owner). */
  _destinationObject = null;

  /**
   * m_entry: the destination member's schema declaration.
   *
   * @carbon
   */
  _entry = null;

  /**
   * m_entryOffset: the component written, or -1 for every component.
   *
   * @carbon
   */
  _entryOffset = -1;

  /**
   * m_arraySize: the component count of a float-array destination.
   *
   * @carbon
   */
  _arraySize = 0;

  /**
   * Carbon Link (cpp:281-293): unlink, then bind `object` when there is no
   * path, otherwise the object the path resolves to.
   *
   * @implemented
   * @param {Array<[string, object]>} roots Named roots, as a controller's GetBindingPathRoots.
   * @carbon
   */
  Link(roots)
  {
    this.Unlink();
    if (!this.path)
    {
      this.SetDestination(this.object, this.attribute);
    }
    else
    {
      this._resolvedObject = Tr2BindingPoint.ResolvePath(this.path, roots);
      this.SetDestination(this._resolvedObject, this.attribute);
    }
  }

  /**
   * Carbon Unlink (cpp:295-303).
   *
   * @implemented
   * @carbon
   */
  Unlink()
  {
    this._entry = null;
    this._destinationObject = null;
    this._resolvedObject = null;
    this._notifyPtr = null;
    this._entryOffset = -1;
    this._arraySize = 0;
  }

  /**
   * Carbon IsValid (cpp:305-308).
   *
   * @implemented
   * @returns {boolean} Whether a destination is bound.
   * @carbon
   */
  IsValid()
  {
    return this._entry !== null && this.GetBoundObject() !== null;
  }

  /**
   * Carbon SetValue (cpp:310-360): write the float into the destination - all
   * components of a float or double array, or the swizzled one - then tell the object
   * through OnModified when it is an INotify.
   *
   * @adapted OnModified receives the member's exposed name; Carbon passes the
   *   member's storage address, which INotify implementations match by member.
   * @param {number} value The value; stored as a C++ float first.
   * @returns {void}
   * @carbon
   */
  SetValue(value)
  {
    if (!this.IsValid()) return;
    const float = Math.fround(Number(value));
    const type = this._entry.type;
    if (type === VARTYPE.BOOL)
    {
      beMapMemberOffset(this._destinationObject, this._entry)[this._entry.slot] = float !== 0;
    }
    else if (type === VARTYPE.FLOAT || type === VARTYPE.DOUBLE)
    {
      beMapMemberOffset(this._destinationObject, this._entry)[this._entry.slot] = float;
    }
    else if (type === VARTYPE.FLOATARRAY || type === VARTYPE.DOUBLEARRAY)
    {
      const components = beMapMemberOffset(this._destinationObject, this._entry)[this._entry.slot];
      if (this._entryOffset === -1)
      {
        for (let i = 0; i < this._arraySize; i++) components[i] = float;
      }
      else
      {
        components[this._entryOffset] = float;
      }
    }
    else return;
    if (this._notifyPtr) this._notifyPtr.OnModified(this._entry.key);
  }

  /**
   * Carbon GetValue (cpp:362-389).
   *
   * @adapted returns the value, or null where Carbon returns false.
   * @returns {number|null} The destination value as a float.
   * @carbon
   */
  GetValue()
  {
    if (!this.IsValid()) return null;
    const type = this._entry.type;
    const value = beMapMemberOffset(this._destinationObject, this._entry)[this._entry.slot];
    if (type === VARTYPE.BOOL) return value ? 1 : 0;
    if (type === VARTYPE.FLOAT || type === VARTYPE.DOUBLE) return Math.fround(value);
    if (type === VARTYPE.FLOATARRAY || type === VARTYPE.DOUBLEARRAY) return Math.fround(value[Math.max(this._entryOffset, 0)]);
    return null;
  }

  /**
   * Carbon GetBoundObject (cpp:481-488).
   *
   * @implemented
   * @returns {object|null} The resolved object, else the authored one.
   * @carbon
   */
  GetBoundObject()
  {
    return this._resolvedObject ?? this.object;
  }

  /**
   * Carbon SetDestination (cpp:391-479): split an optional one-letter swizzle,
   * find the stored member, admit only FLOAT, DOUBLE, BOOL and float/double arrays
   * (a swizzle only on an array, inside its size), and take the object as
   * INotify through Blue's silent cast.
   *
   * @implemented
   * @param {object|null} object The destination object.
   * @param {string} attribute Member name with an optional `.x` swizzle.
   * @returns {boolean} Whether a destination was bound.
   * @carbon
   */
  SetDestination(object, attribute)
  {
    this._entry = null;
    this._destinationObject = null;
    this._entryOffset = -1;
    this._notifyPtr = null;
    this._arraySize = 0;

    let name = attribute;
    let entryOffset = -1;
    const dot = attribute.indexOf(".");
    if (dot !== -1)
    {
      name = attribute.slice(0, dot);
      const swizzle = attribute.slice(dot + 1);
      if (swizzle.length !== 1 || !Object.hasOwn(SWIZZLE_OFFSETS, swizzle)) return false;
      entryOffset = SWIZZLE_OFFSETS[swizzle];
    }

    const entry = Tr2BindingPoint._FindEntry(object, name);
    if (!entry) return false;
    let arraySize = 0;
    switch (entry.type)
    {
      case VARTYPE.FLOAT:
      case VARTYPE.DOUBLE:
      case VARTYPE.BOOL:
        if (entryOffset !== -1) return false;
        break;
      case VARTYPE.FLOATARRAY:
        arraySize = entry.GetFloatArraySize();
        if (entryOffset >= arraySize) return false;
        break;
      case VARTYPE.DOUBLEARRAY:
        arraySize = entry.GetDoubleArraySize();
        if (entryOffset >= arraySize) return false;
        break;
      default: return false;
    }

    this._entry = entry;
    this._destinationObject = object;
    this._entryOffset = entryOffset;
    this._arraySize = arraySize;
    this._notifyPtr = blue.classes.QueryThisInterface(object, INotify, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    return true;
  }

  /**
   * Carbon ResolveReference (cpp:213-267), exposed as ResolveObjectPath
   * (cpp:491-506): a root name, then any run of `.member`, `[index]` and
   * `["name"]` steps. A failed step resolves to null.
   *
   * @implemented
   * @param {string} path The reference.
   * @param {Array<[string, object]>} roots Named roots.
   * @returns {object|null} The object the path names.
   */
  static ResolvePath(path, roots)
  {
    if (!path) return null;
    const rootEnd = Tr2BindingPoint._MatchRoot(path, 0);
    if (rootEnd === 0) return null;
    const rootName = path.slice(0, rootEnd);
    const found = roots.find(([ name ]) => name === rootName);
    if (!found) return null;
    let object = found[1];

    let start = rootEnd;
    while (start < path.length)
    {
      let end = Tr2BindingPoint._MatchProperty(path, start);
      if (end !== start)
      {
        object = Tr2BindingPoint._GetIRootAttribute(object, path.slice(start + 1, end));
        start = end;
        continue;
      }
      end = Tr2BindingPoint._MatchNumericIndex(path, start);
      if (end !== start)
      {
        // std::atoi: an optional sign then digits; "[]" and "[-]" read as 0.
        const index = Number.parseInt(path.slice(start + 1, end - 1), 10) || 0;
        object = Tr2BindingPoint._GetListElementAt(object, index);
        start = end;
        continue;
      }
      end = Tr2BindingPoint._MatchNameIndex(path, start);
      if (end !== start)
      {
        object = Tr2BindingPoint._GetListElementNamed(object, path.slice(start + 2, end - 2));
        start = end;
        continue;
      }
      return null;
    }
    return object ?? null;
  }

  /**
   * Finds the row of a name along the object's exposure chain: its class's
   * own table, then each parent's, the first row with no getter and the name.
   * Carbon: FindEntry (trinity/trinity/Controllers/Tr2BindingPoint.cpp:9-29)
   *
   * @adapted No byte offset is accumulated: the row's JavaScript key locates the member. Only Carbon's rows (origin BLUE) are searched, as Carbon's table holds only its own.
   * @param {object|null} object The object whose class is searched.
   * @param {string} name The exposed member name.
   * @returns {import("#exposure/VarEntry").VarEntry|null} The row, or null.
   */
  static _FindEntry(object, name)
  {
    if (!object)
    {
      return null;
    }
    // Loop over all entries - this double loop covers chaining
    for (let type = ClassInfo.findNearest(object.constructor); type; type = type.parentClassInfo)
    {
      for (const entry of type.memberTable)
      {
        if (entry.origin === ClassInfo.Origin.BLUE && !entry.getProperty && entry.name === name)
        {
          return entry;
        }
      }
    }
    return null;
  }

  /**
   * Carbon GetIRootAttribute (cpp:31-50): an IROOT or IROOTPTR member's object.
   * @adapted A row's holder/slot replaces its byte address; JavaScript members have no mSize guard.
   * @param {object|null} object The member's owner.
   * @param {string} name The member name.
   * @returns {object|null} The held object, or null when the member is absent or not an object.
   */
  static _GetIRootAttribute(object, name)
  {
    const entry = Tr2BindingPoint._FindEntry(object, name);
    if (!entry || (entry.type !== VARTYPE.IROOT && entry.type !== VARTYPE.IROOTPTR)) return null;
    return beMapMemberOffset(object, entry)[entry.slot] ?? null;
  }

  /**
   * Carbon GetStringAttribute (cpp:52-76): reads the admitted narrow-string storage types.
   * @adapted Returns the string, or null for Carbon's false result, instead of writing an output argument.
   * @param {object|null} object The member's owner.
   * @param {string} name The member name.
   * @returns {string|null} The string, or null for an absent or unsupported member.
   */
  static _GetStringAttribute(object, name)
  {
    const entry = Tr2BindingPoint._FindEntry(object, name);
    if (!entry) return null;
    switch (entry.type)
    {
      case VARTYPE.CHARARRAY:
      case VARTYPE.CSTRING:
      case VARTYPE.STDSTRING:
      case VARTYPE.SHAREDSTRING:
        return beMapMemberOffset(object, entry)[entry.slot];
      default: return null;
    }
  }

  /**
   * The object as a list, by Blue's silent IList cast (cpp:80, :96).
   *
   * Adapted: a plain array counts as a list until every Carbon BlueList
   * member is a BlueList.
   *
   * @param {*} object The object.
   * @returns {Array|object|null} The array, the object's IList interface, or null.
   */
  static _AsList(object)
  {
    if (Array.isArray(object)) return object;
    if (!object || typeof object !== "object") return null;
    return blue.classes.QueryThisInterface(object, IList, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
  }

  /**
   * Carbon GetListElement by index (cpp:78-92); negative counts from the end.
   *
   * @param {*} object The list.
   * @param {number} index The element's index; negative counts from the end.
   * @returns {*} The element, or null when the object is not a list or the index is out of range.
   */
  static _GetListElementAt(object, index)
  {
    const list = Tr2BindingPoint._AsList(object);
    if (!list) return null;
    const size = list.length;
    if (index < 0) index += size;
    return index >= 0 && index < size ? list[index] ?? null : null;
  }

  /**
   * Carbon GetListElement by name (cpp:94-110): the first element whose `name` matches.
   *
   * @param {*} object The list.
   * @param {string} name The element's name.
   * @returns {*} The element, or null.
   */
  static _GetListElementNamed(object, name)
  {
    const list = Tr2BindingPoint._AsList(object);
    if (!list) return null;
    for (const element of list)
    {
      if (Tr2BindingPoint._GetStringAttribute(element, "name") === name) return element;
    }
    return null;
  }

  /**
   * Carbon MatchRoot (cpp:122-137): a letter or `_`, then letters, digits or `_`.
   *
   * @param {string} path The binding path.
   * @param {number} index Where matching starts.
   * @returns {number} The index past the name, or index when no name starts there.
   */
  static _MatchRoot(path, index)
  {
    if (!/[A-Za-z_]/.test(path[index] ?? "")) return index;
    index++;
    while (/[A-Za-z0-9_]/.test(path[index] ?? "")) index++;
    return index;
  }

  /**
   * Carbon MatchProperty (cpp:139-147): `.` then a root-shaped name.
   *
   * @param {string} path The binding path.
   * @param {number} index Where matching starts.
   * @returns {number} The index past the match, or index when there is no `.` there.
   */
  static _MatchProperty(path, index)
  {
    if (path[index] !== ".") return index;
    return Tr2BindingPoint._MatchRoot(path, index + 1);
  }

  /**
   * Carbon MatchNumericIndex (cpp:149-177): `[`, an optional `-`, digits, `]`.
   *
   * @param {string} path The binding path.
   * @param {number} start Where matching starts.
   * @returns {number} The index past the `]`, or start when there is no match.
   */
  static _MatchNumericIndex(path, start)
  {
    if (path[start] !== "[") return start;
    let index = start + 1;
    if (path[index] === "-") index++;
    while (/[0-9]/.test(path[index] ?? "")) index++;
    return path[index] === "]" ? index + 1 : start;
  }

  /**
   * Carbon MatchNameIndex (cpp:179-211): `["`, any text without `"`, `"]`.
   *
   * @param {string} path The binding path.
   * @param {number} start Where matching starts.
   * @returns {number} The index past the `"]`, or start when there is no match.
   */
  static _MatchNameIndex(path, start)
  {
    if (path[start] !== "[" || path[start + 1] !== "\"") return start;
    const close = path.indexOf("\"", start + 2);
    if (close === -1) return start;
    return path[close + 1] === "]" ? close + 2 : start;
  }
}
