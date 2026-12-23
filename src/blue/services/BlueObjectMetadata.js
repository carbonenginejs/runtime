// Source: blue/include/BlueObjectMetadata.h
// Source: blue/src/BlueObjectMetadata.cpp
//
// The object-metadata store: string keys to string values per object, held
// BESIDE the object, never on it. Carbon keeps one static table
// (`s_beObjectMetadata`, BlueObjectMetadata.cpp:8) keyed by the owner through
// a weak reference (`m_metadata`, BlueObjectMetadata.h:38). Readers put a
// bag's `__bluemetadata__` dictionary into it (DictReader.cpp:186-189,
// YamlReader.cpp:1360-1362) and writers read it back out
// (YamlWriter.cpp:329-341).
//
// `BeObjectMetadata` is the process-wide instance (BlueObjectMetadata.cpp:8-9).
import { exposure as be } from "#be";
import { IBlueObjectMetadata } from "../interfaces/IBlueObjectMetadata.js";

/** `BlueStdResult` codes the store answers with (`BLUE_STD_RESULT_OK`, `BLUE_STD_RESULT_KEY_ERROR`). */
const OK = { ok: true, message: "" };

/** `BlueObjectMetadata` - the object-metadata store. */
export class BlueObjectMetadata extends IBlueObjectMetadata
{
  /**
   * `m_metadata` (BlueObjectMetadata.h:38): each owner's table, keyed weakly
   * by the owner. Carbon registers itself as a weak-reference observer on
   * insert (:51) and drops the table in `WeakRefNotify` when the owner dies
   * (:151-154); a WeakMap key releases its entry with the owner, so no
   * register or unregister step exists here.
   *
   * @type {WeakMap<object, Object<string, string>>}
   * @carbon
   */
  _metadata = new WeakMap();

  /**
   * The object's table (BlueObjectMetadata.cpp:30-38).
   *
   * @implemented
   * @param {object} owner The object.
   * @returns {Object<string, string>|null} The table, or null when it has none.
   * @carbon
   */
  GetMetadata(owner)
  {
    if (!owner || typeof owner !== "object") return null;
    return this._metadata.get(owner) ?? null;
  }

  /**
   * Sets one key (:40-54). Keys and values are strings, as Carbon's are.
   *
   * @adapted the key and value are coerced with String, where Carbon takes C strings
   * @param {object} owner The object.
   * @param {string} key The key.
   * @param {string} value The value.
   */
  Set(owner, key, value)
  {
    if (!owner) return;

    let table = this._metadata.get(owner);
    if (!table)
    {
      // Carbon's `DataTable::mapping` is a string map; a null-prototype
      // dictionary holds any key, `__proto__` included, as data.
      table = Object.create(null);
      this._metadata.set(owner, table);
    }
    table[String(key)] = String(value);
  }

  /**
   * One key's value (:56-69).
   *
   * @implemented
   * @param {object} owner The object.
   * @param {string} key The key.
   * @param {*} [defaultValue=null] Returned when the object has no such key.
   * @returns {string|*} The value, or `defaultValue`.
   */
  Get(owner, key, defaultValue = null)
  {
    const table = this.GetMetadata(owner);
    return table && Object.hasOwn(table, key) ? table[key] : defaultValue;
  }

  /**
   * Removes one key, and the object's table once it is empty (:71-89).
   *
   * @implemented
   * @param {object} owner The object.
   * @param {string} key The key.
   * @returns {{ok: boolean, message: string}} Carbon's `BlueStdResult`.
   */
  Delete(owner, key)
  {
    const table = this.GetMetadata(owner);
    if (!table) return BlueObjectMetadata._KeyError("object not found in the database");
    if (!Object.hasOwn(table, key)) return BlueObjectMetadata._KeyError("key not found in the database");

    delete table[key];
    if (!Object.keys(table).length) this._metadata.delete(owner);
    return OK;
  }

  /**
   * Removes the object's table (:91-102).
   *
   * @implemented
   * @param {object} owner The object.
   * @returns {{ok: boolean, message: string}} Carbon's `BlueStdResult`.
   */
  DeleteObject(owner)
  {
    if (!this.GetMetadata(owner)) return BlueObjectMetadata._KeyError("object not found in the database");
    this._metadata.delete(owner);
    return OK;
  }

