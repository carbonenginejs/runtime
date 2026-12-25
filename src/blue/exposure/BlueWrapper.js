// Source: blueexposure/BluePyWrap.h:24-255 (BlueWrapper)
// Source: blueexposure/BluePyWrap.cpp:27-1060, 1172-1790 (BlueWrapper, BlueWrapObjectForPython, BlueUnwrapObjectFromPython)
// Source: blueexposure/BluePyWrap.cpp:1062-1092 (BlueConvertValueToPython, BlueConvertValueFromPython)
// Source: blueexposure/BlueVariable.cpp:117-1080 (the ConvertToPython and ConvertFromPython arms)
// Source: blueexposure/include/BluePythonObject.h:21-33 (BluePythonObject)
//
// Carbon's wrapper: how Python reaches a Blue object. One wrapper per object, found through the object's lock data;
// attribute reads and writes go through the class's run-time type information and its member rows, with each value
// converted by its row's type; a wrapped list is read and changed through IList, so its owner is told; and Blue
// calls the wrapper's Destroy when its object dies.
//
// What JavaScript changes, at every site below:
// - The host is JavaScript, not Python. A Python error set beside a failure return is a thrown error carrying
//   Carbon's message: TypeError for Python's TypeError and AttributeError, RangeError for IndexError, Error for
//   RuntimeError and KeyError. A deleted attribute or item (Python passes NULL) is `undefined`; None is `null`.
// - Nothing counts references. Carbon's wrapper Locks its object and Python frees the wrapper when its last user
//   drops it (PyDestroy); JavaScript tells neither, so the wrapper locks nothing and PyDestroy is called by whoever
//   releases it. A wrapper is never pooled for reuse: one released could still be held.
// - Lock data is the object's graph state: `CjsGraphState.wrapper` is `BlueLockData::mWrapper`, so a second wrapper
//   for the same object is never made, and the wrapper is found from the object without a global set.
// - Python's own machinery has no counterpart: type objects, decos (`PythonKlass`), Python weak references to the
//   wrapper, tracebacks, address hashing and the numeric protocol.
import { BlueClasses } from "./BlueClasses.js";
import { BeClasses } from "./registry.js";
import { IList } from "./interfaces/IList.js";
import { IBlueStructureList } from "./interfaces/IBlueStructureList.js";
import { BlueStructureList } from "./BlueStructureList.js";
import { INotify } from "./interfaces/INotify.js";
import { IPythonMethods } from "./interfaces/IPythonMethods.js";
import { SliceList } from "./SliceList.js";
import { ClassInfo } from "./ClassInfo.js";
import { getRegisteredConstructor } from "./registry.js";
import { CjsGraphState } from "./graph/CjsGraphState.js";
import { EDITFLAGS, VARTYPE } from "./consts/index.js";
import { beMapMemberOffset } from "./blueUtil.js";
import * as CcpLog from "#logging";

const SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

/**
 * Carbon's `BlueWrapper`, with `BluePythonObject`, its base: a handle on one Blue object through which its exposed
 * members, methods and list items are read and written.
 *
 * It is the interface a UI or other consumer uses to read and change an object by exposed name, as Python does in
 * Carbon, without touching the object's internals: `PyGetAttr` and `PySetAttr` go through the class's member rows
 * and each row's type, a method by its exposed row, and a list through IList so its owner is told. Every hook keeps
 * Carbon's name.
 *
 * Made only by `BlueWrapper.create`, which returns the object's one wrapper. Not a graph object: it is never saved,
 * copied or walked.
 *
 * Carbon: BlueWrapper (blueexposure/BluePyWrap.h:35-255)
 * Carbon: BluePythonObject (blueexposure/include/BluePythonObject.h:21-24)
 * @carbon
 */
export class BlueWrapper
{

  /**
   * The wrapped object, or null once its wrapper is destroyed; Carbon's `BluePythonObject::mObj`.
   * @type {?object}
   */
  obj = null;

  /**
   * `mEnableTrace` (BluePyWrap.h:71, cpp:368): whether wrappers record Python tracebacks. Debug builds only.
   * @type {boolean}
   */
  static enableTrace = false;

  /**
   * `BlueWrapper(IRoot* obj)` (BluePyWrap.cpp:292-299): sets up the wrapper for `obj`.
   *
   * @adapted Carbon's is private and reached through the wrapper cache; use `BlueWrapper.create`, which keeps one
   *   wrapper per object.
   * @param {object} obj The object.
   */
  constructor(obj)
  {
    this.Init(obj);
  }

  /**
   * `Create(IRoot* object)` (BluePyWrap.cpp:131-186): the object's wrapper, made on the first ask. Carbon's free
   * `BlueWrapObjectForPython` (cpp:31-34) calls this and nothing else.
   *
   * @adapted The wrapper is found in the object's graph state, Carbon's lock data; every graph object can have one,
   *   so Carbon's `sWrappers` set for objects without lock data is not kept. The wrapper does not Lock its object.
   * @param {object} object The object.
   * @returns {BlueWrapper} Its one wrapper.
   */
  static create(object)
  {
    const ld = object.__cjs ??= new CjsGraphState();
    if (ld.wrapper !== null) return ld.wrapper;

    const wrap = BlueWrapper._getWrapper(object);
    wrap.IncType();
    wrap.TraceBack();
    ld.wrapper = wrap;
    return wrap;
  }

  /**
   * `GetIRoot(PyObject* obj)` (BluePyWrap.cpp:225-239): the object a wrapper holds, or null for anything that is not
   * a wrapper. Carbon's free `BlueUnwrapObjectFromPython` (cpp:36-39) calls this and nothing else.
   *
   * @adapted Carbon walks the Python type's bases to find its own; here the graph's one cast asks.
   * @param {*} obj A wrapper, or anything else.
   * @returns {?object} The wrapped object, or null.
   */
  static getIRoot(obj)
  {
    const wrap = BeClasses.DynamicCast(obj, BlueWrapper);
    return wrap === null ? null : wrap.Object();
  }

  /**
   * `InitPyType` (BluePyWrap.cpp:1094-1163): builds the Python type object.
   *
   * @notSupported JavaScript has no Python type object; the class is the type.
   * @returns {never}
   */
  static initPyType()
  {
    throw new TypeError("BlueWrapper.initPyType: JavaScript has no Python type object.");
  }

