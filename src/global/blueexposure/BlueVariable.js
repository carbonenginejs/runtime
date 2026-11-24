// Source: blueexposure/include/BlueVariable.h:20-31 (BlueVariable, GetBlueVariableFromVarType)
// Source: blueexposure/BlueVariable.cpp:1-1149 (the per-VARTYPE AreEqual, ConvertFromPython, ConvertToPython, Copy;
//         InitializeBlueVariables :1104-1137, GetBlueVariableFromVarType :1139-1149)
// Source: blueexposure/BlueExtractArgument.cpp:18-176 (the extractions ConvertFromPython calls)
//
// One BlueVariable per VARTYPE: the only per-type code of the readers, writers, copier and updater (graph plan step
// 5e). Carbon's function templates are the camelCase statics below, `<name>__<VARTYPE>`; the default template is the
// bare name. Our VARTYPEs (from 100) follow Carbon's, marked ours. A row holds its variable (`VarEntry.variable`),
// resolved once when the row compiles.
//
// Arguments: Carbon passes `Be::Var*`, a member's address. Here a value is passed where Carbon reads one (`a`, `b`,
// `value`), and a holder and key where Carbon writes (`holder`, `key`; `dst`, `src`, `key` for Copy): the holder
// beMapMemberOffset gives and the row's slot (blueUtil.js).
import * as CcpLog from "../logging/ccpLog.js";
import { VARTYPE } from "../consts/blue.js";
import { ClassInfo } from "./ClassInfo.js";

/** FLOAT_PRECISION_ERROR (BlueVariable.cpp:37), as a float. */
const FLOAT_PRECISION_ERROR = Math.fround(1e-6);

/** AreEqual<DOUBLE>'s tolerance (BlueVariable.cpp:228). */
const DOUBLE_PRECISION_ERROR = 1e-12;

