import { ClassInfo } from "./ClassInfo.js";
import { isPlainObject } from "./type.js";
import { VarEntryUI } from "./VarEntryUI.js";

/**
 * A class's editor facts, held on its record as `ClassInfo.ui`; each member's are its row's `VarEntry.ui`
 * (VarEntryUI). Carbon writes both as `:jessica-*:` lines in the `mDescription` text (BlueTypes.h:382 for the class,
 * :329 for a row); ours are fields. Every field is null when it is not set.
 *
 * The statics are the door: `getData` reads a class's facts, `setData` writes them, and `fromClassDescription` and
 * `fromMemberDescription` convert Carbon's description text. Blue, readers and writers never read them: presentation
 * changes nothing a value does.
 */
export class ClassInfoUI
{

  /**
   * The name shown for the class.
   *
   * @type {string|null}
   */
  label = null;

  /**
   * What the class is, shown as help; the record's `description` is this text.
   *
   * @type {string|null}
   */
  description = null;

  /**
   * The icon shown for the class (`timeline/play.png`, `fa-map-pin`).
   *
   * @type {string|null}
   */
  icon = null;

  /**
   * The icon's colour, `[r, g, b]`.
   *
   * @type {number[]|null}
   */
  iconColor = null;

  /**
   * Where the class's documentation is.
   *
   * @type {string|null}
   */
  helpUrl = null;

  /**
   * Whether the class is deprecated: true, or the reason and its replacement.
   *
   * @type {true|string|null}
   */
  deprecated = null;

  /**
   * A class's editor facts: its own, and each row of its member table with its name.
   *
   * @param {Function|string} type The class, or its registered name.
   * @returns {{ui: ClassInfoUI|null, members: Array<{name: string, ui: VarEntryUI|null}>, methods: Array<{name: string, ui: VarEntryUI|null}>}}
   *   The facts.
   * @throws {TypeError} For a class with no ClassInfo.
   */
  static getData(type)
  {
    const info = requireClassInfo(type);
    return {
      ui: info.ui,
      members: info.memberTable.map(row => ({ name: row.name, ui: row.ui })),
      methods: info.pyMethodTable.map(method => ({ name: method.name, ui: method.ui }))
    };
  }

  /**
   * Writes a class's editor facts. `ui` is the class's bag and `members` a bag per exposed name; each bag patches the
   * record it names: a value sets a field, null resets it, and an omitted key stays. Every bag is checked before any is
   * written, so a call that throws changes nothing. A member is found by exposed name along the chain, as Carbon's
   * BlueMemberIterator walks it (BlueMemberIterator.cpp:77-110), and a name no row has names a method, whose entry
   * holds its facts as Carbon's method entry holds its `ml_doc` (BlueScriptValue.h:38); Python's attribute namespace
   * keeps the two apart. The `description` a bag sets is also the record's or the row's `description` text,
   * Carbon's `mDescription`.
   *
   * @param {Function|string} type The class, or its registered name.
   * @param {{ui?: Partial<ClassInfoUI>, members?: Object<string, Partial<VarEntryUI>>}} data The facts.
   * @returns {void}
   * @throws {TypeError} For a class with no ClassInfo, an unknown member, a key that is not a field of its record, or
   *   a value of the wrong type.
   */
  static setData(type, data)
  {
    const info = requireClassInfo(type);

    // Every bag is checked first, so a throw leaves the class and its rows as they were.
    const own = data.ui === undefined ? null : checkBag(ClassInfoUI, data.ui, info.classId);
    const rows = [], methods = [];
    for (const name of Object.keys(data.members ?? {}))
    {
      const where = `${info.classId}.${name}`;
      const row = findEntry(info, name);
      if (row !== null)
      {
        rows.push([ row, checkBag(VarEntryUI, data.members[name], where) ]);
        continue;
      }
      const method = findMethod(info, name);
      if (method === null) throw new TypeError(`${info.classId} has no member "${name}" for its UI.`);
      methods.push([ method, checkBag(VarEntryUI, data.members[name], where) ]);
    }

    if (own !== null)
    {
      info.ui = assignValues(info.ui ?? new ClassInfoUI(), own);
      info.description = info.ui.description ?? "";
    }

    for (const [ row, values ] of rows)
    {
      row.ui = assignValues(row.ui ?? new VarEntryUI(), values);
      row.description = row.ui.description ?? "";
    }
    for (const [ method, values ] of methods) method.ui = assignValues(method.ui ?? new VarEntryUI(), values);
  }

