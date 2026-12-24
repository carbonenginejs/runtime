// Source: trinity/trinity/Shader/Parameter/Tr2FloatParameter.h
// Source: trinity/trinity/Shader/Parameter/Tr2FloatParameter.cpp
import { exposure as be } from "#be";
import { IInitialize } from "#blue";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { ITriReroutable } from "../../core/ITriReroutable.js";
import { type } from "#schema";
import { hashFnv1Floats, hashFnv1String } from "#utils/hash";


/**
 * Single float value for a named shader constant, with optional rerouting into
 * an external scalar destination.
 */
@be.define({
  name: "Tr2FloatParameter",
  // Tr2FloatParameter.h:12-15: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectParameter, ITriReroutable, IInitialize ],
  // Tr2FloatParameter_Blue.cpp:10-22, in Carbon's order.
  interfaces: [ ITriEffectParameter, ITriReroutable, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "value", be.PERSISTONLY, "_value" ],
    [ be.PROP, "value" ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ]
  ]
})
export class Tr2FloatParameter extends ITriEffectParameter
{
  /** m_value: Carbon's float. A one-element typed array so GetDestination can hand out its address (&m_value). */
  _valueRef = new Float32Array([ 1 ]); // alloc: GetDestination hands out this array as &m_value

  /**
   * m_value [PERSISTONLY]: the persisted row reads and writes the scalar in `#valueRef[0]`; `value` is the property over GetValue / SetValue.
   *
   * @implemented
   * @returns {number} The stored value.
   */
  @type.float32
  get _value()
  {
    return this._valueRef[0];
  }

  /**
   * Writes the stored value.
   *
   * @implemented
   * @param {number} value The value; coerced to a number.
   */
  set _value(value)
  {
    this._valueRef[0] = Number(value);
  }


  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */
  @type.sharedString
  name = "";

  /** m_isUsedByEffect (bool) [READ] */
  @type.boolean
  usedByCurrentEffect = false;

  /** @carbon */
  _bindings = [];
  /** @carbon */
  _reroutedValue = null;