  /**
   * `ReleaseDeco(PythonKlass** ld)` (BluePyWrap.cpp:194-201): frees an object's Python deco.
   *
   * @notSupported Decos are Python classes attached to Blue objects; JavaScript has none.
   * @param {*} _ld The deco slot.
   * @returns {never}
   */
  static releaseDeco(_ld)
  {
    throw new TypeError("BlueWrapper.releaseDeco: JavaScript has no Python decos.");
  }

  /**
   * `ReleaseAllDecos` (BluePyWrap.cpp:209-219): frees every Python deco.
   *
   * @notSupported Decos are Python classes attached to Blue objects; JavaScript has none.
   * @returns {never}
   */
  static releaseAllDecos()
  {
    throw new TypeError("BlueWrapper.releaseAllDecos: JavaScript has no Python decos.");
  }

  /**
   * `GetWrapperList` (BluePyWrap.cpp:245-261): every live wrapper, from `sWrappers`.
   *
   * @notImplemented The wrappers are found through each object's state and no set of them is kept; a list of live
   *   wrappers for leak tracking is still to be decided.
   * @returns {never}
   */
  static getWrapperList()
  {
    throw new Error("BlueWrapper.getWrapperList: no set of live wrappers is kept yet.");
  }

  /**
   * `Shutdown` (BluePyWrap.cpp:267-280): empties the wrapper cache, the deco set and the wrapper set.
   *
   * @adapted None of the three is kept here, so there is nothing to clear.
   * @returns {void}
   */
  static shutdown()
  {
  }

  /**
   * `InitializeStandardTypeObject` (BluePyWrap.cpp:1790-1794): fills in a standard Python type object's slots.
   *
   * @notSupported JavaScript has no Python type object; each protocol is a method here.
   * @param {*} _pyType The type object.
   * @param {string} _name Its name.
   * @returns {never}
   */
  static initializeStandardTypeObject(_pyType, _name)
  {
    throw new TypeError("BlueWrapper.initializeStandardTypeObject: JavaScript has no Python type object.");
  }

  /**
   * `InitializeNumericTypeObject` (BluePyWrap.cpp:1796-1841): fills in a Python type object's numeric slots.
   *
   * @notSupported JavaScript has no Python type object; each protocol is a method here.
   * @param {*} _pyType The type object.
   * @param {string} _name Its name.
   * @returns {never}
   */
  static initializeNumericTypeObject(_pyType, _name)
  {
    throw new TypeError("BlueWrapper.initializeNumericTypeObject: JavaScript has no Python type object.");
  }

  /**
   * `InitializeDictTypeObject` (BluePyWrap.cpp:1843-1868): fills in a Python type object's mapping slots.
   *
   * @notSupported JavaScript has no Python type object; each protocol is a method here.
   * @param {*} _pyType The type object.
   * @param {string} _name Its name.
   * @returns {never}
   */
  static initializeDictTypeObject(_pyType, _name)
  {
    throw new TypeError("BlueWrapper.initializeDictTypeObject: JavaScript has no Python type object.");
  }

  /**
   * `InitializeListTypeObject` (BluePyWrap.cpp:1870-1896): fills in a Python type object's sequence slots.
   *
   * @notSupported JavaScript has no Python type object; each protocol is a method here.
   * @param {*} _pyType The type object.
   * @param {string} _name Its name.
   * @returns {never}
   */
  static initializeListTypeObject(_pyType, _name)
  {
    throw new TypeError("BlueWrapper.initializeListTypeObject: JavaScript has no Python type object.");
  }

  /**
   * `InitializeStructureListTypeObject` (BluePyWrap.cpp:1898-1916): fills in a structure list's Python type object slots.
   *
   * @notSupported JavaScript has no Python type object; each protocol is a method here.
   * @param {*} _pyType The type object.
   * @param {string} _name Its name.
   * @returns {never}
   */
  static initializeStructureListTypeObject(_pyType, _name)
  {
    throw new TypeError("BlueWrapper.initializeStructureListTypeObject: JavaScript has no Python type object.");
  }

  /**
   * `InitializeTypeObjectCommon` (BluePyWrap.cpp:1918-1926): fills in the slots every Python type object of a wrapper shares.
   *
   * @notSupported JavaScript has no Python type object; each protocol is a method here.
   * @param {*} _pyType The type object.
   * @param {string} _name Its name.
   * @returns {never}
   */
  static initializeTypeObjectCommon(_pyType, _name)
  {
    throw new TypeError("BlueWrapper.initializeTypeObjectCommon: JavaScript has no Python type object.");
  }

  /**
   * `GetWrapper(IRoot* obj, PyTypeObject* type)` (BluePyWrap.cpp:101-113): a wrapper from the cache, or a new one.
   *
   * @adapted Always a new one: the cache reuses a wrapper Python has freed, and JavaScript cannot tell that nobody
   *   holds a wrapper. There is no Python type to pass, and no Python weak-reference list to prepare (PyPrepare).
   * @param {object} obj The object.
   * @returns {BlueWrapper} A new wrapper.
   */
  static _getWrapper(obj)
  {
    return new BlueWrapper(obj);
  }