  /**
   * Converts a Carbon class description (`EXPOSURE_BEGIN`'s) into the class's facts. See `fromMemberDescription` for
   * the format; a key that is not a ClassInfoUI field throws.
   *
   * @param {string} text The Carbon description.
   * @returns {ClassInfoUI} The facts.
   * @throws {TypeError} For an unknown key, a key the class record lacks, or a malformed value.
   */
  static fromClassDescription(text)
  {
    return assignValues(new ClassInfoUI(), checkBag(ClassInfoUI, parseDescription(text), "Carbon class description"));
  }

  /**
   * Converts a Carbon member description (a `MAP_*` row's) into the member's facts. Carbon writes them as
   * `:jessica-<key>: <value>` lines (`"Depth at which fogging starts.\n:jessica-group: Fog"`,
   * EveSpaceScene_Blue.cpp:335), a few after the text on the same line (`"...plug.:jessica-placement:"`,
   * EveSocketParameter_Blue.cpp:33); the other text is the `description`.
   *
   * Values: `numeric-range` is `(min, max)` or `min, max`; `hidden` is `True` or `true`; `deprecated` is `True`,
   * empty or the reason; `favorite` and `skip-validation` are empty; `icon-color` is `(r, g, b)`; `tuple-type:
   * linearcolor` is `srgb: false`, and another tuple type throws; `choices` and `help-url` are ignored; the rest are text.
   *
   * @param {string} text The Carbon description.
   * @returns {VarEntryUI} The facts.
   * @throws {TypeError} For an unknown key, a key the row's record lacks, or a malformed value.
   */
  static fromMemberDescription(text)
  {
    return assignValues(new VarEntryUI(), checkBag(VarEntryUI, parseDescription(text), "Carbon member description"));
  }

  /** Stable class identity. */
  static className = "ClassInfoUI";

}

/**
 * A class's record.
 *
 * @param {Function|string} type The class, or its registered name.
 * @returns {ClassInfo} Its record.
 * @throws {TypeError} For a class with no ClassInfo.
 */
function requireClassInfo(type)
{
  const info = ClassInfo.getData(type);
  if (info === null) throw new TypeError(`${typeof type === "string" ? type : "The class"} has no ClassInfo for its UI.`);
  return info;
}

/**
 * The first row of an exposed name along the chain, the class's own first: every row, persisted or not, as Carbon's
 * BlueMemberIterator walks mMemberTable and then mParentClassInfo (BlueMemberIterator.cpp:77-110).
 *
 * @param {ClassInfo} info The class's record.
 * @param {string} name The exposed name.
 * @returns {import("./VarEntry.js").VarEntry|null} The row, or null.
 */
function findEntry(info, name)
{
  for (let level = info; level !== null; level = level.parentClassInfo)
  {
    for (const row of level.memberTable) if (row.name === name) return row;
  }
  return null;
}

/**
 * The method entry of an exposed name along the chain, the class's own first, as `findEntry` walks the rows.
 *
 * @param {ClassInfo} info The class's record.
 * @param {string} name The exposed name.
 * @returns {{name: string, key: string, ui: VarEntryUI|null}|null} The entry, or null.
 */
function findMethod(info, name)
{
  for (let level = info; level !== null; level = level.parentClassInfo)
  {
    for (const method of level.pyMethodTable) if (method.name === name) return method;
  }
  return null;
}

/**
 * Checks a bag against a record class's fields, without writing anything: null resets a field, any other value is
 * checked and copied.
 *
 * @param {typeof ClassInfoUI|typeof VarEntryUI} Record The record class.
 * @param {object} bag The bag.
 * @param {string} where What the bag describes, for the error.
 * @returns {Array<[string, *]>} Each key with the value to store.
 * @throws {TypeError} For a bag that is not a plain object, a key that is not a field of the record, or a value of
 *   the wrong type.
 */
function checkBag(Record, bag, where)
{
  if (!isPlainObject(bag)) throw new TypeError(`${where}: a UI bag must be a plain object.`);

  const fields = new Record(), values = [];
  for (const key of Object.keys(bag))
  {
    if (!Object.hasOwn(fields, key)) throw new TypeError(`${where}: "${key}" is not a ${Record.className} field.`);

    const value = bag[key];
    values.push([ key, value === null ? null : checkValue(key, value, where) ]);
  }
  return values;
}

/**
 * Writes checked values onto a record: a value sets a field, null resets it, and a field not given stays.
 *
 * @template {ClassInfoUI|VarEntryUI} T
 * @param {T} record The record.
 * @param {Array<[string, *]>} values What `checkBag` gave.
 * @returns {T} The record.
 */
function assignValues(record, values)
{
  for (const [ key, value ] of values) record[key] = value;
  return record;
}

