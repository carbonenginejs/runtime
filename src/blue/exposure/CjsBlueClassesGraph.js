import { isPlainObject } from "./type.js";
import { ClassInfo } from "./ClassInfo.js";
import { GraphUpdater } from "./GraphUpdater.js";

/** Every row origin: OnModified with no keys tells an object of each of its NOTIFY rows, ours as well as Carbon's. */
const ALL_ROWS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/**
 * The options of the values doors. `target` picks the output form and `source` the input form; the rest are passed
 * to GraphUpdater, and each applies only where its description says.
 *
 * `skipEvents` is reserved for graph events and is not built. SetValues always sends its final notification
 * batch; its internal removals suppress only their own scalar notice, independently of caller options.
 *
 * @typedef {object} CjsBlueClassesGraphOptions
 * @property {string} [target="values"] GetValues: a `CjsBlueClassesGraph.Target`, `"values"` or `"json"`.
 *   `"red"` and `"black"` are named but not built, and throw.
 * @property {string} [source="values"] SetValues and ClassFrom: a `CjsBlueClassesGraph.Target`, `"values"` or
 *   `"json"`. `"red"` and `"black"` are named but not built, and throw.
 * @property {number} [mask] The rows walked, as `ClassInfo.RowMask` bits. Blue rows by default.
 * @property {boolean} [skipDefaults=false] Reading values out: members equal to their class default are left out.
 * @property {boolean} [skipGUIDs=false] Reading values out: omit `_guid` and `_buildID`.
 * @property {boolean} [skipInitialize=false] Creating: the objects made are not initialized.
 * @property {boolean} [isStrict=false] SetValues and ClassFrom: a key no selected row takes throws; by default it is
 *   logged as a warning and skipped. Carbon: YamlReader::m_isStrict (blue/src/YamlReader.h:196).
 * @property {boolean} [listReplace=false] SetValues: each list the values name keeps only the items they match by
 *   `_guid`, updated in place, plus the new ones they append; every other item is dropped through the destruction
 *   manager. By default a list edit only patches, removing an item only for `{ _guid, _delete: true }`.
 */

/**
 * Ours: the values doors of the graph root, reached as `blue.classes.graph`.
 *
 * Internal values carry a builder source as `_buildID` on the definition only. JSON omits it.
 * Values are plain objects keyed by each member's exposed name. Every object carries its class as `_type`; a graph
 * root held where it can be replaced (a pointer member, a reference array's item, a list item; not an embedded
 * member, which is changed in place) carries its session id as `_guid`. An object met twice is written once with an
 * `_id`, then as `{ _ref }`, which carries its `_guid` too. SetValues edits a held object list by item: an item without `_guid` is appended,
 * an item with a held `_guid` is updated in place, `{ _guid, _delete: true }` removes that item through the
 * destruction manager, and a `_guid` the list does not hold throws. `null` on a pointer member releases it; an
 * embedded object or list is never released or replaced. Creating from values fills each list with its items in order.
 *
 * Each values or copy door uses a new GraphUpdater; notifications dispatch to the object. `BlueClasses` keeps Carbon's
 * own methods and meanings; these doors hold our names.
 *
 * @example
 * const graph = blue.classes.graph;
 * const transform = graph.ClassFrom(EveTransform, { name: "a", scaling: [ 1, 2, 1 ] });
 * const values = graph.GetValues(transform, { skipDefaults: true });
 * graph.SetValues(transform, { name: "b" });
 *
 * @example
 * // JSON text, with non-finite floats carried as strings
 * const text = JSON.stringify(graph.GetValues(transform, { target: "json" }));
 * const copy = graph.ClassFrom(EveTransform, JSON.parse(text), { source: "json" });
 */
export class CjsBlueClassesGraph
{
  /** Pointer retirement supplied by Blue composition, independently of caller options. @type {?import("./CjsBlueDesMan.js").CjsBlueDesMan} */
  desMan = null;

  /** The object walk supplied by Blue composition, behind ICjsGraphRoot's Traverse door. @type {?import("../services/CjsBlueTraversal.js").CjsBlueTraversal} */
  traversal = null;

  /**
   * The object metadata store supplied by Blue composition (BeObjectMetadata), which values read and write as
   * `__bluemetadata__`; null without Blue, when no object has metadata. @type {?import("../services/BlueObjectMetadata.js").BlueObjectMetadata}
   */
  metadata = null;

