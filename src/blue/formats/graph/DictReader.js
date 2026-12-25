// Source: blue/src/DictReader.h
// Source: blue/src/DictReader.cpp
// Source: blue/src/DictReader_Blue.cpp
//
// Carbon's DictReader on Carbon's reader base (IRootReaderBase, blue/format): it reads a values bag as Carbon's reads
// a Python dict. DictReader selects its values handlers and delegates common native primitives; conversion stays in BlueVariable:
// each value goes to the row's variable in values form (`_Store`, `ConvertFromValues`) with `{ extractArgument: true }`,
// the option that gives Carbon's dict path where it differs from setattr (BlueExtractArgument).
//
// Values use `_type` for the class, `_id` for a definition and `{ _ref }` for a reference. Forward references and
// cycles are resolved before queued Initialize, OnModified and LOADFINISHED calls run. `_type` can be omitted when
// the caller, declared member or destination object supplies the class.
//
// Additional values forms cover dict members as objects of name to value, structure lists as arrays of record
// bags, live objects where a bag would describe one, and JavaScript-only VARTYPEs.
import { exposure as be } from "#be";
import { meta } from "#exposure/meta";
import { type, isPlainObject } from "#exposure/type";
import { ClassInfo } from "#exposure/ClassInfo";
import { EDITFLAGS, BLUELISTEVENT, VARTYPE } from "#consts/blue";
import { IRoot } from "#exposure/IRoot";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { BlueClasses } from "#exposure/BlueClasses";
import { ICustomPersist } from "#exposure/interfaces/ICustomPersist";
import { IList } from "#exposure/interfaces/IList";
import { IBlueStructureList } from "#exposure/interfaces/IBlueStructureList";
import { INotify } from "#exposure/interfaces/INotify";
import { BeClasses } from "#exposure/registry";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { IRootReaderException } from "../../format/IRootReaderException.js";
import { InvalidAttributeException } from "../../format/InvalidAttributeException.js";
import { IRootReaderBase } from "../../format/IRootReaderBase.js";
import * as CcpLog from "#logging";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { BlueStatistics } from "../../services/BlueStatistics.js";

/** A queued Initialize. */
const INITIALIZE = 0;

/** A queued OnModified. */
const ON_MODIFIED = 1;

/** A queued LOADFINISHED. */
const LOAD_FINISHED = 2;

/**
 * Builds Blue objects from values bags, and reads a bag into an object.
 *
 * Carbon: DictReader (blue/src/DictReader.h:20-116)
 */
export class DictReader extends IRoot
{
  /** Registered name; `constructor.name` does not survive minification. */
  static className = "DictReader";

  /**
   * `m_doInitialize`: whether objects read are initialized (DictReader.cpp:15).
   *
   * @type {boolean}
   */
  doInitialize = true;

  /**
   * `m_persistedAttributesOnly`: whether a key finds only PERSIST members (DictReader.cpp:16).
   *
   * @type {boolean}
   */
  persistedAttributesOnly = true;

  /**
   * `m_contextStack`: the names read from the root down, for error messages. Carbon pushes to its front; ours pushes
   * to the end.
   *
   * @type {string[]}
   * @carbon
   */
  _contextStack = [];

  /**
   * `m_currentSource`: the value being read.
   *
   * @carbon
   */
  _currentSource = null;

  /**
   * `m_anchorClassMap`: the objects read, by their `_id`. Carbon keys it by the Python source object; ours by the
   * bag's `_id`, the identity values carry.
   *
   * @type {Map<*, object>}
   * @carbon
   */
  _anchorClassMap = new Map();

  /** IRootReaderBase's: the file named in messages; a dict has none. */
  _filename = "";

  /** IRootReaderBase's: whether this read has logged a non-finite number. */
  _loggedNonFinite = false;

  /**
   * Ours: the references waiting for an `_id` not read yet, four slots each: holder, key, the member's row to check
   * the object against (null for an item of a list or a dict) and the id.
   *
   * @type {Array<*>}
   */
  _pending = [];

  /**
   * Ours: the lists whose items wait on a reference, three slots each: the list, its items and its notify.
   *
   * @type {Array<*>}
   */
  _listFills = [];

  /**
   * Ours: the calls Carbon makes during its read, in its order, made once references are bound; three slots each:
   * the kind, the target and the argument.
   *
   * @type {Array<*>}
   */
  _completions = [];

  /** The option every conversion of this reader passes: Carbon's dict path, which extracts through BlueExtractArgument. */
  static _extractArgument = { extractArgument: true };

  /** Existing dictionary float-conversion scratch storage, formerly held by the shared reader base. */
  static _floatSlot = { value: 0 };

