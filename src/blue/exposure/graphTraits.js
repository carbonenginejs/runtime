// The trait table and member flags, as data: Carbon's type traits (BLUE_DEFINE_TYPE_TRAIT), so the `@type` names hold
// traits, not only types. VarEntry.create__Member fills a row's graph facts from it, so it sits here below the graph,
// as Carbon's type traits are blueexposure's (blueexposure/include/BlueTypeTraits.h).
// VARTYPE lives with Blue's other shared enums (blue/exposure/consts/index.js); re-exported here for the graph's importers.
export { VARTYPE } from "./consts/index.js";
import { VARTYPE } from "./consts/index.js";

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

const scalar = (storage, fields) => ({ storage, ...fields });
const integer = (storage, bits, signed) => ({ storage, direct: true, bits, signed });
const floats = (length, iid) => ({ storage: VARTYPE.FLOATARRAY, length, ...(iid === undefined ? {} : { iid }) });
const doubles = length => ({ storage: VARTYPE.DOUBLEARRAY, length });
const integers = (storage, ctor, bits, signed, length = 0) => ({ storage, length, ctor, bits, signed });

/**
 * Every type name, as data: its storage kind and what differs from others of that
 * kind. These are the `@type.*` names. A new name exists only if it changes a default, a widget
 * or a meaning.
 *
 * `iid` supplies the type's default for `VarEntry.iid`. Carbon's
 * MAP_ATTRIBUTE writes `GetBlueIID` of the member type (BlueExposureMacros.h:153): `Rotation` for a Quaternion,
 * `Color` for a Color and `Matrix` for a Matrix (BlueTypeTraits.h:432-457, BlueClasses.cpp:32-35), and none for a
 * Vector4. `Path` and `Expression` are ours: Carbon's path and expression are plain std::string members. A row's VARTYPE, iid, sign and count are what
 * `VarEntry.typeNameOf` reads back to a name.
 *
 * Modelled on: BLUE_DEFINE_TYPE_TRAIT (blueexposure/include/BlueTypeTraits.h:64-74,432).
 */
export const GRAPH_TRAITS = {
  invalid: scalar(VARTYPE.INVALID),
  float32: scalar(VARTYPE.FLOAT, { direct: false }),
  float64: scalar(VARTYPE.DOUBLE, { direct: false }),
  boolean: scalar(VARTYPE.BOOL, { direct: true }),
  int8: integer(VARTYPE.BYTE, 8, true),
  uint8: integer(VARTYPE.BYTE, 8, false),
  int16: integer(VARTYPE.SHORT, 16, true),
  uint16: integer(VARTYPE.SHORT, 16, false),
  int32: integer(VARTYPE.LONG, 32, true),
  uint32: integer(VARTYPE.ULONG, 32, false),
  int64: { storage: VARTYPE.INT64, bits: 64, signed: true },
  uint64: { storage: VARTYPE.UINT64, bits: 64, signed: false },
  string: scalar(VARTYPE.STDSTRING, { direct: true }),
  wstring: scalar(VARTYPE.STDWSTRING, { direct: true }),
  path: scalar(VARTYPE.STDSTRING, { direct: true, check: isPathLike, iid: "Path" }),
  wpath: scalar(VARTYPE.STDWSTRING, { direct: true, check: isPathLike, iid: "Path" }),
  expression: scalar(VARTYPE.STDSTRING, { direct: true, iid: "Expression" }),
  cstring: scalar(VARTYPE.CSTRING),
  wcstring: scalar(VARTYPE.WCSTRING),
  reference: scalar(VARTYPE.REFERENCE),
  wreference: scalar(VARTYPE.WREFERENCE),
  sharedString: scalar(VARTYPE.SHAREDSTRING),
  sharedStringW: scalar(VARTYPE.SHAREDSTRINGW),
  scriptCallback: scalar(VARTYPE.SCRIPTCALLBACK),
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
  rootRef: scalar(VARTYPE.IROOTPTR),
  rootWeak: scalar(VARTYPE.IROOTWEAKREF),
  root: scalar(VARTYPE.IROOT),
  rawStruct: scalar(VARTYPE.RAWSTRUCT),
  list: scalar(VARTYPE.IROOT),
  structList: scalar(VARTYPE.IROOT),
  values: scalar(VARTYPE.VALUES),
  array: scalar(VARTYPE.STD_VECTOR)
};

/** The bag key that holds an object's metadata, as Carbon's readers name it (DictReader.cpp:186). */
export const GRAPH_METADATA_KEY = "__bluemetadata__";

/**
 * Ours: the values keys the graph reserves for itself, which no member may be declared with and no reader treats as a
 * member: `_type`, `_id` and `_ref` (the class, anchor and alias), `_guid` (a graph root's GUID, which GraphUpdater
 * writes into its values and matches list items by), `_buildID` (the source of a built object), and `_meta`, unused yet.
 * `GRAPH_METADATA_KEY` is Carbon's and not among them.
 *
 * @type {Set<string>}
 */
export const GRAPH_RESERVED_KEYS = new Set([ "_type", "_id", "_ref", "_meta", "_guid", "_buildID" ]);


/**
 * The operations the graph runs.
 *
 * Our graph operations; Carbon has no single equivalent.
 */
export const GraphOperation = Object.freeze({
  GET: 0,
  SET: 1,
  CREATE: 2,
  DELETE: 5
});
