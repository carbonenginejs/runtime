import { CjsGraphTypeFloat } from "./CjsGraphTypeFloat.js";

const TOLERANCE = 1e-12;

/**
 * DOUBLE members.
 * Modelled on: Be::DOUBLE (blueexposure/BlueVariable.cpp:225-247)
 * @cjs Owner and key replace native pointers. NaN and Infinity are kept, and values carry them as strings
 *   (CjsGraphTypeFloat.nonFiniteText).
 */
export class CjsGraphTypeDouble
{

  /**
   * Returns the stored value; a non-finite one as the string String() gives it.
   * @cjs Carbon's member holds NaN and Infinity, and values are JSON, which cannot: "NaN", "Infinity" and
   *   "-Infinity" carry them, and IsValidValue takes them back.
   */
  Get(holder, key)
  {
    const stored = holder[key];
    return stored - stored === 0 ? stored : String(stored);
  }

  /**
   * Writes unless the value is equal within Carbon's tolerance; returns whether it wrote.
   * @cjs
   */
  Set(holder, key, value, member)
  {
    if (this.IsUnchanged(holder[key], value, member)) return false;

    holder[key] = Number(value);
    return true;
  }

  /** Stores a value with no comparison. @cjs */
  Write(holder, key, value)
  {
    holder[key] = Number(value);
  }

  /** Tests whether two values are equal within Carbon's tolerance. @cjs */
  IsEqual(a, b)
  {
    return Math.abs(Number(a) - Number(b)) < TOLERANCE;
  }

  /**
   * Tests whether Set has nothing to do: IsEqual, except that a stored null is always overwritten.
   * @cjs
   */
  IsUnchanged(stored, value, member)
  {
    return stored !== null && this.IsEqual(stored, value, member);
  }

  /** Tests whether two values are exactly equal: -0 and 0 are one value. @cjs */
  IsExactEqual(a, b)
  {
    const x = Number(a), y = Number(b);
    return x === y || (x !== x && y !== y);
  }

  /** Tests valid input: a number, or one of the strings values carry a non-finite number as. @cjs */
  IsValidValue(value)
  {
    return CjsGraphTypeFloat.isValidNumber(value);
  }

  /** Stable class identity. */
  static className = "CjsGraphTypeDouble";

}
