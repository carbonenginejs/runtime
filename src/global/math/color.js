// Source: math/include/Color.h
// Source: math/include/Color_inline.h
//
// Carbon's Color - the ONE color type it has: four floats r, g, b, a. There
// is no Color3 anywhere in Carbon's math; rgb data converts at the edges.
// A color here IS a vec4-shaped array (Float32Array(4) by default), so vec4
// functions interoperate freely - Carbon's operator Vector4 is an identity
// in this representation and is not ported as a function.
//
// Everything in this namespace is componentwise, so none of the row-vector /
// column-vector operand-order hazards of matrix work apply. Per-function notes
// distinguish native formulas, gl-matrix equivalents and custom conversions.
import * as glVec4 from "gl-matrix/esm/vec4.js";
import { num } from "./num.js";

const f32 = Math.fround;

export const color = {};

/**
 * Creates a color, zeroed INCLUDING alpha - Carbon's default constructor is
 * transparent black, not the opaque black that
 * `color.createLinear` gives.
 *
 * Source: math/include/Color_inline.h:6-12
 * Carbon: Color::Color()
 * Adapted: Uses a zeroed Float32Array in place of a native Color object.
 *
 * @returns {color}
 */
color.create = function()
{
    return new Float32Array(4);
};

/**
 * Creates a color from components.
 *
 * Source: math/include/Color_inline.h:34-40
 * Carbon: Color::Color(float r, float g, float b, float a)
 * Adapted: Delegates component storage to gl-matrix vec4.fromValues.
 *
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {number} a
 * @returns {color}
 */
color.fromValues = glVec4.fromValues;

/**
 * Creates an opaque-black linear color (0, 0, 0, 1) - the schema default for
 * color-kind fields. Not a Carbon constructor (Carbon defaults transparent,
 * see `create`); this is the runtime's field-initializer helper, formerly
 * `vec4.createLinear`.
 * @returns {color}
 */
color.createLinear = function()
{
    const out = new Float32Array(4);
    out[3] = 1;
    return out;
};

/**
 * Copies a color.
 * @param {color} out
 * @param {color} a
 * @returns {color} out
 */
color.copy = glVec4.copy;

/**
 * Sets a color's components.
 * @param {color} out
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {number} a
 * @returns {color} out
 */
color.set = glVec4.set;

/**
 * Decodes a packed ARGB word: a in bits 24-31, r in 16-23, g in 8-15, b in 0-7,
 * each byte scaled by 1/255.
 *
 * Source: math/include/Color_inline.h:15-22
 * Carbon: Color::Color(uint32_t argb)
 * Adapted: Writes unpacked components into a caller-provided array.
 *
 * @param {color} out
 * @param {number} argb
 * @returns {color} out
 */
color.fromARGB = function(out, argb)
{
    const f = 1 / 255;
    out[0] = f * ((argb >>> 16) & 0xff);
    out[1] = f * ((argb >>> 8) & 0xff);
    out[2] = f * (argb & 0xff);
    out[3] = f * ((argb >>> 24) & 0xff);
    return out;
};

/**
 * Encodes a packed ARGB word: each channel is clamped to [0,1] then scaled by 255
 * with +0.5 rounding.
 *
 * Source: math/include/Color_inline.h:43-51
 * Carbon: Color::operator uint32_t() const
 * Adapted: Uses unsigned JS bit operations. Each step rounds to float32, as
 * Carbon's `r * 255.0f + 0.5f` does: in double, 0.7 * 255 + 0.5 truncates to
 * 178 where Carbon gets 179.
 *
 * @param {color} a
 * @returns {number} The ARGB word, unsigned.
 */
color.toARGB = function(a)
{
    const byte = value =>
    {
        const channel = f32(value);
        return channel >= 1 ? 0xff : channel <= 0 ? 0x00 : f32(f32(channel * 255) + 0.5) | 0;
    };
    return ((byte(a[3]) << 24) | (byte(a[0]) << 16) | (byte(a[1]) << 8) | byte(a[2])) >>> 0;
};

/**
 * Adds two colors, alpha included.
 *
 * Source: math/include/Color_inline.h:113-116
 * Carbon: Color::operator+(const Color&) const
 * Adapted: Uses gl-matrix vec4.add for the native componentwise operation.
 *
 * @param {color} out
 * @param {color} a
 * @param {color} b
 * @returns {color} out
 */
color.add = glVec4.add;

/**
 * Subtracts a color from another, alpha included.
 *
 * Source: math/include/Color_inline.h:119-122
 * Carbon: Color::operator-(const Color&) const
 * Adapted: Uses gl-matrix vec4.subtract for the native componentwise operation.
 *
 * @param {color} out
 * @param {color} a
 * @param {color} b
 * @returns {color} out
 */