  /**
   * One key's value (:104-119).
   *
   * @adapted returns the result and the value together, where Carbon writes the value to an output reference
   * @param {object} owner The object.
   * @param {string} key The key.
   * @returns {{result: {ok: boolean, message: string}, value: string|null}} Carbon's out argument comes back here.
   */
  Index(owner, key)
  {
    const table = this.GetMetadata(owner);
    if (!table) return { result: BlueObjectMetadata._KeyError("object not found in the database"), value: null };
    if (!Object.hasOwn(table, key)) return { result: BlueObjectMetadata._KeyError("key not found in the database"), value: null };
    return { result: OK, value: table[key] };
  }

  /**
   * The object's keys (:121-136).
   *
   * @adapted returns the result and the keys together, where Carbon fills an output vector
   * @param {object} owner The object.
   * @returns {{result: {ok: boolean, message: string}, keys: string[]}} Carbon's out argument comes back here.
   */
  GetKeys(owner)
  {
    const table = this.GetMetadata(owner);
    return table ? { result: OK, keys: Object.keys(table) } : { result: BlueObjectMetadata._KeyError("object not found in the database"), keys: [] };
  }

  /**
   * A copy of the object's key/value pairs (:138-149).
   *
   * @adapted returns the result and the items together, where Carbon fills an output map
   * @param {object} owner The object.
   * @returns {{result: {ok: boolean, message: string}, items: Object<string, string>}} Carbon's out argument comes back here.
   */
  GetItems(owner)
  {
    const table = this.GetMetadata(owner);
    const items = Object.create(null);
    if (!table) return { result: BlueObjectMetadata._KeyError("object not found in the database"), items };

    Object.assign(items, table);
    return { result: OK, items };
  }

  /**
   * Copies the source object's keys onto the target (:156-168).
   *
   * @implemented
   * @param {object} source The object whose keys are copied.
   * @param {object} target The object the keys are set on.
   * @returns {{ok: boolean, message: string}} Carbon's `BlueStdResult`.
   */
  CopyShallow(source, target)
  {
    for (const key of this.GetKeys(source).keys) this.Set(target, key, this.Get(source, key));
    return OK;
  }

  /**
   * Copies metadata across every object the source reaches (:170-217).
   * Carbon finds the source's IRoot interfaces by member walk (`FindInterface`);
   * nothing here needs it yet.
   *
   * @notImplemented not yet ported: nothing needs Carbon's member walk (FindInterface) yet
   * @param {object} _source The object whose graph is copied from.
   * @param {object} _target The object whose graph is copied to.
   * @throws {Error} Always.
   */
  CopyDeep(_source, _target)
  {
    throw new Error("BlueObjectMetadata.CopyDeep is not implemented in CarbonEngineJS.");
  }

  /**
   * Returns a failed metadata result with the supplied message.
   *
   * @param {string} message Key-metadata failure description.
   * @returns {{ok: false, message: string}} Failed key-metadata result.
   */
  static _KeyError(message)
  {
  return { ok: false, message };
  }
}

/** `BeObjectMetadata` - the process-wide object-metadata store. */
export const BeObjectMetadata = new BlueObjectMetadata();

be.define({
  name: "BlueObjectMetadata",
  // BlueObjectMetadata.h:7: the C++ base list, in Carbon's order, less IWeakRef (h:7), which is not ported.
  inherit: [ IBlueObjectMetadata ],
  interfaces: [ IBlueObjectMetadata ],
  members: [
    [ be.METHOD, "Set", be.WRAP ],
    [ be.METHOD, "Get", be.WRAP ],
    [ be.METHOD, "Delete", be.WRAP ],
    [ be.METHOD, "DeleteObject", be.WRAP ],
    [ be.METHOD, "Index", be.WRAP ],
    [ be.METHOD, "GetKeys", be.WRAP ],
    [ be.METHOD, "GetItems", be.WRAP ],
    [ be.METHOD, "CopyShallow", be.WRAP ],
    [ be.METHOD, "CopyDeep", be.WRAP ]
  ]
})(BlueObjectMetadata);
