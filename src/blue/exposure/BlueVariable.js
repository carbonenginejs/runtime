// Source: blueexposure/include/BlueVariable.h:20-31 (BlueVariable, GetBlueVariableFromVarType)
// Source: blueexposure/BlueVariable.cpp:1-1149 (the per-VARTYPE AreEqual, ConvertFromPython, ConvertToPython, Copy;
//         InitializeBlueVariables :1104-1137, GetBlueVariableFromVarType :1139-1149)
// Source: blueexposure/BlueExtractArgument.cpp:18-176 (the extractions ConvertFromPython calls)
//
// Readers, writers, copier and updater share one BlueVariable per VARTYPE. Carbon's function templates are the
// camelCase statics below, `<name>__<VARTYPE>`; the default template is the
// bare name. Our VARTYPEs (from 100) follow Carbon's, marked ours. A row holds its variable (`VarEntry.variable`),
// resolved once when the row compiles.
//
// Arguments: Carbon passes `Be::Var*`, a member's address. Here a value is passed where Carbon reads one (`a`, `b`,
// `value`), and a holder and key where Carbon writes (`holder`, `key`; `dst`, `src`, `key` for Copy): the holder
// beMapMemberOffset gives and the row's slot (blueUtil.js).
import * as CcpLog from "#logging";
import { VARTYPE } from "./consts/index.js";
import { ClassInfo } from "./ClassInfo.js";
import { BeClasses, getRegisteredConstructor } from "./registry.js";

/** FLOAT_PRECISION_ERROR (BlueVariable.cpp:37), as a float. */
const FLOAT_PRECISION_ERROR = Math.fround(1e-6);

/** AreEqual<DOUBLE>'s tolerance (BlueVariable.cpp:228). */
const DOUBLE_PRECISION_ERROR = 1e-12;

/** The widest integer a number holds exactly, as a bigint. */
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

/** The most negative integer a number holds exactly, as a bigint. */
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * A VARTYPE's operations: Carbon's `BlueVariable`, a struct of four function pointers that `INIT_BLUE_VAR` fills from
 * the type's template specialisations.
 *
 * Carbon: BlueVariable (blueexposure/include/BlueVariable.h:20-31)
 *
 * @adapted Carbon's one conversion pair (Python) is three named pairs, because our readers and writers also convert
 *   through the variable: Carbon's readers store into members through their own handlers (IRootReader.cpp:121-149),
 *   ours through the row's variable in the native form, and Graph files carry JSON. `_define` assigns each pair; a
 *   caller names its form.
 */
export class BlueVariable
{
  /**
   * `AreEqual(entry, a, b)`: whether two values of the row's type are equal.
   *
   * @type {function(object, *, *): boolean}
   */
  AreEqual = BlueVariable.areEqual;

  /**
   * `ConvertFromPython(var, value, v)`: stores a values value into `holder[key]` as the row holds it, and returns
   * false for a value the type does not take, which the caller throws. Values are Carbon's Python form as JavaScript
   * data, what values bags, `getValues` and DictReader carry: numbers (NaN and the infinities included), bigints,
   * strings, arrays; they are not JSON-safe. The options are `extractArgument` for Carbon's dict path, or the Copier
   * for IROOT.
   *
   * @adapted values are plain JavaScript data, the form Python objects take in Carbon
   * @type {function(object, object, (string|number), *, *=): boolean}
   */
  ConvertFromValues = BlueVariable.convertFromValues;

  /**
   * `ConvertToPython(entry, value, ret)`: a stored value as values.
   *
   * @adapted values are plain JavaScript data, the form Python objects take in Carbon
   * @type {function(object, *): *}
   */
  ConvertToValues = BlueVariable.convertToValues;

  /**
   * `Copy(entry, dst, src, copier)`: copies `src[key]` into `dst[key]`; false fails the copy.
   *
   * @type {function(object, object, object, (string|number), object): boolean}
   */
  Copy = BlueVariable.copy;

  /**
   * Ours: `ConvertFromValues` for the native form, shared by Black and Red, whose readers decode to it: a number
   * (non-finite included), an integer already decoded by its width and sign (a bigint for 64 bits), a string or null,
   * a float list. It is this variable's values one; a type that decodes otherwise gives its own (`_define`).
   *
   * @param {object} entry The member's row.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {*} value The value, in the native form.
   * @param {*} [argument] What the values one takes after the value.
   * @returns {boolean} Whether the member took the value.
   */
  ConvertFromCarbon(entry, holder, key, value, argument)
  {
    return this.ConvertFromValues(entry, holder, key, value, argument);
  }

  /**
   * Ours: `ConvertToValues` for the native form, shared by Black and Red, whose writers encode it. It is this variable's
   * values one; a type that encodes otherwise gives its own (`_define`).
   *
   * @param {object} entry The member's row.
   * @param {*} value The stored value.
   * @returns {*} The value, in the native form.
   */
  ConvertToCarbon(entry, value)
  {
    return this.ConvertToValues(entry, value);
  }

  /**
   * Ours: `ConvertFromValues` for the form Graph files carry: values, except that a float member's non-finite number is
   * text ("NaN", "Infinity", "-Infinity", what `String` gives and `Number` reads). Only the float types give their own
   * (`_define`); every other type's is its values one.
   *
   * @param {object} entry The member's row.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {*} value The value, in the JSON form.
   * @param {*} [argument] What the values one takes after the value.
   * @returns {boolean} Whether the member took the value.
   */
  ConvertFromJSON(entry, holder, key, value, argument)
  {
    return this.ConvertFromValues(entry, holder, key, value, argument);
  }

  /**
   * Ours: `ConvertToValues` for the form Graph files carry, as `ConvertFromJSON`.
   *
   * @param {object} entry The member's row.
   * @param {*} value The stored value.
   * @returns {*} The value, in the JSON form.
   */
  ConvertToJSON(entry, value)
  {
    return this.ConvertToValues(entry, value);
  }

  // ---- The default templates (BlueVariable.cpp:111-133).

  /**
   * Carbon: AreEqual (blueexposure/BlueVariable.cpp:111-114), the default: not equal.
   *
   * @implemented
   * @returns {boolean} False.
   */
  static areEqual()
  {
    return false;
  }