color.subtract = glVec4.subtract;

/**
 * Scales a color by a scalar, alpha included.
 *
 * Source: math/include/Color_inline.h:125-128
 * Carbon: Color::operator*(float) const
 * Adapted: Uses gl-matrix vec4.scale for the native componentwise operation.
 *
 * @param {color} out
 * @param {color} a
 * @param {number} s
 * @returns {color} out
 */
color.scale = glVec4.scale;

/**
 * Negates a color - Carbon's unary minus.
 *
 * Source: math/include/Color_inline.h:107-110
 * Carbon: Color::operator-() const
 * Adapted: Uses gl-matrix vec4.negate for the native componentwise operation.
 *
 * @param {color} out
 * @param {color} a
 * @returns {color} out
 */
color.negate = glVec4.negate;

/**
 * Compares floating-point components with exact equality, matching Carbon's
 * operator==. Signed zeros compare equal; NaNs do not.
 *
 * Source: math/include/Color_inline.h:137-140
 * Carbon: Color::operator==(const Color&) const
 * Adapted: Uses gl-matrix vec4.exactEquals for exact component comparison.
 *
 * @param {color} a
 * @param {color} b
 * @returns {boolean}
 */
color.exactEquals = glVec4.exactEquals;

/**
 * Lerps between two colors, alpha included: v1 + (v2 - v1) * s.
 *
 * Source: math/include/Color_inline.h:155-158
 * Carbon: Lerp(const Color&, const Color&, float)
 * Adapted: Uses gl-matrix vec4.lerp; intermediate precision differs from native.
 *
 * @param {color} out
 * @param {color} a
 * @param {color} b
 * @param {number} s
 * @returns {color} out
 */
color.lerp = glVec4.lerp;

/**
 * Adjusts saturation by interpolating from perceived-intensity grey toward the
 * color by max(0, saturation), alpha untouched. A grey-to-color blend, NOT
 * the HLSL clamp; saturation 1 is a plain copy. The intensity weights are
 * Carbon's own eye-response constants and the arithmetic keeps float32
 * rounding.
 *
 * Source: math/include/Color_inline.h:161-172
 * Carbon: Saturate(const Color&, float)
 * Adapted: Uses array storage and explicit float32 intermediate rounding.
 *
 * @param {color} out
 * @param {color} a
 * @param {number} saturation
 * @returns {color} out
 */
color.saturate = function(out, a, saturation)
{
    const s = f32(saturation);
    const r = a[0], g = a[1], b = a[2], alpha = a[3];

    if (s === 1)
    {
        out[0] = r; out[1] = g; out[2] = b; out[3] = alpha;
        return out;
    }

    const i = f32(f32(f32(r * f32(0.299)) + f32(g * f32(0.587))) + f32(b * f32(0.114)));
    const t = Math.max(0, s);
    out[0] = i + f32(f32(r - i) * t);
    out[1] = i + f32(f32(g - i) * t);
    out[2] = i + f32(f32(b - i) * t);
    out[3] = alpha;
    return out;
};

/**
 * Converts from linear color to rgba
 * @param {color} out
 * @param {color} linear
 * @param {boolean} [denormalizeAlpha]
 * @returns {color} out
 */
color.toRGBA = function(out, linear, denormalizeAlpha)
{
    out[0] = num.colorFromLinear(linear[0]);
    out[1] = num.colorFromLinear(linear[1]);
    out[2] = num.colorFromLinear(linear[2]);
    out[3] = denormalizeAlpha ? num.colorFromLinear(linear[3]) : linear[3];
    return out;
};

/**
 * Converts to linear color from rgba
 * @param {color} out
 * @param {color} rgba
 * @param {boolean} [denormalizedAlpha]
 * @returns {color} out
 */
color.fromRGBA = function(out, rgba, denormalizedAlpha)
{
    out[0] = num.linearFromColor(rgba[0]);
    out[1] = num.linearFromColor(rgba[1]);
    out[2] = num.linearFromColor(rgba[2]);
    out[3] = denormalizedAlpha ? num.linearFromColor(rgba[3]) : rgba[3];
    return out;
};

/**
 * Converts to linear color from rgb - the edge converter for 3-component
 * data; Carbon has no rgb color type, so rgb converts here and stays rgba.
 * @param {color} out
 * @param {vec3|Array} rgb
 * @param {number} [linearAlpha=1]
 * @returns {color} out
 */
