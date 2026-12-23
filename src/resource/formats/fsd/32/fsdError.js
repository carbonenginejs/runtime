// Source: fsd/BinaryLoader.cpp, fsd/FsdDict.cpp, fsd/FsdList.cpp, fsd/FsdVector.cpp
// Source: fsd/FsdObject.cpp, fsd/FsdSchema.cpp, fsd/FsdUnsignedIntegerKeyMap.cpp
//
// Carbon's legacy FSD loader is a CPython extension: it reports failure by
// setting the interpreter's error indicator (`PyErr_SetString`,
// `PyErr_Format`, a `BlueStdResult` error) and returning NULL or false. There
// is no interpreter here, so the port throws instead, at the line where Carbon
// sets the error, with Carbon's message text and a `CJS_FSD_32_*` code: the
// Python exception type in upper snake case (`CJS_FSD_32_KEY_ERROR`), or the
// format's own (`CJS_FSD_32_SCHEMA_INVALID`).

/** The variant the legacy 32-bit FSD format reports. */
export const VARIANT = "fsd32";

/**
 * Create a coded legacy FSD error.
 *
 * @param {string} code Error code.
 * @param {string} message Error message.
 * @param {string|null} [path] The caller's `options.path`, recorded.
 * @returns {Error} The error.
 */
export function FsdError(code, message, path = null)
{
    const error = new Error(message);

    error.code = code;
    error.variant = VARIANT;
    error.bitWidth = 32;
    error.path = path;
    return error;
}
