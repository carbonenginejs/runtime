// Source: trinity/trinity/Shader/Parameter/Tr2Vector4Parameter.h
// Source: trinity/trinity/Shader/Parameter/Tr2Vector4Parameter.cpp
import { exposure as be } from "#be";
import { IInitialize } from "#blue";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { ITriReroutable } from "../../core/ITriReroutable.js";
import { num } from "#math/num";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { hashFnv1Floats, hashFnv1String } from "#utils/hash";


/**
 * Four-component float value for a named shader constant, with sRGB gamma
 * handling and optional rerouting into an external destination.
 */
@be.define({
  name: "Tr2Vector4Parameter",
  // Tr2Vector4Parameter.h:13-16: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectParameter, ITriReroutable, IInitialize ],
  interfaces: [ ITriEffectParameter, ITriReroutable, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "value", be.PERSISTONLY ],
    [ be.PROP, "x" ],
    [ be.PROP, "y" ],
    [ be.PROP, "z" ],
    [ be.PROP, "w" ],
    [ be.PROP, "v1" ],
    [ be.PROP, "v2" ],
    [ be.PROP, "v3" ],
    [ be.PROP, "v4" ],
    [ be.ATTR, "usedByCurrentTechnique", be.READ ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ],
    [ be.ATTR, "isSrgb", be.READ ]
  ]
})
export class Tr2Vector4Parameter extends ITriEffectParameter
{

  /** m_value (Vector4) [PERSISTONLY] */
  @type.vec4
  value = vec4.fromValues(1, 1, 1, 1);

  /** m_isSrgb (bool) [READ] */
  @type.boolean
  isSrgb = false;

  /** m_isUsedByEffect (bool) [READ], exposed as "usedByCurrentTechnique" (Tr2Vector4Parameter_Blue.cpp:85). */
  @type.boolean
  usedByCurrentTechnique = false;

  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */
  @type.sharedString
  name = "";

  /**
   * Carbon `m_linearValue`: the gamma-to-linear mirror of `value`, uploaded
   * instead of it when the bound constant is sRGB.
   *
   * Carbon embeds the member, initialised to (1, 1, 1, 1) (Tr2Vector4Parameter.cpp:12); it is refreshed only while
   * the constant is sRGB, so it keeps its last value otherwise.
   *
   * @type {Float32Array}
   * @carbon
   */
  linearValue = vec4.fromValues(1, 1, 1, 1);

  /** @carbon */
  _bindings = [];

  /** @carbon */
  _reroutedValue = null;

  /**
   * Carbon's second name for m_isUsedByEffect, "usedByCurrentEffect" (Tr2Vector4Parameter_Blue.cpp:86): reads usedByCurrentTechnique.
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
   * Blue MAP_PROPERTY "x"/"v1" - refreshes from the rerouted value on read.
   *
   * @returns {number} Component 0.
   */
  @type.float32
  get x()
  {
    return this.GetX();
  }

  /**
   * Writes component 0 through SetX.
   *
   * @param {number} component The new value of component 0.
   */
  set x(component)
  {
    this.SetX(component);
  }

  /**
   * Blue MAP_PROPERTY "y"/"v2".
   *
   * @returns {number} Component 1.
   */
  @type.float32
  get y()
  {
    return this.GetY();
  }

  /**
   * Writes component 1 through SetY.
   *
   * @param {number} component The new value of component 1.
   */
  set y(component)
  {
    this.SetY(component);
  }

  /**
   * Blue MAP_PROPERTY "z"/"v3".
   *
   * @returns {number} Component 2.
   */
  @type.float32
  get z()
  {
    return this.GetZ();
  }

  /**
   * Writes component 2 through SetZ.
   *
   * @param {number} component The new value of component 2.
   */
  set z(component)
  {
    this.SetZ(component);
  }

  /**
   * Blue MAP_PROPERTY "w"/"v4".
   *
   * @returns {number} Component 3.
   */
  @type.float32
  get w()
  {
    return this.GetW();
  }

  /**
   * Writes component 3 through SetW.
   *
   * @param {number} component The new value of component 3.
   */
  set w(component)
  {
    this.SetW(component);
  }

  /**
   * Blue MAP_PROPERTY alias reading `x`.
   *
   * @returns {number} The x component.
   */
  @type.float32
  get v1()
  {
    return this.x;
  }