color.fromRGB = function(out, rgb, linearAlpha = 1)
{
    out[0] = num.linearFromColor(rgb[0]);
    out[1] = num.linearFromColor(rgb[1]);
    out[2] = num.linearFromColor(rgb[2]);
    out[3] = linearAlpha;
    return out;
};

/**
 * Gets hex value with alpha from linear color
 * @param {color} linear
 * @returns {string} hex value
 */
color.toHexA = function(linear)
{
    return "#" +
        num.hexFromLinear(linear[0]) +
        num.hexFromLinear(linear[1]) +
        num.hexFromLinear(linear[2]) +
        num.hexFromLinear(linear[3]);
};

/**
 * Gets hex value from linear color
 * @param {color} linear
 * @returns {string} hex value
 */
color.toHex = function(linear)
{
    return "#" +
        num.hexFromLinear(linear[0]) +
        num.hexFromLinear(linear[1]) +
        num.hexFromLinear(linear[2]);
};

/**
 * Gets linear color from hex or hex with alpha
 * @param {color} out
 * @param {string} hex
 * @param {number} [defaultAlpha=1]
 * @returns {color} out
 */
color.fromHex = function(out, hex, defaultAlpha = 1)
{
    // Set empty color in case of error
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    out[3] = defaultAlpha;

    if (typeof hex !== "string" || !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(hex))
    {
        throw new TypeError("Invalid hex");
    }

    // Short rgb/rgba hex
    if (hex.length === 4 || hex.length === 5)
    {
        out[0] = ("0x" + hex[1] + hex[1]) / 255;
        out[1] = ("0x" + hex[2] + hex[2]) / 255;
        out[2] = ("0x" + hex[3] + hex[3]) / 255;
        if (hex.length === 5) out[3] = ("0x" + hex[4] + hex[4]) / 255;
    }
    // Full rgb/rgba hex
    else if (hex.length === 7 || hex.length === 9)
    {
        out[0] = ("0x" + hex[1] + hex[2]) / 255;
        out[1] = ("0x" + hex[3] + hex[4]) / 255;
        out[2] = ("0x" + hex[5] + hex[6]) / 255;
        if (hex.length === 9) out[3] = ("0x" + hex[7] + hex[8]) / 255;
    }
    return out;
};

/**
 * Converts srgb rgb channels to linear - writes ONLY [0..2], leaving alpha
 * untouched, so it works in place on a color or on bare rgb data.
 * @param {color|vec3} out
 * @param {color|vec3} srgb
 * @returns {color|vec3} out
 */
color.linearFromSRGB = function(out, srgb)
{
    out[0] = num.linearFromSRGB(srgb[0]);
    out[1] = num.linearFromSRGB(srgb[1]);
    out[2] = num.linearFromSRGB(srgb[2]);
    return out;
};

/**
 * Converts linear rgb channels to srgb - writes ONLY [0..2], leaving alpha
 * untouched.
 * @param {color|vec3} out
 * @param {color|vec3} linear
 * @returns {color|vec3} out
 */
color.srgbFromLinear = function(out, linear)
{
    out[0] = num.srgbFromLinear(linear[0]);
    out[1] = num.srgbFromLinear(linear[1]);
    out[2] = num.srgbFromLinear(linear[2]);
    return out;
};

/**
 * Converts rgb channels from linear to Carbon gamma 2.2 - writes ONLY
 * [0..2], leaving alpha untouched.
 *
 * Source: trinity/trinity/TriUtil.h:119-125
 * Carbon: TriLinearToGamma(const Color&) (counterpart)
 * Adapted: Applies the scalar helper to RGB, leaving output alpha untouched;
 * the native Color overload copies input alpha into its return value.
 *
 * @param {color|vec3} out
 * @param {color|vec3} linear
 * @returns {color|vec3} out
 */
color.linearToGamma = function(out, linear)
{
    out[0] = num.linearToGammaCarbon(linear[0]);
    out[1] = num.linearToGammaCarbon(linear[1]);
    out[2] = num.linearToGammaCarbon(linear[2]);
    return out;
};

/**
 * Converts rgb channels from Carbon gamma 2.2 to linear - writes ONLY
 * [0..2], leaving alpha untouched.
 *
 * Source: trinity/trinity/TriUtil.h:196-201
 * Carbon: TriGammaToLinear(const Color&) (counterpart)
 * Adapted: Applies the scalar helper to RGB, leaving output alpha untouched;
 * the native Color overload copies input alpha into its return value.
 *
 * @param {color|vec3} out
 * @param {color|vec3} gamma
 * @returns {color|vec3} out
 */
