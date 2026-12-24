// Source: trinity/trinity/Controllers/Tr2ControllerFloatVariable.h
// Source: trinity/trinity/Controllers/Tr2ControllerFloatVariable.cpp
// Source: trinity/trinity/Controllers/Tr2ControllerFloatVariable_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { Type } from "../enums.js";


/**
 * One named float slot of a controller's variable set, mirroring its value into
 * the controller's packed expression buffer and raising its dirty bit whenever
 * it changes.
 *
 * Tr2Controller owns these slots in variables. During Link it assigns each slot
 * an index in its Float32Array expression buffer and assigns dirty bits to the
 * first 64 variables. Expressions consume that shared buffer rather than reading
 * the authored fields individually. The controller clears both bindings on Unlink.
 *
 * The authored name, defaultValue, variableType and enumValues persist; value is
 * runtime state initialized from defaultValue. This class mirrors values and
 * marks changes; it does not evaluate expressions or clear consumed dirty bits.
 * The destination storage remains caller-owned.
 */
@be.define({
  name: "Tr2ControllerFloatVariable",
  // Tr2ControllerFloatVariable.h:6-7: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify ],
  // Tr2ControllerFloatVariable_Blue.cpp:22-31, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "variableType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2ControllerFloatVariable.Type" ],
    [ be.ATTR, "value", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "defaultValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "enumValues", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ControllerFloatVariable extends IInitialize
{
  /** Authored variable name. */
  @type.string
  name = "";

  /**
   * Editor presentation type; runtime storage remains float32.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Controllers/Tr2ControllerFloatVariable_Blue.cpp:28); chooser TypeChooser (trinity/trinity/Controllers/Tr2ControllerFloatVariable_Blue.cpp:9).
   */
  @type.int32
  @type.enum("trinity.Tr2ControllerFloatVariable.Type")
  variableType = Type.FLOAT;

  /** Current runtime value; changes notify but do not persist. */
  @type.float32
  value = 0;

  /** Authored value assigned by Initialize without publishing. */
  @type.float32
  defaultValue = 0;

  /** Comma-separated editor value/name choices. */
  @type.string
  enumValues = "";

  /**
   * Caller-owned storage or callback for the live float.
   *
   * @carbon
   */
  _destination = null;

  /** Indexed destination slot used by the JavaScript pointer adapter. */
  _destinationIndex = 0;

  /**
   * Caller-owned { lo, hi } holder for the controller dirty mask.
   *
   * @carbon
   */
  _dirtyMaskDestination = null;

  /**
   * Bits published by native value notifications and SetValue: Carbon's uint64_t as its low and high 32-bit halves,
   * as JavaScript has no unboxed 64-bit integer and BigInt allocates.
   *
   * @carbon
   */
  _dirtyMask = { lo: 0, hi: 0 };

  /**
   * Initializes the runtime value from the authored default.
   *
   * Carbon assigns only m_value (Tr2ControllerFloatVariable.cpp:17-20).
   * Controller linking later publishes it through SetDestinationBuffer.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    this.value = this.defaultValue;
    return true;
  }

  /**
   * Mirrors notified value changes to the bound destination and dirty mask.
   *
   * Writes the value before marking the dirty bit. Missing destinations are
   * ignored; errors from an installed destination callback propagate.
   *
   * @param {string|null} _propertyName Unused modified member name.
   * @returns {boolean} Always true after both operations succeed.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_propertyName)
  {
    this._writeDestination();
    this._markDirty();
    return true;
  }

  /**
   * Gets the authored variable name.
   *
   * @implemented
   * @returns {string} Name used by the controller to expose this expression slot.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Gets the current variable value.
   *
   * @implemented
   * @returns {number} Current value, without reading the destination back.
   * @carbon
   */
  GetValue()
  {
    return this.value;
  }

  /**
   * Sets the value, writes the bound destination, and marks its dirty bit.
   *
   * Carbon performs all three operations even for an equal value
   * (Tr2ControllerFloatVariable.cpp:46-56).
   *
   * @implemented
   * @param {number} value New value for the float32 schema field.
   * @returns {void}
   * @carbon
   */
  SetValue(value)
  {
    this.value = value;
    this._writeDestination();
    this._markDirty();
  }

  /**
   * Binds a destination buffer slot and immediately writes the current value.
   *
   * @adapted JavaScript has no float pointer, so the destination is an indexed
   *   array, a writable value holder, or a callback receiving the current value.
   *   A holder takes precedence over indexed access. Null detaches the destination.
   *   This operation does not mark the dirty bit or take ownership of storage.
   * @param {Array<number>|Float32Array|{value: number}|function(number): void|null} buffer Destination.
   * @param {number} [index=0] Slot used only for an indexed destination.
   * @returns {void}
   * @carbon
   */
  SetDestinationBuffer(buffer, index = 0)
  {
    this._destination = buffer;
    this._destinationIndex = index;
    this._writeDestination();
  }

  /**
   * Binds a dirty-mask holder used when the variable changes (Tr2ControllerFloatVariable.cpp:68-72).
   *
   * @adapted JavaScript has no unboxed 64-bit integer and BigInt allocates: a { lo, hi } holder of 32-bit halves
   *   replaces Carbon's uint64_t pointer, and the mask comes as its two halves; the high half defaults to 0, so
   *   Carbon's SetDirtyMask( nullptr, 0 ) reads (null, 0). Binding does not set bits; null detaches the holder.
   * @param {{lo: number, hi: number}|null} maskDestination Caller-owned mask holder.
   * @param {number} maskLo The low 32 bits to OR into the holder on modification.
   * @param {number} maskHi The high 32 bits.
   * @returns {void}
   * @carbon
   */
  SetDirtyMask(maskDestination, maskLo, maskHi)
  {
    this._dirtyMaskDestination = maskDestination;
    this._dirtyMask.lo = maskLo;
    this._dirtyMask.hi = maskHi;
  }

  /**
   * Writes the current value to the bound destination buffer.
   *
   * Calls a function destination, assigns a holder's value, or writes the selected
   * array slot. Does nothing when detached; destination failures propagate.
   *
   * @returns {void}
   */
  _writeDestination()
  {
    if (this._destination)
    {
      if (typeof this._destination === "function")
      {
        this._destination(this.value);
      }
      else if ("value" in this._destination)
      {
        this._destination.value = this.value;
      }
      else
      {
        this._destination[this._destinationIndex] = this.value;
      }
    }
  }

  /**
   * ORs the configured dirty bits into the bound dirty-mask holder, each 32-bit half kept unsigned.
   *
   * Does nothing when detached and never clears existing bits.
   *
   * @returns {void}
   */
  _markDirty()
  {
    const destination = this._dirtyMaskDestination;
    if (destination === null)
    {
      return;
    }
    const dirtyMask = this._dirtyMask;
    destination.lo = (destination.lo | dirtyMask.lo) >>> 0;
    destination.hi = (destination.hi | dirtyMask.hi) >>> 0;
  }

  /**
   * Returns the editable value-kind label for a controller variable type.
   * These UI labels are ours; Carbon exposes the enum and chooser labels only.
   * @param {number} variableType Native Type value.
   * @returns {string} The kind, falling back to number for unknown values.
   */
  static getTypeName(variableType)
  {
    return Tr2ControllerFloatVariable.typeNames[variableType] ?? "number";
  }

  /**
   * Editable value-kind labels indexed by native Type.
   * @type {Object<number, string>}
   */
  static typeNames = { [Type.FLOAT]: "number", [Type.INTEGER]: "integer", [Type.BOOLEAN]: "boolean", [Type.ENUM]: "enum" };

  /**
   * Native presentation enum exposed for JavaScript callers.
   *
   * @carbon
   */
  static Type = Type;

}

// Native exposure ends at this concrete table (Tr2ControllerFloatVariable_Blue.cpp).