  /**
   * Selects the retained dictionary values path for an attribute or structure field; common native primitives delegate explicitly.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {number} type Existing VARTYPE.
   * @returns {Function|null} The explicit dictionary handler, or null.
   */
  _GetPropertyHandler(type)
  {
    switch (type)
    {
      case VARTYPE.LONG: return this._HandlePropertyLong;
      case VARTYPE.ULONG: return this._HandlePropertyULong;
      case VARTYPE.FLOAT: return this._HandlePropertyFloat;
      case VARTYPE.DOUBLE: return this._HandlePropertyDouble;
      case VARTYPE.BOOL: return this._HandlePropertyBool;
      case VARTYPE.IROOT: return this._HandlePropertyIRoot;
      case VARTYPE.IROOTPTR: return this._HandlePropertyIRootPtr;
      case VARTYPE.IROOTWEAKREF: return this._HandlePropertyIRootWeakRef;
      case VARTYPE.CSTRING: return this._HandlePropertyCString;
      case VARTYPE.REFERENCE: return this._HandlePropertyCString;
      case VARTYPE.INT64: return this._HandlePropertyInt64;
      case VARTYPE.UINT64: return this._HandlePropertyUInt64;
      case VARTYPE.WCSTRING: return this._HandlePropertyWCString;
      case VARTYPE.WREFERENCE: return this._HandlePropertyWCString;
      case VARTYPE.FLOATARRAY: return this._HandlePropertyFloatArray;
      case VARTYPE.STDSTRING: return this._HandlePropertyStdString;
      case VARTYPE.STDWSTRING: return this._HandlePropertyStdWString;
      case VARTYPE.BYTE: return this._HandlePropertyByte;
      case VARTYPE.SHORT: return this._HandlePropertyShort;
      case VARTYPE.SHAREDSTRING: return this._HandlePropertySharedString;
      case VARTYPE.SHAREDSTRINGW: return this._HandlePropertySharedStringW;
      case VARTYPE.STD_VECTOR: return this._HandlePropertyStdVector;
      case VARTYPE.PYOBJECTPTR:
      case VARTYPE.DOUBLEARRAY:
      case VARTYPE.INTARRAY:
      case VARTYPE.INT8ARRAY:
      case VARTYPE.UINT8ARRAY:
      case VARTYPE.UINT8CLAMPEDARRAY:
      case VARTYPE.INT16ARRAY:
      case VARTYPE.UINT16ARRAY:
      case VARTYPE.UINT32ARRAY:
      case VARTYPE.VALUES:
        return this.ReadVariable;
      default: return null;
    }
  }

  /**
   * Implements the native embedded-object hook through the existing dictionary operation; ReadIRoot also owns the external values-bag entry.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} instance Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _ReadIRoot(instance)
  {
    return this.ReadIRoot(instance);
  }

  /**
   * Reads the dictionary flat wrapped-value form through its existing variable store.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} entry Existing dictionary input or destination.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _ReadWrapped(entry, holder, key)
  {
    return this._HandlePropertyFloatArray(holder, key, entry);
  }

  /**
   * Fills the supplied native-handler buffer from dictionary input; the common handler stores through BlueVariable.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} values Existing dictionary input or destination.
   * @param {*} count Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _ReadFloatArray(values, count)
  {
    const source = this._ReadFloatValues(values, count);
    for (let i = 0; i < count; i++)
    {
      values[i] = source[i];
    }
  }

  /**
   * Builds the object a bag describes.
   *
   * @adapted the class may come from the caller when the bag names none; Initialize and notification run once every
   *   reference is bound (`_Finish`)
   * @param {*} source The bag.
   * @param {Function|string|null} [Declared=null] The class to build when the bag has no `_type`.
   * @returns {object} The new object.
   * @throws {IRootReaderException} When the bag does not describe one.
   * @carbon
   */
  CreateObject(source, Declared = null)
  {
    try
    {
      this._contextStack.push("CreateObject");
      this._currentSource = source;

      const instance = this.CreateObjectInternal(Declared);
      this._Finish();

      return instance;
    }
    finally
    {
      this.CleanupAfterCreate();
    }
  }

  /**
   * Creates the object the current source describes and reads its members.
   *
   * @adapted the class is the bag's `_type`, else `Declared`; the bag's `_id` names the object before its members are
   *   read, so a member may refer back to it; Initialize is queued (`_Finish`)
   * @param {Function|string|null} Declared The class when the bag names none.
   * @returns {object} The object.
   * @carbon
   */
  CreateObjectInternal(Declared)
  {
    const source = this._currentSource;
    if (!isPlainObject(source))
    {
      this.ThrowError("Expected a dictionary");
    }

    const typeName = source._type ?? DictReader._ClassName(Declared);
    if (typeName === null)
    {
      this.ThrowError("Dictionary must have a 'type' item");
    }
    if (typeof typeName !== "string")
    {
      this.ThrowError("'type' must be a string");
    }

    const clsid = BeClasses.FindClsid(typeName);
    if (clsid === null)
    {
      // 'type' not found
      this.ThrowError(`Type '${typeName}' not found in the Blue class registry`);
    }

    // Add more detailed info for context, to help with error reporting
    this._contextStack[this._contextStack.length - 1] += `(${typeName})`;

    const instance = BeClasses.CreateInstance(clsid);
    // Carbon's CreateInstance cannot refuse a registered class; ours refuses an abstract one with null.
    if (instance === null)
    {
      this.ThrowError(`Failed to create an instance of ${typeName}`);
    }
    if (source._id !== undefined) this._anchorClassMap.set(source._id, instance);

    this.ReadMembers(instance);

    if (this.doInitialize)
    {
      // Call Initialize, if IInitialize is provided
      const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (init !== null) this._completions.push(INITIALIZE, init, null);
    }

    return instance;
  }

  /**
   * Reads the current source into an embedded object. A caller holding an object reads a bag into it by passing the
   * bag: the read then runs as CreateObject's does, and ends when it returns. The object is new: a list member is filled
   * after `Remove(-1)`, which ends nothing, so an object that already held items would keep them alive.
   *
   * @adapted the bag's `_type` may be left out, as the object names its class; its `_id` names the object;
   *   Initialize is queued (`_Finish`). A caller can supply a bag to populate an existing object directly.
   * @param {object} instance The object.
   * @param {*} [source] The bag, from a caller outside the reader.
   * @carbon
   */
  ReadIRoot(instance, source)
  {
    if (source !== undefined)
    {
      try
      {
        this._contextStack.push("ReadIRoot");
        this._currentSource = source;
        this.ReadIRoot(instance);
        this._Finish();
      }
      finally
      {
        this.CleanupAfterCreate();
      }
      return;
    }

    const current = this._currentSource;
    if (!isPlainObject(current))
    {
      this.ThrowError("Expected a dictionary");
    }

    if (current._type !== undefined)
    {
      const typeName = current._type;
      if (typeof typeName !== "string")
      {
        this.ThrowError("'type' must be a string");
      }
      if (BeClasses.FindClsid(typeName) === null)
      {
        // 'type' not found
        this.ThrowError(`Type '${typeName}' not found in the Blue class registry`);
      }

      // Add more detailed info for context, to help with error reporting
      this._contextStack[this._contextStack.length - 1] += `(${typeName})`;

      // assert that the types match:
      const have = ClassInfo.exposeToBlue(instance.constructor).classId;
      if (typeName !== have)
      {
        this.ThrowError(`Expected type '${have}' but got object of type '${typeName}'`);
      }
    }
    if (current._id !== undefined) this._anchorClassMap.set(current._id, instance);

    this.ReadMembers(instance);

    if (this.doInitialize)
    {
      // Call Initialize, if IInitialize is provided
      const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (init !== null) this._completions.push(INITIALIZE, init, null);
    }
  }