  /**
   * `BlueConvertValueToPython(entry, value)` (BluePyWrap.cpp:1062-1072): a member's value, converted by its row's
   * type: a number, string or boolean as stored, a float array as a new plain array, an object as its wrapper.
   *
   * @adapted Carbon takes the member's address (MapMember of its offset, BluePyWrap.cpp:696-697); JavaScript has
   *   none, so this takes the object and reads the row's slot in `beMapMemberOffset`'s holder: an element row's own
   *   element, not its whole array. Each arm is the type's `ConvertToPython` in BlueVariable.cpp, cited inline. A type with none
   *   throws Carbon's default error (cpp:123-127).
   * @param {import("./VarEntry.js").VarEntry} entry The member's row.
   * @param {object} object The object that holds the member.
   * @returns {*} The value.
   */
  static blueConvertValueToPython(entry, object)
  {
    const value = beMapMemberOffset(object, entry)[entry.slot];

    switch (entry.type)
    {
      // ConvertToPython<INVALID> (BlueVariable.cpp:142-146).
      case VARTYPE.INVALID:
        return null;

      case VARTYPE.LONG:
      case VARTYPE.ULONG:
      case VARTYPE.FLOAT:
      case VARTYPE.DOUBLE:
      case VARTYPE.BOOL:
      case VARTYPE.CHARARRAY:
      case VARTYPE.CSTRING:
      case VARTYPE.INT64:
      case VARTYPE.UINT64:
      case VARTYPE.REFERENCE:
      case VARTYPE.WCSTRING:
      case VARTYPE.WREFERENCE:
      case VARTYPE.STDSTRING:
      case VARTYPE.STDWSTRING:
      case VARTYPE.BYTE:
      case VARTYPE.SHORT:
      case VARTYPE.SHAREDSTRING:
      case VARTYPE.SHAREDSTRINGW:
      case VARTYPE.PYOBJECT:
      case VARTYPE.SCRIPTCALLBACK:
        return value;

      // ConvertToPython<PYOBJECTPTR> (BlueVariable.cpp:615-619): no member of ours holds one, so its variable throws.
      case VARTYPE.PYOBJECTPTR:
        return entry.variable.ConvertToValues(entry, value);

      // ConvertToPython<FLOATARRAY> (BlueVariable.cpp:766-769): a new sequence of the row's floats.
      case VARTYPE.FLOATARRAY:
        return Array.from(value);

      // ConvertToPython<IROOT> (BlueVariable.cpp:332-335), <IROOTPTR> (:403-414), <IROOTWEAKREF> (:853-865).
      case VARTYPE.IROOT:
      case VARTYPE.IROOTPTR:
      case VARTYPE.IROOTWEAKREF:
        return value === null ? null : BlueWrapper.create(value);

      default:
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "%s", "Error converting type from blue to python.");
        throw new TypeError("Error converting type from blue to python.");
    }
  }

  /**
   * `BlueConvertValueFromPython(var, value, v)` (BluePyWrap.cpp:1074-1088): writes a value into a member, converted
   * by its row's type; an object is given as its wrapper.
   *
   * @adapted Carbon takes the member's address; this takes the object and writes the row's slot in
   *   `beMapMemberOffset`'s holder, an element row's own element. A number, string,
   *   boolean or array goes through the row's BlueVariable (`ConvertFromValues`, Carbon's ConvertFromPython with
   *   its `BlueExtract*`), so one message stands for each arm's. A failure throws where Carbon returns
   *   false with a Python error set.
   * @param {import("./VarEntry.js").VarEntry} var_ The member's row.
   * @param {object} object The object that holds the member.
   * @param {*} v The value.
   * @returns {true}
   */
  static blueConvertValueFromPython(var_, object, v)
  {
    // The member's address (BluePyWrap.cpp:932): an element row's holder is its array.
    const holder = beMapMemberOffset(object, var_), slot = var_.slot;

    switch (var_.type)
    {
      case VARTYPE.LONG:
      case VARTYPE.ULONG:
      case VARTYPE.FLOAT:
      case VARTYPE.DOUBLE:
      case VARTYPE.BOOL:
      case VARTYPE.CHARARRAY:
      case VARTYPE.CSTRING:
      case VARTYPE.INT64:
      case VARTYPE.UINT64:
      case VARTYPE.REFERENCE:
      case VARTYPE.WCSTRING:
      case VARTYPE.WREFERENCE:
      case VARTYPE.FLOATARRAY:
      case VARTYPE.DOUBLEARRAY:
      case VARTYPE.INTARRAY:
      case VARTYPE.STDSTRING:
      case VARTYPE.STDWSTRING:
      case VARTYPE.BYTE:
      case VARTYPE.SHORT:
      case VARTYPE.SHAREDSTRING:
      case VARTYPE.SHAREDSTRINGW:
      {
        if (!var_.variable.ConvertFromValues(var_, holder, slot, v)) break;
        return true;
      }

      // ConvertFromPython<PYOBJECT> (BlueVariable.cpp:586-592), <SCRIPTCALLBACK> (:998-1002): the value is held as
      // given.
      case VARTYPE.PYOBJECT:
      case VARTYPE.SCRIPTCALLBACK:
        holder[slot] = v;
        return true;

      // ConvertFromPython<PYOBJECTPTR> (BlueVariable.cpp:606-613): no member of ours holds one, so its variable throws.
      case VARTYPE.PYOBJECTPTR:
        return var_.variable.ConvertFromValues(var_, holder, slot, v);

      // ConvertFromPython<IROOT> (BlueVariable.cpp:318-330): the wrapped object is copied into the member.
      case VARTYPE.IROOT:
      {
        const obj = BlueWrapper.getIRoot(v);
        if (obj === null) throw new TypeError("Value ain't IRoot object");
        if (BeClasses.CopyTo(obj, holder[slot]) === null) return BlueWrapper._ConvertFailed(var_, v);
        return true;
      }

      // ConvertFromPython<IROOTPTR> (BlueVariable.cpp:352-401) and <IROOTWEAKREF> (:817-851): None clears it; an
      // object must have the row's interface. The member takes the new object, as its Lock or interface query does,
      // and lets go of the old one, as its Unlock does: the desMan claims and releases, and a weak member does neither.
      case VARTYPE.IROOTPTR:
      case VARTYPE.IROOTWEAKREF:
      {
        const old = holder[slot];
        if (v === null)
        {
          if (old !== null) BeClasses.graph.desMan.ReleaseChild(var_, old);
          holder[slot] = null;
          return true;
        }

        const obj = BlueWrapper.getIRoot(v);
        if (obj === null) throw new TypeError(var_.type === VARTYPE.IROOTPTR ? "Value ain't IRoot object" : "Value is not an IRoot object");
        if (var_.iid && BeClasses.QueryThisInterface(obj, getRegisteredConstructor(var_.iid), obj.constructor) === null)
          throw new TypeError("value lacks the correct interface");

        if (var_.edgeKind !== "weak") BeClasses.graph.desMan.Claim(obj);
        if (old !== null && old !== obj) BeClasses.graph.desMan.ReleaseChild(var_, old);
        holder[slot] = obj;
        return true;
      }

      default:
        break;
    }

    return BlueWrapper._ConvertFailed(var_, v);
  }

  /**
   * The error `BlueConvertValueFromPython` sets when a conversion fails (BluePyWrap.cpp:1082-1086).
   *
   * @param {import("./VarEntry.js").VarEntry} var_ The member's row.
   * @param {*} v The value.
   * @returns {never}
   */
  static _ConvertFailed(var_, v)
  {
    throw new TypeError(`${var_.name} is type ${var_.type}, got ${v === null ? "None" : typeof v}`);
  }

  /**
   * `Init(IRoot* obj)` (BluePyWrap.cpp:301-304): holds the object.
   *
   * @adapted Carbon holds `BlueFinalIRoot(obj)`, the object's most derived IRoot; a JavaScript object is one
   *   object.
   * @param {object} obj The object.
   * @returns {void}
   */
  Init(obj)
  {
    this.obj = obj;
  }

  /**
   * `Lock` (BluePyWrap.cpp:323-326): adds a reference to the object.
   *
   * @notSupported Nothing counts references; a wrapper does not keep its object.
   * @returns {never}
   */
  Lock()
  {
    throw new TypeError("BlueWrapper.Lock: nothing counts references.");
  }

  /**
   * `Unlock` (BluePyWrap.cpp:332-335): drops the reference Lock added.
   *
   * @notSupported Nothing counts references; a wrapper does not keep its object.
   * @returns {never}
   */
  Unlock()
  {
    throw new TypeError("BlueWrapper.Unlock: nothing counts references.");
  }

  /**
   * `operator<` (BluePyWrap.cpp:341-344): orders wrappers by object address, for `sWrappers`.
   *
   * @renamed operator<
   * @notSupported JavaScript has no object addresses to order by.
   * @param {BlueWrapper} _y The other wrapper.
   * @returns {never}
   */
  LessThan(_y)
  {
    throw new TypeError("BlueWrapper.LessThan: JavaScript has no object addresses to order by.");
  }

  /**
   * `IncType` (BluePyWrap.cpp:348-365): counts wrappers per class, in debug builds.
   *
   * @implemented The release build's body (cpp:364), which is empty.
   * @returns {void}
   */
  IncType()
  {
  }

  /**
   * `DecType` (BluePyWrap.cpp:356-365): the count IncType adds to, in debug builds.
   *
   * @implemented The release build's body (cpp:365), which is empty.
   * @returns {void}
   */
  DecType()
  {
  }

  /**
   * `TraceBack` (BluePyWrap.cpp:441-477): records where the wrapper was made, in debug builds.
   *
   * @implemented The release build's body (cpp:472-475), which is empty.
   * @returns {void}
   */
  TraceBack()
  {
  }

  /**
   * `PyPrepare` (BluePyWrap.cpp:371-374): clears the Python weak-reference list.
   *
   * @notSupported JavaScript has no Python weak references to a wrapper.
   * @returns {never}
   */
  PyPrepare()
  {
    throw new TypeError("BlueWrapper.PyPrepare: JavaScript has no Python weak references.");
  }

  /**
   * `PyUnprepare` (BluePyWrap.cpp:377-381): clears the Python weak references to the wrapper.
   *
   * @notSupported JavaScript has no Python weak references to a wrapper.
   * @returns {never}
   */
  PyUnprepare()
  {
    throw new TypeError("BlueWrapper.PyUnprepare: JavaScript has no Python weak references.");
  }

  /**
   * `GetNumeric` (BluePyWrap.cpp:384-388): the object's `IPythonNumeric`.
   *
   * @notSupported JavaScript has no operator overloading, so the numeric protocol has nothing to serve.
   * @returns {never}
   */
  GetNumeric()
  {
    throw new TypeError("BlueWrapper.GetNumeric: JavaScript has no numeric protocol.");
  }

  /**
   * `GetSequence` (BluePyWrap.cpp:391-395): the object as an IList, or null.
   *
   * @adapted Carbon's `dynamic_cast`; here Blue's interface query, which a list answers through its exposure table.
   * @returns {?IList} The list, or null.
   */
  GetSequence()
  {
    const obj = this.Object();
    return BeClasses.QueryThisInterface(obj, IList, obj.constructor, SILENT);
  }

  /**
   * `GetPyMethods` (BluePyWrap.cpp:398-402): the object as an IPythonMethods, or null.
   *
   * @adapted Carbon's `dynamic_cast`; here Blue's interface query.
   * @returns {?IPythonMethods} The object, or null.
   */
  GetPyMethods()
  {
    const obj = this.Object();
    return BeClasses.QueryThisInterface(obj, IPythonMethods, obj.constructor, SILENT);
  }

  /**
   * `Object` (BluePyWrap.cpp:405-408): the wrapped object.
   *
   * @implemented
   * @returns {?object} The object, or null once destroyed.
   */
  Object()
  {
    return this.obj;
  }

  /**
   * `CheckObjPtr` (BluePyWrap.cpp:412-420): the wrapped object, or an error when there is none.
   *
   * @adapted Throws where Carbon sets a Python RuntimeError and returns null.
   * @returns {object} The object.
   */
  CheckObjPtr()
  {
    const result = this.Object();
    if (result === null) throw new Error("The Blue object is no longer valid, i.e. NULL");
    return result;
  }

  /**
   * `LD` (BluePyWrap.cpp:423-427): the object's lock data, or null.
   *
   * @adapted The lock data is the object's graph state, null until something needs it.
   * @returns {?import("./graph/CjsGraphState.js").CjsGraphState} The state, or null.
   */
  LD()
  {
    return this.obj.__cjs;
  }

  /**
   * `MapMember(ssize_t fulloffset)` (BluePyWrap.cpp:431-435): the member at a byte offset from the object.
   *
   * @notSupported A JavaScript member has no offset; it is reached by its row's key.
   * @param {number} _fulloffset The offset.
   * @returns {never}
   */
  MapMember(_fulloffset)
  {
    throw new TypeError("BlueWrapper.MapMember: a JavaScript member has no offset; use its row's key.");
  }

  /**
   * `Type` (BluePyWrap.h:117): the object's class information.
   *
   * @adapted Read from the class-info store, as IRoot's `ClassType` reads it, so an object of a class that does
   *   not extend IRoot answers too.
   * @returns {ClassInfo} The class information.
   */
  Type()
  {
    return ClassInfo.exposeToBlue(this.Object().constructor);
  }

  /**
   * `NotSequence` (BluePyWrap.cpp:479-484): the error for a list operation on an object that is not a list.
   *
   * @adapted Throws the TypeError Carbon sets.
   * @returns {never}
   */
  NotSequence()
  {
    throw new TypeError(`Object of type '${this.Type().classId}' is not a list or dictionary`);
  }

  /**
   * `PyDestroy` (BluePyWrap.cpp:524-544): the wrapper's last user let it go. The object's IPythonMethods is told,
   * and the object no longer has a wrapper; the object itself is not ended.
   *
   * @adapted Python calls Carbon's when the wrapper's count reaches zero; JavaScript cannot see that, so whoever
   *   releases the wrapper calls this. The wrapper then holds nothing, as Carbon's returns to the cache: nothing
   *   Locked the object, and there is no set or cache to update.
   * @returns {void}
   */
  PyDestroy()
  {
    const methods = this.GetPyMethods();
    if (methods !== null) methods.Destroy();

    const ld = this.LD();
    if (ld !== null) ld.wrapper = null;

    this.DecType();
    this.obj = null;
  }

  /**
   * `Destroy` (BluePyWrap.cpp:551-564): the object is dying, so the wrapper lets it go. Carbon's Blue calls it
   * when the object is freed (`BlueInternalFreeObject`, BlueClasses.cpp:707-723), and clears the lock data's
   * wrapper itself.
   *
   * @adapted Carbon stops the process if Python still holds the wrapper and then returns it to the cache; a
   *   JavaScript user may well still hold it, so the wrapper is kept and holds nothing, and every later use says
   *   the object is no longer valid.
   * @returns {void}
   */
  Destroy()
  {
    this.obj = null;
  }

  /**
   * `PyGetAttr(const char* name)` (BluePyWrap.cpp:567-744): an attribute of the object. In order: the object's
   * IPythonMethods; the special names; an exposed member, converted by its row, or a property's getter; an
   * exposed method, bound to the object; the object's `__getattr__` method.
   *
   * @adapted There are no decos, so the `_parent_` prefix only strips itself and the deco steps are skipped. A method
   *   comes back as the object's own JavaScript method bound to it, and its arguments and result pass unconverted.
   *   `__bluetype__` is the class name: JavaScript classes carry no module. `__iroot__` is the object itself.
   *   `__dotrace__` exists only in debug builds and is not served.
   * @param {string} name The attribute name.
   * @returns {*} The value.
   */
  PyGetAttr(name)
  {
    const obj = this.CheckObjPtr();
    if (name.startsWith("_parent_")) name = name.slice(8);

    const methods = this.GetPyMethods();
    if (methods !== null)
    {
      const retval = methods.GetAttr(name);
      if (retval !== null) return retval;
    }

    if (name[0] === "_")
    {
      if (name === "__doc__") return this.Type().description ?? "";
      if (name === "__typename__") return this.Type().classId;
      if (name === "__class__") return BlueWrapper;
      if (name === "__bluetype__") return this.Type().classId;
      if (name === "__iroot__") return obj;
      if (name === "__dict__")
      {
        const dict = { __doc__: null, __typename__: null, __bluetype__: null, __iroot__: null };
        for (let type = this.Type(); type; type = type.parentClassInfo)
        {
          // BluePyWrap.cpp:653-664: every row of Carbon's tables not HIDDEN; ours are not in them.
          for (const entry of type.memberTable)
          {
            if (entry.origin !== ClassInfo.Origin.BLUE || (entry.editFlags & EDITFLAGS.HIDDEN)) continue;
            dict[entry.name] = null;
          }
        }
        return dict;
      }
    }

    const rtti = BeClasses.GetRtti(this.Type());

    let val = rtti.FindAttribute(name);
    if (val !== null)
    {
      if (val.var !== null) return BlueWrapper.blueConvertValueToPython(val.var, obj);

      if (!(val.pyProperty.editFlags & EDITFLAGS.READ)) throw new TypeError(`Python property '${name}' is not gettable`);
      return val.pyProperty.getProperty.call(obj);
    }

    val = rtti.FindMethod(name);
    if (val !== null) return obj[val.pyMethod.key].bind(obj);

    val = rtti.FindMethod("__getattr__");
    if (val !== null) return obj[val.pyMethod.key](name);

    throw new TypeError(name);
  }

  /**
   * `PySetAttr(const char* name, PyObject* v)` (BluePyWrap.cpp:747-983): sets an attribute of the object, or deletes
   * it when `v` is undefined. In order: the object's IPythonMethods; an exposed member, which must be writable,
   * converted by its row and then, for a NOTIFY member, the object's `OnModified`; a property's setter; for a name
   * the object does not expose, its `__setattr__` or `__delattr__` method.
   *
   * @adapted There are no decos: `__klass__` takes Carbon's branch for an object without lock data, and the
   *   `_parent_` and `_nosetattr_` prefixes only strip themselves. A failure throws where Carbon returns -1. An object
   *   that is gone throws, where Carbon sets the error and returns 0 (cpp:776-779).
   * @param {string} name The attribute name.
   * @param {*} v The value, or undefined to delete.
   * @returns {void}
   */
  PySetAttr(name, v)
  {
    if (name.startsWith("_parent_")) name = name.slice(8);
    if (name.startsWith("_nosetattr_")) name = name.slice(11);

    const obj = this.CheckObjPtr();

    const methods = this.GetPyMethods();
    if (methods !== null && methods.SetAttr(name, v) === true) return;

    if (name === "__klass__" && v !== undefined)
      throw new TypeError("Can't set attribute __klass__ on a automatic blue object");

    const rtti = BeClasses.GetRtti(this.Type());
    const rttiValue = rtti.FindAttribute(name);

    if (rttiValue === null)
    {
      const val = rtti.FindMethod(v !== undefined ? "__setattr__" : "__delattr__");
      if (val !== null)
      {
        if (v !== undefined) obj[val.pyMethod.key](name, v);
        else obj[val.pyMethod.key](name);
        return;
      }
      throw new TypeError(name);
    }

    if (v === undefined) throw new TypeError(`Can't delete blue attribute ${name}`);

    if (rttiValue.var !== null)
    {
      const var_ = rttiValue.var;
      if ((var_.editFlags & EDITFLAGS.WRITE) === 0) throw new TypeError(`Python property '${name}' is read-only`);

      BlueWrapper.blueConvertValueFromPython(var_, obj, v);

      if (var_.editFlags & EDITFLAGS.NOTIFY)
      {
        const notify = BeClasses.QueryThisInterface(obj, INotify, obj.constructor, SILENT);
        if (notify !== null && notify.OnModified(var_.key) === false) throw new TypeError(name);
      }
      return;
    }

    const f = rttiValue.pyProperty.setProperty;
    if (f === null) throw new TypeError(`Python property '${name}' is not settable`);
    f.call(obj, v);
  }

  /**
   * `PyCompare(PyObject* other, int op)` (BluePyWrap.cpp:985-1006): whether two wrappers hold the same object.
   * Only equality is defined.
   *
   * @adapted `op` is Python's rich-comparison code; 2 is `Py_EQ`. A failure throws.
   * @param {BlueWrapper} other The other wrapper.
   * @param {number} op Python's comparison code.
   * @returns {boolean} True when both hold the same object.
   */
  PyCompare(other, op)
  {
    const ptr = BlueWrapper.getIRoot(other);
    if (ptr === null) throw new TypeError("bad argument type for built-in operation");
    if (op === 2) return this.Object() === ptr;
    throw new TypeError(`${op} comparison operator not implement for object of type BlueWrapper`);
  }

  /**
   * `PyRepr` (BluePyWrap.cpp:1009-1042): the object's `__repr__`, else its IPythonMethods' `Repr`, else
   * `<BlueWrapper: Name>`.
   *
   * @adapted The text has no address or module, which JavaScript does not have, and no deco part.
   * @returns {string} The text.
   */
  PyRepr()
  {
    const obj = this.CheckObjPtr();

    const repr = BeClasses.GetRtti(this.Type()).FindMethod("__repr__");
    if (repr !== null && repr.pyMethod !== null) return obj[repr.pyMethod.key]();

    const methods = this.GetPyMethods();
    if (methods !== null)
    {
      const app = methods.Repr();
      if (app !== null) return app;
    }

    return `<BlueWrapper: ${this.Type().classId}>`;
  }

  /**
   * `PyHash` (BluePyWrap.cpp:1045-1049): a hash of the object's address.
   *
   * @notSupported JavaScript has no addresses; a Map or Set keys the wrapper by identity.
   * @returns {never}
   */
  PyHash()
  {
    throw new TypeError("BlueWrapper.PyHash: JavaScript has no addresses; key by identity.");
  }

  /**
   * `PyStr` (BluePyWrap.cpp:1051-1059): the object's `__str__`, else `PyRepr`.
   *
   * @implemented
   * @returns {string} The text.
   */
  PyStr()
  {
    const obj = this.CheckObjPtr();

    const str = BeClasses.GetRtti(this.Type()).FindMethod("__str__");
    if (str !== null && str.pyMethod !== null) return obj[str.pyMethod.key]();

    return this.PyRepr();
  }

  /**
   * The list, or the error a list operation on anything else gets: Carbon's `GETLIST` (BluePyWrap.cpp:1165-1170).
   *
   * @returns {IList} The list.
   */
  _GetList()
  {
    const list = this.GetSequence();
    if (list === null) this.NotSequence();
    return list;
  }

  /**
   * `PyseqLength_` (BluePyWrap.cpp:1178-1183): the number of items.
   *
   * @adapted Carbon's static thunk is Python's slot; here it is the method of the instance declaration
   *   (BluePyWrap.h:195), private in Carbon and reached by Python through the type.
   * @returns {number} The size.
   */
  PyseqLength()
  {
    return this._GetList().GetSize();
  }

  /**
   * `PyseqConcat_` (BluePyWrap.cpp:1202-1250): a new list of this list's items, then the other's.
   *
   * @adapted As PyseqLength. The other list's wrapper is given; a null item throws where Carbon returns null.
   * @param {BlueWrapper} listb The other list's wrapper.
   * @returns {BlueWrapper} The new list's wrapper.
   */
  PyseqConcat(listb)
  {
    const list = this._GetList();
    const list2 = listb.GetSequence();
    if (list2 === null) this.NotSequence();

    const other = BlueWrapper._SliceOf(list);

    let size = list.GetSize();
    for (let i = 0; i < size; i++) BlueWrapper._InsertCopy(other, list.GetAt(i), i);

    size = list2.GetSize();
    for (let i = 0; i < size; i++) BlueWrapper._InsertCopy(other, list2.GetAt(i), i);

    return BlueWrapper.create(other);
  }

  /**
   * `PyseqRepeat_` (BluePyWrap.cpp:1252-1283): a new list of this list's items `n` times.
   *
   * Fixes CE-242: Carbon reads item `i`, the repetition count, where it means `j` (cpp:1270), so it repeats item i
   * and fails once i reaches the size; ours reads item `j`, so the list repeats `n` times.
   *
   * @adapted As PyseqLength. A null item throws where Carbon returns null.
   * @param {number} n The count; below 0 counts as 0.
   * @returns {BlueWrapper} The new list's wrapper.
   */
  PyseqRepeat(n)
  {
    const list = this._GetList();
    if (n < 0) n = 0;

    const size = list.GetSize();
    const other = BlueWrapper._SliceOf(list);

    for (let i = 0; i < n; i++)
    {
      for (let j = 0; j < size; j++)
      {
        // Fixes CE-242: Carbon reads GetAt(i) (BluePyWrap.cpp:1270).
        BlueWrapper._InsertCopy(other, list.GetAt(j), j);
      }
    }
    return BlueWrapper.create(other);
  }

  /**
   * `PyseqGetItem_` (BluePyWrap.cpp:1285-1309): the item at an index, a negative one counting from the end, as its
   * wrapper.
   *
   * @adapted As PyseqLength. An index out of range throws RangeError.
   * @param {number} index The index.
   * @returns {?BlueWrapper} The item's wrapper, or null for a null item.
   */
  PyseqGetItem(index)
  {
    const list = this._GetList();
    const origIndex = index;

    if (index < 0) index = list.GetSize() + index;

    if (index < 0 || index >= list.GetSize())
      throw new RangeError(`list index ${origIndex} out of range, size is ${list.GetSize()}`);

    const obj = list.GetAt(index);
    return obj ? BlueWrapper.create(obj) : null;
  }

  /**
   * `PyseqSlice_` (BluePyWrap.cpp:1312-1338): a new list of the items from `low` up to `high`, both adjusted as
   * Python adjusts a slice's ends.
   *
   * @adapted As PyseqLength. A null item throws where Carbon returns null.
   * @param {number} low The first index.
   * @param {number} high The index after the last.
   * @returns {BlueWrapper} The new list's wrapper.
   */
  PyseqSlice(low, high)
  {
    const list = this._GetList();
    const other = BlueWrapper._SliceOf(list);

    // PySlice_AdjustIndices with a step of 1.
    const length = list.GetSize();
    if (low < 0) low = Math.max(low + length, 0);
    else if (low > length) low = length;
    if (high < 0) high = Math.max(high + length, 0);
    else if (high > length) high = length;

    for (let i = low; i < high; i++) BlueWrapper._InsertCopy(other, list.GetAt(i), i);

    return BlueWrapper.create(other);
  }

  /**
   * `PySeqSubscript_` (BluePyWrap.cpp:1368-1395): routes an integer key to PyseqGetItem and a slice to PyseqSlice.
   *
   * @notSupported A JavaScript caller has no Python key to route: it calls PyseqGetItem or PyseqSlice.
   * @param {*} _key The key.
   * @returns {never}
   */
  PySeqSubscript(_key)
  {
    throw new TypeError("BlueWrapper.PySeqSubscript: call PyseqGetItem or PyseqSlice.");
  }

  /**
   * `PySeqAssignSubscript_` (BluePyWrap.cpp:1340-1366): routes an integer key to PyseqAssignItem and a slice to
   * PyseqAssignSlice.
   *
   * @notSupported A JavaScript caller has no Python key to route: it calls PyseqAssignItem or PyseqAssignSlice.
   * @param {*} _key The key.
   * @param {*} _value The value.
   * @returns {never}
   */
  PySeqAssignSubscript(_key, _value)
  {
    throw new TypeError("BlueWrapper.PySeqAssignSubscript: call PyseqAssignItem or PyseqAssignSlice.");
  }

  /**
   * `PyseqAssignItem_` (BluePyWrap.cpp:1397-1433): replaces the item at `key` with the wrapped `value`, through the
   * list's Insert and Remove, so its owner is told; or removes it when `value` is undefined. A list that refuses
   * inserts or removes refuses this.
   *
   * @adapted As PyseqLength. A failure throws where Carbon returns -1; Insert or Remove refusing is a RangeError.
   * @param {number} key The index.
   * @param {BlueWrapper|undefined} value The new item's wrapper, or undefined to remove.
   * @returns {void}
   */
  PyseqAssignItem(key, value)
  {
    const list = this._GetList();

    const info = {};
    list.GetInfo(info);

    if ((info.listOps & IList.LISTOPS.LIST_NOREMOVE) || (info.listOps & IList.LISTOPS.LIST_NOINSERT))
      throw new Error("No assignments allowed on this list.");

    if (value !== undefined)
    {
      const obj = BlueWrapper.getIRoot(value);
      if (obj === null) throw new TypeError("value ain't IRoot guy");

      if (!list.Insert(key, obj)) throw new RangeError(`list index ${key} out of range`);
      key += 1;
    }

    if (!list.Remove(key)) throw new RangeError(`list index ${key} out of range`);
  }

  /**
   * `PyseqAssignSlice_` (BluePyWrap.cpp:1435-1506): replaces the items from `low` up to `high` with the wrapped
   * items given, through the list's Remove and Insert, so its owner is told; the whole list goes in one Remove(-1).
   * Undefined only removes. A list that refuses inserts or removes refuses this.
   *
   * @adapted As PyseqLength. A failure throws where Carbon returns -1.
   * @param {number} low The first index.
   * @param {number} high The index after the last.
   * @param {BlueWrapper[]|undefined} object The new items' wrappers, or undefined to remove only.
   * @returns {void}
   */
  PyseqAssignSlice(low, high, object)
  {
    const list = this._GetList();
    const srcLen = object !== undefined ? object.length : 0;

    const info = {};
    list.GetInfo(info);

    if ((info.listOps & IList.LISTOPS.LIST_NOREMOVE) || (info.listOps & IList.LISTOPS.LIST_NOINSERT))
      throw new Error("No slicing allowed on this list.");

    const size = list.GetSize();
    if (low < 0) low = 0;
    else if (low > size) low = size;
    if (high < low) high = low;
    else if (high > size) high = size;

    if (low === 0 && high === size)
    {
      if (!list.Remove(-1)) throw new RangeError("list index -1 out of range");
    }
    else
    {
      for (let i = low; i < high; i++)
      {
        if (!list.Remove(low)) throw new RangeError(`list index ${low} out of range`);
      }
    }

    if (object === undefined) return;

    for (let i = 0; i < srcLen; i++)
    {
      const iroot = BlueWrapper.getIRoot(object[i]);
      if (iroot === null) throw new TypeError("value ain't IRoot guy");
      if (!list.Insert(low + i, iroot)) throw new RangeError(`list index ${low + i} out of range`);
    }
  }

  /**
   * `PyseqContains_` (BluePyWrap.cpp:1508-1522): whether the list holds the wrapped object.
   *
   * @adapted As PyseqLength.
   * @param {*} item A wrapper, or anything else.
   * @returns {boolean} True when the list holds it; false for anything that is not a wrapper.
   */
  PyseqContains(item)
  {
    const list = this._GetList();

    const obj = BlueWrapper.getIRoot(item);
    if (obj === null) return false;

    return list.FindKey(obj) >= 0;
  }

  /**
   * `BinaryFunc` (BluePyWrap.cpp:1527-1547) and the `PyNumeric_Add_`, `Sub`, `Mul` and `Div` thunks
   * (cpp:1563-1582): an arithmetic operator through the object's IPythonNumeric.
   *
   * @notSupported JavaScript has no operator overloading, and IPythonNumeric is not ported.
   * @param {number} _op The operation.
   * @param {*} _other The other operand.
   * @param {string} _opstr The operator's text.
   * @returns {never}
   */
  BinaryFunc(_op, _other, _opstr)
  {
    throw new TypeError("BlueWrapper.BinaryFunc: JavaScript has no operator overloading.");
  }

  /**
   * `UnaryFunc` (BluePyWrap.cpp:1550-1561) and the `PyNumeric_Neg_` thunk (cpp:1584): a unary operator through the
   * object's IPythonNumeric.
   *
   * @notSupported JavaScript has no operator overloading, and IPythonNumeric is not ported.
   * @param {number} _op The operation.
   * @param {string} _opstr The operator's text.
   * @returns {never}
   */
  UnaryFunc(_op, _opstr)
  {
    throw new TypeError("BlueWrapper.UnaryFunc: JavaScript has no operator overloading.");
  }

  /**
   * `PyNumeric_NonZero_` (BluePyWrap.cpp:1589-1597): whether the object counts as true: a list when it has items,
   * anything else always.
   *
   * @adapted Carbon's static thunk is Python's truth slot; here it is a method.
   * @returns {boolean} The truth value.
   */
  PyNumeric_NonZero()
  {
    const list = this.GetSequence();
    if (list !== null) return list.GetSize() > 0;
    return true;
  }

  /**
   * `PyNumeric_Coerce_` (BluePyWrap.cpp:1600-1615): Python 2 numeric coercion.
   *
   * @notSupported JavaScript has no operator overloading, and IPythonNumeric is not ported.
   * @returns {never}
   */
  PyNumeric_Coerce()
  {
    throw new TypeError("BlueWrapper.PyNumeric_Coerce: JavaScript has no operator overloading.");
  }

  /**
   * `PyDictLength`, `PyDictSubscript`, `PyDictAssignSubscript` and `PyseqDictGetItem` (BluePyWrap.cpp:1618-1706):
   * a wrapped dictionary through `IBlueDict`.
   *
   * @notImplemented IBlueDict is not ported; a JavaScript dictionary member is a Map.
   * @returns {never}
   */
  PyDictLength()
  {
    throw new Error("BlueWrapper.PyDictLength: IBlueDict is not ported.");
  }

  /**
   * `PyStructureListLength` (BluePyWrap.cpp:1714-1720): the wrapped structure list's record count.
   *
   * @carbon
   * @implemented
   * @returns {number} The number of records.
   */
  PyStructureListLength()
  {
    const structureList = BeClasses.QueryThisInterface(this.obj, IBlueStructureList, this.obj.constructor);
    return structureList.GetSize();
  }

  /**
   * `PyStructureListGetItem` (BluePyWrap.cpp:1727-1747): the record at `index` as a script record.
   *
   * @carbon
   * @adapted Python's IndexError is a RangeError.
   * @param {number} index Record index.
   * @returns {Object<string, *>} The script record, keyed by member name.
   * @throws {RangeError} When the index is outside the list.
   */
  PyStructureListGetItem(index)
  {
    const structureList = BeClasses.QueryThisInterface(this.obj, IBlueStructureList, this.obj.constructor);

    if (index < 0 || index >= structureList.GetSize())
      throw new RangeError(`list index ${index} out of range, size is ${structureList.GetSize()}`);

    return BlueStructureList.blueStructureList_StructurePyObject(structureList, structureList.GetAt(index));
  }

  /**
   * `PyStructureListAssignItem` (BluePyWrap.cpp:1755-1788): converts the script record into the record at `index`
   * and tells the list's observer (ItemChanged), or removes the record when `value` is undefined, Python's `del`.
   *
   * @carbon
   * @adapted Python's IndexError is a RangeError, and a conversion failure is a TypeError, as Carbon's PyErr_Format(
   *   PyExc_TypeError ); each throws where Carbon returns -1.
   * @param {number} index Record index.
   * @param {Object<string, *>} [value] The script record; undefined removes the record.
   * @returns {void}
   * @throws {RangeError} When the index is outside the list.
   * @throws {TypeError} When the record cannot be converted.
   */
  PyStructureListAssignItem(index, value)
  {
    const structureList = BeClasses.QueryThisInterface(this.obj, IBlueStructureList, this.obj.constructor);

    if (index < 0 || index >= structureList.GetSize())
      throw new RangeError(`list index ${index} out of range, size is ${structureList.GetSize()}`);

    if (value === undefined)
    {
      // this is a del operation
      structureList.Remove(index);
      return;
    }

    try
    {
      BlueStructureList.blueStructureList_PyObjectToStructure(structureList, value, structureList.GetAt(index));
    }
    catch (e)
    {
      throw new TypeError(e.message);
    }
    structureList.ItemChanged(index);
  }

  /**
   * `IRoot_Thunk::PyTypeInfo` (BluePythonThunkers.cpp:71-77), which Python calls as `TypeInfo()` on any wrapper:
   * the object's class, interfaces, members and methods, as `PyGetTypeInfo` gives them (TypeInfo.cpp:70-202). Each
   * member's record carries its row's type, interface, description (Carbon's `:jessica-*:` annotations are in it),
   * edit flags and choosers.
   *
   * @adapted Carbon reaches it through the IRoot thunker table that the run-time type information adds to every
   *   class (BlueClasses.cpp:144-176); generic thunkers are not ported, so the wrapper carries the IRoot one. The
   *   records are Blue's `GetTypeInfo`, with its own adaptations.
   * @returns {Array<object>} `[classInfo, interfaces, members, methods]`.
   */
  TypeInfo()
  {
    return BeClasses.GetTypeInfo(this.CheckObjPtr());
  }

  /**
   * The new list Carbon's slice, concatenation and repetition fill: a `SliceList` that answers the source's info
   * (BluePyWrap.cpp:1213-1218).
   *
   * @param {IList} list The source list.
   * @returns {SliceList} The new, empty list.
   */
  static _SliceOf(list)
  {
    const tmp = new SliceList();
    list.GetInfo(tmp.info);
    return tmp;
  }

  /**
   * One step of Carbon's copy loops: a null item, or an Insert(-1) that fails, ends the operation
   * (BluePyWrap.cpp:1224-1231).
   *
   * @param {SliceList} other The new list.
   * @param {?object} obj The item read.
   * @param {number} index The index it was read at, for the error.
   * @returns {void}
   */
  static _InsertCopy(other, obj, index)
  {
    if (!obj) throw new RangeError(`list index ${index} out of range`);
    if (!other.Insert(-1, obj)) throw new RangeError(`list index ${index} could not be inserted`);
  }

  /** Stable class identity. */
  static className = "BlueWrapper";

}