  /**
   * Blue MAP_PROPERTY alias writing `x`.
   *
   * @param {number} component The new x component.
   */
  set v1(component)
  {
    this.x = component;
  }

  /**
   * Blue MAP_PROPERTY alias reading `y`.
   *
   * @returns {number} The y component.
   */
  @type.float32
  get v2()
  {
    return this.y;
  }

  /**
   * Blue MAP_PROPERTY alias writing `y`.
   *
   * @param {number} component The new y component.
   */
  set v2(component)
  {
    this.y = component;
  }

  /**
   * Blue MAP_PROPERTY alias reading `z`.
   *
   * @returns {number} The z component.
   */
  @type.float32
  get v3()
  {
    return this.z;
  }

  /**
   * Blue MAP_PROPERTY alias writing `z`.
   *
   * @param {number} component The new z component.
   */
  set v3(component)
  {
    this.z = component;
  }

  /**
   * Blue MAP_PROPERTY alias reading `w`.
   *
   * @returns {number} The w component.
   */
  @type.float32
  get v4()
  {
    return this.w;
  }

  /**
   * Blue MAP_PROPERTY alias writing `w`.
   *
   * @param {number} component The new w component.
   */
  set v4(component)
  {
    this.w = component;
  }

  /**
   * `GetX` (Tr2Vector4Parameter.cpp:105-113): component 0, taken from the reroute destination first when one is set.
   *
   * @implemented
   * @returns {number} Component 0.
   * @carbon
   */
  GetX()
  {
    if (this._reroutedValue) this.value[0] = this._reroutedValue[0];
    return this.value[0];
  }

  /**
   * `GetY` (Tr2Vector4Parameter.cpp:123-131): component 1, taken from the reroute destination first when one is set.
   *
   * @implemented
   * @returns {number} Component 1.
   * @carbon
   */
  GetY()
  {
    if (this._reroutedValue) this.value[1] = this._reroutedValue[1];
    return this.value[1];
  }

  /**
   * `GetZ` (Tr2Vector4Parameter.cpp:141-149): component 2, taken from the reroute destination first when one is set.
   *
   * @implemented
   * @returns {number} Component 2.
   * @carbon
   */
  GetZ()
  {
    if (this._reroutedValue) this.value[2] = this._reroutedValue[2];
    return this.value[2];
  }

  /**
   * `GetW` (Tr2Vector4Parameter.cpp:159-167): component 3, taken from the reroute destination first when one is set.
   *
   * @implemented
   * @returns {number} Component 3.
   * @carbon
   */
  GetW()
  {
    if (this._reroutedValue) this.value[3] = this._reroutedValue[3];
    return this.value[3];
  }

  /**
   * `SetX` (Tr2Vector4Parameter.cpp:177-189): component 0, its linear mirror while the constant is sRGB, and the
   * reroute destination's component 0 when one is set; the other components are left as they are.
   *
   * @implemented
   * @param {number} x The new component 0.
   * @returns {void}
   * @carbon
   */
  SetX(x)
  {
    this.value[0] = x;
    if (this.isSrgb) this.linearValue[0] = num.gammaToLinearCarbon(this.value[0]);
    if (this._reroutedValue) this._reroutedValue[0] = x;
  }

  /**
   * `SetY` (Tr2Vector4Parameter.cpp:199-211): component 1, its linear mirror while the constant is sRGB, and the
   * reroute destination's component 1 when one is set; the other components are left as they are.
   *
   * @implemented
   * @param {number} y The new component 1.
   * @returns {void}
   * @carbon
   */
  SetY(y)
  {
    this.value[1] = y;
    if (this.isSrgb) this.linearValue[1] = num.gammaToLinearCarbon(this.value[1]);
    if (this._reroutedValue) this._reroutedValue[1] = y;
  }

  /**
   * `SetZ` (Tr2Vector4Parameter.cpp:221-233): component 2, its linear mirror while the constant is sRGB, and the
   * reroute destination's component 2 when one is set; the other components are left as they are.
   *
   * @implemented
   * @param {number} z The new component 2.
   * @returns {void}
   * @carbon
   */
  SetZ(z)
  {
    this.value[2] = z;
    if (this.isSrgb) this.linearValue[2] = num.gammaToLinearCarbon(this.value[2]);
    if (this._reroutedValue) this._reroutedValue[2] = z;
  }

