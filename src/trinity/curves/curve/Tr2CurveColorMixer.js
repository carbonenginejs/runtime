// Source: trinity/trinity/Curves/Tr2CurveColorMixer.h
// Source: trinity/trinity/Curves/Tr2CurveColorMixer.cpp
import { exposure as be } from "#be";
import { color } from "#math/color";
import { num } from "#math/num";
import { vec4 } from "#math/vec4";
import { ITriFunction, ITriColorFunction, ITriCurveLength } from "#blue";
import { meta, type } from "#schema";


/**
 * Color function that blends two authored colors by a fixed lerp factor and
 * applies saturation and brightness, exposing both the mixed color and its
 * linear-space conversion.
 */
@be.define({
  name: "Tr2CurveColorMixer",
  // Tr2CurveColorMixer.h:11-13: the C++ base list, in Carbon's order.
  inherit: [ ITriCurveLength, ITriColorFunction ],
  // Tr2CurveColorMixer_Blue.cpp:9-70, in Carbon's order.
  interfaces: [ ITriColorFunction, ITriFunction, ITriCurveLength ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lerpValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "saturation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "alphaOverride", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentValue", be.READ ],
    [ be.ATTR, "convertedLinearValue", be.READ ],
    [ be.METHOD, "GetValueAt", be.WRAP, "GetValue" ]
  ]
})
@meta.ui({
  icon: "tree/tricolor.png"
})
export class Tr2CurveColorMixer extends ITriCurveLength
{
  /**
   * Name identifying this color-mixing function (native std::string m_name).
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * First authored RGBA endpoint, selected when lerpValue is zero (native Color m_color1).
   * @type {Float32Array}
   */
  @type.color
  color1 = color.createLinear();

  /**
   * Second authored RGBA endpoint, selected when lerpValue is one (native Color m_color2).
   * @type {Float32Array}
   */
  @type.color
  color2 = color.createLinear();

  /**
   * Interpolation factor from color1 to color2, without clamping (native float m_lerpValue).
   * @type {number}
   */
  @type.float32
  lerpValue = 0;

  /**
   * Blend away from grayscale: zero gives grayscale and one preserves the mixed color (native float m_saturation).
   * @type {number}
   */
  @type.float32
  saturation = 1;

  /**
   * Multiplier applied to all four mixed-color components (native float m_brightness).
   * @type {number}
   */
  @type.float32
  brightness = 1;

  /**
   * Alpha written over the mixed colour, clamped to [0, 1]; -1 disables the
   * override (native float m_alphaOverride).
   * @type {number}
   */
  @type.float32
  alphaOverride = -1;

  /**
   * Mixed RGBA color cached by the last Update or UpdateValue call (native Color m_currentValue).
   * @type {Float32Array}
   */
  @type.color
  currentValue = color.createLinear();

  /**
   * currentValue converted from sRGB to linear by UpdateValue, alpha copied unchanged (native Color m_convertedLinearValue).
   * @type {Float32Array}
   */
  @type.color
  convertedLinearValue = color.createLinear();

  /**
   * Reusable JavaScript RGBA intensity buffer used by the saturation interpolation.
   * @type {Float32Array}
   */
  _grayscale = vec4.create();

  /**
   * Updates both native color caches.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.GetValueAt(time, this.currentValue);
    this._InvertLinearColor(this.currentValue, this.convertedLinearValue);
  }

  /**
   * Converts `input`'s RGB from sRGB to linear into `out` and copies alpha
   * (Carbon cpp:72-79). Carbon's header comment calls this linear to sRGB; the
   * body is the sRGB-to-linear decode.
   *
   * @implemented
   * @param {Float32Array} input Source colour.
   * @param {Float32Array} out Destination colour; may be `input`.
   * @returns {void}
   * @carbon
   */
  _InvertLinearColor(input, out)
  {
    out[0] = this._InvertLinearValue(input[0]);
    out[2] = this._InvertLinearValue(input[2]);
    out[1] = this._InvertLinearValue(input[1]);
    out[3] = input[3];
  }