/**
 * One field's value, checked, and copied where it is an array or components.
 *
 * @param {string} key The field.
 * @param {*} value The value, not null.
 * @param {string} where What the bag describes, for the error.
 * @returns {*} The value to store.
 * @throws {TypeError} For a value of the wrong type.
 */
function checkValue(key, value, where)
{
  switch (key)
  {
    case "hidden":
    case "srgb":
    case "skipValidation":
    case "favorite":
      if (typeof value !== "boolean") throw new TypeError(`${where}: ${key} must be a boolean.`);
      return value;

    case "step":
    case "precision":
      if (typeof value !== "number") throw new TypeError(`${where}: ${key} must be a number.`);
      return value;

    case "min":
    case "max":
      if (typeof value === "number") return value;
      if (Array.isArray(value) && value.every(item => typeof item === "number")) return [ ...value ];
      throw new TypeError(`${where}: ${key} must be a number or an array of numbers, one per component.`);

    case "components":
      return VarEntryUI.normalizeComponents(value);

    case "iconColor":
      if (!Array.isArray(value) || value.length !== 3 || !value.every(item => typeof item === "number"))
        throw new TypeError(`${where}: iconColor must be [r, g, b].`);
      return [ ...value ];

    case "deprecated":
      if (value !== true && typeof value !== "string") throw new TypeError(`${where}: deprecated must be true or the reason.`);
      return value;

    default:
      if (typeof value !== "string") throw new TypeError(`${where}: ${key} must be a string.`);
      return value;
  }
}

/**
 * The bag a Carbon description's `:jessica-*:` lines give, with the other lines as `description`.
 *
 * @param {string} text The Carbon description.
 * @returns {object} The bag, in the records' field names.
 * @throws {TypeError} For an unknown key or a malformed value.
 */
function parseDescription(text)
{
  const bag = {}, lines = [];

  for (const line of text.split("\n"))
  {
    const annotation = /^(.*?):jessica-([a-z-]+):(.*)$/.exec(line);
    if (!annotation)
    {
      lines.push(line.trimEnd());
      continue;
    }

    // Text before an annotation on its line is description (EveSocketParameter_Blue.cpp:33).
    if (annotation[1].trim()) lines.push(annotation[1].trimEnd());
    const key = annotation[2], value = annotation[3].trim();
    switch (key)
    {
      case "group":
      case "widget":
      case "icon":
      case "placement":
        bag[key] = value;
        break;

      case "sub-group":
        bag.subGroup = value;
        break;

      case "file-filter":
        bag.fileFilter = value;
        break;

      // Ignored: Carbon's help links point at an internal wiki no reader of ours can open; helpUrl is for our own pages.
      case "help-url":
        break;

      // Ignored: Carbon's one use names an enum for the display-only Tr2TextureArray.format, a row we lack.
      case "choices":
        break;

      case "hidden":
        if (value !== "True" && value !== "true") throw new TypeError(`:jessica-hidden: "${value}" is not True.`);
        bag.hidden = true;
        break;

      case "favorite":
        bag.favorite = true;
        break;

      case "skip-validation":
        bag.skipValidation = true;
        break;

      // Carbon's one tuple type: a colour held linear (EveSpaceScene_Blue.cpp:334, Tr2PointLight_Blue.cpp:26).
      case "tuple-type":
        if (value !== "linearcolor") throw new TypeError(`:jessica-tuple-type: "${value}" has no UI field.`);
        bag.srgb = false;
        break;

      case "deprecated":
        bag.deprecated = value === "True" || value === "" ? true : value;
        break;

      case "numeric-range":
      {
        const range = parseNumberList(key, value);
        if (range.length !== 2) throw new TypeError(`:jessica-numeric-range: "${value}" is not (min, max).`);
        bag.min = range[0];
        bag.max = range[1];
        break;
      }

      case "icon-color":
        bag.iconColor = parseNumberList(key, value);
        break;

      default:
        throw new TypeError(`:jessica-${key}: has no UI field.`);
    }
  }

  const remaining = lines.join("\n").trim();
  if (remaining) bag.description = remaining;

  return bag;
}

/**
 * The numbers of a `(a, b, ...)` or `a, b, ...` annotation value.
 *
 * @param {string} key The annotation key, for the error.
 * @param {string} value The value.
 * @returns {number[]} The numbers.
 * @throws {TypeError} For an item that is not a number.
 */
function parseNumberList(key, value)
{
  const items = value.replace(/^\(/, "").replace(/\)$/, "").split(",");
  const numbers = items.map(item => item.trim() === "" ? NaN : Number(item));
  if (numbers.some(Number.isNaN)) throw new TypeError(`:jessica-${key}: "${value}" is not a list of numbers.`);
  return numbers;
}
