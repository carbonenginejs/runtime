// The graph's type table and member flags, as data. VarEntry.create__Member fills a row's graph facts from it, so it
// sits here below the graph, as Carbon's type traits are blueexposure's (blueexposure/include/BlueTypeTraits.h).
// VARTYPE lives with Blue's other shared enums (global/consts/blue.js); re-exported here for the graph's importers.
export { VARTYPE } from "../consts/blue.js";
import { VARTYPE } from "../consts/blue.js";

/**
 * Tests that a string can be a path: empty, or text with no control characters.
 *
 * Authored files hold paths with no scheme, backslashes, spaces and drive letters, so the shape is not enforced. What a path may name is `accepts`, which only tools read.
 */
function isPathLike(value)
{
  for (let i = 0; i < value.length; i++)
  {
    if (value.charCodeAt(i) < 32) return false;
  }

  return true;
}

const scalar = (storage, handler, fields) => ({ storage, handler, ...fields });
const integer = (storage, bits, signed) => ({ storage, handler: "long", direct: true, bits, signed });
const floats = (length, iid) => ({ storage: VARTYPE.FLOATARRAY, handler: "floatArray", length, ...(iid === undefined ? {} : { iid }) });
const doubles = length => ({ storage: VARTYPE.DOUBLEARRAY, handler: "doubleArray", length });
const integers = (storage, ctor, bits, signed, length = 0) => ({ storage, handler: "intArray", length, ctor, bits, signed });

/**
 * Every type name, as data: its storage kind, its handler, and what differs from others of that
 * kind. These are the `@type.*` names. A new name exists only if it changes a default, a widget
 * or a meaning.
 *
 * `iid` is what a row of the type holds in `VarEntry.iid` (graph plan § 2.2, "A type writes its row"). Carbon's
 * MAP_ATTRIBUTE writes `GetBlueIID` of the member type (BlueExposureMacros.h:153): `Rotation` for a Quaternion,
 * `Color` for a Color and `Matrix` for a Matrix (BlueTypeTraits.h:432-457, BlueClasses.cpp:32-35), and none for a
 * Vector4. `Path` and `Expression` are ours: Carbon's path and expression are plain std::string members. A row's VARTYPE, iid, sign and count are what
 * `VarEntry.typeNameOf` reads back to a name.
 *
 * Modelled on: BLUE_DEFINE_TYPE_TRAIT (blueexposure/include/BlueTypeTraits.h:64-74,432).
 */
export const GRAPH_TYPES = {
  invalid: scalar(VARTYPE.INVALID, "invalid"),
  float32: scalar(VARTYPE.FLOAT, "float", { direct: false }),
  float64: scalar(VARTYPE.DOUBLE, "double", { direct: false }),
  boolean: scalar(VARTYPE.BOOL, "bool", { direct: true }),
  int8: integer(VARTYPE.BYTE, 8, true),
  uint8: integer(VARTYPE.BYTE, 8, false),
  int16: integer(VARTYPE.SHORT, 16, true),
  uint16: integer(VARTYPE.SHORT, 16, false),
  int32: integer(VARTYPE.LONG, 32, true),
  uint32: integer(VARTYPE.ULONG, 32, false),
  int64: { storage: VARTYPE.INT64, handler: "int64", bits: 64, signed: true },
  uint64: { storage: VARTYPE.UINT64, handler: "int64", bits: 64, signed: false },
  string: scalar(VARTYPE.STDSTRING, "string", { direct: true }),
  wstring: scalar(VARTYPE.STDWSTRING, "string", { direct: true }),
  path: scalar(VARTYPE.STDSTRING, "string", { direct: true, check: isPathLike, iid: "Path" }),
  wpath: scalar(VARTYPE.STDWSTRING, "string", { direct: true, check: isPathLike, iid: "Path" }),
  expression: scalar(VARTYPE.STDSTRING, "string", { direct: true, iid: "Expression" }),
  cstring: scalar(VARTYPE.CSTRING, "cstring"),
  wcstring: scalar(VARTYPE.WCSTRING, "cstring"),
  reference: scalar(VARTYPE.REFERENCE, "cstring"),
  wreference: scalar(VARTYPE.WREFERENCE, "cstring"),
  sharedString: scalar(VARTYPE.SHAREDSTRING, "cstring"),
  sharedStringW: scalar(VARTYPE.SHAREDSTRINGW, "cstring"),
  pyObject: scalar(VARTYPE.PYOBJECTPTR, "pyObject"),
  scriptCallback: scalar(VARTYPE.SCRIPTCALLBACK, "pyObject"),
  vec2: floats(2),
  vec3: floats(3),
  vec4: floats(4),
  quat: floats(4, "Rotation"),
  color: floats(4, "Color"),
  mat3: floats(9),
  mat4: floats(16, "Matrix"),
  float32Array: floats(0),
  vec2d: doubles(2),
  vec3d: doubles(3),
  vec4d: doubles(4),
  float64Array: doubles(0),
  vec3i: integers(VARTYPE.INTARRAY, Int32Array, 32, true, 3),
  int8Array: integers(VARTYPE.INT8ARRAY, Int8Array, 8, true),
  uint8Array: integers(VARTYPE.UINT8ARRAY, Uint8Array, 8, false),
  uint8ClampedArray: integers(VARTYPE.UINT8CLAMPEDARRAY, Uint8ClampedArray, 8, false),
  int16Array: integers(VARTYPE.INT16ARRAY, Int16Array, 16, true),
  uint16Array: integers(VARTYPE.UINT16ARRAY, Uint16Array, 16, false),
  int32Array: integers(VARTYPE.INTARRAY, Int32Array, 32, true),
  uint32Array: integers(VARTYPE.UINT32ARRAY, Uint32Array, 32, false),
  rootRef: scalar(VARTYPE.IROOTPTR, "object"),
  rootWeak: scalar(VARTYPE.IROOTWEAKREF, "object"),
  root: scalar(VARTYPE.IROOT, "iroot"),
  rawStruct: scalar(VARTYPE.RAWSTRUCT, "iroot"),
  list: scalar(VARTYPE.IROOT, "list"),
  structList: scalar(VARTYPE.IROOT, "list"),
  map: scalar(VARTYPE.IROOT, "map"),
  values: scalar(VARTYPE.VALUES, "values"),
  array: scalar(VARTYPE.STD_VECTOR, "array"),
  valuesMap: scalar(VARTYPE.VALUESMAP, "valuesMap")
};

/** The bag key that holds an object's metadata, as Carbon's readers name it (DictReader.cpp:186). */
export const GRAPH_METADATA_KEY = "__bluemetadata__";


/**
 * A compiled member's own bits, above Be::EDMASK, in the integer that holds its Be::EDITFLAGS.
 * BINARY is a block its class reads and writes itself, RUNTIMEONLY claims a name and is never read, and NULLABLE
 * is a value member that may hold null (graph plan 2.2: only object members will otherwise; not enforced yet).
 *
 * Carbon's binary block is a VARTYPE on a PERSISTONLY row, it has no runtime-only member, and a C++ value member cannot be null.
 */
export const GraphMemberFlags = Object.freeze({
  BINARY: 0x1000,
  RUNTIMEONLY: 0x2000,
  NULLABLE: 0x4000
});

/**
 * The operations the graph runs.
 *
 * Our graph operations; Carbon has no single equivalent.
 */
export const GraphOperation = Object.freeze({
  GET: 0,
  SET: 1,
  CREATE: 2,
  COPY: 3,
  CLONE: 4,
  DELETE: 5
});