  /**
   * The shader constant name this value binds to; empty until authored.
   *
   * @implemented
   * @returns {string} The parameter's name.
   * @carbon
   */
  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: value bytes then name (Carbon hashes the interned name pointer).
   *
   * @adapted JavaScript has no interned name pointer to hash, so the name's characters are hashed.
   * @param {number} startingHash The hash to continue from.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash)
  {
    return hashFnv1String(this.name, hashFnv1Floats(this._valueRef, startingHash));
  }

  /**
   * Reads back through the reroute destination when one is set, so the result
   * reflects writes made by whoever owns that destination.
   *
   * @implemented
   * @returns {number} The value.
   * @carbon
   */
  GetValue()
  {
    if (this._reroutedValue)
    {
      this._valueRef[0] = this._reroutedValue[0];
    }
    return this._valueRef[0];
  }

  /**
   * Coerces to a number and writes through to the reroute destination when one is set.
   *
   * @implemented
   * @param {number} value The value; coerced to a number.
   * @carbon
   */
  SetValue(value)
  {
    this._valueRef[0] = Number(value);
    if (this._reroutedValue)
    {
      this._reroutedValue[0] = this._valueRef[0];
    }
  }

  /**
   * value (MAP_PROPERTY): Carbon's property over GetValue/SetValue, which the macro calls.
   * Carbon: MAP_PROPERTY (trinity/trinity/Shader/Parameter/Tr2FloatParameter_Blue.cpp:21).
   *
   * @implemented
   * @returns {number} The GetValue result.
   */
  @type.float32
  get value()
  {
    return this.GetValue();
  }

  /**
   * Writes the value through SetValue.
   *
   * @implemented
   * @param {number} value The value.
   */
  set value(value)
  {
    this.SetValue(value);
  }

  /**
   * Whether reads and writes currently go through an external destination.
   *
   * @implemented
   * @returns {boolean} Whether a reroute destination is set.
   * @carbon
   */
  IsRerouted()
  {
    return this._reroutedValue !== null;
  }

  /**
   * Points the parameter at an external float view and seeds it with the current value; a target under 4 bytes clears the reroute instead. Bindings are notified of the effective destination either way.
   *
   * @adapted a Float32Array view replaces Carbon's raw destination pointer
   * @param {Float32Array|null} dest The external float view; ignored when size is under 4.
   * @param {number} size destination capacity in bytes
   * @carbon
   */
  SetDestination(dest, size)
  {
    if (size >= 4)
    {
      this._reroutedValue = dest;
      this._reroutedValue[0] = this._valueRef[0];
    }
    else
    {
      this._reroutedValue = null;
    }
    // Carbon notifies each binding of the effective destination (Tr2FloatParameter.cpp:72).
    const bindings = this._bindings;
    for (let i = 0; i < bindings.length; i++)
    {
      const binding = bindings[i];
      binding.RerouteDestination(this.GetDestination().dest);
    }
  }

  /**
   * The float view an upload should read - the reroute target, or the parameter's
   * own storage (Carbon's &m_value) - with its 4-byte size.
   *
   * @adapted Carbon writes two output references; the view and its byte size are returned as an object.
   * @returns {{dest: Float32Array, size: number}} The view and its size in bytes.
   * @carbon
   */
  GetDestination()
  {
    return {
      dest: this._reroutedValue ?? this._valueRef,
      size: 4
    };
  }

  /**
   * Adds a binding to be notified whenever the destination is repointed.
   *
   * @adapted Carbon's CCP_ASSERT against a duplicate binding is a debug-build check and is not ported.
   * @param {object} binding The value binding told of destination changes.
   * @carbon
   */
  RegisterBinding(binding)
  {
    // Carbon push_back (Tr2FloatParameter.cpp:108).
    this._bindings.push(binding);
  }

  /**
   * Stops notifying a binding; unknown bindings are ignored.
   *
   * @implemented
   * @param {object} binding The value binding to remove.
   * @carbon
   */
  UnregisterBinding(binding)
  {
    // Carbon erases the first match (Tr2FloatParameter.cpp:114).
    const index = this._bindings.indexOf(binding);
    if (index >= 0)
    {
      this._bindings.splice(index, 1);
    }
  }

  /**
   * Records whether the shader reflects a constant of this name and drops a
   * stale reroute when the shader is gone; reflection metadata only, no GPU
   * handle.
   *
   * @implemented
   * @param {object|null} effectRes The shader whose reflected constants are checked; null when there is none.
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    if (!effectRes && this._reroutedValue)
    {
      this.SetDestination(null, 0);
    }
    // Tr2FloatParameter.cpp:130
    this.usedByCurrentEffect = !!effectRes && !!this.name && !!effectRes.GetConstant(this.name);
  }

  /**
   * Syncs any reroute destination with the current value; always returns true.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    if (this._reroutedValue)
    {
      this._reroutedValue[0] = this._valueRef[0];
    }
    return true;
  }

  /**
   * Writes the reroute destination's value, or the parameter's own, into the caller's float view
   * (Tr2FloatParameter.cpp:35-46).
   * Carbon declaration: Tr2FloatParameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/Tr2FloatParameter.h:31).
   *
   * @adapted a Float32Array view replaces the byte pointer, so whole floats are written: a size under 4 bytes writes
   *   nothing, where Carbon copies that many bytes of the float.
   * @param {number} _inputType The shader stage; unused.
   * @param {Float32Array} destHandle Receives the value.
   * @param {number} size The destination's size in bytes; at most one float is written (Tr2FloatParameter.cpp:40, :44).
   * @param {object} _renderContext The render context; unused, as in Carbon.
   * @carbon
   */
  CopyValueToEffect(_inputType, destHandle, size, _renderContext)
  {
    const count = Math.min(1, Math.floor(size / 4));
    for (let i = 0; i < count; i++)
    {
      destHandle[i] = (this._reroutedValue ?? this._valueRef)[i];
    }
  }

  /**
   * JS convenience: raw values this parameter class claims for map-form inference.
   *
   * @param {*} value The raw value.
   * @returns {boolean} Whether it is a number.
   */
  static isValue(value)
  {
    return typeof value === "number";
  }

}

// Exact identities from Tr2FloatParameter_Blue.cpp; no exposure chain.
