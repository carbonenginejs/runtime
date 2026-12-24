import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Tr2ExternalParameter.h
// Source: trinity/trinity/Tr2ExternalParameter.cpp
// Source: trinity/trinity/Tr2ExternalParameter_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { VARTYPE } from "#consts/blue";
import { ClassInfo } from "#exposure/ClassInfo";
import { VarEntry } from "#exposure/VarEntry";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { BlueClasses } from "#blue";
import { TriValueBinding } from "./TriValueBinding.js";

/**
 * A named handle onto one attribute - optionally one vector component - of
 * another object, exposing it for type-checked reads and writes.
 */
@be.define({
  notOwned: [
    "destinationObject"
  ],
  name: "Tr2ExternalParameter",
  // Tr2ExternalParameter.h:20-22: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify ],
  // Tr2ExternalParameter_Blue.cpp:10-25, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationObject", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "destinationAttribute", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "valid", be.READ ],
    [ be.METHOD, "GetValue", be.WRAP ],
    [ be.METHOD, "SetValue", be.WRAP ]
  ]
})
export class Tr2ExternalParameter extends IInitialize
{

  /**
   * m_destination: the destination member resolved by Initialize, or null. Here
   * the object that held it, with the row's key naming the member.
   *
   * @carbon
   */
  _destination = null;

  /**
   * m_destItemOffset and m_useOffset: the resolved component offset, or -1 for
   * the complete member.
   *
   * @carbon
   */
  _destinationOffset = -1;

  /**
   * m_destinationEntry: the destination's row, or null.
   *
   * @carbon
   */
  _destinationEntry = null;

  /**
   * m_notifyPtr: the destination resolved by Initialize, cast to INotify, or null.
   *
   * @carbon
   */
  _notifyPtr = null;

