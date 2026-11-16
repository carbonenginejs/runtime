const TOLERANCE = Math.fround(1e-6);

/**
 * FLOAT members.
 * Modelled on: Be::FLOAT (blueexposure/BlueVariable.cpp:200-222)
 * @cjs Owner and key replace native pointers. NaN and Infinity are kept, as Carbon keeps them, and values carry
 *   them as strings (nonFiniteText).
 */
export class CjsGraphTypeFloat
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

    holder[key] = Math.fround(value);
    return true;
  }

  /** Stores a value with no comparison. @cjs */
  Write(holder, key, value)
  {
    holder[key] = Math.fround(value);
  }

  /**
   * Tests whether two values are equal within Carbon's tolerance.
   * Modelled on: Be::FLOAT (blueexposure/BlueVariable.cpp:200-222).
   * @adapted JavaScript values replace native union members.
   */
  IsEqual(a, b)
  {
    return Math.abs(Math.fround(Math.fround(a) - Math.fround(b))) < TOLERANCE;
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
    const x = Math.fround(a), y = Math.fround(b);
    return x === y || (x !== x && y !== y);
  }

  /** Tests valid input: a number, or one of the strings values carry a non-finite number as. @cjs */
  IsValidValue(value)
  {
    return CjsGraphTypeFloat.isValidNumber(value);
  }

  /**
   * The strings a values graph writes a non-finite number as, which String() gives and Number() reads back.
   * Shared by every floating-point handler, and never written.
   * @cjs JSON has no NaN or Infinity.
   * @type {Set<string>}
   */
  static nonFiniteText = new Set([ "NaN", "Infinity", "-Infinity" ]);

  /**
   * Whether a value is a floating-point member's valid input: any number, or one of nonFiniteText.
   * @cjs
   * @param {*} value The value.
   * @returns {boolean} True when valid.
   */
  static isValidNumber(value)
  {
    return typeof value === "number" || CjsGraphTypeFloat.nonFiniteText.has(value);
  }

  /** Stable class identity. */
  static className = "CjsGraphTypeFloat";

}