color.gammaToLinear = function(out, gamma)
{
    out[0] = num.gammaToLinearCarbon(gamma[0]);
    out[1] = num.gammaToLinearCarbon(gamma[1]);
    out[2] = num.gammaToLinearCarbon(gamma[2]);
    return out;
};

/**
 * Converts rgb channels in [0, 1] to HSV: out is hue in degrees [0, 360], saturation and value in [0, 1]. A black
 * colour has no hue, which Carbon reports as -1 only when the maximum is 0 with a non-zero spread (unreachable for
 * non-negative channels); a grey answers hue 0 and saturation 0.
 *
 * Source: trinity/trinity/TriColor.cpp:76-119
 * Carbon: RGBtoHSV(float r, float g, float b, float* h, float* s, float* v), the static helper behind TriColor::GetHSV
 * Adapted: Writes h, s and v to out in place of three output pointers, with float32 rounding at each step.
 *
 * @param {vec3} out Receives [ h, s, v ].
 * @param {color|vec3} rgb The colour.
 * @returns {vec3} out
 */
color.rgbToHsv = function(out, rgb)
{
    const r = f32(rgb[0]), g = f32(rgb[1]), b = f32(rgb[2]);
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    const delta = f32(max - min);
    out[2] = max;

    if (delta === 0)
    {
        out[0] = 0;
        out[1] = 0;
        return out;
    }
    else if (max !== 0)
    {
        out[1] = f32(delta / max);
    }
    else
    {
        out[0] = -1;
        out[1] = 0;
        return out;
    }

    let h;
    if (r === max) h = f32(f32(g - b) / delta);
    else if (g === max) h = f32(2 + f32(f32(b - r) / delta));
    else h = f32(4 + f32(f32(r - g) / delta));
    h = f32(h * 60);
    if (h < 0) h = f32(h + 360);
    out[0] = h;
    return out;
};

/**
 * Converts HSV (hue in degrees [0, 360], saturation and value in [0, 1]) to rgb channels in [0, 1], writing only
 * out's first three components. A saturation of exactly 0 is nudged to 1e-9 rather than taking a grey path, as Carbon's
 * commented-out early return leaves it.
 *
 * Source: trinity/trinity/TriColor.cpp:11-66
 * Carbon: HSVtoRGB(float* r, float* g, float* b, float h, float s, float v), the static helper behind TriColor::SetHSV
 * Adapted: Writes r, g and b to out in place of three output pointers, with float32 rounding at each step.
 *
 * @param {color|vec3} out Receives r, g and b.
 * @param {vec3} hsv [ h, s, v ].
 * @returns {color|vec3} out
 */
color.hsvToRgb = function(out, hsv)
{
    let h = f32(hsv[0]), s = f32(hsv[1]);
    const v = f32(hsv[2]);
    if (s === 0) s = f32(0.000000001);

    h = f32(h / 60);
    const i = Math.floor(h);
    const f = f32(h - i);
    const p = f32(v * f32(1 - s));
    const q = f32(v * f32(1 - f32(s * f)));
    const t = f32(v * f32(1 - f32(s * f32(1 - f))));

    switch (i)
    {
        case 0: out[0] = v; out[1] = t; out[2] = p; break;
        case 1: out[0] = q; out[1] = v; out[2] = p; break;
        case 2: out[0] = p; out[1] = v; out[2] = t; break;
        case 3: out[0] = p; out[1] = q; out[2] = v; break;
        case 4: out[0] = t; out[1] = p; out[2] = v; break;
        default: out[0] = v; out[1] = p; out[2] = q; break;
    }
    return out;
};

/**
 * Converts rgb channels to HSV for display: hue in whole degrees, saturation and value as percentages rounded to two
 * places. Ours, for the UI; the conversion itself is Carbon's (`color.rgbToHsv`).
 * @param {vec3} out
 * @param {color|vec3} rgb
 * @returns {vec3} out
 */
color.toHSV = function(out, rgb)
{
    color.rgbToHsv(out, rgb);
    out[0] = Math.round(out[0]);
    out[1] = Math.round(out[1] * 10000) / 100;
    out[2] = Math.round(out[2] * 10000) / 100;
    return out;
};

export const {
    create,
    createLinear,
    fromValues,
    copy,
    set,
    fromARGB,
    toARGB,
    add,
    subtract,
    scale,
    negate,
    exactEquals,
    lerp,
    saturate,
    toRGBA,
    fromRGBA,
    fromRGB,
    toHexA,
    toHex,
    fromHex,
    linearFromSRGB,
    srgbFromLinear,
    linearToGamma,
    gammaToLinear,
    rgbToHsv,
    hsvToRgb,
    toHSV
} = color;