  /**
   * Reads each key of the current source into a member of the object, in the bag's order.
   *
   * @adapted `_id` is skipped with Carbon's `type`; OnModified is queued (`_Finish`)
   * @param {object} instance The object.
   * @carbon
   */
  ReadMembers(instance)
  {
    // instance->ClassType(), as BlackReader.CreateObject explains.
    const definition = ClassInfo.exposeToBlue(instance.constructor);

    const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    // If IInitialize is provided, don't do individual notifications
    const notify = init === null ? BeClasses.QueryThisInterface(instance, INotify, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    const queued = notify === null ? null : { OnModified: name => this._completions.push(ON_MODIFIED, notify, name) }; // alloc: one per notified object.

    const sourceDict = this._currentSource;
    for (const name of Object.keys(sourceDict))
    {
      if (name === "_type" || name === "_id")
      {
        // Skip over the 'type' - that was used to construct the instance
        continue;
      }

      if (name === BLUE_OBJECT_METADATA_KEY)
      {
        this.ReadMetadata(instance, sourceDict[name]);
      }
      else
      {
        this._currentSource = sourceDict[name];
        this._contextStack.push(name);

        this._HandleAttribute(name, instance, definition, queued);
        this._contextStack.pop();
      }
    }

    this._currentSource = sourceDict;
  }

  /**
   * Reads a bag's metadata, string keys to string values, into the metadata store.
   *
   * @adapted every JavaScript object can be weakly held, so no IWeakObject is asked for
   * @param {object} owner The object.
   * @param {*} metadata The metadata bag.
   * @carbon
   */
  ReadMetadata(owner, metadata)
  {
    if (!isPlainObject(metadata))
    {
      this.ThrowError("Expected a dictionary");
    }

    for (const key of Object.keys(metadata))
    {
      const value = metadata[key];
      if (typeof value !== "string")
      {
        this.ThrowError("Expected strings in metadata");
      }
      BeObjectMetadata.Set(owner, key, value);
    }
  }

  /**
   * Stores dictionary values with the existing native extraction option and errors.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {object} entry Member or structure field.
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {*} value Values input.
   * @throws {IRootReaderException} When extraction refuses the value.
   * @returns {*} The handler result.
   */
  _Store(entry, holder, key, value)
  {

    if (!entry.variable.ConvertFromValues(entry, holder, key, value, DictReader._extractArgument))
    {
      this.ThrowError(DictReader._expected.get(entry.type) ?? `Invalid value for ${entry.name}`);
    }
  }

  /**
   * The message Carbon's dict `ReadValue` throws for a value of the wrong Python type, by the member's VARTYPE
   * (DictReader.cpp:228-318, 370-393). A VARTYPE with none fails with `Invalid value for <name>`.
   *
   * Carbon's ReadString returns nullptr for an invalid string (DictReader.cpp:346-368). The values reader reports a
   * wrong type as a read error. The IROOT entry describes a wrapped member's flat float storage (ReadFloatArray).
   *
   * @type {Map<number, string>}
   */
  static _expected = new Map([
    [ VARTYPE.LONG, "Expected an int" ],
    [ VARTYPE.ULONG, "Expected an int" ],
    [ VARTYPE.BYTE, "Expected an int" ],
    [ VARTYPE.SHORT, "Expected an int" ],
    [ VARTYPE.INT64, "Expected an int" ],
    [ VARTYPE.UINT64, "Expected an int" ],
    [ VARTYPE.FLOAT, "Expected a float" ],
    [ VARTYPE.FLOATARRAY, "Expected a float" ],
    [ VARTYPE.IROOT, "Expected a float" ],
    [ VARTYPE.DOUBLE, "Expected a double" ],
    [ VARTYPE.BOOL, "Expected a bool" ],
    [ VARTYPE.CSTRING, "Expected a string" ],
    [ VARTYPE.REFERENCE, "Expected a string" ],
    [ VARTYPE.WCSTRING, "Expected a string" ],
    [ VARTYPE.WREFERENCE, "Expected a string" ],
    [ VARTYPE.STDSTRING, "Expected a string" ],
    [ VARTYPE.STDWSTRING, "Expected a string" ],
    [ VARTYPE.SHAREDSTRING, "Expected a string" ],
    [ VARTYPE.SHAREDSTRINGW, "Expected a string" ]
  ]);

  /**
   * Returns the dictionary input for the common handler's BlueVariable store.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @returns {*} The handler result.
   */
  _ReadValue__UInt64()
  {
    return this._currentSource;
  }

  /**
   * Returns the dictionary input for the common handler's BlueVariable store.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @returns {*} The handler result.
   */
  _ReadValue__Int64()
  {
    return this._currentSource;
  }

  /**
   * Returns the dictionary input for the common handler's BlueVariable store.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @returns {*} The handler result.
   */
  _ReadValue__Int32()
  {
    return this._currentSource;
  }

  /**
   * Returns the dictionary input for the common handler's BlueVariable store.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @returns {*} The handler result.
   */
  _ReadValue__UInt32()
  {
    return this._currentSource;
  }

  /**
   * Bug (BlueExtractArgument.cpp:382-400; Carbon known defect CE-257): Carbon's dict path keeps only a uint16's low
   * byte; the row's variable reproduces it under `extractArgument` (BlueVariable.convertFromValues__truncated).
   *
   * @adapted The source is converted by the row's BlueVariable in `_Store`.
   * @returns {*} The values-form source.
   */
  _ReadValue__UInt16()
  {
    return this._currentSource;
  }

  /**
   * Carbon extracts an int and casts it (DictReader.cpp:300-308).
   *
   * @adapted the source as it is; the row's variable converts it (`_Store`), casting to the row's width
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Int16(entry) { return this._currentSource; }

  /**
   * Returns the dictionary input for the common handler's BlueVariable store.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @returns {*} The handler result.
   */
  _ReadValue__UInt8()
  {
    return this._currentSource;
  }

  /**
   * Carbon extracts an int and casts it (DictReader.cpp:310-318).
   *
   * @adapted the source as it is; the row's variable converts it (`_Store`), casting to the row's width
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Int8(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Store`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  _ReadValue__Float(entry)
  {
    return this._currentSource;
  }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Store`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  _ReadValue__Double(entry)
  {
    return this._currentSource;
  }

  /**
   * Returns the dictionary input for the common handler's BlueVariable store.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @returns {*} The handler result.
   */
  _ReadValue__Bool()
  {
    return this._currentSource;
  }

  /**
   * Returns values-form string input; existing NUL behavior is owned by BlueVariable.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @returns {*} The handler result.
   */
  _ReadString()
  {
    return this._currentSource;
  }

  /**
   * Forwards the current source to the common wide-string handler.
   * Not implemented: Carbon's PyUnicode_AsWideCharString(source, NULL) rejects embedded NUL in Python 3.12
   * (DictReader.cpp:357-368), unlike ReadString's UTF8 path. This forwarding hook does not implement that refusal.
   *
   * @adapted The common STDWSTRING handler skips null without changing the member. Non-null invalid inputs
   *   reach the row's BlueVariable conversion through `_Store`.
   * @returns {*} The values-form source.
   */
  _ReadWString()
  {
    return this._ReadString();
  }

  /**
   * The current source, a sequence of exactly the member's count, for the member's variable to fill the member's
   * storage in place (`_Store`). Ours: the checks of Carbon's DictReader::ReadFloatArray (DictReader.cpp:370-382),
   * which `_ReadFloatArray` and the float-array store both use.
   *
   * @adapted returns the sequence; the elements go through the row's variable, which writes the member's storage
   * @param {Float32Array} values The member's array.
   * @param {number} numValues The member's count.
   * @param {object} entry The member's row.
   * @returns {ArrayLike<*>} The values-form source.
   */
  _ReadFloatValues(values, numValues, entry)
  {
    const source = this._currentSource;
    if (!Array.isArray(source) && !ArrayBuffer.isView(source))
    {
      this.ThrowError("Expected a list or a tuple");
    }

    const numEntries = source.length;

    if (numEntries !== numValues)
    {
      this.ThrowError(`List/tuple does not match float array - expected ${numValues} floats, got ${numEntries}`);
    }

    return source;
  }

  /**
   * The object the current source names: one read before under its `_id`, or a new one.
   *
   * @adapted the anchor is the bag's `_ref`, and one not read yet waits in `_pending` for `_Finish`, where Carbon
   *   throws "Circular reference found" (:410); null is no object and a live object is held as it is, as
   *   ConvertFromPython<IROOTPTR> takes both (BlueVariable.cpp:352-401); a bag with no `_type` is of the row's declared
   *   class
   * @param {object} holder Where the object goes.
   * @param {string|number} key The object's place in the holder.
   * @param {object} entry The member's row.
   * @returns {object|null} The object, or null.
   * @carbon
   */
  _ReadIRootClass(holder, key, entry)
  {
    const source = this._currentSource;
    if (source === null) return null;
    if (typeof source !== "object" || Array.isArray(source) || ArrayBuffer.isView(source))
    {
      this.ThrowError("Expected a dictionary");
    }
    if (!isPlainObject(source)) return source;

    if (source._ref !== undefined)
    {
      const obj = this._anchorClassMap.get(source._ref);
      if (obj !== undefined) return obj;

      // An item of a list or a dict is not checked against the row, as ReadList appends what it reads.
      this._pending.push(holder, key, Array.isArray(holder) || holder instanceof Map ? null : entry, source._ref);
      return null;
    }

    const declared = entry.edgeType;
    return this.CreateObjectInternal(declared === null || declared.length === 0 ? null : declared[0]);
  }

  /**
   * Reads a list of objects into an IList: emptied, filled with its notify off, then told LOADFINISHED.
   *
   * @adapted LOADFINISHED is queued (`_Finish`), and a list holding a reference not read yet is filled there
   * @param {object} list The member as IList.
   * @param {object} entry The member's row.
   * @carbon
   */
  _ReadList(list, entry)
  {
    // BLUE_STATS_ZONE (DictReader.cpp:430).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "DictReader::ReadList");

    try
    {
      if (!Array.isArray(this._currentSource))
      {
        this.ThrowError("Expected a list");
      }

      const sourceList = this._currentSource;

      list.Remove(-1);

      const info = {};
      list.GetInfo(info);
      list.SetNotify(null);

      const waiting = this._pending.length;
      const items = this._ReadItems(sourceList, entry);

      this._currentSource = sourceList;

      if (this._pending.length !== waiting) this._listFills.push(list, items, info.notify);
      else this._FillList(list, items, info.notify);

      // At the end of ReadList, in Carbon's order (:473-476); a list that waits is filled before any queued call runs.
      if (info.notify)
      {
        this._completions.push(LOAD_FINISHED, info.notify, list);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Appends a list's items and gives it back its notify: the end of ReadList, before LOADFINISHED.
   *
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:460-473).
   *
   * @param {object} list The list.
   * @param {Array<object|null>} items The items read.
   * @param {object|null} notify Its notify.
   */
  _FillList(list, items, notify)
  {
    for (let i = 0; i < items.length; i++)
    {
      if (items[i] !== null) list.Append(items[i]);
    }

    list.SetNotify(notify);
  }

  /**
   * Reads each entry of a source list as an object, with its context. An entry waiting on a reference keeps its
   * place as null.
   *
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:445-467).
   *
   * @param {Array<*>} sourceList The source.
   * @param {object} entry The member's row.
   * @returns {Array<object|null>} The objects.
   */
  _ReadItems(sourceList, entry)
  {
    const ctx = this._contextStack.pop();
    const items = new Array(sourceList.length); // alloc: the items read.

    for (let i = 0; i < sourceList.length; i++)
    {
      this._contextStack.push(`${ctx} [${i}]`);

      this._currentSource = sourceList[i];
      items[i] = this._ReadIRootClass(items, i, entry);

      this._contextStack.pop();
    }

    this._contextStack.push(ctx);
    return items;
  }

  /**
   * Reads a list member that holds a plain array, or a ported std::vector of objects: replaced with the objects
   * read. A null item is dropped, as ReadList drops one, unless the row keeps nulls.
   *
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:428-477). Carbon's list members are all IList.
   *
   * @adapted an item is checked as BlueList_Impl::Append checks it, by QueryInterface against the item type
   *   (IsAccepted; BlueListUtil.h:592-602): a refused item is dropped and logged, where Carbon's Append returns false
   *   and sets a Python TypeError
   * @param {object} holder The object holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's row.
   */
  ReadArray(holder, key, entry)
  {
    const sourceList = this._currentSource;
    if (!Array.isArray(sourceList))
    {
      this.ThrowError("Expected a list");
    }

    const current = holder[key];
    const result = current === null || current === undefined ? [] : current; // alloc: a member holding no array gets one.
    result.length = 0;

    const ctx = this._contextStack.pop();
    for (let i = 0; i < sourceList.length; i++)
    {
      this._contextStack.push(`${ctx} [${i}]`);

      const waiting = this._pending.length;
      this._currentSource = sourceList[i];
      const p = this._ReadIRootClass(result, result.length, entry);
      if (p !== null && !this.IsAccepted(p, entry)) CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Incorrect type: %s item dropped", entry.name);
      else if (p !== null || entry.keepsNulls || this._pending.length !== waiting) result.push(p);

      this._contextStack.pop();
    }
    this._contextStack.push(ctx);

    this._currentSource = sourceList;
    if (entry.isProperty || result !== current) holder[key] = result;
  }

  /**
   * Reads a dict of objects into the member's Map. Old entries stay, as Carbon's do, and a null is skipped.
   *
   * @adapted values carry a dict as an object of name to value, or a Map, where Carbon's dict reader takes a list of
   *   alternating keys and values (:484-485); the member's dictionary is a JavaScript Map, made when it holds none,
   *   so an item is checked here by QueryInterface against the item type (IsAccepted), as BlueList_Impl::Append
   *   checks a list's (BlueListUtil.h:592-602): a refused item is dropped and logged
   * @param {object} holder The object holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's row.
   * @carbon
   */
  _ReadDict(holder, key, entry)
  {
    // BLUE_STATS_ZONE (DictReader.cpp:482).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "DictReader::ReadDict");

    try
    {
      const sourceList = this._currentSource;
      if (!isPlainObject(sourceList) && !(sourceList instanceof Map))
      {
        this.ThrowError("Expected a dict");
      }

      const current = holder[key];
      const dict = current === null || current === undefined ? new Map() : current; // alloc: a member holding no Map gets one.
      const entries = sourceList instanceof Map ? Array.from(sourceList) : Object.entries(sourceList); // alloc: the pairs.

      const ctx = this._contextStack.pop();
      for (let i = 0; i < entries.length; i++)
      {
        const name = entries[i][0];
        this._contextStack.push(`${ctx} ['${name}' - ${i * 2}]`);

        this._currentSource = entries[i][1];
        const p = this._ReadIRootClass(dict, name, entry);
        if (p !== null)
        {
          if (this.IsAccepted(p, entry)) dict.set(name, p);
          else CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Incorrect type: %s item '%s' dropped", entry.name, name);
        }

        this._contextStack.pop();
      }
      this._contextStack.push(ctx);

      this._currentSource = sourceList;
      if (entry.isProperty || dict !== current) holder[key] = dict;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Appends a record to the structure list for each record bag, its observer suspended (DictReader.cpp:533-654).
   * Quirk, reproduced (CE-240): Carbon's DictReader appends to what the list holds; its BlackReader replaces it.
   *
   * @adapted values carry the records as an array of bags by field name, where Carbon's dict holds `items`, each a
   *   list of member values (:548-582); each record is a new instance of the item class, each field of the list's
   *   structure definition read by its handler, as Carbon reads each `memberDef` (:559-652), then appended
   * @param {import("#exposure/BlueStructureList").BlueStructureList} structureList The list the member holds.
   * @carbon
   */
  _ReadStructureList(structureList)
  {
    // BLUE_STATS_ZONE (DictReader.cpp:535).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "DictReader::ReadStructureList");

    try
    {
      const items = this._currentSource;
      if (!Array.isArray(items))
      {
        this.ThrowError("Expected a list");
      }

      const { fields, Item } = structureList.GetItemLayout();

      const notify = structureList.SetNotify(null);
      try
      {
        for (let i = 0; i < items.length; i++)
        {
          const itemObj = items[i];
          if (!isPlainObject(itemObj))
          {
            this.ThrowError("Expected a dict");
          }

          const record = new Item();
          for (const name of Object.keys(itemObj))
          {
            if (name === "_type" || name === "_id") continue;

            const field = DictReader._FindField(fields, name);
            if (field === null)
            {
              throw new InvalidAttributeException(`Invalid attribute: ${name}`);
            }

            this._currentSource = itemObj[name];
            if (field.index >= 0) this._GetPropertyHandler(field.type).call(this, record[field.key], field.index, field);
            else this._GetPropertyHandler(field.type).call(this, record, field.key, field);
          }
          structureList.Append(record);
        }
      }
      finally
      {
        // ON_BLOCK_EXIT (:562-563).
        structureList.SetNotify(notify);
      }

      this._currentSource = items;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * A structure's field by name, or null.
   *
   * @param {object[]} fields The layout's fields.
   * @param {string} name The name.
   * @returns {object|null} The field.
   */
  static _FindField(fields, name)
  {
    for (let i = 0; i < fields.length; i++)
    {
      if (fields[i].name === name) return fields[i];
    }
    return null;
  }

  /**
   * `ReadFloat16( uint16_t& )` (DictReader.cpp:336-344).
   *
   * @notImplemented Structure-list fields use their type's handler and variable conversion instead of this primitive.
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ReadFloat16()
  {
    this.ThrowError("ReadFloat16 is not implemented");
  }

  /**
   * `ReadValue( BlueSharedString& )` (DictReader.cpp:320-326).
   *
   * @notImplemented see ReadFloat16: a shared-string field reads through ReadString, which fails on a non-string
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ReadValue__BlueSharedString()
  {
    this.ThrowError("ReadValue( BlueSharedString& ) is not implemented");
  }

  /**
   * `ReadValue( Vector4& )` (DictReader.cpp:328-334).
   *
   * @notImplemented see ReadFloat16: a Vector4 field reads through ReadFloatArray
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ReadValue__Vector4()
  {
    this.ThrowError("ReadValue( Vector4& ) is not implemented");
  }

  /**
   * A member of one of the VARTYPEs only values carry, through the row's variable.
   *
   * Ours: values-only member handling stays in this reader; a non-finite number it stores is then replaced
   * (`_ReplaceNonFiniteVariable`).
   *
   * @param {object} holder The object holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's row.
   */
  ReadVariable(holder, key, entry)
  {
    this._Store(entry, holder, key, this._currentSource);
    this._ReplaceNonFiniteVariable(entry, holder[key]);
  }

  /**
   * Refuses a binary block: a dict has none.
   *
   * @implemented
   * @param {object} instance The object as ICustomPersist.
   * @param {string} propertyName The block's member name.
   * @carbon
   */
  _ReadBinaryBlock(instance, propertyName)
  {
    this.ThrowError("DictReader does not support binary blocks");
  }

  /**
   * Throws an IRootReaderException with the context of the read, root first, before the message.
   *
   * @implemented
   * @param {string} msg The message.
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ThrowError(msg)
  {
    let finalMsg = "";

    for (let i = 0; i < this._contextStack.length; i++)
    {
      finalMsg += "\t";
      finalMsg += this._contextStack[i];
      finalMsg += "\n";
    }

    finalMsg += msg;

    throw new IRootReaderException(finalMsg);
  }

  /**
   * Ends a read, whether it returned or threw.
   *
   * Carbon: DictReader::CleanupAfterCreate (blue/src/DictReader.cpp:679-684).
   *
   * @adapted the waiting references, list fills and queued calls, which are ours (`_Finish`), go with the read
   * @carbon
   */
  CleanupAfterCreate()
  {
    this._anchorClassMap.clear();
    this._contextStack.length = 0;
    this._currentSource = null;
    this._pending.length = 0;
    this._listFills.length = 0;
    this._completions.length = 0;
  }

  /**
   * Finds the member a key names: a PERSIST member, or, with `persistedAttributesOnly` off, also a WRITE member with
   * no getter.
   *
   * Carbon: DictReader::FindEntry (blue/src/DictReader.cpp:687-717), one loop over the class's member tables up its
   * chain for both modes.
   *
   * @adapted the member tables hold our imposter rows beside Carbon's, and both are found: Blue's readers accept
   *   BLUE and BLUE_IMPOSTER rows. JavaScript rows use a member key in place of a native
   *   offset.
   * @param {string} name The key.
   * @param {object} type The object's class.
   * @returns {object|null} The member's row, or null.
   * @carbon
   */
  _FindEntry(name, type)
  {
    // BLUE_STATS_ZONE (DictReader.cpp:689).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "DictReader::FindEntry");

    try
    {
      // Loop over all entries - this double loop covers chaining
      for (let info = type; info !== null; info = info.parentClassInfo)
      {
        for (const entry of info.memberTable)
        {
          if (entry.name !== name) continue;
          const flags = entry.editFlags;
          if (this.persistedAttributesOnly)
          {
            if (flags & EDITFLAGS.PERSIST) return entry;
          }
          else if ((flags & EDITFLAGS.PERSIST) || ((flags & EDITFLAGS.WRITE) && entry.getProperty === null))
          {
            return entry;
          }
        }
      }

      return null;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Ours: binds the references that waited, fills the lists that waited on them, then makes the calls Carbon makes
   * during its read, in its order.
   *
   * Deferring the calls lets an object see its referenced objects even when their definitions occur later in the bag.
   */
  _Finish()
  {
    const pending = this._pending;
    for (let i = 0; i < pending.length; i += 4)
    {
      const holder = pending[i], key = pending[i + 1], entry = pending[i + 2], id = pending[i + 3];
      const obj = this._anchorClassMap.get(id);
      if (obj === undefined)
      {
        this.ThrowError(`Reference to _id '${id}' that is not defined`);
      }
      if (entry !== null && !this.IsAccepted(obj, entry))
      {
        throw new IRootReaderException("Incorrect type for member");
      }

      if (holder instanceof Map) holder.set(key, obj);
      else holder[key] = obj;
    }

    const fills = this._listFills;
    for (let i = 0; i < fills.length; i += 3)
    {
      this._FillList(fills[i], fills[i + 1], fills[i + 2]);
    }

    const completions = this._completions;
    for (let i = 0; i < completions.length; i += 3)
    {
      const target = completions[i + 1];
      switch (completions[i])
      {
        case INITIALIZE:
          target.Initialize();
          break;
        case ON_MODIFIED:
          target.OnModified(completions[i + 2]);
          break;
        default:
          target.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, completions[i + 2]);
      }
    }
  }

  /**
   * The registered name of a class given as a constructor or a name, or null.
   *
   * @param {Function|string|null} Declared The class.
   * @returns {string|null} Its name.
   */
  static _ClassName(Declared)
  {
    if (Declared === null) return null;
    return typeof Declared === "string" ? Declared : ClassInfo.exposeToBlue(Declared).classId;
  }

  /**
   * Keeps the existing once-per-reader values diagnostic and replacement.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} memberName Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _ReplaceNonFinite(memberName)
  {
    if (!this._loggedNonFinite)
    {
      this._loggedNonFinite = true;
      CcpLog.CCP_LOGWARN("%s", (this._filename || "Object file") + ": non-finite number in " + memberName + ", read as 0");
    }
    return 0;
  }

  /**
   * Retains the existing dictionary post-conversion float normalization; BlueVariable performs both stores.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} entry Existing dictionary input or destination.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @param {*} value Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _AssignFinite(entry, holder, key, value)
  {
    const slot = DictReader._floatSlot;
    this._Store(entry, slot, "value", value);
    this._Store(entry, holder, key, Number.isFinite(slot.value) ? slot.value : this._ReplaceNonFinite(entry.name));
  }

  /**
   * Preserves existing values-only container normalization after BlueVariable stores it.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} entry Existing dictionary input or destination.
   * @param {*} value Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _ReplaceNonFiniteVariable(entry, value)
  {
    switch (entry.type)
    {
      case VARTYPE.FLOATARRAY:
      case VARTYPE.DOUBLEARRAY:
        this._ReplaceNonFiniteElements(value, value.length, entry.name);
        return;
      case VARTYPE.VALUES:
      case VARTYPE.STD_VECTOR:
        if (entry.item.type === VARTYPE.FLOAT || entry.item.type === VARTYPE.DOUBLE)
        {
          this._ReplaceNonFiniteElements(value, value.length, entry.name);
        }
        else
        {
          for (const element of value)
          {
            if (element !== null)
            {
              this._ReplaceNonFiniteVariable(entry.item, element);
            }
          }
        }
        return;
    }
  }

  /**
   * Normalizes existing converted values-array storage in place.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} value Existing dictionary input or destination.
   * @param {*} count Existing dictionary input or destination.
   * @param {*} memberName Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _ReplaceNonFiniteElements(value, count, memberName)
  {
    for (let i = 0; i < count; i++)
    {
      if (!Number.isFinite(value[i]))
      {
        value[i] = this._ReplaceNonFinite(memberName);
      }
    }
  }

  /**
   * Dispatches existing dictionary values, including plain records which have no native ClassType.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {string} attributeName Exposed member name.
   * @param {object} instance Destination object or plain record.
   * @param {object} definition Existing ClassInfo.
   * @param {object|null} notify Queued notification target.
   * @throws {IRootReaderException} When the member or value is refused.
   * @returns {*} The handler result.
   */
  _HandleAttribute(attributeName, instance, definition, notify)
  {
    const entry = this._FindEntry(attributeName, definition);
    if (entry === null)
    {
      throw new InvalidAttributeException("Invalid attribute: " + attributeName);
    }
    const holder = entry.index >= 0 ? instance[entry.key] : instance;
    const key = entry.index >= 0 ? entry.index : entry.key;
    if (entry.type === VARTYPE.BINARYBLOCK)
    {
      const persist = BeClasses.QueryThisInterface(instance, ICustomPersist, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (persist !== null)
      {
        this._ReadBinaryBlock(persist, attributeName);
      }
    }
    else
    {
      const handler = this._GetPropertyHandler(entry.type);
      if (handler === null)
      {
        throw new IRootReaderException("Invalid attribute type: " + attributeName);
      }
      try
      {
        handler.call(this, holder, key, entry);
      }
      catch (error)
      {
        if (!(error instanceof IRootReaderException))
        {
          throw error;
        }
        throw new IRootReaderException(attributeName + ": " + error.message);
      }
    }
    if (notify !== null && entry.notify)
    {
      notify.OnModified(entry.key);
    }
  }

  /**
   * Preserves existing dictionary reference admission through registered interfaces.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {object} obj Referenced object or record.
   * @param {object} entry Declared member.
   * @returns {*} The handler result.
   */
  IsAccepted(obj, entry)
  {
    const iids = entry.iids;
    return iids.length === 0
      || BeClasses.QueryThisInterface(obj, iids[0], obj.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null;
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyLong
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyLong(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyLong.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyULong
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyULong(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyULong.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyByte
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyByte(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyByte.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyShort
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyShort(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyShort.call(this, holder, key, entry);
  }

  /**
   * Keeps dictionary validation before post-conversion non-finite replacement.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @param {*} entry Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _HandlePropertyFloat(holder, key, entry)
  {
    this._AssignFinite(entry, holder, key, this._currentSource);
  }

  /**
   * Keeps exact-count values extraction for wrapped storage and plain structure field descriptors.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @param {*} entry Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _HandlePropertyFloatArray(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadFloatValues(holder[key], entry.length, entry));
    const value = holder[key];
    this._ReplaceNonFiniteElements(value, entry.length, entry.name);
    if (entry.isProperty)
    {
      holder[key] = value;
    }
  }

  /**
   * Keeps dictionary validation before post-conversion non-finite replacement.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @param {*} entry Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _HandlePropertyDouble(holder, key, entry)
  {
    this._AssignFinite(entry, holder, key, this._currentSource);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyBool
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyBool(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyBool.call(this, holder, key, entry);
  }

  /**
   * Retains values-form arrays, Maps, structure lists and wrapped storage instead of native-object-only casts.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @param {*} entry Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _HandlePropertyIRoot(holder, key, entry)
  {
    const value = holder[key];
    if (entry.wrappedClass !== null)
    {
      return this._HandlePropertyFloatArray(holder, key, entry);
    }
    if (entry.iid === "IList")
    {
      if (value == null || BeClasses.QueryThisInterface(value, IList, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null)
      {
        return this.ReadArray(holder, key, entry);
      }
      this._ReadList(value, entry);
    }
    else if (entry.iid === "IBlueDict")
    {
      return this._ReadDict(holder, key, entry);
    }
    else if (value != null && BeClasses.QueryThisInterface(value, IBlueStructureList, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
    {
      this._ReadStructureList(value);
    }
    else
    {
      if (value == null)
      {
        throw new IRootReaderException("Embedded " + entry.name + " has no existing storage");
      }
      this.ReadIRoot(value);
    }
    if (entry.isProperty)
    {
      holder[key] = value;
    }
  }

  /**
   * Keeps values-only vectors on their existing record or value route.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @param {*} entry Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _HandlePropertyStdVector(holder, key, entry)
  {
    if (entry.edgeKind === null)
    {
      this.ReadVariable(holder, key, entry);
    }
    else
    {
      this.ReadArray(holder, key, entry);
    }
  }

  /**
   * Keeps declared plain-record and deferred-reference destination context. An object already in the slot goes to
   * the desMan first, as IRootReaderBase::HandlePropertyIRootPtr unlocks it (blue/src/IRootReader.cpp:192-197),
   * which Carbon's DictReader inherits (blue/src/DictReader.h:20-22).
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @adapted the old object goes to the desMan's ReleaseChild where Carbon unlocks it, as Unlock counts nothing here.
   * @param {object} holder Destination.
   * @param {string|number} key Slot.
   * @param {object} entry Row.
   * @returns {*} The handler result.
   */
  _HandlePropertyIRootPtr(holder, key, entry)
  {
    if (holder[key] !== null)
    {
      BeClasses.graph.desMan.ReleaseChild(entry, holder[key]);
    }
    const obj = this._ReadIRootClass(holder, key, entry);
    if (obj !== null && !this.IsAccepted(obj, entry))
    {
      throw new IRootReaderException("Incorrect type for member");
    }
    // A live object in the values may be pending; the member takes it (the weak handler forwards here, and takes nothing).
    if (obj !== null && entry.edgeKind !== "weak") BeClasses.graph.desMan.Claim(obj);
    holder[key] = obj;
  }

  /**
   * Weak dictionary references retain the same existing values assignment and context.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @param {*} holder Existing dictionary input or destination.
   * @param {*} key Existing dictionary input or destination.
   * @param {*} entry Existing dictionary input or destination.
   * @returns {*} The handler result.
   */
  _HandlePropertyIRootWeakRef(holder, key, entry)
  {
    return this._HandlePropertyIRootPtr(holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyCString
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyCString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyCString.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyStdString
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyStdString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyStdString.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common wide-string handler, including its null-pointer skip.
   *
   * @adapted BlueVariable stores non-null strings; native DictReader::ReadWString and the common handler
   *   leave the destination unchanged when the extracted wide-string pointer is null.
   * @delegates IRootReaderBase#_HandlePropertyStdWString
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyStdWString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyStdWString.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyWCString
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyWCString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyWCString.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyInt64
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyInt64(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyInt64.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyUInt64
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyUInt64(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyUInt64.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertyBinaryBlock
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertyBinaryBlock(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyBinaryBlock.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertySharedString
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertySharedString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertySharedString.call(this, holder, key, entry);
  }

  /**
   * Uses the selected native common handler.
   *
   * @adapted Retained dictionary values use BlueVariable extraction and declared storage.
   * @delegates IRootReaderBase#_HandlePropertySharedStringW
   * @param {object} holder Destination storage.
   * @param {string|number} key Destination slot.
   * @param {object} entry Member or structure field.
   * @returns {*} The handler result.
   */
  _HandlePropertySharedStringW(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertySharedStringW.call(this, holder, key, entry);
  }

  /**
   * IRootReaderBase's (ours): the rest of HandleAttribute for a member whose handler reads objects.
   *
   * @adapted as IRootReaderBase's: a generator, as JavaScript has no stackful coroutines
   * @param {Function} handler The row type's handler, a generator.
   * @param {string} attributeName The attribute's name.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @param {object|null} notify The object's INotify, or null.
   * @returns {Generator<undefined, void>} The member's read.
   * @throws {IRootReaderException} When the handler fails.
   * @delegates IRootReaderBase#_HandleObjectAttribute
   */
  _HandleObjectAttribute(handler, attributeName, holder, key, entry, notify)
  {
    return IRootReaderBase.prototype._HandleObjectAttribute.call(this, handler, attributeName, holder, key, entry, notify);
  }
}

// Explicit registration keeps the public Blue source importable without a decorator transform (DictReader_Blue.cpp:50-84).
meta.decorateField(DictReader, "doInitialize", type.boolean);
meta.decorateField(DictReader, "persistedAttributesOnly", type.boolean);
// IRoot is Carbon's first base and the JavaScript parent. IRootReaderBase's methods delegate explicitly,
// and its fields are declared here.
be.define({
  name: "DictReader",
  // DictReader.h:20-22: the C++ base list, in Carbon's order.
  inherit: [ IRoot, IRootReaderBase ],
  members: [
    [ be.ATTR, "doInitialize", be.READWRITE ],
    [ be.ATTR, "persistedAttributesOnly", be.READWRITE ],
    [ be.METHOD, "CreateObject" ]
  ]
})(DictReader);