  /** Cached portable value category used for conversion. */
  _destinationType = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_destinationObject (IRootPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("IRoot")
  destinationObject = null;

  /** m_destinationAttribute (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  destinationAttribute = "";

  /** m_valid (bool) [READ] */
  @type.boolean
  valid = false;

  /**
   * The destination's current value, or its component. An invalid parameter
   * fails with "invalid binding"; it is never initialized here
   * (Tr2ExternalParameter.cpp:171-193).
   *
   * @adapted Returns a JavaScript value copy for Carbon's BlueScriptValue conversion and throws the failed BlueStdResult, as the Python wrap raises it.
   * @returns {*} Copy for arrays, otherwise the bound value.
   */
  GetValue()
  {
    if (!this.valid) throw new Error("invalid binding");

    const value = this._destination[this._destinationEntry.key];
    if (this._destinationOffset !== -1) return value[this._destinationOffset];
    if (ArrayBuffer.isView(value)) return value.slice();
    if (Array.isArray(value)) return value.slice();
    return value;
  }

  /**
   * Converts the value into the destination, or its component, then notifies
   * the destination's INotify. An invalid parameter fails with "invalid
   * binding"; it is never initialized here (Tr2ExternalParameter.cpp:137-169).
   *
   * @adapted Converts portable schema values for Carbon's Python conversion and throws each failed BlueStdResult, as the Python wrap raises it; a member with no portable conversion accepts only its current value.
   * @param {*} value Value to convert and assign.
   * @returns {boolean} True after assignment and notification.
   */
  SetValue(value)
  {
    if (!this.valid) throw new Error("invalid binding");

    const key = this._destinationEntry.key;
    const current = this._destination[key];
    const converted = Tr2ExternalParameter._convertValue(
      value,
      current,
      this._destinationType,
      this._destinationOffset
    );
    if (!converted.valid) throw new TypeError(converted.message);

    if (this._destinationOffset !== -1)
    {
      current[this._destinationOffset] = converted.value;
    }
    else if (ArrayBuffer.isView(current))
    {
      current.set(converted.value);
    }
    else if (Array.isArray(current))
    {
      for (let index = 0; index < current.length; index++) current[index] = converted.value[index];
    }
    else
    {
      this._destination[key] = converted.value;
    }

    // Tr2ExternalParameter.cpp:161-164; the member's key stands in for m_destination.
    if (this._notifyPtr) this._notifyPtr.OnModified(key);
    return true;
  }

  /**
   * Resolves destinationAttribute against the destination object, holding the
   * object, row, component offset and INotify cast; an unresolvable attribute
   * leaves valid false and still returns true (Tr2ExternalParameter.cpp:43-109).
   *
   * @adapted The held object and the row's JavaScript key stand in for BLUEMAPMEMBEROFFSET, and the value category the conversion needs is cached beside the row.
   * @returns {boolean} True, including when the destination is invalid.
   * @carbon
   */
  Initialize()
  {
    this._destination = null;
    this._destinationEntry = null;
    this._destinationOffset = -1;
    this._notifyPtr = null;
    this.valid = false;
    this._destinationType = null;

    if (!this.destinationObject || !this.destinationAttribute) return true;

    // Tr2ExternalParameter.cpp:59-86: the member name and its .xyzw/.rgba component.
    const parsed = Tr2ExternalParameter._parseAttribute(this.destinationAttribute);
    if (!parsed) return true;

    // Tr2ExternalParameter.cpp:88-94: the destination's row, by Carbon's FindEntry.
    const entry = Tr2ExternalParameter.findEntry(parsed.name, TriValueBinding._classTypeOf(this.destinationObject));
    if (!entry) return true;

    // Bug (Tr2ExternalParameter.cpp:152,178; Carbon known defect CE-314): a component needs only a float array
    // (Tr2ExternalParameter.cpp:95-104), never one long enough. Past a typed array's end the write is dropped and the
    // read is undefined; past a plain array's end the write extends the array.
    if (parsed.offset !== -1 && entry.type !== VARTYPE.FLOATARRAY) return true;

    this._destination = this.destinationObject;
    this._destinationEntry = entry;
    this._destinationOffset = parsed.offset;
    this._destinationType = Tr2ExternalParameter._describeValue(entry);
    this.valid = true;
    // Carbon BlueCastPtr( m_destinationObject ), a silent QueryThisInterface (Tr2ExternalParameter.cpp:107).
    this._notifyPtr = BeClasses.QueryThisInterface(this.destinationObject, INotify, this.destinationObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    return true;
  }

  /**
   * Re-resolves the cached destination entry after any field change.
   *
   * @param {string|null} [_value=null] Changed member name.
   * @returns {boolean} True after resolving the destination.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value = null)
  {
    this.Initialize();
    return true;
  }

  /**
   * The parameter's exposed name.
   *
   * @implemented
   * @returns {string} Exposed name.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the exposed name (Tr2ExternalParameter.cpp:122-125).
   *
   * @implemented
   * @param {string} name The name.
   * @returns {void}
   * @carbon
   */
  SetName(name)
  {
    this.name = name;
  }

  /**
   * Sets the destination object; it is resolved only by the next Initialize
   * (Tr2ExternalParameter.cpp:127-130).
   *
   * @implemented
   * @param {object|null} destinationObject Destination owner.
   * @returns {void}
   * @carbon
   */
  SetDestinationObject(destinationObject)
  {
    this.destinationObject = destinationObject;
  }

  /**
   * Sets the destination attribute; it is resolved only by the next Initialize
   * (Tr2ExternalParameter.cpp:132-135).
   *
   * @implemented
   * @param {string} attributeName Member name with an optional component.
   * @returns {void}
   * @carbon
   */
  SetDestinationAttribute(attributeName)
  {
    this.destinationAttribute = attributeName;
  }

  /**
   * Whether the last Initialize resolved the destination (m_valid).
   *
   * @implemented
   * @returns {boolean} Whether the destination resolved.
   * @carbon
   */
  IsValid()
  {
    return this.valid;
  }

  /**
   * The live value of the member resolved by Initialize; null while invalid.
   * Array values are the destination's own buffers, not copies
   * (Tr2ExternalParameter.cpp:195-198).
   *
   * @adapted Returns the portable field value instead of Carbon's raw Be::Var pointer.
   * @returns {*} Live destination value, or null.
   * @carbon
   */
  GetDestination()
  {
    return this.valid ? this._destination[this._destinationEntry.key] : null;
  }

  /**
   * The destination's row, or null while invalid
   * (Tr2ExternalParameter.cpp:200-203).
   *
   * @implemented
   * @returns {VarEntry|null} The row.
   * @carbon
   */
  GetDestinationEntry()
  {
    return this._destinationEntry;
  }

  /**
   * Creates a TriValueBinding already pointed at this parameter's destination
   * endpoint, leaving the source for the caller to set.
   *
   * @adapted Constructs the maintained portable TriValueBinding rather than a native Blue instance.
   * @returns {TriValueBinding} Binding with its destination assigned.
   * @carbon
   */
  CreateBinding()
  {
    const binding = new TriValueBinding();
    binding.SetDestination(this.destinationAttribute, this.destinationObject);
    return binding;
  }

  /**
   * Finds the attribute row of a name along the class's exposure chain: its
   * own table, then each parent's, the first row with no getter and the name.
   * Carbon: FindEntry (trinity/trinity/Tr2ExternalParameter.cpp:11-26), a free
   * function of the file's anonymous namespace.
   *
   * @adapted No byte offset is accumulated: the row's JavaScript key locates the member. Only Carbon's rows (origin BLUE) are searched, as Carbon's table holds only its own.
   * @param {string} name The exposed member name.
   * @param {ClassInfo|null} type The class information to search from, or null.
   * @returns {VarEntry|null} The row, or null.
   */
  static findEntry(name, type)
  {
    for (; type; type = type.parentClassInfo)
    {
      const memberTable = type.memberTable;
      for (let i = 0; i < memberTable.length; i++)
      {
        const entry = memberTable[i];
        if (entry.origin === ClassInfo.Origin.BLUE && !entry.getProperty && entry.name === name)
        {
          return entry;
        }
      }
    }
    return null;
  }

  /**
   * Classifies the destination row as boolean, string, number, fixed-length
   * float array or object reference, from its type name, VARTYPE and float count.
   * Custom: classifies the existing JavaScript value adapter.
   * @param {VarEntry} entry The destination's row.
   * @returns {object|null} Portable value category.
   */
  static _describeValue(entry)
  {
    const kind = VarEntry.typeNameOf(entry);
    if (kind === "boolean")
    {
      return { category: "boolean", kind };
    }
    // Carbon binds any member (Tr2ExternalParameter.cpp:88-108); path and
    // expression fields are strings too. SOF's banner parameters bind a
    // TriTextureParameter's path-typed resourcePath.
    if (kind === "string" || kind === "wstring" || kind === "sharedString" || kind === "sharedStringW" || kind === "path" || kind === "wpath"
      || kind === "expression")
    {
      return { category: "string", kind: "string" };
    }
    if (Tr2ExternalParameter._numericKinds.has(kind))
    {
      return { category: "number", kind };
    }
    if (entry.type === VARTYPE.FLOATARRAY && entry.length)
    {
      return { category: "floatArray", kind, length: entry.length };
    }
    if (kind === "rootRef")
    {
      return { category: "object", kind };
    }
    return null;
  }

  /** The numeric type names SetValue converts. */
  static _numericKinds = new Set([
    "int8", "uint8", "int16", "uint16", "int32", "uint32",
    "int64", "uint64", "float32", "float64"
  ]);

  /**
   * Validates an incoming value against the destination category and converts
   * it, returning { valid, value } or { valid, message }; a component write only
   * accepts a finite number.
   * Custom: preserves portable value conversion and validation.
   * @param {*} value Incoming value.
   * @param {*} current Current member value.
   * @param {object|null} destinationType Resolved category.
   * @param {number} offset Component offset or -1.
   * @returns {object} Conversion result or failure message.
   */
  static _convertValue(value, current, destinationType, offset)
  {
    if (offset !== -1)
    {
      return typeof value === "number" && Number.isFinite(value)
        ? { valid: true, value: Number(value) }
        : { valid: false, message: "float value expected" };
    }

    switch (destinationType ? destinationType.category : null)
    {
      case "boolean":
        return typeof value === "boolean"
          ? { valid: true, value }
          : { valid: false, message: "incompatible type" };
      case "string":
        return typeof value === "string"
          ? { valid: true, value }
          : { valid: false, message: "incompatible type" };
      case "number":
        return typeof value === "number" && Number.isFinite(value)
          ? { valid: true, value: Tr2ExternalParameter._castNumber(destinationType.kind, value) }
          : { valid: false, message: "incompatible type" };
      case "floatArray":
      {
        if (
          !Tr2ExternalParameter._isArrayLike(value) ||
          value.length !== destinationType.length
        )
        {
          return { valid: false, message: "incompatible type" };
        }
        const converted = new Array(destinationType.length);
        for (let index = 0; index < destinationType.length; index++)
        {
          if (typeof value[index] !== "number" || !Number.isFinite(value[index]))
          {
            return { valid: false, message: "incompatible type" };
          }
          converted[index] = Number(value[index]);
        }
        return { valid: true, value: converted };
      }
      case "object":
        return value === null || typeof value === "object" || typeof value === "function"
          ? { valid: true, value }
          : { valid: false, message: "incompatible type" };
      default:
        return Object.is(value, current)
          ? { valid: true, value }
          : { valid: false, message: "incompatible type" };
    }
  }

  /**
   * Truncates a number to the destination's integer kind; float kinds pass
   * through unchanged.
   * Custom: adapts integer storage to JavaScript numbers.
   * @param {string} kind Declared numeric kind.
   * @param {number} value Incoming number.
   * @returns {number} Converted number.
   */
  static _castNumber(kind, value)
  {
    switch (kind)
    {
      case "int8": return value << 24 >> 24;
      case "uint8": return value & 0xff;
      case "int16": return value << 16 >> 16;
      case "uint16": return value & 0xffff;
      case "int32": return value | 0;
      case "uint32": return value >>> 0;
      default: return Number(value);
    }
  }

  /**
   * Splits `field` or `field.x` into a name plus a component index (x/r zero
   * through w/a three); null for an empty name or an unrecognized suffix.
   * Custom: parses the portable component-name adapter.
   * @param {string} value Destination member expression.
   * @returns {object|null} Member name and component offset.
   */
  static _parseAttribute(value)
  {
    const dot = value.indexOf(".");
    if (dot === -1) return value ? { name: value, offset: -1 } : null;
    const offsets = { x: 0, r: 0, y: 1, g: 1, z: 2, b: 2, w: 3, a: 3 };
    const component = value.slice(dot + 1);
    return component.length === 1 && offsets[component] !== undefined ? { name: value.slice(0, dot), offset: offsets[component] } : null;
  }

  /**
   * Whether the value is an array or a typed-array view.
   * Custom: recognizes JavaScript array storage.
   * @param {*} value Candidate array.
   * @returns {boolean} Whether array storage is present.
   */
  static _isArrayLike(value)
  {
    return Array.isArray(value) || ArrayBuffer.isView(value);
  }

}

// Carbon's own query table has no exposure chain.
