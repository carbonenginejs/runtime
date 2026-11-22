import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/Tr2ExternalParameter.h
// Source: trinity/trinity/Tr2ExternalParameter.cpp
// Source: trinity/trinity/Tr2ExternalParameter_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { VARTYPE } from "#consts/blue";
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../../global/blueexposure/VarEntry.js";
import { IInitialize } from "#exposure/IInitialize";
import { INotify } from "#exposure/INotify";
import { TriValueBinding } from "./TriValueBinding.js";

/**
 * A named handle onto one attribute - optionally one vector component - of
 * another object, exposing it for type-checked reads and writes.
 */
@be.define({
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

  /** Resolved destination member name; rebuilt by Initialize. */
  _destinationName = "";

  /** Resolved component offset, or -1 for the complete member. */
  _destinationOffset = -1;

  /**
   * m_destinationEntry: the destination's row, or null.
   *
   * @carbon
   */
  _destinationEntry = null;

  /** Cached portable value category used for conversion. */
  _destinationType = null;

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_destinationObject (IRootPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref.weak("IRoot")
  destinationObject = null;

  /** m_destinationAttribute (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  destinationAttribute = "";

  /** m_valid (bool) [READ] */
  @type.boolean
  valid = false;

  /**
   * Carbon method GetValue (MAP_METHOD_AND_WRAP).
   *
   * @adapted Returns a defensive JavaScript value copy in place of Carbon's BlueScriptValue conversion.
   * @returns {*} Defensive copy for arrays, otherwise the bound value.
   */
  GetValue()
  {
    if (!this.valid) this.Initialize();
    if (!this.valid) throw new Error("invalid binding");
    const value = this.destinationObject[this._destinationName];
    if (this._destinationOffset !== -1) return value[this._destinationOffset];
    if (ArrayBuffer.isView(value)) return value.slice();
    if (Array.isArray(value)) return value.slice();
    return value;
  }

  /**
   * Carbon method SetValue (MAP_METHOD_AND_WRAP).
   *
   * @adapted Validates and converts portable schema values before assignment instead of using Carbon's Python Blue conversion bridge.
   * @param {*} value Value to convert and assign.
   * @returns {boolean} True after assignment and notification.
   */
  SetValue(value)
  {
    if (!this.valid) this.Initialize();
    if (!this.valid) throw new Error("invalid binding");
    const current = this.destinationObject[this._destinationName];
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
      this.destinationObject[this._destinationName] = converted.value;
    }
    Tr2ExternalParameter._notify(this.destinationObject, this._destinationName);
    return true;
  }

  /**
   * Resolves destinationAttribute against the destination object, caching the
   * schema field, component offset and value category; an unresolvable attribute
   * leaves valid false and still returns true.
   *
   * @adapted The row's JavaScript key stands in for BLUEMAPMEMBEROFFSET, and the value category the conversion needs is cached beside the row.
   * @returns {boolean} True, including when the destination is invalid.
   * @carbon
   */

  Initialize()
  {
    this.valid = false;
    this._destinationName = "";
    this._destinationOffset = -1;
    this._destinationEntry = null;
    this._destinationType = null;
    if (!this.destinationObject || !this.destinationAttribute) return true;
    const parsed = Tr2ExternalParameter._parseAttribute(this.destinationAttribute);
    if (!parsed) return true;
    // Tr2ExternalParameter.cpp:88-94: the destination's row, by Carbon's FindEntry.
    const entry = Tr2ExternalParameter.findEntry(parsed.name, TriValueBinding._classTypeOf(this.destinationObject));
    if (!entry) return true;
    const valueType = Tr2ExternalParameter._describeValue(entry);
    if (!valueType) return true;
    if (
      parsed.offset !== -1 &&
      (valueType.category !== "floatArray" || valueType.length <= parsed.offset)
    )
    {
      return true;
    }
    this._destinationName = entry.key;
    this._destinationOffset = parsed.offset;
    this._destinationEntry = entry;
    this._destinationType = valueType;
    this.valid = true;
    return true;
  }

  /**
   * Re-resolves the cached destination entry after any field change.
   *
   * @implemented
   * @param {string|null} [_value=null] Changed member name.
   * @returns {boolean} True after resolving the destination.
   * @carbon
   */

  OnModified(_value = null)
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
   * Sets the exposed name, coercing null to an empty string.
   *
   * @adapted Normalizes JavaScript inputs to a string, including null to an empty name, before assignment.
   * @param {*} name Name normalized by the portable string adapter.
   * @returns {void}
   * @carbon
   */

  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Rebinds the destination object and immediately re-resolves the cached entry,
   * where Carbon defers that to its notify lifecycle.
   *
   * @adapted Normalizes a nullish object and eagerly rebuilds the portable entry cache; Carbon assigns the pointer and uses its notify lifecycle.
   * @param {object|null} destinationObject Destination owner.
   * @returns {void}
   * @carbon
   */

  SetDestinationObject(destinationObject)
  {
    this.destinationObject = destinationObject ?? null;
    this.Initialize();
  }

  /**
   * Rebinds the destination attribute and immediately re-resolves the cached
   * entry.
   *
   * @adapted Normalizes the attribute to a string and eagerly rebuilds the portable entry cache; Carbon assigns the string and uses its notify lifecycle.
   * @param {*} destinationAttribute Member name with an optional component.
   * @returns {void}
   * @carbon
   */

  SetDestinationAttribute(destinationAttribute)
  {
    this.destinationAttribute = String(destinationAttribute ?? "");
    this.Initialize();
  }

  /**
   * Whether the destination attribute currently resolves to a supported value
   * shape.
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
   * The live value of the bound attribute, re-resolving first if needed; null
   * when the binding cannot be resolved. Array values are the destination's own
   * buffers, not copies.
   *
   * @adapted Returns the portable field value instead of Carbon's raw Be::Var pointer.
   * @returns {*} Live destination value, or null.
   * @carbon
   */

  GetDestination()
  {
    if (!this.valid) this.Initialize();
    return this.valid ? this.destinationObject[this._destinationName] : null;
  }

  /**
   * The destination's row, or null while invalid.
   *
   * @implemented
   * @returns {VarEntry|null} The row.
   * @carbon
   */

  GetDestinationEntry()
  {
    return this.valid ? this._destinationEntry : null;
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
    if (kind === "string" || kind === "wstring" || kind === "path" || kind === "wpath" || kind === "expression")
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

    switch (destinationType?.category)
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
   * @param {*} attribute Destination member expression.
   * @returns {object|null} Member name and component offset.
   */
  static _parseAttribute(attribute)
  {
    const value = String(attribute ?? "");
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

  /**
   * Notifies a destination that implements the native INotify contract.
   * Source: trinity/trinity/Tr2ExternalParameter.cpp:107,161-164
   * Custom: the JavaScript member name represents Carbon's destination member pointer.
   * @param {object} object Destination owner.
   * @param {string} name Changed member name.
   * @returns {void} No return value.
   */
  static _notify(object, name)
  {
    const notify = CjsGraph.cast(object, INotify);
    if (notify) notify.OnModified(name);
  }

}

// Carbon's own query table has no exposure chain.
