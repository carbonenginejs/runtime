// The JSON copy the class dumps write (scripts/dump-class-info.js, scripts/dump-schema-answers.js): plain data that
// two runs of the same build write byte for byte the same.

/**
 * A plain JSON copy of a value. Functions are written as `<fn Name>`, Maps and Sets as `{ "<Map>": [...] }` and
 * `{ "<Set>": [...] }`, a repeat of an object already being written as `<cycle>`. Key order is kept.
 *
 * @param {*} value The value.
 * @param {(value: object) => *} [replace] Answers a replacement for an object or function, or undefined to copy it.
 * @param {Set<object>} [seen] The objects being written, for cycles.
 * @returns {*} The copy.
 */
export function ToJson(value, replace = () => undefined, seen = new Set())
{
  if (value === null || typeof value !== "object" && typeof value !== "function")
    return typeof value === "bigint" ? value + "n" : typeof value === "symbol" ? String(value) : value;
  const replaced = replace(value);
  if (replaced !== undefined) return replaced;
  if (typeof value === "function") return "<fn " + (value.name || "?") + ">";
  if (seen.has(value)) return "<cycle>";
  seen.add(value);
  let result;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) result = Array.from(value, item => ToJson(item, replace, seen));
  else if (value instanceof Map) result = { "<Map>": Array.from(value, ([ k, v ]) => [ ToJson(k, replace, seen), ToJson(v, replace, seen) ]) };
  else if (value instanceof Set) result = { "<Set>": Array.from(value, item => ToJson(item, replace, seen)) };
  else
  {
    result = {};
    for (const key of Reflect.ownKeys(value)) result[String(key)] = ToJson(value[key], replace, seen);
  }
  seen.delete(value);
  return result;
}

/**
 * Runs one dump step, writing its error's first line in place of a throw.
 *
 * @param {() => *} fn The step.
 * @returns {*} Its answer, or `<error message>`.
 */
export function Attempt(fn)
{
  try { return fn(); }
  catch (error) { return "<error " + String(error?.message ?? error).split("\n")[0] + ">"; }
}