  /**
   * One sRGB channel to linear (Carbon cpp:81-89). num.linearFromSRGB is the
   * same piecewise curve, with the divisions folded into constants.
   *
   * @implemented
   * @param {number} x sRGB channel value.
   * @returns {number} Linear channel value.
   * @carbon
   */
  _InvertLinearValue(x)
  {
    return num.linearFromSRGB(x);
  }

  /**
   * Updates the mixed color cache without refreshing convertedLinearValue.
   * JavaScript uses seconds-first/output-last calls instead of native overloads.
   *
   * @adapted Ours: time first and caller-owned output last, where Carbon takes the output pointer first. Fills the
   *   cached value through GetValueAt where Carbon assigns what GetValue returns.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  Update(time, out)
  {
    this.GetValueAt(time, this.currentValue);
    return vec4.copy(out, this.currentValue);
  }

  /**
   * Samples the existing saturation and brightness algorithm into the output.
   * JavaScript uses seconds-first/output-last calls; native tick overloads are not dispatched.
   *
   * @adapted Ours: time first and output last; computes in `out` what Carbon's GetValue returns by value.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   * @carbon
   */
  GetValueAt(time, out)
  {
    void time;
    vec4.lerp(out, this.color1, this.color2, this.lerpValue);
    if (this.saturation !== 1)
    {
      const intensity = out[0] * 0.299 + out[1] * 0.587 + out[2] * 0.114;
      this._grayscale[0] = intensity;
      this._grayscale[1] = intensity;
      this._grayscale[2] = intensity;
      this._grayscale[3] = intensity;
      vec4.lerp(out, this._grayscale, out, Math.max(0, this.saturation));
    }
    vec4.scale(out, out, this.brightness);
    if (this.alphaOverride !== -1)
    {
      out[3] = Math.min(1, Math.max(0, this.alphaOverride));
    }
    return out;
  }

  /**
   * Returns the native zero mixer duration.
   *
   * @implemented
   * @returns {number} Duration in seconds.
   * @carbon
   */
  Length()
  {
    return 0;
  }

  /**
   * Samples into a caller-owned destination instead of returning a native value.
   *
   * @adapted JavaScript has no by-value structs: writes the caller's `out` where Carbon returns a Color by value.
   *   Forwards to GetValueAt, which holds Carbon's GetValue body.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Destination value.
   * @returns {Float32Array} The destination.
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * Carbon's Update(Be::Time) overload. The shared body converts the ticks with TimeAsDouble and calls the
   * seconds overload, as Carbon's curves do; a class whose Be::Time body differs overrides it.
   * JavaScript cannot overload on argument type: Be::Time and double are both Numbers here
   * (blue/include/ITriFunction.h:65-124), so Carbon's Be::Time overload has its own name.
   *
   * @adapted The named tick overload converts Blue time to seconds before calling the existing value overload.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned value storage.
   * @returns {Float32Array} The Update result.
   * @carbon
   * @delegates ITriColorFunction#Update__Ticks
   */
  Update__Ticks(time, out)
  {
    return ITriColorFunction.prototype.Update__Ticks.call(this, time, out);
  }

  /**
   * Carbon's GetValueAt(Be::Time) overload. The shared body converts the ticks with TimeAsDouble and calls the
   * seconds overload, as Carbon's curves do; a class whose Be::Time body differs overrides it.
   * JavaScript cannot overload on argument type: Be::Time and double are both Numbers here
   * (blue/include/ITriFunction.h:65-124), so Carbon's Be::Time overload has its own name.
   *
   * @adapted The named tick overload converts Blue time to seconds before calling the existing value overload.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @param {Float32Array} out Caller-owned value storage.
   * @returns {Float32Array} The GetValueAt result.
   * @carbon
   * @delegates ITriColorFunction#GetValueAt__Ticks
   */
  GetValueAt__Ticks(time, out)
  {
    return ITriColorFunction.prototype.GetValueAt__Ticks.call(this, time, out);
  }

  /**
   * Retains Carbon's optional, empty reset operation.
   * Native signature: void Reset() {}.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITriColorFunction#Reset
   */
  Reset()
  {
    return ITriColorFunction.prototype.Reset.call(this);
  }
}

// Exact native exposure table, with no inherited exposure chain.