  /**
   * `SetW` (Tr2Vector4Parameter.cpp:243-251): component 3, its linear mirror while the constant is sRGB, and the
   * reroute destination's component 3 when one is set; the other components are left as they are.
   *
   * @implemented
   * @param {number} w The new component 3.
   * @returns {void}
   * @carbon
   */
  SetW(w)
  {
    this.value[3] = w;
    // Fix (Tr2Vector4Parameter.cpp:243-251; Carbon known defect CE-496): Carbon's SetW leaves the linear mirror's w stale
    // on an sRGB constant, which then uploads its old alpha; ours copies w into it as the whole-value conversion does
    // (TriUtil.h:179-184).
    if (this.isSrgb) this.linearValue[3] = w;
    if (this._reroutedValue) this._reroutedValue[3] = w;
  }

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
   * Content hash: authored value bytes then name.
   *
   * @adapted JavaScript has no interned name pointer to hash, so the name's characters are hashed; the value is folded
   *   through hashFnv1Floats, which reads NaN and -0 as 0 where Carbon hashes the raw bytes.
   * @param {number} startingHash The hash to continue from.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash)
  {
    return hashFnv1String(this.name, hashFnv1Floats(this.value, startingHash));
  }

  // Carbon returns `const Vector4&` - a reference the compiler forbids writing
  // through (Tr2Vector4Parameter.cpp:56-67). JavaScript has no const reference,
  // so returning this.value would hand a caller a live handle on the
  // parameter's own state, and a stray write would change the parameter
  // without refreshing the linear mirror or reaching the reroute destination.
  // The caller gets a copy in the buffer they supply.

  /**
   * Refreshes from the reroute destination when one is set, then copies the
   * components into `out`.
   *
   * @adapted Carbon returns a const reference to its own value; JavaScript cannot express
   *   that, so this copies rather than exposing internal state.
   * @param {vec4} out Receives the four components.
   * @returns {vec4} out.
   * @carbon
   */
  GetValue(out)
  {
    this._RefreshFromReroute();
    for (let i = 0; i < 4; i++)
    {
      out[i] = this.value[i];
    }
    return out;
  }

  /**
   * Pulls the reroute destination into the stored value, without copying it out.
   *
   * @returns {vec4} The stored value.
   */
  _RefreshFromReroute()
  {
    if (this._reroutedValue)
    {
      for (let i = 0; i < 4; i++)
      {
        this.value[i] = this._reroutedValue[i];
      }
    }
    return this.value;
  }

  /**
   * Copies four components in, refreshes the linear mirror and writes through to
   * the reroute destination when one is set.
   *
   * @implemented
   * @param {ArrayLike<number>} value The four components.
   * @carbon
   */
  SetValue(value)
  {
    for (let i = 0; i < 4; i++)
    {
      this.value[i] = value[i];
    }
    this._updateLinearValue();
    if (this._reroutedValue)
    {
      for (let i = 0; i < 4; i++)
      {
        this._reroutedValue[i] = this.value[i];
      }
    }
  }

  /**
   * Whether reads and writes go through an external destination; an sRGB
   * constant is never rerouted, because its value must be gamma-converted before
   * upload.
   *
   * @implemented
   * @returns {boolean} Whether a reroute destination is set and the constant is not sRGB.
   * @carbon
   */
  IsRerouted()
  {
    return !this.isSrgb && this._reroutedValue !== null;
  }

  /**
   * Points the parameter at an external destination and seeds it with the current value; a target smaller than 16 bytes, not writable as four components, or belonging to an sRGB constant clears the reroute instead. Registered bindings are notified of the effective destination either way.
   *
   * @adapted a Float32Array view replaces Carbon's raw destination pointer.
   * @param {Float32Array|null} dest The external destination, written as four components.
   * @param {number} size destination capacity in bytes, not components
   * @carbon
   */
  SetDestination(dest, size)
  {
    if (size >= 16 && !this.isSrgb)
    {
      this._reroutedValue = dest;
      for (let i = 0; i < 4; i++)
      {
        dest[i] = this.value[i];
      }
    }
    else
    {
      this._reroutedValue = null;
      this._updateLinearValue();
    }
    // Carbon notifies each binding of the effective destination (Tr2Vector4Parameter.cpp:261).
    const bindings = this._bindings;
    for (let i = 0; i < bindings.length; i++)
    {
      const binding = bindings[i];
      binding.RerouteDestination(this.GetDestination().dest);
    }
  }

  /**
   * The array an upload should read - the reroute target when set, otherwise the
   * parameter's own value - paired with its 16-byte size. The array is borrowed,
   * not copied.
   *
   * @adapted Carbon writes two output references; the view and its byte size are returned as an object.
   * @returns {{dest: Float32Array, size: number}} The array and its size in bytes.
   * @carbon
   */
  GetDestination()
  {
    return {
      dest: this._reroutedValue ?? this.value,
      size: 16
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
    // Carbon push_back (Tr2Vector4Parameter.cpp:305).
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
    // Carbon erases the first match (Tr2Vector4Parameter.cpp:314).
    const index = this._bindings.indexOf(binding);
    if (index >= 0)
    {
      this._bindings.splice(index, 1);
    }
  }

  /**
   * Re-resolves usage and the sRGB flag from the shader's reflected constant,
   * dropping the reroute when the shader is gone or the constant turns out to be
   * sRGB. Reads reflection metadata only; no GPU handle is bound.
   *
   * @implemented
   * @param {object|null} effectRes The shader whose reflected constants are checked; null when there is none.
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    this.isSrgb = false;
    if (!effectRes && this._reroutedValue)
    {
      this.SetDestination(null, 0);
    }
    // Tr2Vector4Parameter.cpp:328-358
    const constant = this.name && effectRes ? effectRes.GetConstant(this.name) : null;
    const used = !!constant;
    this.usedByCurrentTechnique = used;
    this.isSrgb = constant ? constant.isSRGB : false;
    if (this.isSrgb)
    {
      this.SetDestination(null, 0);
    }
  }

  /**
   * Seeds an existing reroute destination with the current value and refreshes
   * the linear mirror; always returns true.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    if (this._reroutedValue)
    {
      for (let i = 0; i < 4; i++)
      {
        this._reroutedValue[i] = this.value[i];
      }
    }
    this._updateLinearValue();
    return true;
  }

  /**
   * Writes the four components an upload should use - the rerouted value, or the
   * gamma-converted linear mirror for an sRGB constant - into the caller's
   * destination.
   * Carbon declaration: Tr2Vector4Parameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/Tr2Vector4Parameter.h:40).
   *
   * @adapted a Float32Array view replaces the byte pointer, so whole floats are written: a size that is not a multiple
   *   of 4 bytes writes the whole floats it holds, where Carbon copies that many bytes.
   * @param {number} _inputType The shader stage; unused.
   * @param {Float32Array} destHandle Receives the components.
   * @param {number} size The destination's size in bytes; at most four floats are written (Tr2Vector4Parameter.cpp:37-45).
   * @param {object} _renderContext The render context; unused, as in Carbon.
   * @carbon
   */
  CopyValueToEffect(_inputType, destHandle, size, _renderContext)
  {
    const source = this._reroutedValue ?? (this.isSrgb ? this.linearValue : this.value);
    const count = Math.min(4, Math.floor(size / 4));
    for (let i = 0; i < count; i++)
    {
      destHandle[i] = source[i];
    }
  }

  /**
   * Refreshes the linear mirror for an sRGB constant: gamma-to-linear on the
   * first three components, alpha passed through unchanged. Nothing reads the
   * mirror otherwise, so a non-sRGB parameter does not refresh it.
   */
  _updateLinearValue()
  {
    if (!this.isSrgb) return;

    this.linearValue[0] = num.gammaToLinearCarbon(this.value[0]);
    this.linearValue[1] = num.gammaToLinearCarbon(this.value[1]);
    this.linearValue[2] = num.gammaToLinearCarbon(this.value[2]);
    this.linearValue[3] = this.value[3];
  }

  /**
   * JS convenience: raw values this parameter class claims for map-form inference.
   *
   * @param {*} value The raw value.
   * @returns {boolean} Whether it is an array or typed array of four numbers.
   */
  static isValue(value)
  {
    return (Array.isArray(value) || ArrayBuffer.isView(value)) && value.length === 4 && Array.prototype.every.call(value, component => typeof component === "number");
  }

}

// Exact identities from Tr2Vector4Parameter_Blue.cpp; no exposure chain.