/**
 * A VARTYPE's operations: Carbon's `BlueVariable`, a struct of four function pointers that `INIT_BLUE_VAR` fills from
 * the type's template specialisations.
 *
 * Carbon: BlueVariable (blueexposure/include/BlueVariable.h:20-31)
 *
 * @adapted `ConvertFromPython` and `ConvertToPython` are `ConvertFromValues` and `ConvertToValues`: values are plain
 *   JavaScript data, the form Python objects take in Carbon. Each takes the row first, as Carbon's do.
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
   * `ConvertFromPython(var, value, v)`: writes a values-form value into `holder[key]`; false for a value the type
   * does not take, which the caller throws.
   *
   * @type {function(object, object, (string|number), *): boolean}
   */
  ConvertFromValues = BlueVariable.convertFromValues;

  /**
   * `ConvertToPython(entry, value, ret)`: a stored value in values form.
   *
   * @type {function(object, *): *}
   */
  ConvertToValues = BlueVariable.convertToValues;

  /**
   * `Copy(entry, dst, src, copier)`: copies `src[key]` into `dst[key]`; false fails the copy.
   *
   * @type {function(object, object, object, (string|number), object): boolean}
   */
  Copy = BlueVariable.copy;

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
   *   ours is this one conversion with its option (graph plan step 6b).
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

  /** Whether a number is one 32-bit word, signed or unsigned. */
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
   * @adapted Values carry NaN and the infinities as the texts in `nonFiniteText` (JSON has none); they are read back
   *   here. Carbon takes no text.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not a number.
   */
  static convertFromValues__FLOAT(entry, holder, key, value)
  {
    if (!BlueVariable.isNumber(value)) return false;
    holder[key] = Math.fround(Number(value));
    return true;
  }

  /**
   * Carbon: ConvertFromPython<DOUBLE> (blueexposure/BlueVariable.cpp:232-235), BlueExtractDouble
   * (BlueExtractArgument.cpp:127-143).
   *
   * @adapted As convertFromValues__FLOAT, for the non-finite texts.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not a number.
   */
  static convertFromValues__DOUBLE(entry, holder, key, value)
  {
    if (!BlueVariable.isNumber(value)) return false;
    holder[key] = Number(value);
    return true;
  }

  /**
   * Carbon: ConvertToPython<FLOAT> (blueexposure/BlueVariable.cpp:212-215) and <DOUBLE> (:237-240): a float.
   *
   * @adapted A non-finite value is written as the text `String` gives it (values are JSON).
   * @param {object} entry The row.
   * @param {number} value The stored value.
   * @returns {number|string} The value, or its text when it is not finite.
   */
  static convertToValues__FLOAT(entry, value)
  {
    return value - value === 0 ? value : String(value);
  }

  /**
   * The texts values write a non-finite number as, which `String` gives and `Number` reads back. Ours; never written.
   *
   * @type {Set<string>}
   */
  static nonFiniteText = new Set([ "NaN", "Infinity", "-Infinity" ]);

  /**
   * Whether a value is a floating-point member's input: a number, or one of `nonFiniteText`. Ours.
   *
   * @param {*} value The value.
   * @returns {boolean} True when it is.
   */
  static isNumber(value)
  {
    return typeof value === "number" || BlueVariable.nonFiniteText.has(value);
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
   *   takes fewer), a matrix flat, and non-finite floats as text; a row of ours with no fixed count takes any length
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
      if (integers ? !Number.isInteger(item) : !BlueVariable.isNumber(item)) return false;
    }

    let storage = holder[key];
    if (storage === null || storage === undefined || (entry.length === 0 && storage.length !== count))
    {
      const Storage = entry.ctor ?? (entry.type === VARTYPE.DOUBLEARRAY ? Float64Array : Float32Array);
      storage = new Storage(count); // alloc: owned storage only when none is held or a length changes.
      holder[key] = storage;
    }
    // A typed view may share its buffer with the storage: `set` copies as memmove does.
    if (ArrayBuffer.isView(value)) storage.set(value);
    else for (let i = 0; i < count; i++) storage[i] = +value[i];
    return true;
  }

  /**
   * Carbon: ConvertToPython<FLOATARRAY> (blueexposure/BlueVariable.cpp:766-769), PyObject_FromFloatArray (:102-109):
   * a tuple of the elements, a matrix as a tuple of rows.
   *
   * @adapted A plain array of the elements, a matrix flat, and a non-finite float as its text. Carbon has no
   *   ConvertToPython for DOUBLEARRAY or INTARRAY (its default raises); ours writes them the same way, as values need.
   * @param {object} entry The row.
   * @param {ArrayLike<number>} value The stored value.
   * @returns {Array<number|string>} The elements.
   */
  static convertToValues__FLOATARRAY(entry, value)
  {
    const count = value.length, values = new Array(count); // alloc: the returned array.
    for (let i = 0; i < count; i++)
    {
      const item = value[i];
      values[i] = item - item === 0 ? item : String(item);
    }
    return values;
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
   * @adapted A list or structure-list member holds an array or a list object with `length`, a dict member a Map; the
   *   row's collection says which, where Carbon casts to IList, IBlueDict or IBlueStructureList.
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
      case "map":
      case "set":
        return a.size === 0 && b.size === 0;
      default:
        return false;
    }
  }

  /**
   * Carbon: ConvertFromPython<IROOT> (blueexposure/BlueVariable.cpp:318-330): copies the given object into the
   * embedded member with a Copier.
   *
   * @adapted The copy is the caller's Copier, passed as the fifth argument, since this layer cannot import Blue's
   *   (global/blueexposure sits below blue/exposure); the value is a live object, Carbon's unwrapped one.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value A live object.
   * @param {{CopyTo: function(object, ?object): ?object}} copier A Copier.
   * @returns {boolean} False for no object or a failed copy.
   */
  static convertFromValues__IROOT(entry, holder, key, value, copier)
  {
    if (value === null || typeof value !== "object") return false;
    return copier.CopyTo(value, holder[key]) !== null;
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
   * Carbon: Copy<IROOT> (blueexposure/BlueVariable.cpp:338-343): the copier copies into the embedded object.
   *
   * @adapted Our Copier's CopyTo returns the destination, or null where Carbon's returns false.
   * @param {object} entry The row.
   * @param {object} dst The destination holder.
   * @param {object} src The source holder.
   * @param {string|number} key The slot.
   * @param {{CopyTo: function(object, ?object): ?object}} copier The Copier.
   * @returns {boolean} Whether the copy succeeded.
   */
  static copy__IROOT(entry, dst, src, key, copier)
  {
    return copier.CopyTo(src[key], dst[key]) !== null;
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
   * @adapted There is no count, so Unlock and Lock are dropping and holding the reference. The interface test reads
   *   the object's compiled interfaces, Carbon's QueryInterface.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value A live object, or null.
   * @returns {boolean} False for anything else, or an object without the row's interface.
   */
  static convertFromValues__IROOTPTR(entry, holder, key, value)
  {
    if (value === null)
    {
      holder[key] = null;
      return true;
    }
    if (typeof value !== "object" || !BlueVariable._hasInterface(value, entry.iid)) return false;
    holder[key] = value;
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
   * Carbon: Copy<IROOTPTR> (blueexposure/BlueVariable.cpp:417-438): clears the destination, fails on a null source,
   * copies the source object, and keeps the copy through the row's interface.
   *
   * @adapted Releasing the old destination is dropping it. Our Copier's CopyTo returns the copy, or null for false.
   * @param {object} entry The row.
   * @param {object} dst The destination holder.
   * @param {object} src The source holder.
   * @param {string|number} key The slot.
   * @param {{CopyTo: function(object, ?object): ?object}} copier The Copier.
   * @returns {boolean} False for a null source, a failed copy or a copy without the interface.
   */
  static copy__IROOTPTR(entry, dst, src, key, copier)
  {
    dst[key] = null;
    const from = src[key];
    if (from === null || from === undefined) return false;
    const copy = copier.CopyTo(from, null);
    if (copy === null || !BlueVariable._hasInterface(copy, entry.iid)) return false;
    dst[key] = copy;
    return true;
  }

  /**
   * Equality of a weak reference, a Python object pointer or a script callback: the same object.
   *
   * @adapted Carbon has no AreEqual for IROOTWEAKREF, PYOBJECTPTR or SCRIPTCALLBACK (default false,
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
   * @adapted The member holds its target itself; the weak holder (BlueWeakRef) is not wired.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value A live object, or null.
   * @returns {boolean} False for anything else.
   */
  static convertFromValues__IROOTWEAKREF(entry, holder, key, value)
  {
    return BlueVariable.convertFromValues__IROOTPTR(entry, holder, key, value);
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
   * Carbon: ConvertFromPython<PYOBJECTPTR> (blueexposure/BlueVariable.cpp:606-613) and the script callback's
   * extraction (:998-1002): any object is held.
   *
   * @adapted A JavaScript value stands for a Python object.
   * @param {object} entry The row.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} True.
   */
  static convertFromValues__PYOBJECTPTR(entry, holder, key, value)
  {
    holder[key] = value;
    return true;
  }

  /**
   * Carbon: ConvertToPython<PYOBJECTPTR> (blueexposure/BlueVariable.cpp:615-619): the object, or None.
   *
   * @implemented
   * @param {object} entry The row.
   * @param {*} value The stored value.
   * @returns {*} The value, or null.
   */
  static convertToValues__PYOBJECTPTR(entry, value)
  {
    return value ?? null;
  }

  // ---- Ours: containers of values.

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
   * Ours: a map of values (`VALUESMAP`) from a plain object or a Map, each entry through the item row's variable; a null
   * entry stays null. The member's Map is refilled in the source's order, or made when it holds none.
   *
   * Carbon exposes no container of values (BlueTypeTraits.h:376-389).
   *
   * @param {object} entry The row; its `item` row converts each entry.
   * @param {object} holder The holder.
   * @param {string|number} key The slot.
   * @param {*} value The value.
   * @returns {boolean} False for a value that is not an object or a Map, or an entry the item refuses.
   */
  static convertFromValues__VALUESMAP(entry, holder, key, value, options = BlueVariable._noOptions)
  {
    if (value === null || typeof value !== "object" || Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const item = entry.item, map = holder[key] ?? new Map(); // alloc: a member holding no Map gets one.
    const entries = value instanceof Map ? Array.from(value) : Object.entries(value), slot = { value: null }, written = []; // alloc: the new order.
    for (const [ name, element ] of entries)
    {
      slot.value = element === null ? null : map.get(name) ?? null;
      if (element !== null && !item.variable.ConvertFromValues(item, slot, "value", element, options)) return false;
      written.push(name, slot.value);
    }
    map.clear();
    for (let i = 0; i < written.length; i += 2) map.set(written[i], written[i + 1]);
    holder[key] = map;
    return true;
  }

  /** The options of a conversion given none. */
  static _noOptions = {};

  /** Whether an object has an interface by name (QueryInterface); every object has IRoot, and a row with no IID takes any. */
  static _hasInterface(object, iid)
  {
    if (iid === null || iid === "IRoot") return true;
    const info = ClassInfo.getData(object.constructor) ?? BlueVariable._nearestInfo(object.constructor);
    return info !== null && ClassInfo.ready(info).compiled.interfaces.has(iid);
  }

  /** The nearest record along the JavaScript chain, or null for a class with none. */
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
   * @param {Function} areEqual AreEqual.
   * @param {Function} convertFromValues ConvertFromPython.
   * @param {Function} convertToValues ConvertToPython.
   * @param {Function} copy Copy.
   * @returns {BlueVariable} The variable.
   */
  static _define(areEqual, convertFromValues, convertToValues, copy)
  {
    const variable = new BlueVariable();
    variable.AreEqual = areEqual;
    variable.ConvertFromValues = convertFromValues;
    variable.ConvertToValues = convertToValues;
    variable.Copy = copy;
    return variable;
  }

  /**
   * Carbon: InitializeBlueVariables (blueexposure/BlueVariable.cpp:1104-1137), with ours after Carbon's.
   *
   * @adapted Our VARTYPEs (from 100) follow Carbon's. STD_VECTOR, VALUES and VALUESMAP compare and convert through their
   *   item's variable; until the updater replaces their handlers they keep only the defaults here.
   * @returns {Map<number, BlueVariable>} The table.
   */
  static initializeBlueVariables()
  {
    const B = BlueVariable, table = new Map();
    const value = (convertFromValues, areEqual = B.areEqual__value) => B._define(areEqual, convertFromValues, B.convertToValues__value, B.copy__value);
    const cstring = B._define(B.areEqual__CSTRING, B.convertFromValues__CSTRING, B.convertToValues__CSTRING, B.copy__value);
    const stdstring = value(B.convertFromValues__STDSTRING);
    const floatArray = areEqual => B._define(areEqual, B.convertFromValues__FLOATARRAY, B.convertToValues__FLOATARRAY, B.copy__FLOATARRAY);

    table.set(VARTYPE.INVALID, B._define(B.areEqual, B.convertFromValues__INVALID, B.convertToValues__INVALID, B.copy));
    table.set(VARTYPE.LONG, value(B.convertFromValues__LONG));
    table.set(VARTYPE.ULONG, value(B.convertFromValues__ULONG));
    table.set(VARTYPE.FLOAT, B._define(B.areEqual__FLOAT, B.convertFromValues__FLOAT, B.convertToValues__FLOAT, B.copy__value));
    table.set(VARTYPE.DOUBLE, B._define(B.areEqual__DOUBLE, B.convertFromValues__DOUBLE, B.convertToValues__FLOAT, B.copy__value));
    table.set(VARTYPE.BOOL, value(B.convertFromValues__BOOL));
    table.set(VARTYPE.IROOT, B._define(B.areEqual__IROOT, B.convertFromValues__IROOT, B.convertToValues__IROOT, B.copy__IROOT));
    table.set(VARTYPE.IROOTPTR, B._define(B.areEqual__IROOTPTR, B.convertFromValues__IROOTPTR, B.convertToValues__IROOTPTR, B.copy__IROOTPTR));
    table.set(VARTYPE.CHARARRAY, cstring);
    table.set(VARTYPE.CSTRING, cstring);
    table.set(VARTYPE.INT64, value(B.convertFromValues__INT64, B.areEqual__INT64));
    table.set(VARTYPE.UINT64, value(B.convertFromValues__INT64, B.areEqual__INT64));
    table.set(VARTYPE.PYOBJECT, B._define(B.areEqual__IROOTPTR, B.convertFromValues__PYOBJECT, B.convertToValues__value, B.copy));
    table.set(VARTYPE.PYOBJECTPTR, B._define(B.areEqual__identity, B.convertFromValues__PYOBJECTPTR, B.convertToValues__PYOBJECTPTR, B.copy__value));
    table.set(VARTYPE.REFERENCE, cstring);
    table.set(VARTYPE.WCSTRING, cstring);
    table.set(VARTYPE.WREFERENCE, cstring);
    table.set(VARTYPE.FLOATARRAY, floatArray(B.areEqual__FLOATARRAY));
    table.set(VARTYPE.DOUBLEARRAY, floatArray(B.areEqual__DOUBLEARRAY));
    table.set(VARTYPE.INTARRAY, floatArray(B.areEqual__INTARRAY));
    table.set(VARTYPE.ROTREFERENCE, B._define(B.areEqual, B.convertFromValues, B.convertToValues, B.copy));
    table.set(VARTYPE.IROOTWEAKREF, B._define(B.areEqual__identity, B.convertFromValues__IROOTWEAKREF, B.convertToValues__IROOTPTR, B.copy__IROOTWEAKREF));
    table.set(VARTYPE._PYPROPERTY, B._define(B.areEqual, B.convertFromValues, B.convertToValues, B.copy));
    table.set(VARTYPE.STDSTRING, stdstring);
    table.set(VARTYPE.STDWSTRING, stdstring);
    table.set(VARTYPE.BINARYBLOCK, B._define(B.areEqual, B.convertFromValues, B.convertToValues, B.copy));
    table.set(VARTYPE.BYTE, value(B.convertFromValues__truncated));
    table.set(VARTYPE.SHORT, value(B.convertFromValues__truncated));
    table.set(VARTYPE.SCRIPTCALLBACK, B._define(B.areEqual__identity, B.convertFromValues__PYOBJECTPTR, B.convertToValues__value, B.copy));
    table.set(VARTYPE.SHAREDSTRING, stdstring);
    table.set(VARTYPE.SHAREDSTRINGW, stdstring);

    // Ours: typed arrays Carbon has no VARTYPE for, compared and converted as INTARRAY.
    for (const type of [ VARTYPE.INT8ARRAY, VARTYPE.UINT8ARRAY, VARTYPE.UINT8CLAMPEDARRAY, VARTYPE.INT16ARRAY, VARTYPE.UINT16ARRAY, VARTYPE.UINT32ARRAY ])
      table.set(type, floatArray(B.areEqual__INTARRAY));
    // Ours: containers of values read from values (DictReader); they keep the default comparison, output and copy until
    // their graph handlers go (graph plan step 8). The opaque struct keeps the defaults.
    table.set(VARTYPE.STD_VECTOR, B._define(B.areEqual, B.convertFromValues__values, B.convertToValues, B.copy));
    table.set(VARTYPE.VALUES, B._define(B.areEqual, B.convertFromValues__values, B.convertToValues, B.copy));
    table.set(VARTYPE.VALUESMAP, B._define(B.areEqual, B.convertFromValues__VALUESMAP, B.convertToValues, B.copy));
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

  /** Stable class identity. */
  static className = "BlueVariable";
}
