// Source: trinity/trinity/Tr2KelvinColor.h
// Source: trinity/trinity/Tr2KelvinColor.cpp
// Source: trinity/trinity/Tr2KelvinColor_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { Tr2StandardIlluminant } from "../../generated/trinityCore/enums.js";
import { blue } from "#blue";

/**
 * A light colour authored as a temperature in kelvin, a tint, and a white-balance
 * illuminant. The existing JavaScript RGB surface is retained; native non-update
 * GetTemperature/GetTint/GetWhiteBalance accessors and RGBA AsRGB are not exposed
 * here. Initialization and the native self/IInitialize query are supported.
 */
@be.define({
  name: "Tr2KelvinColor",
  // Tr2KelvinColor.h:36-37: the C++ base list, in Carbon's order.
  inherit: [ IInitialize ],
  // Tr2KelvinColor_Blue.cpp:202-208, in Carbon's order.
  interfaces: [ IInitialize ],
  members: [
    [ be.ATTR, "temperature", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "tint", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "whiteBalance", be.ENUM | be.READWRITE | be.PERSIST, "trinity.Tr2StandardIlluminant" ]
  ]
})
export class Tr2KelvinColor extends IInitialize
{

  /** m_temperature (float) [READWRITE, PERSIST] */
  @type.float32
  temperature = 5500;

  /** m_tint (float) [READWRITE, PERSIST] */
  @type.float32
  tint = 0.5;

  /**
   * m_whiteBalance (Tr2StandardIlluminant - enum Tr2StandardIlluminant) [ENUM, READWRITE, PERSIST]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2KelvinColor_Blue.cpp:208); chooser Tr2StandardIlluminantChooser (trinity/trinity/Tr2KelvinColor_Blue.cpp:12).
   */
  @type.int32
  @type.enum("trinity.Tr2StandardIlluminant")
  whiteBalance = 2;

  /** Existing JavaScript reference to the native illuminant enum. */
  static Tr2StandardIlluminant = Tr2StandardIlluminant;

  // Carbon Tr2KelvinColor.cpp:23-186. An artist authors a light as a colour
  // TEMPERATURE rather than an RGB triple, and this turns that into one.
  //
  // The chain is: temperature -> chromaticity (x, y) by the Kim et al. cubic
  // approximation of the Planckian locus, -> CIE XYZ at unit luminance, ->
  // RGB, divided by the same conversion of the chosen white point so that
  // white point renders as white, then tinted and normalised so the brightest
  // channel is exactly one.
  //
  // The retained JavaScript adapter narrows intermediate XYZ conversions
  // through vec3 storage; native Vector3d keeps doubles until AsRGB returns.
  //
  // Two behaviours are Carbon's and are worth keeping: a temperature outside
  // 1000-25000 K returns BLACK rather than clamping, and the tint is not a
  // hue shift - it scales red and blue by (1 - tint) while scaling green by
  // tint, so the neutral value is 0.5 and the result is renormalised after.

  /**
   * Native initialization has no work and always succeeds.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    return true;
  }

  /**
   * The chromaticity of a standard illuminant, as Carbon's table gives it.
   *
   * @param {number} illuminant A `Tr2StandardIlluminant` value; an unknown value gives entry 2.
   * @returns {Array<number>} The illuminant's `[x, y]` chromaticity.
   */
  static illuminantChromaticity(illuminant)
  {
    return Tr2KelvinColor._CHROMATICITY[illuminant] ?? Tr2KelvinColor._CHROMATICITY[2];
  }

  /**
   * CIE 1931 two-degree standard observer XYZ to RGB.
   *
   * @param {number} x CIE X.
   * @param {number} y CIE Y.
   * @param {number} z CIE Z.
   * @param {vec3} out Receives the RGB colour.
   * @returns {vec3} `out`.
   */
  static xyzToRgb(x, y, z, out)
  {
    return vec3.set(out,
      0.41866 * x - 0.15866 * y - 0.08283 * z,
      -0.09117 * x + 0.25243 * y + 0.01571 * z,
      0.00092 * x - 0.00255 * y + 0.17860 * z);
  }