  /**
   * Tells one object about explicit keys or all its declared NOTIFY members.
   * @adapted one native notification body call per supplied key, with ordered batch refusal aggregation.
   * @param {object} object The object whose own members changed.
   * @param {string|string[]} [keys] Explicit keys; omission asks ClassInfo for the NOTIFY keys of every origin.
   * @param {object} [_options] Reserved caller options; no event or notification suppression is implemented.
   * @returns {*} A single body's answer, or false only when one body in a batch answers false.
   */
  OnModified(object, keys, _options)
  {
    if (typeof keys === "string") return object._OnNotifyMember(keys);
    if (keys === undefined) keys = ClassInfo.exposeToBlue(object.constructor).GetNotifyKeys(ALL_ROWS);
    let result = true;
    for (const key of keys) if (object._OnNotifyMember(key) === false) result = false;
    return result;
  }


  /**
   * Reads an object's values.
   *
   * @param {object} source The object read.
   * @param {CjsBlueClassesGraphOptions} [options={}] `target`, `mask`, `skipDefaults` and `skipGUIDs`.
   * @returns {object} The object's values, with `_type` on every object.
   * @throws {TypeError} For a target that is not built.
   */
  GetValues(source, options = {})
  {
    switch (options.target ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.JSON:
        return new GraphUpdater().GetValues(source, options);

      default:
        throw new TypeError(`GetValues: no ${options.target} target`);
    }
  }

  /**
   * Writes values into an object, whole or partial. Only the members named change; the object is told of its
   * changed members.
   *
   * @adapted supplies the composed destruction manager to this update, independently of caller options.
   * @param {object} target The object written.
   * @param {object} values Plain-object values to write; the root's `_type` may be left out.
   * @param {CjsBlueClassesGraphOptions} [options={}] `source`, `mask`, `skipInitialize`, `isStrict` and `listReplace`.
   * @returns {boolean} True when a member of any object changed, else false.
   * @throws {TypeError} For a non-plain root, a target that is not built, or values a member refuses.
   */
  SetValues(target, values, options = {})
  {
    switch (options.source ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.JSON:
        return new GraphUpdater().Update(target, values, options, this.desMan);

      default:
        throw new TypeError(`SetValues: no ${options.source} source`);
    }
  }

  /**
   * Creates an object of a class from values: `Class.from(values)` with the class given. The root's `_type` may be
   * left out; when given, it must name the class.
   *
   * @param {Function} clazz The class made.
   * @param {object} values Its plain-object values.
   * @param {CjsBlueClassesGraphOptions} [options={}] `target`, `mask`, `skipInitialize` and `isStrict`.
   * @returns {object} The new object.
   * @throws {TypeError} For a non-plain root, values naming another class, an unbuilt target, or values a member
   *   refuses.
   */
  ClassFrom(clazz, values, options = {})
  {
    if (!isPlainObject(values)) throw new TypeError("ClassFrom: values must be a plain object");
    const classId = ClassInfo.exposeToBlue(clazz).classId;
    switch (options.source ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.JSON:
        if (!Object.hasOwn(values, "_type")) return new GraphUpdater().FromValues({ _type: classId, ...values }, options);
        if (values._type !== classId) throw new TypeError(`ClassFrom: values of ${values._type} cannot make a ${classId}`);
        return new GraphUpdater().FromValues(values, options);

      default:
        throw new TypeError(`ClassFrom: no ${options.source} source`);
    }
  }

  /**
   * Creates a copy of a live object, keeping its topology: an object held twice in the source is held twice in the
   * copy.
   *
   * @param {object} source The object copied.
   * @param {CjsBlueClassesGraphOptions} [options={}] `mask`.
   * @returns {?object} The new object, of the source's class; null when the copy failed.
   */
  Clone(source, options = {})
  {
    return new GraphUpdater().CopyTo(source, null, options);
  }

  /**
   * Copies a live object into another of its class. Each pointer the copy replaces goes to the desMan's DestructItem,
   * as SetValues sends it.
   *
   * @param {object} dest The object copied into.
   * @param {object} source The object copied, of the destination's class.
   * @param {CjsBlueClassesGraphOptions} [options={}] `mask`.
   * @returns {?object} The destination; null when the copy failed.
   * @throws {TypeError} When the two objects are of different classes.
   */
  Copy(dest, source, options = {})
  {
    return new GraphUpdater().CopyTo(source, dest, options, this.desMan);
  }

  /**
   * The forms a door reads and writes: output as `options.target`, input as `options.source`. Strings, so a caller
   * needs no import.
   *
   * @enum {string}
   */
  static Target = {
    /** Values as JavaScript holds them. The default. */
    VALUES: "values",
    /** Values safe for `JSON.stringify`: non-finite floats are carried as strings. The caller stringifies and parses. */
    JSON: "json",
    /** Red (YAML) text. Not built: throws. */
    RED: "red",
    /** Black bytes. Not built: throws. */
    BLACK: "black"
  };

}
