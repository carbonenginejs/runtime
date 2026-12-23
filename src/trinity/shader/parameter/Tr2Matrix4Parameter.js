// Source: trinity/trinity/Shader/Parameter/Tr2Matrix4Parameter.h
// Source: trinity/trinity/Shader/Parameter/Tr2Matrix4Parameter.cpp
import { exposure as be } from "#be";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { ITriReroutable } from "../../core/ITriReroutable.js";
import { mat4 } from "#math/mat4";
import { type } from "#schema";
import { FNV1_INITIAL, hashFnv1Floats, hashFnv1String } from "#utils/hash";


/**
 * 4x4 matrix value for a named shader constant, with optional rerouting into an
 * external 64-byte destination.
 */
@be.define({
  name: "Tr2Matrix4Parameter",
  // Tr2Matrix4Parameter.h:20-22: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectParameter, ITriReroutable ],
  interfaces: [ ITriEffectParameter, ITriReroutable ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "value", be.PERSISTONLY ],
    [ be.ATTR, "usedByCurrentTechnique", be.READ ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ]
  ]
})
export class Tr2Matrix4Parameter extends ITriEffectParameter
{

  /** m_value (Matrix) [PERSISTONLY] */
  @type.mat4
  value = mat4.create();

  /** m_isUsedByEffect (bool) [READ], exposed as "usedByCurrentTechnique" (Tr2Matrix4Parameter_Blue.cpp:26). */
  @type.boolean
  usedByCurrentTechnique = false;



  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */
  @type.sharedString
  name = "";

  /** @carbon */
  _bindings = [];

  /** @carbon */
  _reroutedValue = null;

  /**
   * Carbon's second name for m_isUsedByEffect, "usedByCurrentEffect" (Tr2Matrix4Parameter_Blue.cpp:27): reads usedByCurrentTechnique.
   *
   * @implemented
   * @returns {boolean} Whether the current technique uses the parameter.
   */
  @type.boolean
  get usedByCurrentEffect()
  {
    return this.usedByCurrentTechnique;
  }

  /**
   * The shader constant name this matrix binds to; empty until authored.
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
   * Content hash: matrix bytes then name.
   *
   * @adapted JavaScript has no interned name pointer to hash, so the name's characters are hashed; the value is folded
   *   through hashFnv1Floats, which reads NaN and -0 as 0 where Carbon hashes the raw bytes. Added: startingHash
   *   defaults to the FNV-1 initial value, where Carbon's argument is required.
   * @param {number} [startingHash] The hash to continue from; the FNV-1 initial value by default.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash = FNV1_INITIAL)
  {
    return hashFnv1String(this.name, hashFnv1Floats(this.value, startingHash));
  }

  /**
   * Refreshes from the reroute destination when one is set, then copies 16 components out.
   *
   * @implemented
   * @param {Float32Array} out Receives the 16 components.
   * @returns {Float32Array} out.
   * @carbon
   */
  GetValue(out)
  {
    if (this._reroutedValue)
    {
      for (let i = 0; i < 16; i++)
      {
        this.value[i] = this._reroutedValue[i];
      }
    }
    for (let i = 0; i < 16; i++)
    {
      out[i] = this.value[i];
    }
    return out;
  }

  /**
   * Copies 16 components in and writes through to the reroute destination when
   * one is set.
   *
   * @implemented
   * @param {ArrayLike<number>} value The 16 components.
   * @carbon
   */
  SetValue(value)
  {
    for (let i = 0; i < 16; i++)
    {
      this.value[i] = value[i];
    }
    if (this._reroutedValue)
    {
      for (let i = 0; i < 16; i++)
      {
        this._reroutedValue[i] = this.value[i];
      }
    }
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
   * Points the parameter at an external destination and seeds it with the current matrix; a target under 64 bytes or not writable as 16 components clears the reroute instead. Bindings are notified of the effective destination either way.
   *
   * @adapted a Float32Array view replaces Carbon's raw destination pointer. Added: size defaults to 64, where Carbon's
   *   argument is required.
   * @param {Float32Array|null} dest The external destination, written as 16 components.
   * @param {number} [size] destination capacity in bytes, not components
   * @carbon
   */
  SetDestination(dest, size = 64)
  {
    if (size >= 64)
    {
      this._reroutedValue = dest;
      for (let i = 0; i < 16; i++)
      {
        dest[i] = this.value[i];
      }
    }
    else
    {
      this._reroutedValue = null;
    }
    // Carbon notifies each binding of the effective destination (Tr2Matrix4Parameter.cpp:68).
    for (const binding of this._bindings)
    {
      binding.RerouteDestination(this.GetDestination().dest);
    }
  }

  /**
   * The array an upload should read - the reroute target when set, otherwise the
   * parameter's own matrix - paired with its 64-byte size. The array is
   * borrowed, not copied.
   *
   * @adapted Carbon writes two output references; the view and its byte size are returned as an object.
   * @returns {{dest: Float32Array, size: number}} The array and its size in bytes.
   * @carbon
   */
  GetDestination()
  {
    return {
      dest: this._reroutedValue ?? this.value,
      size: 64
    };
  }

  /**
   * Adds a binding to be notified whenever the destination is repointed.
   *
   * @adapted Carbon's CCP_ASSERT on a null binding is a debug-build check and is not ported.
   * @param {object} binding The value binding told of destination changes.
   * @carbon
   */
  RegisterBinding(binding)
  {
    // Carbon push_back (Tr2Matrix4Parameter.cpp:105).
    this._bindings.push(binding);
  }

  /**
   * Stops notifying a binding; unknown bindings are ignored.
   *
   * @adapted Carbon's CCP_ASSERT on a null binding is a debug-build check and is not ported.
   * @param {object} binding The value binding to remove.
   * @carbon
   */
  UnregisterBinding(binding)
  {
    // Carbon erases the first match (Tr2Matrix4Parameter.cpp:114).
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
    // Tr2Matrix4Parameter.cpp:136-150
    const used = !!this.name && !!effectRes && !!effectRes.GetConstant(this.name);
    this.usedByCurrentTechnique = used;
  }

  /**
   * Writes the 16 components an upload should use into the caller's destination:
   * the reroute destination's while rerouted, otherwise the value, leaving the
   * stored matrix as it is (Tr2Matrix4Parameter.cpp:27-41). The element order is
   * copied as-is, with no transpose.
   * Carbon declaration: Tr2Matrix4Parameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/Tr2Matrix4Parameter.h:45).
   *
   * @adapted a Float32Array view replaces the byte pointer, so sixteen whole components are written and the size clamp is gone.
   * @param {number} _inputType The shader stage; unused.
   * @param {Float32Array} out Receives the 16 components.
   * @carbon
   */
  CopyValueToEffect(_inputType, out)
  {
    const source = this._reroutedValue ?? this.value;
    for (let i = 0; i < 16; i++)
    {
      out[i] = source[i];
    }
  }

  /**
   * JS convenience: raw values this parameter class claims for map-form inference.
   *
   * @param {*} value The raw value.
   * @returns {boolean} Whether it is an array or typed array of 16 numbers.
   */
  static isValue(value)
  {
    return (Array.isArray(value) || ArrayBuffer.isView(value)) && value.length === 16 && Array.prototype.every.call(value, component => typeof component === "number");
  }

}

// Exact identities from Tr2Matrix4Parameter_Blue.cpp; no exposure chain.