  /**
   * The linear RGB colour for a temperature in kelvin, a tint and a white
   * point; black when the temperature is outside 1000-25000 K.
   * This retained JavaScript helper also maps NaN to black, uses decimal table
   * constants and float32 vec3 intermediates; native double arithmetic differs.
   *
   * @param {number} temperature The colour temperature in kelvin.
   * @param {number} tint The tint; scales green by `tint` and red and blue by `1 - tint`.
   * @param {number} whitePoint The white point, a `Tr2StandardIlluminant` value; that illuminant comes out neutral.
   * @param {vec3} out Receives the colour, scaled so its brightest channel is 1.
   * @returns {vec3} `out`.
   */
  static triColorFromKelvin(temperature, tint, whitePoint, out)
  {
    const T = Number(temperature);

    if (!(T >= 1000) || T > 25000) return vec3.set(out, 0, 0, 0);

    const Y = 1;
    const inverse = 1000 / T;
    let xc;

    if (T <= 4000)
    {
      xc = -0.2661239 * inverse ** 3 - 0.2343580 * inverse ** 2 + 0.8776956 * inverse + 0.179910;
    }
    else
    {
      xc = -3.0258469 * inverse ** 3 + 2.1070379 * inverse ** 2 + 0.2226347 * inverse + 0.24039;
    }

    let yc;

    if (T <= 2222)
    {
      yc = -1.1063814 * xc ** 3 - 1.3481102 * xc ** 2 + 2.1855583 * xc - 0.20219683;
    }
    else if (T <= 4000)
    {
      yc = -0.9549476 * xc ** 3 - 1.3741859 * xc ** 2 + 2.09137015 * xc - 0.16748867;
    }
    else
    {
      yc = 3.081758 * xc ** 3 - 5.8733867 * xc ** 2 + 3.75112997 * xc - 0.37001483;
    }

    const colorRgb = Tr2KelvinColor.xyzToRgb((Y / yc) * xc, Y, (Y / yc) * (1 - xc - yc), out);

    // The white point goes through the same conversion, and dividing by it is
    // what makes that illuminant come out neutral (cpp:154-171).
    const white = Tr2KelvinColor.illuminantChromaticity(whitePoint);
    const whiteY = 0.54;
    const whiteRgb = Tr2KelvinColor.xyzToRgb(
      (whiteY / white[1]) * white[0],
      whiteY,
      (whiteY / white[1]) * (1 - white[0] - white[1]),
      vec3.create());

    const red = (colorRgb[0] / whiteRgb[0]) * (1 - tint);
    const green = (colorRgb[1] / whiteRgb[1]) * tint;
    const blue = (colorRgb[2] / whiteRgb[2]) * (1 - tint);

    const brightest = Math.max(red, green, blue);

    return vec3.set(out, red / brightest, green / brightest, blue / brightest);
  }

  /**
   * Carbon GetTemperature (Tr2KelvinColor.h:53-56).
   *
   * @returns {number} The temperature in kelvin.
   * @implemented
   * @carbon
   */
  GetTemperature()
  {
    return this.temperature;
  }

  /**
   * Carbon GetTint (Tr2KelvinColor.h:58-61).
   *
   * @returns {number} The tint.
   * @implemented
   * @carbon
   */
  GetTint()
  {
    return this.tint;
  }

  /**
   * Carbon GetWhiteBalance (Tr2KelvinColor.h:63-66).
   *
   * @returns {number} The white balance, a `Tr2StandardIlluminant` value.
   * @implemented
   * @carbon
   */
  GetWhiteBalance()
  {
    return this.whiteBalance;
  }

  /**
   * Carbon AsRGB (Tr2KelvinColor.h:69-77): the temperature as an opaque RGBA
   * colour, TriColorFromKelvin's RGB with alpha 1.
   *
   * @adapted written into `out` rather than returned by value, and stored as
   *   float32 where Carbon converts its Vector3d at the end.
   * @param {vec4} out Receives the colour.
   * @returns {vec4} out
   * @carbon
   */
  AsRGB(out)
  {
    const rgb = Tr2KelvinColor.triColorFromKelvin(this.temperature, this.tint, this.whiteBalance, Tr2KelvinColor._rgbScratch);
    return vec4.set(out, rgb[0], rgb[1], rgb[2], 1);
  }

  static _rgbScratch = vec3.create();

  /** Carbon's standard-illuminant chromaticity table, indexed by the enum. */
  static _CHROMATICITY = Object.freeze([
    [ 0.44757, 0.40745 ], [ 0.34567, 0.35850 ], [ 0.33242, 0.34743 ],
    [ 0.31271, 0.32902 ], [ 0.29902, 0.31485 ], [ 0.33333, 0.33333 ],
    [ 0.31310, 0.33727 ], [ 0.37208, 0.37529 ], [ 0.40910, 0.39430 ],
    [ 0.44018, 0.40329 ], [ 0.31379, 0.34531 ], [ 0.37790, 0.38835 ],
    [ 0.31292, 0.32933 ], [ 0.34588, 0.35875 ], [ 0.37417, 0.37281 ],
    [ 0.34609, 0.35986 ], [ 0.38052, 0.37713 ], [ 0.43695, 0.40441 ]
  ]);

}