  /**
   * Carbon: ConvertFromPython (blueexposure/BlueVariable.cpp:117-121), the default: logs and refuses.
   *
   * @implemented
   * @returns {boolean} False.
   */
  static convertFromValues()
  {
    CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "%s", "Error converting type from blue from python.");
    return false;
  }

  /**
   * Carbon: ConvertToPython (blueexposure/BlueVariable.cpp:123-127), the default: logs and raises TypeError.
   *
   * @implemented
   * @returns {never} Throws.
   */
  static convertToValues()
  {
    CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "%s", "Error converting type from blue to python.");
    throw new TypeError("Error converting type from blue to python.");
  }

  /**
   * Carbon: Copy (blueexposure/BlueVariable.cpp:130-134), the default: logs and fails.
   *
   * @implemented
   * @returns {boolean} False.
   */
  static copy()
  {
    CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "%s", "Cannot copy variable type");
    return false;
  }

  /**
   * Copy for a type held by value: `*dst = *src`, Carbon's `Copy<LONG>` and its like.
   *
   * Carbon: Copy<LONG> (blueexposure/BlueVariable.cpp:166-170), the same body for ULONG, FLOAT, DOUBLE, BOOL, INT64,
   * UINT64, BYTE, SHORT and the string types.
   *
   * @implemented
   * @param {object} entry The row.
   * @param {object} dst The destination holder.
   * @param {object} src The source holder.
   * @param {string|number} key The slot.
   * @returns {boolean} True.
   */
  static copy__value(entry, dst, src, key)
  {
    dst[key] = src[key];
    return true;
  }

  /**
   * Equality of a type held by value with no tolerance.
   *
   * Carbon: AreEqual<LONG> (blueexposure/BlueVariable.cpp:149-152), the same body for ULONG, BOOL, INT64, UINT64, BYTE,
   * SHORT, STDSTRING, STDWSTRING and the shared strings.
   *
   * @implemented
   * @param {object} entry The row.
   * @param {*} a A value.
   * @param {*} b A value.
   * @returns {boolean} Whether they are the same.
   */
  static areEqual__value(entry, a, b)
  {
    return a === b;
  }

  /**
   * The stored value as it is, Carbon's ConvertToPython for a scalar.
   *
   * @implemented
   * @param {object} entry The row.
   * @param {*} value The stored value.
   * @returns {*} The value.
   */
  static convertToValues__value(entry, value)
  {
    return value;
  }

  /**
   * A Carbon-typed value stored as it is: what Carbon's handler does for a string member (IRootReader.cpp:248-258,
   * 270-273, 290-302), whose Black or Red decoder already gave the stored text. Ours: the native-form conversion.
   *
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The decoded value; Red gives null for a block scalar (YamlReader.ReadString).
   * @returns {boolean} True.
   */
  static convertFromCarbon__value(entry, holder, key, value)
  {
    holder[key] = value;
    return true;
  }

  // ---- INVALID.

  /**
   * Carbon: ConvertFromPython<INVALID> (blueexposure/BlueVariable.cpp:137-140).
   *
   * @implemented
   * @returns {boolean} False.
   */
  static convertFromValues__INVALID()
  {
    return false;
  }

  /**
   * Carbon: ConvertToPython<INVALID> (blueexposure/BlueVariable.cpp:142-146): None.
   *
   * @implemented
   * @returns {null} Null.
   */
  static convertToValues__INVALID()
  {
    return null;
  }

  // ---- Integers. LONG and ULONG check their range; BYTE and SHORT truncate (C casts).

  /**
   * Carbon: ConvertFromPython<LONG> (blueexposure/BlueVariable.cpp:155-158), BlueExtractInt
   * (BlueExtractArgument.cpp:68-98): an integer in int32 range.
   *
   * @adapted A JavaScript number that is an integer stands for a Python int.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value out of range or not an integer.
   */
  static convertFromValues__LONG(entry, holder, key, value)
  {
    if (!Number.isInteger(value) || value > 0x7FFFFFFF || value < -0x80000000) return false;
    holder[key] = value;
    return true;
  }

  /**
   * Carbon: ConvertFromPython<ULONG> (blueexposure/BlueVariable.cpp:180-184), BlueExtractUInt
   * (BlueExtractArgument.cpp:100-125): an integer in uint32 range; a negative one fails PyLong_AsUnsignedLong.
   *
   * @adapted A JavaScript number that is an integer stands for a Python int.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value out of range or not an integer.
   */
  static convertFromValues__ULONG(entry, holder, key, value)
  {
    if (!Number.isInteger(value) || value > 0xFFFFFFFF || value < 0) return false;
    holder[key] = value;
    return true;
  }

  /**
   * Carbon: ConvertFromPython<BYTE> (blueexposure/BlueVariable.cpp:945-953) and ConvertFromPython<SHORT>
   * (:974-982): an int, cast to the member's width with no range check.
   *
   * With `options.extractArgument`, Carbon's dict path instead (DictReader.cpp:228-274, through BlueExtractArgument): an
   * unsigned 8-bit member refuses a value above 255 once cast to uint32 (BlueExtractArgument.cpp:361-380), and an
   * unsigned 16-bit one refuses a value above 65535 or below 0 (:382-400).
   * Bug (BlueExtractArgument.cpp:382-400; Carbon known defect CE-257): the dict path then stores the uint16 as
   * `(uint8_t)tmpResult`, so only its low byte is kept: 300 reads as 44.
   *
   * @adapted The row's width and sign (`bits`, `signed`) stand for the C++ member type: Carbon's BYTE is `char` and
   *   SHORT `short`; our int8/uint8 and int16/uint16 share those VARTYPEs. Carbon's dict path is a separate extraction;
   *   ours selects the extraction through the options to this conversion.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @param {{extractArgument?: boolean}} [options] `extractArgument` for Carbon's dict path.
   * @returns {boolean} False for a value that is not an integer, or one the dict path refuses.
   */
  static convertFromValues__truncated(entry, holder, key, value, options = BlueVariable._noOptions)
  {
    if (!Number.isInteger(value)) return false;
    if (options.extractArgument === true && !entry.signed)
    {
      if (entry.bits === 8 && (value >>> 0) > 0xFF) return false;
      if (entry.bits === 16)
      {
        if (value < 0 || value > 0xFFFF) return false;
        holder[key] = value & 0xFF;
        return true;
      }
    }
    const shift = 32 - entry.bits, shifted = value << shift;
    holder[key] = entry.signed ? shifted >> shift : shifted >>> shift;
    return true;
  }

  /**
   * Carbon: AreEqual<INT64> (blueexposure/BlueVariable.cpp:504-507) and AreEqual<UINT64> (:543-547).
   *
   * @adapted A 64-bit member holds a number while it is a safe integer and a bigint beyond, and an incoming value may be
   *   any form values carry (`_int64Bits`), so both sides are compared as bigints.
   * @param {object} entry The row.
   * @param {*} a A value.
   * @param {*} b A value.
   * @returns {boolean} Whether they are the same integer.
   */
  static areEqual__INT64(entry, a, b)
  {
    if (a === b) return true;
    const x = BlueVariable._int64Bits(entry, a);
    return x !== null && x === BlueVariable._int64Bits(entry, b);
  }

  /**
   * Ours: a 64-bit integer in any form values carry it (a number, decimal text, a bigint, a [high, low] pair of 32-bit
   * words), as the row's sign reads it, or null for anything else.
   *
   * Carbon's member holds the integer itself.
   *
   * @param {object} entry The row.
   * @param {*} value The value.
   * @returns {bigint|null} The integer.
   */
  static _int64Bits(entry, value)
  {
    if (typeof value === "number") return Number.isSafeInteger(value) ? BigInt(value) : null;
    if (typeof value === "string") return /^-?\d+$/u.test(value) ? BigInt(value) : null;
    if (typeof value === "bigint") return value;
    if (!Array.isArray(value) || value.length !== 2 || !BlueVariable._isWord(value[0]) || !BlueVariable._isWord(value[1])) return null;
    const bits = (BigInt.asUintN(32, BigInt(value[0])) << 32n) | BigInt.asUintN(32, BigInt(value[1]));
    return entry.signed ? BigInt.asIntN(64, bits) : bits;
  }

  /**
   * Carbon: ConvertFromPython<INT64> (blueexposure/BlueVariable.cpp:510-527), ConvertFromPython<UINT64> (:550-568):
   * a Python int in the type's range.
   *
   * @adapted JavaScript has no 64-bit number: a safe integer is stored as a number, anything wider as a bigint; values
   *   also carry an integer as decimal text and as a [high, low] pair of 32-bit words.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not an integer of the row's sign and width.
   */
  static convertFromValues__INT64(entry, holder, key, value)
  {
    const bits = BlueVariable._int64Bits(entry, value);
    if (bits === null) return false;

    if ((entry.signed ? BigInt.asIntN(64, bits) : BigInt.asUintN(64, bits)) !== bits) return false;
    // A safe-integer number stays a number; any other form is stored as a bigint.
    holder[key] = typeof value === "number" ? value : bits;
    return true;
  }

  /**
   * A 64-bit integer a Black or Red decoder read, stored as a 64-bit member holds one: Carbon's
   * `ReadValue( int64_t& )` into the member (IRootReader.cpp:275-283).
   *
   * @adapted JavaScript has no 64-bit number: a safe integer is stored as a number, anything wider as the bigint read
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {bigint} value The integer read, already of the row's sign and width.
   * @returns {boolean} True.
   */
  static convertFromCarbon__INT64(entry, holder, key, value)
  {
    holder[key] = value >= MIN_SAFE_BIGINT && value <= MAX_SAFE_BIGINT ? Number(value) : value;
    return true;
  }

  /**
   * Ours: a 64-bit member's JSON value, a [high, low] pair of 32-bit words, stored as a Black or Red read stores the
   * integer (`convertFromCarbon__INT64`); any other form is refused.
   *
   * Carbon has no JSON form; ConvertFromPython<INT64> takes a Python int (BlueVariable.cpp:510-527).
   *
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The JSON value.
   * @returns {boolean} False for anything but a pair of 32-bit words.
   */
  static convertFromJSON__INT64(entry, holder, key, value)
  {
    const bits = Array.isArray(value) ? BlueVariable._int64Bits(entry, value) : null;
    if (bits === null) return false;
    return BlueVariable.convertFromCarbon__INT64(entry, holder, key, bits);
  }

  /**
   * Ours: a stored 64-bit integer in JSON, the [high, low] pair of its unsigned 32-bit words, as a JSON number holds no
   * 64-bit integer.
   *
   * Carbon has no JSON form; ConvertToPython<INT64> gives a Python int (BlueVariable.cpp:529-532).
   *
   * @param {object} entry The row.
   * @param {number|bigint} value The stored integer.
   * @returns {number[]} The [high, low] words.
   */
  static convertToJSON__INT64(entry, value)
  {
    const bits = BigInt.asUintN(64, BigInt(value));
    return [ Number(bits >> 32n), Number(bits & 0xFFFFFFFFn) ];
  }

  /**
   * Whether a number is one 32-bit word, signed or unsigned.
   * A word is an integer from -2^31 to 2^32 - 1.
   *
   * @param {*} value Candidate value.
   * @returns {boolean} Whether the value is one 32-bit word.
   */
  static _isWord(value)
  {
    return Number.isInteger(value) && value >= -0x80000000 && value <= 0xFFFFFFFF;
  }

  // ---- Floating point.

  /**
   * Carbon: AreEqual<FLOAT> (blueexposure/BlueVariable.cpp:200-204): within FLOAT_PRECISION_ERROR.
   *
   * @implemented
   * @param {object} entry The row.
   * @param {number} a A value.
   * @param {number} b A value.
   * @returns {boolean} Whether they are equal within the tolerance; never for NaN.
   */
  static areEqual__FLOAT(entry, a, b)
  {
    return Math.abs(Math.fround(Math.fround(a) - Math.fround(b))) < FLOAT_PRECISION_ERROR;
  }

  /**
   * Carbon: AreEqual<DOUBLE> (blueexposure/BlueVariable.cpp:225-229).
   *
   * @implemented
   * @param {object} entry The row.
   * @param {number} a A value.
   * @param {number} b A value.
   * @returns {boolean} Whether they are equal within 1e-12.
   */
  static areEqual__DOUBLE(entry, a, b)
  {
    return Math.abs(a - b) < DOUBLE_PRECISION_ERROR;
  }

  /**
   * Carbon: ConvertFromPython<FLOAT> (blueexposure/BlueVariable.cpp:207-210), BlueExtractFloat
   * (BlueExtractArgument.cpp:145-161): a float or an int, stored as a float.
   *
   * @adapted A JavaScript number stands for a Python float or int; NaN and the infinities are numbers, as in Python.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not a number.
   */
  static convertFromValues__FLOAT(entry, holder, key, value)
  {
    if (typeof value !== "number") return false;
    holder[key] = Math.fround(value);
    return true;
  }

  /**
   * Carbon: ConvertToPython<FLOAT> (blueexposure/BlueVariable.cpp:212-215): the stored float, as a Python float.
   *
   * @adapted The member's JavaScript number stands for the stored float, so a default its class wrote as a double
   *   (0.01) gives the float it stands for (Math.fround), as values store it (convertFromValues__FLOAT).
   * @param {object} entry The row.
   * @param {number} value The stored value.
   * @returns {number} The float.
   */
  static convertToValues__FLOAT(entry, value)
  {
    return Math.fround(value);
  }

  /**
   * Carbon: ConvertFromPython<DOUBLE> (blueexposure/BlueVariable.cpp:232-235), BlueExtractDouble
   * (BlueExtractArgument.cpp:127-143): a float or an int.
   *
   * @adapted A JavaScript number stands for a Python float or int; NaN and the infinities are numbers, as in Python.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not a number.
   */
  static convertFromValues__DOUBLE(entry, holder, key, value)
  {
    if (typeof value !== "number") return false;
    holder[key] = value;
    return true;
  }

  /**
   * Ours: a float member's JSON value, a number or one of `nonFiniteText` read as the number it names, stored as
   * values store it.
   *
   * Carbon has no JSON form; its float takes no text (BlueExtractFloat, BlueExtractArgument.cpp:145-161).
   *
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The JSON value.
   * @returns {boolean} False for a value that is neither.
   */
  static convertFromJSON__FLOAT(entry, holder, key, value)
  {
    return BlueVariable.convertFromValues__FLOAT(entry, holder, key, BlueVariable._floatFromJSON(value));
  }

  /**
   * Ours: a double member's JSON value, as convertFromJSON__FLOAT.
   *
   * Carbon has no JSON form (BlueExtractDouble, BlueExtractArgument.cpp:127-143).
   *
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The JSON value.
   * @returns {boolean} False for a value that is neither a number nor one of `nonFiniteText`.
   */
  static convertFromJSON__DOUBLE(entry, holder, key, value)
  {
    return BlueVariable.convertFromValues__DOUBLE(entry, holder, key, BlueVariable._floatFromJSON(value));
  }

  /**
   * Ours: a stored float in JSON, the float values give (convertToValues__FLOAT), a non-finite one as the text
   * `String` gives it (JSON has no NaN or infinity).
   *
   * Carbon has no JSON form; ConvertToPython<FLOAT> gives the stored float (BlueVariable.cpp:212-215).
   *
   * @param {object} entry The row.
   * @param {number} value The stored value.
   * @returns {number|string} The float, or its text when it is not finite.
   */
  static convertToJSON__FLOAT(entry, value)
  {
    return BlueVariable._floatToJSON(Math.fround(value));
  }

  /**
   * Ours: a stored double in JSON, a non-finite one as the text `String` gives it.
   *
   * Carbon has no JSON form; ConvertToPython<DOUBLE> gives the number as it is (BlueVariable.cpp:237-240).
   *
   * @param {object} entry The row.
   * @param {number} value The stored value.
   * @returns {number|string} The value, or its text when it is not finite.
   */
  static convertToJSON__DOUBLE(entry, value)
  {
    return BlueVariable._floatToJSON(value);
  }

  /**
   * The texts JSON writes a non-finite number as, which `String` gives and `Number` reads back. Ours; read only by the
   * JSON conversions.
   *
   * @type {Set<string>}
   */
  static nonFiniteText = new Set([ "NaN", "Infinity", "-Infinity" ]);

  /**
   * Ours: a JSON float element as values carry it: one of `nonFiniteText` as the number it names, anything else as
   * it is.
   *
   * @param {*} value The JSON value.
   * @returns {*} The value in values form.
   */
  static _floatFromJSON(value)
  {
    return BlueVariable.nonFiniteText.has(value) ? Number(value) : value;
  }

  /**
   * Ours: a float in JSON: a finite number as it is, a non-finite one as the text `String` gives it.
   *
   * @param {number} value The number.
   * @returns {number|string} The JSON value.
   */
  static _floatToJSON(value)
  {
    return value - value === 0 ? value : String(value);
  }

  // ---- BOOL.

  /**
   * Carbon: ConvertFromPython<BOOL> (blueexposure/BlueVariable.cpp:256-259), BlueExtractBool
   * (BlueExtractArgument.cpp:54-66): any int, true when non-zero.
   *
   * @adapted A JavaScript boolean stands for Python's bool, which is an int; a number is taken as Carbon takes an int.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for anything else.
   */
  static convertFromValues__BOOL(entry, holder, key, value)
  {
    if (typeof value === "boolean") holder[key] = value;
    else if (Number.isInteger(value)) holder[key] = value !== 0;
    else return false;
    return true;
  }

  /**
   * A stored bool as Carbon's writers take it: `WriteInt8(var->mBool)` (IRootWriter.cpp:104-106), a bool's byte.
   * Ours: the native-form conversion.
   *
   * @adapted a JavaScript boolean stands for the C++ bool; its byte is 1 or 0
   * @param {object} entry The row.
   * @param {boolean} value The stored value.
   * @returns {number} 1 or 0.
   */
  static convertToCarbon__BOOL(entry, value)
  {
    return value ? 1 : 0;
  }

  // ---- Strings.

  /**
   * Carbon: CompareStrings (blueexposure/BlueVariable.cpp:5-19), AreEqual<CSTRING> (:473-476) and its like for
   * REFERENCE, CHARARRAY, WCSTRING and WREFERENCE: the same pointer, or both set and strcmp-equal.
   *
   * @adapted strcmp stops at the first NUL, so each text is compared up to its own; a JavaScript string can hold one.
   * @param {object} entry The row.
   * @param {?string} a A value.
   * @param {?string} b A value.
   * @returns {boolean} Whether they are the same text, or both null.
   */
  static areEqual__CSTRING(entry, a, b)
  {
    if (a === b) return true;
    if (a === null || b === null) return false;
    const x = a.indexOf("\0"), y = b.indexOf("\0");
    return (x < 0 ? a : a.slice(0, x)) === (y < 0 ? b : b.slice(0, y));
  }

  /**
   * Carbon: ConvertFromPython<CSTRING> (blueexposure/BlueVariable.cpp:479-488), and the same for REFERENCE, WCSTRING
   * and WREFERENCE: a str, duplicated as a C string, so it ends at its first NUL.
   *
   * @adapted A JavaScript string stands for a Python str.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not a string.
   */
  static convertFromValues__CSTRING(entry, holder, key, value)
  {
    if (typeof value !== "string") return false;
    const end = value.indexOf("\0");
    holder[key] = end < 0 ? value : value.slice(0, end);
    return true;
  }

  /**
   * Carbon: ConvertToPython<CSTRING> (blueexposure/BlueVariable.cpp:490-493): the text, or "" for a null pointer.
   *
   * @adapted the C string is read up to its first NUL, as a char* is; a JavaScript string can hold one past it.
   * @param {object} entry The row.
   * @param {?string} value The stored value.
   * @returns {string} The text.
   */
  static convertToValues__CSTRING(entry, value)
  {
    if (value === null || value === undefined) return "";
    const end = value.indexOf("\0");
    return end < 0 ? value : value.slice(0, end);
  }

  /**
   * Carbon: ordinary STDSTRING/STDWSTRING assignment keeps the whole string (BlueExtractArgument.cpp:18-52).
   * With `options.extractArgument`, only STDSTRING/SHAREDSTRING reproduce dictionary NUL truncation
   * (DictReader.cpp:346-355; IRootReader.cpp:253-258, 290-295; CE-258).
   * Not implemented: ordinary shared-string pooling truncates at NUL (BlueVariable.cpp:1020-1027, 1055-1063;
   * BlueSharedString.h:140-144), but this converter retains its existing whole-string assignment.
   * Not implemented: wide dictionary NUL handling. DictReader.cpp:357-368 passes NULL size to Python 3.12's
   * PyUnicode_AsWideCharString, which rejects embedded NUL; IRootReader.cpp:260-268 then leaves STDWSTRING
   * unchanged. SHAREDSTRINGW's null path (:297-301) also needs resolution against BlueSharedString.h's
   * char-pointer constructor (:33, 133-137). Wide dictionary assignment retains its existing whole string.
   *
   * @adapted A row of ours may carry a check (`path`, `wpath`: no control characters), which a refused value fails.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @param {{extractArgument?: boolean}} [options] `extractArgument` for Carbon's dictionary path.
   * @returns {boolean} False for a value that is not a string, or that the row's check refuses.
   */
  static convertFromValues__STDSTRING(entry, holder, key, value, options = {})
  {
    if (typeof value !== "string" || (entry.check !== null && !entry.check(value))) return false;
    if (options.extractArgument === true && (entry.type === VARTYPE.STDSTRING || entry.type === VARTYPE.SHAREDSTRING))
    {
      const end = value.indexOf("\0");
      if (end >= 0) value = value.slice(0, end);
    }
    holder[key] = value;
    return true;
  }

  /**
   * Carbon: HandlePropertyStdWString (blue/src/IRootReader.cpp:260-268): a null wide string leaves the member as it
   * was; any other is assigned.
   *
   * @adapted the null rule sits in the variable, the one place a read value is stored
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {?string} value The decoded string, or null.
   * @returns {boolean} True.
   */
  static convertFromCarbon__STDWSTRING(entry, holder, key, value)
  {
    if (value !== null) holder[key] = value;
    return true;
  }

  // ---- Arrays of numbers.

  /**
   * Carbon: AreEqual<FLOATARRAY> (blueexposure/BlueVariable.cpp:735-738), IsArrayEqual (:39-50): every element
   * within FLOAT_PRECISION_ERROR.
   *
   * @adapted A row of ours with no fixed count (`length` 0) compares the stored lengths first.
   *   quirk IsArrayEqual tests `fabs(d) >= FLOAT_PRECISION_ERROR`, which is false for NaN, so a NaN element equals
   *   anything (BlueVariable.cpp:44): reproduced.
   * @param {object} entry The row.
   * @param {ArrayLike<number>} a A value.
   * @param {ArrayLike<number>} b A value.
   * @returns {boolean} Whether they are equal.
   */
  static areEqual__FLOATARRAY(entry, a, b)
  {
    const count = entry.length || a.length;
    if (a.length !== b.length) return false;
    for (let i = 0; i < count; i++)
    {
      if (Math.abs(Math.fround(Math.fround(+a[i]) - Math.fround(+b[i]))) >= FLOAT_PRECISION_ERROR) return false;
    }
    return true;
  }

  /**
   * Element equality for the arrays Carbon gives no AreEqual: DOUBLEARRAY within AreEqual<DOUBLE>'s tolerance.
   *
   * @adapted Carbon has no AreEqual<DOUBLEARRAY>, so its default answers false (BlueVariable.cpp:111-114) and a writer
   *   always writes the member; ours compares the elements, as the values path needs one answer per type.
   * @param {object} entry The row.
   * @param {ArrayLike<number>} a A value.
   * @param {ArrayLike<number>} b A value.
   * @returns {boolean} Whether they are equal.
   */
  static areEqual__DOUBLEARRAY(entry, a, b)
  {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++)
    {
      if (Math.abs(+a[i] - +b[i]) >= DOUBLE_PRECISION_ERROR) return false;
    }
    return true;
  }

  /**
   * Element equality for INTARRAY and our integer arrays.
   *
   * @adapted Carbon has no AreEqual<INTARRAY> (default false, BlueVariable.cpp:111-114); ours compares the elements.
   * @param {object} entry The row.
   * @param {ArrayLike<number>} a A value.
   * @param {ArrayLike<number>} b A value.
   * @returns {boolean} Whether they are equal.
   */
  static areEqual__INTARRAY(entry, a, b)
  {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++)
    {
      if (+a[i] !== +b[i]) return false;
    }
    return true;
  }

  /**
   * Carbon: ConvertFromPython<FLOATARRAY> (blueexposure/BlueVariable.cpp:741-764), <DOUBLEARRAY> (:779-789),
   * <INTARRAY> (:798-808), BlueExtractVector (BlueExtractArgument.cpp:178-204): a sequence of numbers written into
   * the member's storage.
   *
   * @adapted Values carry exactly the member's count (DictReader.cpp:377-382 asks that of a file; Carbon's setattr
   *   takes fewer) and a matrix flat, each element a number; a row of ours with no fixed count takes any length
   *   and its storage is replaced when the length changes. The storage's typed array (`entry.ctor`, else Float32Array
   *   or Float64Array) stands for the C++ element type.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not a sequence of the right count and element type.
   */
  static convertFromValues__FLOATARRAY(entry, holder, key, value)
  {
    if (!Array.isArray(value) && !(ArrayBuffer.isView(value) && !(value instanceof DataView))) return false;
    // An IROOT row here is a value persisted through a Blue math wrapper (TriMatrix and kin): its elements are floats.
    const count = value.length, integers = entry.type !== VARTYPE.FLOATARRAY && entry.type !== VARTYPE.DOUBLEARRAY && entry.type !== VARTYPE.IROOT;
    if (entry.length !== 0 && count !== entry.length) return false;
    for (let i = 0; i < count; i++)
    {
      const item = value[i];
      if (integers ? !Number.isInteger(item) : typeof item !== "number") return false;
    }

    const storage = holder[key];
    // An empty slot gets storage: GraphUpdater converts values into a scratch holder before it applies them.
    if (storage === null || storage === undefined || (entry.length === 0 && storage.length !== count))
    {
      const Storage = entry.ctor ?? (entry.type === VARTYPE.DOUBLEARRAY ? Float64Array : Float32Array);
      holder[key] = new Storage(value); // alloc: owned storage only when none is held or a length changes.
      return true;
    }
    // A typed view may share its buffer with the storage: `set` copies as memmove does.
    if (ArrayBuffer.isView(value)) storage.set(value);
    else for (let i = 0; i < count; i++) storage[i] = value[i];
    return true;
  }

  /**
   * Ours: a float array member's native value, the floats a file holds: stored as values store it
   * (convertFromValues__FLOATARRAY), then each non-finite element read as 0, logged once for the member. A non-finite
   * number in a file is an authoring error, and every reader reads it as 0.
   *
   * Carbon copies the bits (`BlackReader::ReadFloatArray`, blue/src/BlackReader.cpp:442-447).
   *
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The floats read.
   * @returns {boolean} False for a value that is not a sequence of the right count and element type.
   */
  static convertFromCarbon__FLOATARRAY(entry, holder, key, value)
  {
    if (!BlueVariable.convertFromValues__FLOATARRAY(entry, holder, key, value)) return false;
    const storage = holder[key];
    let replaced = false;
    for (let i = 0; i < storage.length; i++)
    {
      if (Number.isFinite(storage[i])) continue;
      storage[i] = 0;
      replaced = true;
    }
    if (replaced) CcpLog.CCP_LOGWARN("Non-finite number in %s, read as 0", entry.name);
    return true;
  }

  /**
   * Ours: a float array member's JSON value, each element a number or one of `nonFiniteText`, stored as values store
   * it (convertFromValues__FLOATARRAY).
   *
   * Carbon has no JSON form; its float elements take no text (BlueExtractVector, BlueExtractArgument.cpp:178-204).
   *
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The JSON value.
   * @returns {boolean} False for a value that is not a sequence of the right count and element type.
   */
  static convertFromJSON__FLOATARRAY(entry, holder, key, value)
  {
    if (Array.isArray(value)) value = value.map(BlueVariable._floatFromJSON); // alloc: the JSON elements in values form.
    return BlueVariable.convertFromValues__FLOATARRAY(entry, holder, key, value);
  }

  /**
   * Carbon: ConvertToPython<FLOATARRAY> (blueexposure/BlueVariable.cpp:766-769), PyObject_FromFloatArray (:102-109):
   * a tuple of the elements, a matrix as a tuple of rows.
   *
   * @adapted A plain array of the elements, a matrix flat. Carbon has no ConvertToPython for DOUBLEARRAY or INTARRAY
   *   (its default raises); ours writes them the same way, as values need.
   * @param {object} entry The row.
   * @param {ArrayLike<number>} value The stored value.
   * @returns {number[]} The elements.
   */
  static convertToValues__FLOATARRAY(entry, value)
  {
    return Array.from(value); // alloc: the returned array.
  }

  /**
   * Ours: a stored float array in JSON, a plain array with each non-finite element as its text (`_floatToJSON`).
   *
   * Carbon has no JSON form; ConvertToPython<FLOATARRAY> gives the numbers as they are (BlueVariable.cpp:766-769).
   *
   * @param {object} entry The row.
   * @param {ArrayLike<number>} value The stored value.
   * @returns {Array<number|string>} The elements.
   */
  static convertToJSON__FLOATARRAY(entry, value)
  {
    return Array.from(value, BlueVariable._floatToJSON); // alloc: the returned array.
  }

  /**
   * Carbon: Copy<FLOATARRAY> (blueexposure/BlueVariable.cpp:772-776), <DOUBLEARRAY> (:791-795), <INTARRAY>
   * (:810-814): `memcpy` of the member's bytes.
   *
   * @adapted A fixed member's storage is written in place; a row of ours with no fixed count gets a copy of the
   *   source's storage when the lengths differ.
   * @param {object} entry The row.
   * @param {object} dst The destination holder.
   * @param {object} src The source holder.
   * @param {string|number} key The slot.
   * @returns {boolean} True.
   */
  static copy__FLOATARRAY(entry, dst, src, key)
  {
    const from = src[key], to = dst[key];
    if (to === null || to === undefined || to.length !== from.length) dst[key] = from.slice(); // alloc: storage of a new length.
    else to.set(from);
    return true;
  }

  // ---- Objects.

  /**
   * Carbon: AreEqual<IROOT> (blueexposure/BlueVariable.cpp:274-314): two empty lists, two empty dicts or two empty
   * structure lists are equal; any other embedded object is not.
   *
   * @adapted A list or structure-list member holds an array or a list object with `length`; the row's collection says
   *   which, where Carbon casts to IList or IBlueStructureList. No member holds a dict (no member type is a Map, a Set
   *   or a BlueDict), so Carbon's IBlueDict case has nothing to compare.
   * @param {object} entry The row.
   * @param {*} a A value.
   * @param {*} b A value.
   * @returns {boolean} Whether both are empty containers.
   */
  static areEqual__IROOT(entry, a, b)
  {
    if (a === null || b === null || a === undefined || b === undefined) return false;
    switch (entry.collection)
    {
      case "list":
      case "array":
        return a.length === 0 && b.length === 0;
      default:
        return false;
    }
  }

  /**
   * Carbon: ConvertFromPython<IROOT> (blueexposure/BlueVariable.cpp:318-330): copies the given object into the
   * embedded member with a Copier of its own (:327-328), BeClasses.CopyTo here, as BlueWrapper's IROOT arm copies.
   *
   * @adapted the value is a live object, Carbon's unwrapped one
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value A live object.
   * @returns {boolean} False for no object or a failed copy.
   */
  static convertFromValues__IROOT(entry, holder, key, value)
  {
    if (value === null || typeof value !== "object") return false;
    return BeClasses.CopyTo(value, holder[key]) !== null;
  }

  /**
   * Carbon: ConvertToPython<IROOT> (blueexposure/BlueVariable.cpp:332-335): the embedded object, wrapped.
   *
   * @adapted The live object; a writer that wants its values recurses into it.
   * @param {object} entry The row.
   * @param {object} value The embedded object.
   * @returns {object} The object.
   */
  static convertToValues__IROOT(entry, value)
  {
    return value;
  }

  /**
   * Carbon: Copy<IROOT> (BlueVariable.cpp:338-343), with plain JS storage for the port's native containers.
   * @adapted An actual registered container (a BlueList, a BlueStructureList) uses its own CopyTo/AssignTo. A plain
   *   array or Map has no native class, so its declared collection selects the corresponding BlueList/BlueDict operation.
   *   A previously absent JavaScript embedded slot receives the new copy; an existing embed is never replaced.
   * @param {object} entry The row.
   * @param {object} dst Destination holder.
   * @param {object} src Source holder.
   * @param {string|number} key Storage slot.
   * @param {object} copier Active copier.
   * @returns {boolean} Whether the copy succeeded.
   */
  static copy__IROOT(entry, dst, src, key, copier)
  {
    const from = src[key], to = dst[key];
    if (entry.collection === null)
    {
      const copy = copier.CopyTo(from, to ?? null);
      if (copy === null) return false;
      if (to === null || to === undefined) dst[key] = copy;
      return true;
    }
    if ((from !== null && ClassInfo.hasData(from.constructor)) || (to !== null && ClassInfo.hasData(to.constructor)))
      return copier.CopyTo(from, to) !== null;
    return BlueVariable._copyObjectList(entry, to, from, copier);
  }

  /**
   * BlueListUtil.h:507-545 and :620-660: clear old items, copy and query each replacement, retain the successful prefix.
   * @adapted Plain arrays carry no observer or template methods. The row supplies the item interfaces.
   * @adapted each old item goes to the desMan's ReleaseChild where Carbon unlocks it, as Unlock counts nothing here.
   * @param {object} entry The list row.
   * @param {Array} to Existing destination storage.
   * @param {Array} from Source storage.
   * @param {object} copier Active copier.
   * @returns {boolean} Whether every item copied and matched its interface.
   */
  static _copyObjectList(entry, to, from, copier)
  {
    while (to.length) BeClasses.graph.desMan.ReleaseChild(entry, to.pop());
    const interfaces = entry.iids;
    for (const source of from)
    {
      const copy = copier.CopyTo(source, null);
      if (copy === null) return false;
      try
      {
        let value = null;
        if (interfaces.length === 0) value = copier._QueryInterface(copy, getRegisteredConstructor("IRoot"));
        else for (const Interface of interfaces)
        {
          value = copier._QueryInterface(copy, Interface);
          if (value !== null) break;
        }
        if (value === null) return false;
        to.push(value);
      }
      finally
      {
        copier._Unlock(copy);
      }
    }
    return true;
  }

  /**
   * Carbon: AreEqual<IROOTPTR> (blueexposure/BlueVariable.cpp:346-349): the same pointer. Also PYOBJECT
   * (:601-604).
   *
   * @implemented
   * @param {object} entry The row.
   * @param {*} a A value.
   * @param {*} b A value.
   * @returns {boolean} Whether they are the same object.
   */
  static areEqual__IROOTPTR(entry, a, b)
  {
    return a === b;
  }

  /**
   * Carbon: ConvertFromPython<IROOTPTR> (blueexposure/BlueVariable.cpp:352-401): None clears the member; otherwise
   * an object, which must have the row's interface when the row names one.
   *
   * @adapted Update ends the object an accepted replacement overwrites, through its supplied manager, before storing it; a reader or setattr hands it to the desMan after storing; null only takes the old one out, alive.
   *   The member takes the object, as the smart pointer's assignment locks it: a pending object is claimed; a weak
   *   member takes nothing.
   *   The interface test reads the object's compiled interfaces, Carbon's QueryInterface.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value A live object, or null.
   * @param {object} [options] Update-only context in pointerUpdate: desMan provides DestructItem(options): boolean,
   *   parent is the declaring owner, member its JavaScript key, and index the optional fixed storage index.
   * @returns {boolean} False for an invalid object or refused removal.
   * @throws {TypeError} When an update removes an existing pointer without its manager.
   */
  static convertFromValues__IROOTPTR(entry, holder, key, value, options)
  {
    if (value !== null && (typeof value !== "object" || !BlueVariable._hasInterface(value, entry.iid))) return false;
    const old = holder[key];
    // Null only takes the old object out; another object overwrites it, so it ends.
    const overwritten = old != null && value !== null && old !== value;
    const update = options !== undefined && options.pointerUpdate !== undefined;
    if (update && overwritten)
    {
      const { desMan, parent, member, index } = options.pointerUpdate;
      if (desMan === null || desMan === undefined) throw new TypeError(`Pointer update for ${member} requires a destruction manager.`);
      if (!desMan.DestructItem({ parent, member, index, item: old, skipNotify: true })) return false;
    }
    if (value !== null && entry.edgeKind !== "weak") BeClasses.graph.desMan.Claim(value);
    holder[key] = value;
    // A reader or a setattr assigns into the member's BluePtr, which releases what it held (BlueSmartPtr.h:119-132): the
    // old object goes to the desMan's ReleaseChild, as copy__IROOTPTR's does, and stays while another owner holds it.
    if (!update && overwritten) BeClasses.graph.desMan.ReleaseChild(entry, old);
    return true;
  }

  /**
   * Carbon: ConvertToPython<IROOTPTR> (blueexposure/BlueVariable.cpp:403-414): None or the object.
   *
   * @implemented
   * @param {object} entry The row.
   * @param {?object} value The stored value.
   * @returns {?object} The object, or null.
   */
  static convertToValues__IROOTPTR(entry, value)
  {
    return value ?? null;
  }

  /**
   * Carbon: Copy<IROOTPTR> (blueexposure/BlueVariable.cpp:417-438): clear the slot, copy and query, then release
   * the temporary and old destination in reverse local-declaration order, including all failure exits.
   * @adapted CopyTo returns the object or null instead of bool plus an output pointer. The old destination goes to
   *   the desMan's ReleaseChild where `dstOld` releases it (:419-425), as Unlock counts nothing here.
   * @param {object} entry The member row.
   * @param {object} dst Destination holder.
   * @param {object} src Source holder.
   * @param {string|number} key The storage slot.
   * @param {{CopyTo: function(object, ?object): ?object}} copier The active copier.
   * @returns {boolean} Whether copying and the requested interface query succeeded.
   */
  static copy__IROOTPTR(entry, dst, src, key, copier)
  {
    const old = dst[key];
    let copy = null;
    dst[key] = null;
    try
    {
      const from = src[key];
      if (from === null || from === undefined) return false;
      copy = copier.CopyTo(from, null);
      if (copy === null) return false;
      dst[key] = copier._QueryInterface(copy, getRegisteredConstructor(entry.iid ?? "IRoot"));
      return dst[key] !== null;
    }
    finally
    {
      if (copy !== null) copier._Unlock(copy);
      if (old !== null && old !== undefined) BeClasses.graph.desMan.ReleaseChild(entry, old);
    }
  }

  /**
   * Equality of a weak reference or a script callback: the same object.
   *
   * @adapted Carbon has no AreEqual for IROOTWEAKREF or SCRIPTCALLBACK (default false,
   *   BlueVariable.cpp:111-114); ours compares identity, as the values path needs one answer per type.
   * @param {object} entry The row.
   * @param {*} a A value.
   * @param {*} b A value.
   * @returns {boolean} Whether they are the same.
   */
  static areEqual__identity(entry, a, b)
  {
    return a === b;
  }

  /**
   * Carbon: ConvertFromPython<IROOTWEAKREF> (blueexposure/BlueVariable.cpp:817-851): None clears; an object must have
   * the row's interface.
   *
   * @adapted The member holds its target itself; the weak holder (BlueWeakRef) is not wired. Update forwards retirement context with weak ownership decided by the manager.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value A live object, or null.
   * @param {object} [options] Update-only context in pointerUpdate: desMan provides DestructItem(options): boolean,
   *   parent is the declaring owner, member its JavaScript key, and index the optional fixed storage index.
   * @returns {boolean} False for anything else.
   */
  static convertFromValues__IROOTWEAKREF(entry, holder, key, value, options)
  {
    return BlueVariable.convertFromValues__IROOTPTR(entry, holder, key, value, options);
  }

  /**
   * Carbon: Copy<IROOTWEAKREF> (blueexposure/BlueVariable.cpp:869-875, `*dstWeakRef =
   * *srcWeakRef`): the destination points at the source's target, not a copy.
   *
   * @adapted The member holds its target itself.
   * @param {object} entry The row.
   * @param {object} dst The destination holder.
   * @param {object} src The source holder.
   * @param {string|number} key The slot.
   * @returns {boolean} True.
   */
  static copy__IROOTWEAKREF(entry, dst, src, key)
  {
    dst[key] = src[key] ?? null;
    return true;
  }

  /**
   * Carbon: ConvertFromPython<PYOBJECT> (blueexposure/BlueVariable.cpp:586-592).
   *
   * @adapted bug Carbon assigns the object to its local `value` parameter, not to the member, and answers true
   *   (BlueVariable.cpp:589): the member is left as it was. Reproduced.
   * @returns {boolean} True.
   */
  static convertFromValues__PYOBJECT()
  {
    return true;
  }

  /**
   * Carbon: ConvertFromPython<SCRIPTCALLBACK> (blueexposure/BlueVariable.cpp:998-1002): the callable is held.
   *
   * @adapted The member holds the JavaScript value as given; there is no Python object to extract.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} True.
   */
  static convertFromValues__SCRIPTCALLBACK(entry, holder, key, value)
  {
    holder[key] = value;
    return true;
  }

  /**
   * Every operation on a PYOBJECTPTR member: a Python object pointer, which no member of ours may hold. A host
   * value Carbon keeps in a `PyObject*` is a plain field with no row.
   *
   * @adapted Carbon converts, compares and copies the Python object (BlueVariable.cpp:605-619); the port has no Python.
   * @returns {never} Throws.
   * @throws {TypeError} Always.
   */
  static unsupported__PYOBJECTPTR()
  {
    throw new TypeError("PYOBJECTPTR: no member may hold a Python object pointer.");
  }

  // ---- Ours: containers of values.

  /**
   * Copies a ported std::vector or values list through the compiled item row, retaining destination storage. A
   * pointer item a null or a shorter source leaves behind goes to the desMan's ReleaseChild.
   * Ours: Carbon exposes no container-of-values VARTYPE (BlueTypeTraits.h:376-389).
   * @param {object} entry The container row.
   * @param {object} dst Destination holder.
   * @param {object} src Source holder.
   * @param {string|number} key Storage slot.
   * @param {object} copier Active copier.
   * @returns {boolean} Whether every item copied.
   */
  static copy__values(entry, dst, src, key, copier)
  {
    let from = src[key];
    const existing = dst[key];
    // An explicit native list keeps its own assignment, admission and notification contract.
    if (ClassInfo.hasData(from.constructor) || (existing != null && ClassInfo.hasData(existing.constructor)))
      return copier.CopyTo(from, existing ?? null) !== null;
    const to = existing ?? [], item = entry.item; // alloc: storage for a previously absent list.
    // As with values reads, preserve a moved typed element before another destination slot overwrites it.
    for (let i = 0; i < from.length; i++)
    {
      const element = from[i];
      if (ArrayBuffer.isView(element) && element !== to[i] && to.includes(element))
      {
        from = from.slice(); // alloc: only for an element moved within its own list.
        from[i] = element.slice(); // alloc: preserve the moved element's source bytes.
      }
    }
    dst[key] = to;
    for (let i = 0; i < from.length; i++)
    {
      if (from[i] === null)
      {
        if (item.type === VARTYPE.IROOTPTR && to[i] != null) BeClasses.graph.desMan.ReleaseChild(item, to[i]);
        to[i] = null;
      }
      else if (!item.variable.Copy(item, to, from, i, copier)) return false;
    }
    if (item.type === VARTYPE.IROOTPTR)
      for (let i = from.length; i < to.length; i++) if (to[i] != null) BeClasses.graph.desMan.ReleaseChild(item, to[i]);
    to.length = from.length;
    return true;
  }



  /**
   * Ours: a list of values (`VALUES`, and a `STD_VECTOR` of values) from an array, each element through the item row's
   * variable; a null element stays null. The member's array is refilled in place, or made when it holds none.
   *
   * Carbon exposes no container of values (BlueTypeTraits.h:376-389).
   *
   * @param {object} entry The row; its `item` row converts each element.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @param {object} [options] Options passed to each item's conversion.
   * @returns {boolean} False for a value that is not an array, or an element the item refuses.
   */
  static convertFromValues__values(entry, holder, key, value, options = BlueVariable._noOptions)
  {
    if (!Array.isArray(value)) return false;
    const item = entry.item, list = holder[key] ?? []; // alloc: a member holding no array gets one.
    // An element given back in another place of its own list is copied first, so no write overwrites it.
    for (let i = 0; i < value.length; i++)
    {
      const element = value[i];
      if (ArrayBuffer.isView(element) && element !== list[i] && list.includes(element))
      {
        value = value.slice(); // alloc: only for an element moved within its own list.
        value[i] = element.slice(); // alloc: as above.
      }
    }
    for (let i = 0; i < value.length; i++)
    {
      if (i >= list.length || value[i] === null) list[i] = null;
      if (value[i] !== null && !item.variable.ConvertFromValues(item, list, i, value[i], options)) return false;
    }
    list.length = value.length;
    holder[key] = list;
    return true;
  }

  /**
   * Ours: a JSON array read through each item's JSON converter, retaining nulls and existing member storage.
   * Carbon has no JSON form; its Python converters are unchanged.
   *
   * @param {object} entry The container row with its item row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The JSON container.
   * @param {object} [options] Options passed to each item's conversion.
   * @returns {boolean} False when the container shape or an item is refused.
   */
  static convertFromJSON__values(entry, holder, key, value, options = BlueVariable._noOptions)
  {
    if (!Array.isArray(value)) return false;
    const item = entry.item, list = holder[key] ?? []; // alloc: a member holding no array gets one.
    // An element given back in another place of its own list is copied first, so no write overwrites it.
    for (let i = 0; i < value.length; i++)
    {
      const element = value[i];
      if (ArrayBuffer.isView(element) && element !== list[i] && list.includes(element))
      {
        value = value.slice(); // alloc: only for an element moved within its own list.
        value[i] = element.slice(); // alloc: as above.
      }
    }
    for (let i = 0; i < value.length; i++)
    {
      if (i >= list.length || value[i] === null) list[i] = null;
      if (value[i] !== null && !item.variable.ConvertFromJSON(item, list, i, value[i], options)) return false;
    }
    list.length = value.length;
    holder[key] = list;
    return true;
  }

  /**
   * Ours: an array's JSON form, each non-null item through its own JSON converter.
   *
   * @param {object} entry The container row with its item row.
   * @param {Array} value The stored array.
   * @returns {Array} A new JSON array.
   */
  static convertToJSON__values(entry, value)
  {
    const item = entry.item, result = new Array(value.length);
    for (let i = 0; i < value.length; i++) result[i] = value[i] === null ? null : item.variable.ConvertToJSON(item, value[i]);
    return result;
  }

  /** The options of a conversion given none. */
  static _noOptions = {};

  /**
   * Whether an object has an interface by name (QueryInterface, BlueClasses.cpp:376-400): its class's table and
   * exposure chain; a class with no define of its own answers as its nearest declared ancestor, as an unexposed C++
   * subclass inherits ClassType() and the virtual QueryInterface. Every object has IRoot, and a row with no IID takes
   * any.
   * @param {object} object The object.
   * @param {string|null} iid The interface name, or null for any.
   * @returns {boolean} Whether the object has the interface.
   */
  static _hasInterface(object, iid)
  {
    if (iid === null || iid === "IRoot") return true;
    const info = BlueVariable._nearestInfo(object.constructor);
    return info !== null && ClassInfo.ready(info).compiled.interfaces.has(iid);
  }

  /**
   * The nearest record along the JavaScript chain, or null for a class with none.
   * It walks the constructor's prototype chain.
   *
   * @param {Function} ctor The constructor to start from.
   * @returns {import("./ClassInfo.js").ClassInfo|null} The nearest class record, or null.
   */
  static _nearestInfo(ctor)
  {
    for (let type = ctor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      const info = ClassInfo.getData(type);
      if (info !== null) return info;
    }
    return null;
  }

  // ---- The table.

  /** VAR_TO_BLUE_VARIABLE (BlueVariable.cpp:1082), filled on first use; ours keyed by VARTYPE, ours included. */
  static _table = null;

  /**
   * INIT_BLUE_VAR (BlueVariable.cpp:1087-1102): a variable from four functions.
   *
   * @adapted the native-form and JSON pairs are ours, and each is the values pair unless the type gives its own: the
   *   native pair only where a values value differs from a Carbon-typed one (integer text forms, null strings, a
   *   bool's byte), the JSON pair for float types (non-finite text), 64-bit integers ([high, low]) and containers of
   *   their items
   * @param {Function} areEqual AreEqual.
   * @param {Function} convertFromValues ConvertFromPython.
   * @param {Function} convertToValues ConvertToPython.
   * @param {Function} copy Copy.
   * @param {?Function} [convertFromCarbon] ConvertFromCarbon, when the type's differs from its values one.
   * @param {?Function} [convertToCarbon] ConvertToCarbon, likewise.
   * @param {?Function} [convertFromJSON] ConvertFromJSON, likewise.
   * @param {?Function} [convertToJSON] ConvertToJSON, likewise.
   * @returns {BlueVariable} The variable.
   */
  static _define(areEqual, convertFromValues, convertToValues, copy, convertFromCarbon = null, convertToCarbon = null,
    convertFromJSON = null, convertToJSON = null)
  {
    const variable = new BlueVariable();
    variable.AreEqual = areEqual;
    variable.ConvertFromValues = convertFromValues;
    variable.ConvertToValues = convertToValues;
    variable.Copy = copy;
    // A type's own native or JSON conversion is an own field over the method, which otherwise calls its values one.
    if (convertFromCarbon !== null) variable.ConvertFromCarbon = convertFromCarbon;
    if (convertToCarbon !== null) variable.ConvertToCarbon = convertToCarbon;
    if (convertFromJSON !== null) variable.ConvertFromJSON = convertFromJSON;
    if (convertToJSON !== null) variable.ConvertToJSON = convertToJSON;
    return variable;
  }

  /**
   * Carbon: InitializeBlueVariables (blueexposure/BlueVariable.cpp:1104-1137), with ours after Carbon's.
   *
   * @adapted Our VARTYPEs (from 100) follow Carbon's. STD_VECTOR and VALUES compare and convert through their
   *   item's variable. JSON has its own container pairs; Values output and comparison remain graph operations.
   * @returns {Map<number, BlueVariable>} The table.
   */
  static initializeBlueVariables()
  {
    const B = BlueVariable, table = new Map();
    const value = (convertFromValues, areEqual = B.areEqual__value, convertFromCarbon = null) =>
      B._define(areEqual, convertFromValues, B.convertToValues__value, B.copy__value, convertFromCarbon);
    // Native form: a decoded string is stored as read, null included, and written as stored (each writer reads its
    // char* up to the first NUL); values take only a string, and give "" for null.
    const cstring = B._define(B.areEqual__CSTRING, B.convertFromValues__CSTRING, B.convertToValues__CSTRING, B.copy__value,
      B.convertFromCarbon__value, B.convertToValues__value);
    const stdstring = value(B.convertFromValues__STDSTRING, B.areEqual__value, B.convertFromCarbon__value);
    // Native form: a stored array is the native value; values give a plain array of its numbers. JSON (float arrays
    // only) writes a non-finite element as text.
    const intArray = areEqual => B._define(areEqual, B.convertFromValues__FLOATARRAY, B.convertToValues__FLOATARRAY, B.copy__FLOATARRAY,
      B.convertFromValues__FLOATARRAY, B.convertToValues__value);
    const floatArray = (areEqual, convertFromCarbon) => B._define(areEqual, B.convertFromValues__FLOATARRAY, B.convertToValues__FLOATARRAY,
      B.copy__FLOATARRAY, convertFromCarbon, B.convertToValues__value, B.convertFromJSON__FLOATARRAY, B.convertToJSON__FLOATARRAY);

    table.set(VARTYPE.INVALID, B._define(B.areEqual, B.convertFromValues__INVALID, B.convertToValues__INVALID, B.copy));
    table.set(VARTYPE.LONG, value(B.convertFromValues__LONG));
    table.set(VARTYPE.ULONG, value(B.convertFromValues__ULONG));
    // Native and values forms: the number itself, non-finite included, a float's values the float it stands for;
    // JSON writes a non-finite one as text.
    table.set(VARTYPE.FLOAT, B._define(B.areEqual__FLOAT, B.convertFromValues__FLOAT, B.convertToValues__FLOAT, B.copy__value,
      B.convertFromValues__FLOAT, B.convertToValues__value, B.convertFromJSON__FLOAT, B.convertToJSON__FLOAT));
    table.set(VARTYPE.DOUBLE, B._define(B.areEqual__DOUBLE, B.convertFromValues__DOUBLE, B.convertToValues__value, B.copy__value,
      B.convertFromValues__DOUBLE, B.convertToValues__value, B.convertFromJSON__DOUBLE, B.convertToJSON__DOUBLE));
    // Native form: the bool's byte, 1 or 0; values keep the boolean.
    table.set(VARTYPE.BOOL, B._define(B.areEqual__value, B.convertFromValues__BOOL, B.convertToValues__value, B.copy__value,
      B.convertFromValues__BOOL, B.convertToCarbon__BOOL));
    table.set(VARTYPE.IROOT, B._define(B.areEqual__IROOT, B.convertFromValues__IROOT, B.convertToValues__IROOT, B.copy__IROOT));
    table.set(VARTYPE.IROOTPTR, B._define(B.areEqual__IROOTPTR, B.convertFromValues__IROOTPTR, B.convertToValues__IROOTPTR, B.copy__IROOTPTR));
    table.set(VARTYPE.CHARARRAY, cstring);
    table.set(VARTYPE.CSTRING, cstring);
    // Native form: the bigint read, a number when safe; values also carry text and [high, low] pairs. JSON is the
    // [high, low] pair alone.
    const int64 = () => B._define(B.areEqual__INT64, B.convertFromValues__INT64, B.convertToValues__value, B.copy__value,
      B.convertFromCarbon__INT64, null, B.convertFromJSON__INT64, B.convertToJSON__INT64);
    table.set(VARTYPE.INT64, int64());
    table.set(VARTYPE.UINT64, int64());
    table.set(VARTYPE.PYOBJECT, B._define(B.areEqual__IROOTPTR, B.convertFromValues__PYOBJECT, B.convertToValues__value, B.copy));
    const python = B.unsupported__PYOBJECTPTR;
    table.set(VARTYPE.PYOBJECTPTR, B._define(python, python, python, python, python, python, python, python));
    table.set(VARTYPE.REFERENCE, cstring);
    table.set(VARTYPE.WCSTRING, cstring);
    table.set(VARTYPE.WREFERENCE, cstring);
    // A file's float array reads a non-finite element as 0 (convertFromCarbon__FLOATARRAY); no reader reads a double array.
    table.set(VARTYPE.FLOATARRAY, floatArray(B.areEqual__FLOATARRAY, B.convertFromCarbon__FLOATARRAY));
    table.set(VARTYPE.DOUBLEARRAY, floatArray(B.areEqual__DOUBLEARRAY, B.convertFromValues__FLOATARRAY));
    table.set(VARTYPE.INTARRAY, intArray(B.areEqual__INTARRAY));
    table.set(VARTYPE.ROTREFERENCE, B._define(B.areEqual, B.convertFromValues, B.convertToValues, B.copy));
    table.set(VARTYPE.IROOTWEAKREF, B._define(B.areEqual__identity, B.convertFromValues__IROOTWEAKREF, B.convertToValues__IROOTPTR, B.copy__IROOTWEAKREF));
    table.set(VARTYPE._PYPROPERTY, B._define(B.areEqual, B.convertFromValues, B.convertToValues, B.copy));
    table.set(VARTYPE.STDSTRING, stdstring);
    table.set(VARTYPE.STDWSTRING, value(B.convertFromValues__STDSTRING, B.areEqual__value, B.convertFromCarbon__STDWSTRING));
    table.set(VARTYPE.BINARYBLOCK, B._define(B.areEqual, B.convertFromValues, B.convertToValues, B.copy));
    table.set(VARTYPE.BYTE, value(B.convertFromValues__truncated));
    table.set(VARTYPE.SHORT, value(B.convertFromValues__truncated));
    table.set(VARTYPE.SCRIPTCALLBACK, B._define(B.areEqual__identity, B.convertFromValues__SCRIPTCALLBACK, B.convertToValues__value, B.copy));
    table.set(VARTYPE.SHAREDSTRING, stdstring);
    table.set(VARTYPE.SHAREDSTRINGW, stdstring);

    // Ours: typed arrays Carbon has no VARTYPE for, compared and converted as INTARRAY.
    for (const type of [ VARTYPE.INT8ARRAY, VARTYPE.UINT8ARRAY, VARTYPE.UINT8CLAMPEDARRAY, VARTYPE.INT16ARRAY, VARTYPE.UINT16ARRAY, VARTYPE.UINT32ARRAY ])
      table.set(type, intArray(B.areEqual__INTARRAY));
    // Ours: container JSON pairs dispatch through item rows. Native/Values input and copying are unchanged;
    // comparison and Values output remain graph operations. The opaque struct keeps unsupported operations.
    table.set(VARTYPE.STD_VECTOR, B._define(B.areEqual, B.convertFromValues__values, B.convertToValues, B.copy__values,
      B.convertFromValues__values, B.convertToValues, B.convertFromJSON__values, B.convertToJSON__values));
    table.set(VARTYPE.VALUES, B._define(B.areEqual, B.convertFromValues__values, B.convertToValues, B.copy__values,
      B.convertFromValues__values, B.convertToValues, B.convertFromJSON__values, B.convertToJSON__values));
    table.set(VARTYPE.RAWSTRUCT, B._define(B.areEqual, B.convertFromValues, B.convertToValues, B.copy));
    return table;
  }

  /**
   * Carbon: GetBlueVariableFromVarType (blueexposure/BlueVariable.cpp:1139-1149): the type's variable, the table
   * built on first use.
   *
   * @implemented
   * @param {number} type A VARTYPE.
   * @returns {?BlueVariable} Its variable, or null for a VARTYPE with none (Carbon's table holds NULL there).
   */
  static getBlueVariableFromVarType(type)
  {
    BlueVariable._table ??= BlueVariable.initializeBlueVariables();
    return BlueVariable._table.get(type) ?? null;
  }

  /**
   * Ours: the variable of a member Carbon persists through a Blue math wrapper (an IROOT row, `type.mat4.wrapped`),
   * which JavaScript holds as the wrapped value. It converts and copies as the value's type, and compares as Carbon's
   * embedded object does (AreEqual<IROOT>, BlueVariable.cpp:274-290: never equal unless both are empty lists or dicts),
   * so a writer skipping defaults always writes it.
   *
   * @adapted The wrapper is never instantiated (27 November): the member holds the value its type stores.
   * @param {number} storage The VARTYPE the value is held as.
   * @returns {BlueVariable} The variable, one per storage type.
   */
  static getWrappedVariable(storage)
  {
    BlueVariable._wrapped ??= new Map();
    let variable = BlueVariable._wrapped.get(storage);
    if (variable === undefined)
    {
      variable = Object.assign(new BlueVariable(), BlueVariable.getBlueVariableFromVarType(storage));
      variable.AreEqual = BlueVariable.areEqual__IROOT;
      BlueVariable._wrapped.set(storage, variable);
    }
    return variable;
  }

  /**
   * Ours: the wrapped members' variables, by storage VARTYPE.
   *
   * @type {?Map<number, BlueVariable>}
   */
  static _wrapped = null;

  /** Stable class identity. */
  static className = "BlueVariable";
}
