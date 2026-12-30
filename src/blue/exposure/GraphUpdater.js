// Ours: the one walk that changes objects.
// Source: blue/src/IRootWriter.cpp:14-268 (WriteMembers, WriteList, WriteDict)
// Source: blue/src/YamlWriter.cpp:322-382 (WriteIRoot by reference and by pointer: the class event map and aliases)
// Source: blueexposure/BlueMemberIterator.cpp:121-176 (SkipEquals, IsEqual, IsInteresting)
// Source: blueexposure/Copier.cpp:150-188 (CopyToInternal: the member walk and compare)
// Source: blueexposure/BluePyWrap.cpp:925-952 (the attribute set: store, then OnModified for a NOTIFY member)
import * as CcpLog from "#logging";
import { BeTimer } from "./BeTimer.js";
import { ClassInfo } from "./ClassInfo.js";
import { BlueVariable } from "./BlueVariable.js";
import { GRAPH_METADATA_KEY, GRAPH_RESERVED_KEYS } from "./graphTraits.js";
import { isPlainObject } from "./type.js";
import { beMapMemberOffset } from "./blueUtil.js";
import { BLUELISTEVENT, EDITFLAGS, VARTYPE } from "./consts/index.js";
import { meta } from "#schema";
import { BeClasses, createInstance, getClassRegistration, getClassRegistrationRevision, getClassRegistrations } from "./registry.js";
import { BlueClasses } from "./BlueClasses.js";
import { BlueStructureList } from "./BlueStructureList.js";
import { IBlueStructureList } from "./interfaces/IBlueStructureList.js";
import { ICopierCustomAssignment } from "./interfaces/ICopierCustomAssignment.js";
import { IInitialize } from "./interfaces/IInitialize.js";
import { IList } from "./interfaces/IList.js";
import { INotify } from "./interfaces/INotify.js";
import { IRoot } from "./IRoot.js";
import { CjsGraphState } from "./graph/CjsGraphState.js";
import { ICjsGraphRoot } from "./graph/ICjsGraphRoot.js";
import { CjsBlueClassesGraph } from "./CjsBlueClassesGraph.js";

const { BLUE, BLUE_IMPOSTER } = ClassInfo.RowMask;

/** What `_WriteMember` returns for a member Carbon's writer cannot write (IRootWriter.cpp:166-209). */
const ERROR = Symbol("GraphUpdater.ERROR");

/**
 * Ours: one walk over an object's members that gives its values and takes values back into it. Its values out are
 * Carbon's writer's member walk with values for a stream: each member its row's `ConvertToValues`, an object as its
 * values with `_type`, and an object met again as `{ _ref }` to the `_id` its first values take. Its values in walk and
 * compare as Carbon's Copier does, with values for a source: only the members the values name, each compared and
 * stored, an object matched or made, and a live object told of each changed NOTIFY member as BluePyWrap's attribute
 * set tells it.
 *
 * Carbon has no dict writer or reader of its own kind; its Python side converts one member at a time
 * (ConvertToPython, ConvertFromPython).
 *
 * Modelled on: IRootWriter::WriteMembers (blue/src/IRootWriter.cpp:14-230)
 * Modelled on: Copier::CopyToInternal (blueexposure/Copier.cpp:137-213)
 */
export class GraphUpdater
{
  /**
   * The kinds of row walked, `ClassInfo.RowMask` bits: Carbon's and our mapped rows by default.
   *
   * @type {number}
   */
  mask = BLUE | BLUE_IMPOSTER;

  /**
   * IRootWriter's `m_skipDefaults`: whether a member equal to the class's default is left out. Off by default: values
   * are full, where Carbon's writer skips by default (IRootWriter.cpp:9-12).
   *
   * @type {boolean}
   */
  _skipDefaults = false;

  /**
   * Ours: whether values omit session guids and build IDs.
   *
   * @type {boolean}
   */
  _skipGUIDs = false;

  /**
   * YamlWriter's `m_classEventMap`: each object written, to its values (YamlWriter.cpp:324).
   *
   * @type {Map<object, object>}
   */
  _classEventMap = new Map();

  /**
   * YamlWriter's `m_anchorNumber`: the next `_id` (YamlWriter.cpp:369-371).
   *
   * @type {number}
   */
  _anchorNumber = 0;

  /**
   * Ours: whether `Update` and `FromValues` initialize each object they make, once its members are set, as Carbon's
   * readers initialize what they create (DictReader.cpp:157-168); off with `skipInitialize`, for a caller that calls
   * Initialize itself.
   *
   * @type {boolean}
   */
  _initialize = false;

  /**
   * Whether a key of an object's values that no selected row takes is an error: when set it throws; otherwise it is
   * logged as a warning and skipped. `isStrict` in the options of `Update` and `FromValues`.
   *
   * Carbon: YamlReader::m_isStrict (blue/src/YamlReader.h:196, false at YamlReader.cpp:53), which makes an
   *   unrecognized attribute an error rather than a warning (YamlReader::ReportWarning, YamlReader.cpp:383-394).
   *
   * @type {boolean}
   */
  _isStrict = false;

  /**
   * Ours: SetValues' `listReplace`: each list the values name keeps only the items they match by `_guid`, and every
   * other held item is dropped (`_EditList`). Off by default, when a list edit only patches.
   * @type {boolean}
   */
  _listReplace = false;

  /**
   * Ours: whether the walk is copying an object (`CopyTo`, `CloneTo`), so the Copier's rules apply: every object
   * met is made anew, notification is off for a destination that initializes, OnModified goes for every changed
   * member, and each object is given its source's custom assignment and initialized (Copier.cpp:137-213).
   *
   * @type {boolean}
   */
  _copying = false;

  /** Update-only pointer retirement context; null for creation and copying. @type {?{desMan: ?import("./CjsBlueDesMan.js").CjsBlueDesMan}} */
  _updateOperation = null;

  /** Ours: whether values are written in the JSON form (`Target.JSON`), not the values one (`_ConvertTo`). @type {boolean} */
  _jsonOut = false;

  /** Ours: whether values are read in the JSON form (`Target.JSON`), not the values one (`_ConvertFrom`). @type {boolean} */
  _jsonIn = false;

  /**
   * Ours: a member's stored value as values are written: `ConvertToJSON` when `_jsonOut`, else `ConvertToValues`.
   *
   * @param {import("./VarEntry.js").VarEntry} entry The member's row.
   * @param {*} value The stored value.
   * @param {import("./BlueVariable.js").BlueVariable} [variable=entry.variable] The variable
   *   that converts it: a binary row's is its member's own (`options.storage`).
   * @returns {*} The value, in the form written.
   */
  _ConvertTo(entry, value, variable = entry.variable)
  {
    return this._jsonOut ? variable.ConvertToJSON(entry, value) : variable.ConvertToValues(entry, value);
  }

  /**
   * Ours: gives a value read to a BlueVariable, which stores it: `ConvertFromJSON` when `_jsonIn`, else
   * `ConvertFromValues`.
   *
   * @param {import("./BlueVariable.js").BlueVariable} variable The variable that stores it.
   * @param {import("./VarEntry.js").VarEntry} entry The row it stores for.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {*} value The value read.
   * @param {*} [argument] What the conversion takes after the value.
   * @returns {boolean} Whether the variable took the value.
   */
  _ConvertFrom(variable, entry, holder, key, value, argument)
  {
    return this._jsonIn ? variable.ConvertFromJSON(entry, holder, key, value, argument) : variable.ConvertFromValues(entry, holder, key, value, argument);
  }

  /** Carbon's Copier::mLevel: only the outer copy releases operation state. @type {number} */
  _level = 0;

  /** Carbon's Copier::mPointers: source identity to its allocated copy, across custom assignments. @type {Map<object, object>} */
  _pointers = new Map();

  /**
   * Ours: while copying, each object's values to the source object they were written from, for its custom
   * assignment (ICopierCustomAssignment::AssignTo).
   *
   * @type {Map<object, object>}
   */
  _sources = new Map();

  /**
   * Ours: whether `Update` changed a member of any object.
   *
   * @type {boolean}
   */
  _changed = false;

  /**
   * Ours: `Update`'s anchors, each `_id` the values give to the object it names, for a later `{ _ref }`.
   *
   * @type {Map<number, object>}
   */
  _ids = new Map();

  /**
   * Ours: one scratch holder per row, which a value member is converted into to be compared with the member's before
   * it is stored. Kept for the walk, so a float array's converter copies into the storage it made the first time
   * instead of making storage per member; no converter the compare reaches keeps its input by reference.
   * @type {Map<object, object>}
   */
  _scratch = new Map();

  /**
   * Ours: input definitions by id, so an edited list may put an alias before its definition.
   * Only supplied values are indexed; no live object graph is traversed.
   * @type {Map<number, object>}
   */
  _definitions = new Map();

  /** Slice checks follow BlackReader.cpp:424-433. Reset after resumption to exclude time waiting in the queue. */
  _timeSlice = 0.005;

  /** @type {?BeTimer} Null for synchronous walks, including CopyTo. */
  _timeSinceYield = null;

  /**
   * Ours: an object's values: every persisted member of the mask's rows, defaults included unless `skipDefaults`,
   * `_type`, and, on a graph root held where Update can replace it (a pointer member, a reference array's item, a list
   * item; not an embedded member, which Update changes in place), `_guid` unless `skipGUIDs`. An object met again is
   * `{ _ref }` to the `_id` its first values are given then, with its `_guid` where it can be replaced.
   *
   * Carbon has no dict writer; YamlWriter::WriteObjectToStream writes its root as here (YamlWriter.cpp:46).
   *
   * @param {object} object The object.
   * @param {{mask?: number, skipDefaults?: boolean, skipGUIDs?: boolean}} [options={}] The rows walked
   *   (`ClassInfo.RowMask` bits), whether members equal to the class's default (`ClassInfo.getDefaults`) are left out,
   *   and whether guids are.
   * @returns {object} The values.
   */
  GetValues(object, options = {})
  {
    this.mask = options.mask ?? BLUE | BLUE_IMPOSTER;
    this._skipDefaults = options.skipDefaults === true;
    this._skipGUIDs = options.skipGUIDs === true;
    this._jsonOut = options.target === CjsBlueClassesGraph.Target.JSON;
    try
    {
      return this._WriteIRoot__Reference(object, null);
    }
    finally
    {
      this._classEventMap.clear();
      this._anchorNumber = 0;
    }
  }

  /**
   * Carbon: YamlWriter::WriteIRoot( const IRoot& instance, IRoot* defaultInstance ) (blue/src/YamlWriter.cpp:322-345):
   * the object recorded before its members, its class name, then its members.
   *
   * @adapted Internal definitions carry the builder's source ID outside the persisted member table.
   * @adapted values in place of mapping events, `_type` for the `type` key.
   * @adapted the object's metadata (`__bluemetadata__`, :329-342) comes from the store Blue composes on the graph
   *   (BeObjectMetadata), as this layer does not import Blue's services (layers.json, blue/exposure), and is copied
   *   into the values; without Blue there is no store and no object has metadata.
   * @param {object} instance The object.
   * @param {?object} defaultInstance Its default, or null for its class's.
   * @returns {object} Its values.
   */
  _WriteIRoot__Reference(instance, defaultInstance)
  {
    const values = { _type: ClassInfo.exposeToBlue(instance.constructor).classId };
    this._classEventMap.set(instance, values);
    if (!this._skipGUIDs && !this._jsonOut && instance.__cjs != null && instance.__cjs.buildID !== null)
      values._buildID = instance.__cjs.buildID;

    const store = BeClasses.graph.metadata;
    const metadata = store === null ? null : store.GetMetadata(instance);
    if (metadata !== null) values[GRAPH_METADATA_KEY] = { ...metadata };

    this._WriteMembers(instance, defaultInstance, values);
    return values;
  }

  /**
   * Carbon: YamlWriter::WriteIRoot( const IRoot* instance ) (blue/src/YamlWriter.cpp:349-382): null, an alias of an
   * object already written, anchoring it on its first alias, or the object.
   *
   * @adapted `_id` on the first values for the anchor and `{ _ref }` for the alias. Either carries the object's guid
   *   as `_guid` (ours, `ICjsGraphRoot.GetGuid`) when it is a graph root, unless skipping guids: a pointer's object can
   *   be replaced, so Update matches it by guid, where an embedded member, written by `_WriteIRoot__Reference`, is
   *   changed in place and carries none.
   * @param {?object} instance The object, or null.
   * @returns {?object} Its values, an alias, or null.
   */
  _WriteIRoot__Pointer(instance)
  {
    if (instance === null) return null;

    const written = this._classEventMap.get(instance);
    let values;
    if (written === undefined) values = this._WriteIRoot__Reference(instance, null);
    else
    {
      written._id ??= this._anchorNumber++;
      values = { _ref: written._id };
    }
    if (!this._skipGUIDs && GraphUpdater._IsGraphRoot(instance)) values._guid = instance.GetGuid();
    return values;
  }

  /**
   * Carbon: IRootWriter::WriteMembers (blue/src/IRootWriter.cpp:14-221): each interesting member in turn, the members
   * equal to the default skipped when skipping defaults, a binary block through the object's ICustomPersist, every
   * other member by its type. A member that cannot be written is "Error" and ends the object's members.
   *
   * @adapted the rows are `GetEntries(PERSIST, mask)`, walked as BlueMemberIterator walks a table
   *   (`_IsInteresting`, SkipEquals through `_AreEqual`), one row per member (`_ValueRows`); each value goes into the
   *   values under its row's exposed name, as Carbon's writers name it, an element row's (`ATTR_INDEX`) included.
   * @adapted a binary block is written as its member's storage type, through the member's own variable, where
   *   Carbon's writer takes its bytes from ICustomPersist (:57-67): values are not a byte stream. A member with two
   *   PERSIST names is written under its first only. The default is the
   *   class's cached one (`ClassInfo.getDefaults`), made only when skipping defaults, where Carbon makes one per object
   *   (:25-30); a class with no factory is written without comparison (CE-260). Carbon's first
   *   step, making the object behind an IBlueObjectProxy resident (:16-21), is left out: the proxy is blue's, which
   *   this layer does not import (layers.json, blue/exposure).
   * @param {object} instance The object.
   * @param {?object} defaultInstance Its default, or null for its class's.
   * @param {object} values Its values, written into.
   * @returns {void}
   */
  _WriteMembers(instance, defaultInstance, values)
  {
    if (this._skipDefaults && defaultInstance === null) defaultInstance = ClassInfo.getDefaults(instance.constructor);

    const rows = GraphUpdater._ValueRows(ClassInfo.exposeToBlue(instance.constructor).GetEntries(EDITFLAGS.PERSIST, this.mask)).rows;
    for (let i = 0; i < rows.length; i++)
    {
      const entry = rows[i];
      const value = beMapMemberOffset(instance, entry)[entry.slot];
      const defaults = defaultInstance === null ? null : beMapMemberOffset(defaultInstance, entry)[entry.slot];
      if (this._skipDefaults && defaultInstance !== null && GraphUpdater._AreEqual(entry, value, defaults)) continue;

      if (entry.type === VARTYPE.BINARYBLOCK)
      {
        values[entry.name] = this._ConvertTo(entry, value, entry.options.storage);
        continue;
      }

      const written = this._WriteMember(entry, value, defaults);
      if (written === ERROR)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Writer writing member '%s' of class %s",
          entry.name, entry.owner.classId);
        values[entry.name] = "Error";
        return;
      }
      values[entry.name] = written;
    }
  }

  /**
   * Ours: the rows values carry, one per member: the first interesting (PERSIST) row of each member, so two Carbon
   * names on one member are written once, and the first such row of each name in walk order, the row a reader's lookup
   * by name finds (IRootReaderBase::FindEntry, blue/src/IRootReader.cpp:304-321). An element row (`ATTR_INDEX`) is
   * Carbon's attribute on one element of an array, `MAP_ATTRIBUTE( name, m_array[i], ... )` (BlueExposureMacros.h:
   * 149-155): its member is that element, so each element row is a member of its own, left out only when a row of the
   * whole array persists.
   * Kept per row list, which `GetEntries` remakes when a definition changes.
   *
   * Carbon's formats write each row under its exposed name, and so do values, by the rows this list keeps.
   *
   * @adapted one row per member, so a member with two PERSIST names keeps its first, and an element row is left out
   *   beside a persisted row of its whole array; Carbon writes every PERSIST row.
   * @param {import("./VarEntry.js").VarEntry[]} rows The class's persisted rows, `GetEntries(PERSIST, mask)`.
   * @returns {{rows: import("./VarEntry.js").VarEntry[], names: Set<string>, notify: Set<string>}} The rows values carry,
   *   all accepted names and all member keys with a NOTIFY row, including aliases.
   */
  static _ValueRows(rows)
  {
    const cached = GraphUpdater._valueRows.get(rows);
    if (cached !== undefined) return cached;

    const whole = new Set();
    const accepted = new Set();
    const notify = new Set();
    for (let i = 0; i < rows.length; i++)
    {
      const entry = rows[i];
      accepted.add(entry.name);
      if (entry.notify) notify.add(entry.key);
      if (entry.index < 0 && GraphUpdater._IsInteresting(entry)) whole.add(entry.key);
    }
    const members = new Set();
    const names = new Set();
    const list = [];
    for (let i = 0; i < rows.length; i++)
    {
      const entry = rows[i];
      const member = entry.index < 0 ? entry.key : `${entry.key}[${entry.index}]`;
      if (!GraphUpdater._IsInteresting(entry) || members.has(member) || names.has(entry.name) || (entry.index >= 0 && whole.has(entry.key))) continue;
      members.add(member);
      names.add(entry.name);
      list.push(entry);
    }
    const selection = { rows: list, names: accepted, notify };
    GraphUpdater._valueRows.set(rows, selection);
    return selection;
  }

  /**
   * Ours: each selected row list and its key sets expire together when GetEntries replaces the list.
   *
   * @type {WeakMap<object[], ReturnType<typeof GraphUpdater._ValueRows>>}
   */
  static _valueRows = new WeakMap();

  /**
   * Carbon: IRootWriter::WriteMembers' switch on the member's type (blue/src/IRootWriter.cpp:76-210): a value, an
   * embedded object or container, a pointer or weak reference; CHARARRAY, PYOBJECTPTR and an unknown type cannot be
   * written.
   *
   * @adapted a PYOBJECTPTR member, which no member of ours may be, throws through its variable where Carbon's writer
   *   refuses it.
   * @adapted each value is its row's `ConvertToValues`, where Carbon's writer hands the member to a format primitive.
   *   DOUBLEARRAY and INTARRAY, missing from Carbon's switch, convert as FLOATARRAY does, and so do our typed arrays.
   *   Our containers of values (STD_VECTOR, VALUES) hold their items' values, each by the item row; our raw
   *   struct (RAWSTRUCT) is written as an embedded object of its class.
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @param {*} value The member's value.
   * @param {*} defaults The default's value of the member, for an embedded object.
   * @returns {*} The values, or ERROR.
   */
  _WriteMember(entry, value, defaults)
  {
    switch (entry.type)
    {
      case VARTYPE.LONG: case VARTYPE.ULONG: case VARTYPE.BYTE: case VARTYPE.SHORT: case VARTYPE.FLOAT:
      case VARTYPE.FLOATARRAY: case VARTYPE.DOUBLE: case VARTYPE.BOOL:
      case VARTYPE.CSTRING: case VARTYPE.REFERENCE: case VARTYPE.STDSTRING: case VARTYPE.STDWSTRING:
      case VARTYPE.WCSTRING: case VARTYPE.WREFERENCE: case VARTYPE.INT64: case VARTYPE.UINT64:
      case VARTYPE.SHAREDSTRING: case VARTYPE.SHAREDSTRINGW:
      case VARTYPE.DOUBLEARRAY: case VARTYPE.INTARRAY:
      case VARTYPE.INT8ARRAY: case VARTYPE.UINT8ARRAY: case VARTYPE.UINT8CLAMPEDARRAY:
      case VARTYPE.INT16ARRAY: case VARTYPE.UINT16ARRAY: case VARTYPE.UINT32ARRAY:
        return this._ConvertTo(entry, value);
      case VARTYPE.IROOT:
        return this._WriteEmbedded(entry, value, defaults);
      case VARTYPE.IROOTPTR: case VARTYPE.IROOTWEAKREF:
        return this._WriteIRoot__Pointer(this._ConvertTo(entry, value));
      case VARTYPE.STD_VECTOR: case VARTYPE.VALUES:
      {
        if (value === null) return null;
        const items = [];
        for (const item of value) items.push(this._WriteMember(entry.item, item, null));
        return items;
      }
      case VARTYPE.RAWSTRUCT:
        return this._WriteIRoot__Reference(value, defaults);
      case VARTYPE.PYOBJECTPTR:
        return this._ConvertTo(entry, value);
      case VARTYPE.CHARARRAY:
        return ERROR;
      default:
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Unknown blue type in member %s", entry.name);
        return ERROR;
    }
  }

  /**
   * Carbon: IRootWriter::WriteMembers' IROOT case (blue/src/IRootWriter.cpp:103-135): a list, a dict, a structure
   * list, or an embedded object written with its default.
   *
   * @adapted a plain array cannot be cast, so the row's collection says what it holds; a wrapped member holds its
   *   wrapper's value, which is its row's `ConvertToValues`. No member holds a dict (no member type is a Map, a Set
   *   or a BlueDict), so Carbon's dict case has nothing to write.
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @param {object} value The embedded member.
   * @param {*} defaults The default's value of the member.
   * @returns {*} Its values.
   */
  _WriteEmbedded(entry, value, defaults)
  {
    if (entry.wrapped !== null) return this._ConvertTo(entry, value);
    if (this._QueryThisInterface(value, IList) !== null)
    {
      const values = this._WriteList(value);
      if (this._level !== 0) this._sources.set(values, value);
      return values;
    }
    if (this._QueryThisInterface(value, IBlueStructureList) !== null)
    {
      const values = this._WriteStructureList(value);
      if (this._level !== 0) this._sources.set(values, value);
      return values;
    }
    if (entry.collection !== null) return this._WriteList(value);
    return this._WriteIRoot__Reference(value, defaults);
  }

  /**
   * Carbon: IRootWriter::WriteList (blue/src/IRootWriter.cpp:244-254): each item as a pointer, in order.
   *
   * @adapted the items are iterated, a BlueList or a plain array alike, where Carbon calls GetSize and GetAt. Each
   *   item that is a graph root carries its guid, written or aliased (`_WriteIRoot__Pointer`).
   * @param {Iterable<?object>} list The list.
   * @returns {Array<?object>} The items' values.
   */
  _WriteList(list)
  {
    const items = [];
    for (const item of list) items.push(this._WriteIRoot__Pointer(item));
    return items;
  }

  /**
   * Ours: a structure list's records through its owner's selected JSON or script converter, each carrying its item
   * class as `_type`, as every object values write does.
   * Carbon's script form is BlueStructureList.cpp:352-394; its YamlWriter uses positional items instead.
   *
   * @param {BlueStructureList} list The structure list.
   * @param {boolean} [json] Whether to write JSON; defaults to the current output target.
   * @param {boolean} [types=true] Whether each record carries `_type`; the comparison in `_UpdateStructureList` leaves
   *   it out.
   * @returns {object[]} The records.
   */
  _WriteStructureList(list, json = this._jsonOut, types = true)
  {
    const records = [];
    const convert = json ? BlueStructureList.blueStructureList_StructureJSONObject : BlueStructureList.blueStructureList_StructurePyObject;
    const classId = ClassInfo.exposeToBlue(list.GetItemLayout().Item).classId;
    for (let i = 0; i < list.GetSize(); i++)
    {
      const record = convert(list, list.GetAt(i));
      records.push(types ? { _type: classId, ...record } : record);
    }
    return records;
  }

  /**
   * Ours: takes values into an object: a JSON file's, another object's `GetValues()` or a plain object, one shape keyed
   * by exposed name. Only the members the values name are touched; each is compared with what the object holds and
   * stored only when it differs; an object member is matched or made (`_UpdateObject`). Each live object's changed
   * members are all stored first, then each changed NOTIFY member is told, so its hooks see the final
   * state; it is never initialized. An object Update makes follows Carbon's readers (DictReader.cpp:143-168): with
   * IInitialize it is not told and is initialized once its members are set, unless `skipInitialize`; without it, it is
   * told of its changed NOTIFY members.
   *
   * Carbon has no values reader of its own kind; BluePyWrap sets one member at a time (BluePyWrap.cpp:925-952).
   *
   * @adapted partial JavaScript-keyed values use member converters with operation-scoped pointer retirement and return whether anything changed.
   * @param {object} object The object.
   * @param {object} values Its values, whole or partial, in `GetValues`' form.
   * @param {{mask?: number, skipInitialize?: boolean, source?: string, isStrict?: boolean, listReplace?: boolean}} [options={}]
   *   The rows walked (`ClassInfo.RowMask` bits), whether the objects made are left for the caller to initialize, the
   *   input form (`CjsBlueClassesGraph.Target`), whether a key no selected row takes throws (`_isStrict`), and whether
   *   each list the values name drops the held items they do not match (`_listReplace`).
   * @param {?import("./CjsBlueDesMan.js").CjsBlueDesMan} [desMan=null] Required when this update removes an existing pointer.
   * @returns {boolean} True when a member of any object changed; false when nothing changed or a container operation
   *   or OnModified answered false, which fails the update as it fails Carbon's attribute set (BluePyWrap.cpp:944-950).
   * @throws {TypeError} When the values are not a plain object.
   */
  Update(object, values, options = {}, desMan = null)
  {
    return this.UpdateWithYield(object, values, options, desMan, null).next().value;
  }

  /**
   * Update on the reader's time slice. Each queued operation owns its updater until the walk finishes.
   * The synchronous entry passes null, so the first step finishes the whole walk.
   * Modelled on: BlackReader::CreateObjectWithYield (blue/src/BlackReader.cpp:199-207).
   * @param {object} object The object.
   * @param {object} values Its values, whole or partial, in `GetValues`' form.
   * @param {{mask?: number, skipInitialize?: boolean, source?: string, isStrict?: boolean, listReplace?: boolean}} [options={}]
   *   The rows walked (`ClassInfo.RowMask` bits), whether the objects made are left for the caller to initialize, the
   *   input form (`CjsBlueClassesGraph.Target`), whether a key no selected row takes throws (`_isStrict`), and whether
   *   each list the values name drops the held items they do not match (`_listReplace`).
   * @param {?import("./CjsBlueDesMan.js").CjsBlueDesMan} [desMan=null] Required when this update removes an existing pointer.
   * @param {?number} [timeSlice=0.005] The caller's resMan.loadObjectTimeSlice in seconds, or null to run synchronously.
   * @returns {Generator<undefined, boolean>} Yields between members and returns the update result.
   */
  *UpdateWithYield(object, values, options = {}, desMan = null, timeSlice = 0.005)
  {
    if (!isPlainObject(values)) throw new TypeError("SetValues: values must be a plain object");
    this.mask = options.mask ?? BLUE | BLUE_IMPOSTER;
    this._initialize = options.skipInitialize !== true;
    this._isStrict = options.isStrict === true;
    this._listReplace = options.listReplace === true;
    this._jsonIn = options.source === CjsBlueClassesGraph.Target.JSON;
    this._timeSlice = timeSlice;
    this._timeSinceYield = timeSlice === null ? null : new BeTimer();
    try
    {
      this._updateOperation = { desMan };
      yield* this._IndexValues(values);
      yield* this._CopyToInternal(object, values, false);
      return this._changed;
    }
    catch (error)
    {
      if (error === GraphUpdater._FAILED) return false;
      throw error;
    }
    finally
    {
      this._timeSinceYield = null;
      this._changed = false;
      this._listReplace = false;
      this._ids.clear();
      this._definitions.clear();
      this._updateOperation = null;
    }
  }

  /**
   * Ours: a new object from values: made through the registry from their `_type`, then its members set as `Update`
   * sets an object it makes: it and the objects made for its members are initialized once their members are set,
   * unless `skipInitialize`, or, without IInitialize, told of their changed NOTIFY members.
   *
   * Carbon has no values reader of its own kind; its Copier makes a destination through the registry
   * (Copier.cpp:84-94).
   *
   * @adapted JavaScript values create registered objects through the same update walk.
   * @param {object} values The object's values, with `_type`.
   * @param {{mask?: number, skipInitialize?: boolean, source?: string, isStrict?: boolean}} [options={}] The rows
   *   walked (`ClassInfo.RowMask` bits), whether the objects made are left for the caller to initialize, the input
   *   form (`CjsBlueClassesGraph.Target`), and whether a key no selected row takes throws (`_isStrict`).
   * @returns {object} The new object.
   * @throws {TypeError} When the values are not a plain object or name no registered class.
   */
  FromValues(values, options = {})
  {
    return this.FromValuesWithYield(values, options, null).next().value;
  }

  /**
   * FromValues on the reader's time slice. Each queued operation owns its updater until the walk finishes.
   * The synchronous entry passes null, so the first step finishes the whole walk.
   * Modelled on: BlackReader::CreateObjectWithYield (blue/src/BlackReader.cpp:199-207).
   * @param {object} values The object's values, with `_type`.
   * @param {{mask?: number, skipInitialize?: boolean, source?: string, isStrict?: boolean}} [options={}] The rows
   *   walked (`ClassInfo.RowMask` bits), whether the objects made are left for the caller to initialize, the input
   *   form (`CjsBlueClassesGraph.Target`), and whether a key no selected row takes throws (`_isStrict`).
   * @param {?number} [timeSlice=0.005] The caller's resMan.loadObjectTimeSlice in seconds, or null to run synchronously.
   * @returns {Generator<undefined, object>} Yields between members and returns the object.
   */
  *FromValuesWithYield(values, options = {}, timeSlice = 0.005)
  {
    if (!isPlainObject(values)) throw new TypeError("from: values must be a plain object");
    this.mask = options.mask ?? BLUE | BLUE_IMPOSTER;
    this._initialize = options.skipInitialize !== true;
    this._isStrict = options.isStrict === true;
    this._jsonIn = options.source === CjsBlueClassesGraph.Target.JSON;
    this._timeSlice = timeSlice;
    this._timeSinceYield = timeSlice === null ? null : new BeTimer();
    try
    {
      yield* this._IndexValues(values);
      return yield* this._UpdateObject(null, values);
    }
    finally
    {
      this._timeSinceYield = null;
      this._changed = false;
      this._ids.clear();
      this._definitions.clear();
    }
  }

  /**
   * Copies an object into another of its class, or into a new one when `dest` is null: the source's values walked into
   * the destination, every object they meet made anew, an object met twice copied once (its `_id`, then `{ _ref }`),
   * so the copy keeps the source's topology. A copy has guids of its own, never the source's.
   *
   * Carbon: Copier::CopyTo (blueexposure/Copier.cpp:46-132) and CopyToInternal (:137-213): notification off for a
   * destination that initializes, OnModified per changed member, the source's ICopierCustomAssignment::AssignTo,
   * Initialize at the end. A false answer from OnModified, AssignTo or Initialize anywhere fails the copy (:187, :197,
   * :209), and CopyTo answers false.
   *
   * @adapted the source is walked to values first (`GetValues`, guids left out), which the walk takes in, where
   *   Carbon copies member storage; the id map of the values stands for `mPointers`. A binary block is copied as its
   *   member's storage type, where Carbon's Copier copies none (CE-298, a departure at `_UpdateMember`). The copy-override
   *   and post-copy callbacks are not built.
   *   A failure answers null, where Carbon answers false and leaves `dest` unset. A copy into a held object hands each
   *   pointer it replaces to the desMan's DestructItem, as Update does, where Carbon's smart pointer releases it
   *   (BlueVariable.cpp:417-438); a copy into a new object releases nothing, as FromValues does.
   * @param {object} source The object copied.
   * @param {?object} dest An object of the source's class, or null for a new one.
   * @param {{mask?: number}} [options={}] The rows walked (`ClassInfo.RowMask` bits).
   * @param {?import("./CjsBlueDesMan.js").CjsBlueDesMan} [desMan=null] Required when a copy into `dest` replaces a pointer.
   * @returns {?object} The destination, or null when the copy failed.
   * @throws {TypeError} When the destination is of another class, as CopyTo refuses it (Copier.cpp:97-112).
   */
  CopyTo(source, dest, options = {}, desMan = null)
  {
    if (this._level === 0)
    {
      this.mask = options.mask ?? BLUE | BLUE_IMPOSTER;
      this._skipDefaults = false;
      this._skipGUIDs = true;
      this._initialize = false;
      if (dest !== null) this._updateOperation = { desMan };
    }
    this._level++;
    try
    {
      const values = this._classEventMap.get(source) ?? this._WriteIRoot__Reference(source, null);
      this._IndexValues(values).next();
      for (const [ object, written ] of this._classEventMap) this._sources.set(written, object);
      this._copying = true;
      if (dest === null) return this._UpdateObject(null, values).next().value;
      this._CopyToInternal(dest, values, false).next();
      return dest;
    }
    catch (error)
    {
      if (error === GraphUpdater._FAILED) return null;
      throw error;
    }
    finally
    {
      if (--this._level === 0)
      {
        this._copying = false;
        this._updateOperation = null;
        this._skipGUIDs = false;
        this._classEventMap.clear();
        this._anchorNumber = 0;
        this._sources.clear();
        this._pointers.clear();
        this._changed = false;
        this._ids.clear();
        this._definitions.clear();
      }
    }
  }

  /**
   * Copies an object into a new one, keeping its topology, as `CopyTo` with no destination.
   *
   * Carbon: Copier::CloneTo (blueexposure/Copier.cpp:36-40), which is CopyTo.
   *
   * @adapted takes no destination: a clone is always a new object.
   * @param {object} source The object copied.
   * @param {{mask?: number}} [options={}] As `CopyTo`.
   * @returns {?object} The new object, or null when the copy failed.
   */
  CloneTo(source, options = {})
  {
    return this.CopyTo(source, null, options);
  }

  /**
   * Ours: sets an object's members from its values: walked and compared as Copier::CopyToInternal walks and compares
   * (blueexposure/Copier.cpp:150-188: PERSIST rows, an equal member skipped). A live INotify object, its changed
   * members all stored, is then told per changed NOTIFY member; a false answer fails the walk, as it fails Carbon's
   * attribute set (BluePyWrap.cpp:944-950). An object without INotify is told nothing, as Carbon's cast finds none
   * (Copier.cpp:140-145, BluePyWrap.cpp:944-945). An object the walk made, and an embedded member its owner's
   * constructor made inside one, follow Carbon's reader, which reads into a held embedded object as it reads a new one
   * (DictReader::ReadIRoot, DictReader.cpp:99-155): with IInitialize it is told nothing per member and initializes when
   * `_initialize` says; without it, it is told of its changed NOTIFY members (DictReader.cpp:143-168).
   *
   * Copies keep notification off for an IInitialize destination, then call the source's
   * ICopierCustomAssignment::AssignTo and Initialize (Copier.cpp:141-146, :195-210). A false answer fails the copy.
   * @adapted The input definition can stamp its source in session state without changing a member or its guid.
   * @adapted graph copies select changed NOTIFY members after storing all values, as updates do; Carbon's Copier
   *   notifies every changed member inline. Native copying remains in Copier.js.
   *   Outside copying there is no source object for custom assignment.
   * @adapted values reject unknown local keys before walking selected members; copying retains its existing path.
   *   A row's value is read under its exposed name, as Carbon's readers find a row by name (IRootReader.cpp:304-321,
   *   DictReader.cpp:687-710), an element row's (`ATTR_INDEX`) included.
   * @adapted graph changes notify one selected-key batch through the public root door.
   *
   * @param {object} dest The object.
   * @param {object} values Its values.
   * @param {boolean} created Whether this walk made it.
   * @param {boolean} [createdOwner=created] Whether this walk made it or the object it is embedded in, carried through
   *   embedded members: such an object is read as Carbon's reader reads, for its lists and its lifecycle.
   * @returns {Generator<undefined, boolean>} Whether a member changed.
   * @throws {TypeError} When the values name another class, as CopyTo refuses another type (Copier.cpp:97-112).
   */
  *_CopyToInternal(dest, values, created, createdOwner = created)
  {
    const info = ClassInfo.exposeToBlue(dest.constructor);
    if (Object.hasOwn(values, "_type") && values._type !== info.classId)
      throw new TypeError(`GraphUpdater: values of ${values._type} cannot go into a ${info.classId}`);
    const selection = GraphUpdater._ValueRows(info.GetEntries(EDITFLAGS.PERSIST, this.mask));
    this._CheckMemberKeys(dest, values, info, selection.names);
    if (Object.hasOwn(values, "_id")) this._ids.set(values._id, dest);
    if (!this._jsonIn && Object.hasOwn(values, "_buildID") && GraphUpdater._IsGraphRoot(dest))
    {
      const state = dest.__cjs ??= new CjsGraphState();
      state.buildID = values._buildID;
    }
    // DictReader.cpp:186-189: the metadata is not a member; it goes to the object metadata store. A copy leaves it, as
    // Carbon's Copier copies no metadata (blueexposure/Copier.cpp).
    if (!this._copying && Object.hasOwn(values, GRAPH_METADATA_KEY)) this._ReadMetadata(dest, values[GRAPH_METADATA_KEY]);

    // A copy, a new object or one held inside a new object casts for IInitialize, which turns its per-member
    // notification off (DictReader.cpp:163-168, Copier.cpp:138-146) whether or not it is then initialized.
    const init = this._copying || createdOwner ? this._QueryThisInterface(dest, IInitialize) : null;

    const notify = init === null && selection.notify.size !== 0 && this._QueryThisInterface(dest, INotify) !== null;
    let changed = false;
    let keys = null;
    const rows = selection.rows;
    for (let i = 0; i < rows.length; i++)
    {
      const entry = rows[i];
      if (!Object.hasOwn(values, entry.name)) continue;
      if (this._timeSinceYield !== null && this._timeSinceYield.GetSeconds() > this._timeSlice)
      {
        yield;
        this._timeSinceYield.Reset();
      }
      const edge = GraphUpdater._ObjectMemberType(entry);
      const updated = edge !== null
        ? yield* this._UpdateObjectMember(edge, dest, entry, values[entry.name], createdOwner)
        : this._UpdateMember(dest, entry, values[entry.name]);
      if (!updated) continue;
      changed = true;
      if (!notify || !selection.notify.has(entry.key)) continue;
      if (keys === null) keys = [entry.key];
      else if (!keys.includes(entry.key)) keys.push(entry.key);
    }
    if (changed) this._changed = true;

    // @adapted graph copies and updates tell changed NOTIFY members after all values are set;
    // Carbon's Copier tells every changed member inline (Copier.cpp:141-146, :187).
    // Only an INotify destination is told: Carbon casts for it (Copier.cpp:140-145, BluePyWrap.cpp:944-945).
    // Quirk (Copier.cpp:140-145; Carbon known defect CE-315): the cast reads the interface table only, so a class
    // that inherits INotify without mapping it is never told.
    if (keys !== null && dest.OnModified(keys) === false)
      throw GraphUpdater._FAILED;

    if (this._copying)
    {
      const assignment = this._QueryThisInterface(this._sources.get(values), ICopierCustomAssignment);
      if (assignment !== null && assignment.AssignTo(this._QueryThisInterface(dest, ICopierCustomAssignment), this) === false)
        throw GraphUpdater._FAILED;
    }
    if (init !== null && (this._copying || this._initialize) && init.Initialize() === false && this._copying) throw GraphUpdater._FAILED;
    return changed;
  }


  /**
   * Checks an object's keys at its consumption point, without walking any supplied descendant data. A key that no
   * selected row takes (`GetEntries(PERSIST, mask)`, each row by its name),
   * and that is not a reserved control, is unknown for this read: logged as a warning and skipped, as Red's reader
   * treats an unrecognized attribute, or thrown when `_isStrict`. That covers a key no declaration names and one
   * naming a member whose rows are all outside the selection.
   *
   * Carbon: YamlReader::ReportWarning (blue/src/YamlReader.cpp:383-394).
   *
   * @adapted Graph values use declared exposed names and reserved graph controls; live copying is unchanged.
   * @param {object} object The resolved destination whose class supplies the declarations.
   * @param {object} values The original input record or alias.
   * @param {ClassInfo} [info] The destination class's record, when the caller has it.
   * @param {Set<string>} [names] All selected names, including aliases.
   * @returns {void}
   * @throws {TypeError} When `_isStrict` and a key is unknown.
   */
  _CheckMemberKeys(object, values, info = ClassInfo.exposeToBlue(object.constructor),
    names = GraphUpdater._ValueRows(info.GetEntries(EDITFLAGS.PERSIST, this.mask)).names)
  {
    // A live object's own keys are its class's fields, not values.
    if (this._copying || !isPlainObject(values)) return;
    const keys = Object.keys(values);
    for (let i = 0; i < keys.length; i++)
    {
      const key = keys[i];
      if (GRAPH_RESERVED_KEYS.has(key) || key === GRAPH_METADATA_KEY || names.has(key)) continue;
      this._ReportUnknownKey(`GraphUpdater: unknown key ${key} for ${info.classId}`);
    }
  }

  /**
   * Carbon: DictReader::ReadMetadata (blue/src/DictReader.cpp:203-226): the values' metadata, string keys to string
   * values, into the object metadata store.
   *
   * @adapted the store is the one Blue composes on the graph (BeObjectMetadata), as this layer does not import Blue's
   *   services or DictReader; with no Blue composed there is no store, as the writer finds (_WriteIRoot__Reference), and
   *   a bag with keys throws TypeError at the store; every JavaScript object can be weakly held, so no IWeakObject is asked for; a bag that is not
   *   one, or a value that is not a string, throws TypeError where Carbon's reader throws its error
   * @param {object} owner The object.
   * @param {*} metadata The `__bluemetadata__` bag.
   * @returns {void}
   * @throws {TypeError} When there is no store, or the bag is not a plain object of strings.
   */
  _ReadMetadata(owner, metadata)
  {
    const store = BeClasses.graph.metadata;
    if (!isPlainObject(metadata)) throw new TypeError("GraphUpdater: __bluemetadata__ must be a dictionary");
    for (const key of Object.keys(metadata))
    {
      if (typeof metadata[key] !== "string") throw new TypeError(`GraphUpdater: __bluemetadata__ ${key} must be a string`);
      store.Set(owner, key, metadata[key]);
    }
  }

  /**
   * Reports an unknown key: logged as a warning, or thrown when `_isStrict`; the caller skips the key.
   *
   * Carbon: YamlReader::ReportWarning (blue/src/YamlReader.cpp:383-394).
   *
   * @param {string} message The message, naming the key.
   * @returns {void}
   * @throws {TypeError} When `_isStrict`.
   */
  _ReportUnknownKey(message)
  {
    if (this._isStrict) throw new TypeError(message);
    CcpLog.CCP_LOGWARN("%s", message);
  }

  /**
   * Only an object edge can suspend the walk. Both pointer types share a store and both object arrays share an edit.
   * @adapted Wrapped objects and value arrays are converted as values without a generator.
   * @param {import("./VarEntry.js").VarEntry} entry The member row.
   * @returns {?number} The object operation's canonical VARTYPE, or null for a value.
   */
  static _ObjectMemberType(entry)
  {
    switch (entry.type)
    {
      case VARTYPE.IROOTPTR: case VARTYPE.IROOTWEAKREF:
        return VARTYPE.IROOTPTR;
      case VARTYPE.RAWSTRUCT:
        return VARTYPE.RAWSTRUCT;
      case VARTYPE.IROOT:
        return entry.wrapped === null ? VARTYPE.IROOT : null;
      case VARTYPE.STD_VECTOR: case VARTYPE.VALUES:
        return GraphUpdater._HoldsObjects(entry.item) ? VARTYPE.STD_VECTOR : null;
      default:
        return null;
    }
  }

  /**
   * Ours: store a changed value using the member's variable.
   * Copier compares the stored bytes (Copier.cpp:165-188). Compare exactly after conversion so a double default
   * takes its stored float value. AreEqual's tolerance belongs to the writer (BlueMemberIterator.cpp:143-148).
   * @adapted Value containers and wrapped members compare their converted values. CHARARRAY has no writer.
   * @param {object} object The object.
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @param {*} value The member's values.
   * @returns {boolean} Whether the member changed.
   */
  _UpdateMember(object, entry, value)
  {
    const holder = beMapMemberOffset(object, entry);
    const slot = entry.slot;
    const current = holder[slot];
    if (entry.type === VARTYPE.CHARARRAY) return false;
    if (entry.type === VARTYPE.STD_VECTOR || entry.type === VARTYPE.VALUES || entry.type === VARTYPE.IROOT)
      return this._UpdateByValues(entry, holder, slot, current, value);

    // A binary block's values are its member's storage type, taken by the member's own variable. Departure
    // (Copier.cpp:164-175; Carbon known defect CE-298): Carbon's Copier skips a BINARYBLOCK row (mSize 0); ours
    // copies it so.
    const variable = entry.type === VARTYPE.BINARYBLOCK ? entry.options.storage : entry.variable;
    let scratch = this._scratch.get(entry);
    if (scratch === undefined) this._scratch.set(entry, scratch = {});
    if (!this._ConvertFrom(variable, entry, scratch, slot, value)) throw new TypeError(`GraphUpdater: ${entry.name} refuses ${value}`);
    if (GraphUpdater._SameValues(current, scratch[slot])) return false;
    this._ConvertFrom(variable, entry, holder, slot, value);
    return true;
  }

  /**
   * Apply a pointer, an embedded object or an object collection in member order (Copier.cpp:150-188).
   * @adapted A live list edits items while creation and copying retain population. An embedded object stays in place.
   * @param {number} edge The operation selected by _ObjectMemberType.
   * @param {object} object The object.
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @param {*} value The member's values.
   * @param {boolean} createdOwner Whether the owner is new.
   * @returns {Generator<undefined, boolean>} Whether the member changed.
   * @throws {TypeError} When the values release or replace an embedded member.
   */
  *_UpdateObjectMember(edge, object, entry, value, createdOwner)
  {
    const holder = beMapMemberOffset(object, entry);
    const slot = entry.slot;
    const current = holder[slot];
    switch (edge)
    {
      case VARTYPE.IROOTPTR:
        return this._Store(object, entry, holder, slot, current, yield* this._UpdateObject(current ?? null, value, value, entry.edgeType, entry.key));
      case VARTYPE.RAWSTRUCT:
        return yield* this._CopyToInternal(current, value, false, createdOwner);
      case VARTYPE.STD_VECTOR:
        return yield* this._UpdateObjectArray(object, holder, slot, current, value, entry, createdOwner);
      case VARTYPE.IROOT:
        // ConvertFromPython<IROOT> refuses None (BlueVariable.cpp:318-327): an embedded member stays with its owner.
        if (value === null || value._delete === true) throw new TypeError(`GraphUpdater: ${entry.key} is embedded and cannot be released`);
        // Carbon's embedded Copy<IROOT> recurses through the copier, including the container's AssignTo.
        // Values retain the source container only during copying; live updates still use its mutation doors.
        if (this._copying && (this._QueryThisInterface(current, IList) !== null
          || this._QueryThisInterface(current, IBlueStructureList) !== null))
        {
          if (this.CopyTo(this._sources.get(value), current) === null) throw GraphUpdater._FAILED;
          return true;
        }
        if (this._QueryThisInterface(current, IList) !== null) return yield* this._UpdateList(object, entry, current, value, null, null, createdOwner);
        if (this._QueryThisInterface(current, IBlueStructureList) !== null) return this._UpdateStructureList(current, value, createdOwner);
        if (entry.collection !== null) return yield* this._UpdateList(object, entry, current, value, entry.edgeType, null, createdOwner);
        if (Object.hasOwn(value, "_guid") && !this._Matches(current, value))
          throw new TypeError(`GraphUpdater: ${entry.key} is embedded and cannot be replaced`);
        return yield* this._CopyToInternal(current, value, false, createdOwner);
      default:
        throw new TypeError("GraphUpdater: unknown object member operation " + edge);
    }
  }

  /**
   * Ours: a member whose `AreEqual` cannot compare (our containers of values, a wrapped member): compared by its values,
   * then converted and stored when they differ.
   *
   * @adapted JavaScript value containers compare converted values before storing changes.
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @param {object} holder The member's holder.
   * @param {string|number} slot Its slot.
   * @param {*} current What it holds.
   * @param {*} value Its values.
   * @returns {boolean} Whether it changed.
   * @throws {TypeError} When the row's variable refuses the value.
   */
  _UpdateByValues(entry, holder, slot, current, value)
  {
    if (GraphUpdater._SameValues(this._WriteMember(entry, current, null), value)) return false;
    if (!this._ConvertFrom(entry.variable, entry, holder, slot, value)) throw new TypeError(`GraphUpdater: ${entry.name} refuses its values`);
    return true;
  }

  /**
   * Ours: stores an object member's new object, when it is another than the one held; null takes the held one out, alive.
   *
   * Carbon: Copy<IROOTPTR> (blueexposure/BlueVariable.cpp:417-438) stores what CopyTo made.
   *
   * @adapted Update and a copy into a held object pass the actual owner, member and element index to the converter for retirement; creation does not.
   * @param {object} object The declaring owner, including when an array holds the element.
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @param {object} holder The member's holder.
   * @param {string|number} slot Its slot.
   * @param {?object} current The object held.
   * @param {?object} next The object the values give.
   * @returns {boolean} Whether it changed.
   * @throws {TypeError} When the row's variable refuses the object.
   */
  _Store(object, entry, holder, slot, current, next)
  {
    if (next === (current ?? null)) return false;
    const options = this._updateOperation !== null ? { pointerUpdate: {
      desMan: this._updateOperation.desMan, parent: object, member: entry.key, index: entry.index >= 0 ? slot : undefined
    } } : undefined;
    if (!this._ConvertFrom(entry.variable, entry, holder, slot, next, options)) throw new TypeError(`GraphUpdater: ${entry.name} refuses a ${next.constructor.name}`);
    return true;
  }

  /**
   * Ours: indexes input definitions independently of edited list order. A shared-list update can put an
   * alias before its definition; native Red's stream alias rules remain unchanged.
   * @param {*} values Supplied values.
   * @returns {Generator<undefined, void>}
   */
  *_IndexValues(values)
  {
    if (this._timeSinceYield !== null && this._timeSinceYield.GetSeconds() > this._timeSlice)
    {
      yield;
      this._timeSinceYield.Reset();
    }
    // A live object is not walked: it is stored as given, and its references are not definitions. A value that is
    // not an object is passed over before the call, and an array is walked in place.
    if (Array.isArray(values))
    {
      for (let i = 0; i < values.length; i++)
      {
        const value = values[i];
        if (value !== null && typeof value === "object") yield* this._IndexValues(value);
      }
      return;
    }
    if (!isPlainObject(values)) return;
    if (Object.hasOwn(values, "_type") && Object.hasOwn(values, "_id")) this._definitions.set(values._id, values);
    for (const key of Object.keys(values))
    {
      const value = values[key];
      if (value !== null && typeof value === "object") yield* this._IndexValues(value);
    }
  }

  /**
   * Ours: resolves an input alias to its supplied definition before choosing a held list item by guid.
   * @param {?object} value Supplied object values or alias.
   * @returns {?object} The object definition, or null.
   * @throws {TypeError} When an alias has no supplied definition.
   */
  _ResolveValues(value)
  {
    if (value === null || !Object.hasOwn(value, "_ref")) return value;
    const definition = this._definitions.get(value._ref);
    if (definition === undefined) throw new TypeError(`GraphUpdater: no definition for reference ${value._ref}`);
    return definition;
  }

  /**
   * Infers one concrete declared member type without instantiating candidates or selecting an alias factory.
   * @adapted values may omit a member type only when its declaration admits one registered concrete class.
   * @param {string[]} names The declared pointer/item names or the live list IID's canonical name.
   * @param {string} memberKey The owning JavaScript member key for diagnostics.
   * @returns {string} The exact declared registration name.
   * @throws {TypeError} When the member needs an explicit type.
   */
  _MemberType(names, memberKey)
  {
    if (names.length !== 1 || !GraphUpdater._IsSoleType(names[0])) throw new TypeError(`GraphUpdater: ${memberKey} requires _type`);
    return names[0];
  }

  /**
   * Ours: whether values may omit the type of a member declared as `name`: the name is a registered concrete class's,
   * and no other registered class takes its interface. The answer depends only on the name and the registry, so it is
   * kept per name until a class is registered or removed (the registry's revision).
   *
   * @param {string} name The declared pointer/item name, or the live list IID's canonical name.
   * @returns {boolean} Whether the name admits one registered concrete class.
   */
  static _IsSoleType(name)
  {
    const registrations = getClassRegistrationRevision();
    if (GraphUpdater._soleTypesRegistrations !== registrations)
    {
      GraphUpdater._soleTypes.clear();
      GraphUpdater._soleTypesRegistrations = registrations;
    }

    let sole = GraphUpdater._soleTypes.get(name);
    if (sole !== undefined) return sole;

    const info = ClassInfo.getData(name), declared = getClassRegistration(name);
    sole = info !== null && !info.interface && declared !== null;
    if (sole)
    {
      for (const candidate of getClassRegistrations())
      {
        if (candidate.type === declared.type) continue;
        const other = ClassInfo.findNearest(candidate.type);
        if (other !== null && other.HasInterface(name))
        {
          sole = false;
          break;
        }
      }
    }
    GraphUpdater._soleTypes.set(name, sole);
    return sole;
  }

  /**
   * Ours: `_IsSoleType`'s answers, by declared name.
   *
   * @type {Map<string, boolean>}
   */
  static _soleTypes = new Map();

  /**
   * Ours: the registry's revision `_soleTypes` was made under; a class registered or removed since empties it.
   *
   * @type {number}
   */
  static _soleTypesRegistrations = -1;

  /**
   * Ours: the object an object member's values give: null; the object an `_id` names (`{ _ref }`); the object
   * held, updated, when the values match it (`_Matches`) and the walk is not copying; else a new one of the values'
   * `_type`, made through the registry and updated. A live object in place of values is the object itself, stored as
   * given, as Carbon's pointer set stores the object it is handed (BlueVariable.cpp:385-396); only a copy
   * (`CopyTo`, `CloneTo`) copies the objects it meets.
   *
   * Carbon's Copier makes the destination with `CreateInstance` when it has none (Copier.cpp:84-94), and copies an
   * object a pointer holds into a new one (Copy<IROOTPTR>, BlueVariable.cpp:417-438).
   *
   * @adapted original alias keys are checked against the existing resolved destination, without changing reference resolution.
   * @param {?object} current The object held.
   * @param {?object} value Its values.
   * @adapted omitted concrete member/item types use supplied type names for matching and exact factory routing.
   * @param {?object} [original=value] The original list-item alias, before list matching resolves it.
   * @param {string[]|null} [names=null] Declared member/item type names, or live list IID names.
   * @param {string|null} [memberKey=null] The owning member key.
   * @returns {Generator<undefined, ?object>} The object.
   * @throws {TypeError} When the values name no registered class.
   */
  *_UpdateObject(current, value, original = value, names = null, memberKey = null)
  {
    if (value === null) return null;
    // A live object in values is stored as given; SetValues never copies it (BlueVariable.cpp:385-396).
    if (!this._copying && !isPlainObject(value)) return value;
    const input = value;
    if (Object.hasOwn(value, "_ref") && this._ids.has(value._ref))
    {
      const resolved = this._ids.get(value._ref);
      this._CheckMemberKeys(resolved, value);
      if (original !== value) this._CheckMemberKeys(resolved, original);
      return resolved;
    }
    value = this._ResolveValues(value);
    if (Object.hasOwn(value, "_id") && this._ids.has(value._id))
    {
      const resolved = this._ids.get(value._id);
      this._CheckMemberKeys(resolved, value);
      if (input !== value) this._CheckMemberKeys(resolved, input);
      if (original !== value && original !== input) this._CheckMemberKeys(resolved, original);
      return resolved;
    }
    // A live object met while copying carries its class: it is copied as that class, member by member.
    const classId = !isPlainObject(value) ? ClassInfo.exposeToBlue(value.constructor).classId
      : !this._copying && names !== null && !Object.hasOwn(value, "_type") ? this._MemberType(names, memberKey) : value._type;
    const source = this._copying ? this._sources.get(value) : null;
    if (this._copying && this._pointers.has(source)) return this._pointers.get(source);
    if (!this._copying && current !== null && this._Matches(current, value, classId))
    {
      if (input !== value) this._CheckMemberKeys(current, input);
      if (original !== value && original !== input) this._CheckMemberKeys(current, original);
      yield* this._CopyToInternal(current, value, false);
      return current;
    }

    const created = createInstance(classId);
    if (created === null) throw new TypeError(`GraphUpdater: no registered class ${classId}`);
    if (input !== value) this._CheckMemberKeys(created, input);
    if (original !== value && original !== input) this._CheckMemberKeys(created, original);
    if (this._copying) this._pointers.set(source, created);
    yield* this._CopyToInternal(created, value, true);
    return created;
  }

  /**
   * Ours: whether an object's values are for the object held: by guid when they carry one (only a graph root has one,
   * `ICjsGraphRoot.GetGuid`), otherwise by class, as an item without identity matches by position.
   * @adapted Values use session GUIDs to match existing graph roots.
   *
   * @param {object} current The object held.
   * @param {object} value Its values.
   * @param {string} [classId=value._type] Explicit or inferred type, without changing the caller's input.
   * @returns {boolean} Whether they match.
   */
  _Matches(current, value, classId = value._type)
  {
    if (Object.hasOwn(value, "_guid"))
      return GraphUpdater._IsGraphRoot(current) && current.GetGuid() === value._guid;
    return ClassInfo.exposeToBlue(current.constructor).classId === classId;
  }

  /**
   * Ours: whether an object is a graph root, the one kind with a guid: an ICjsGraphRoot, or an IRoot, which holds the
   * root's state until it extends ICjsGraphRoot (IRoot.js).
   *
   * @param {object} object The object.
   * @returns {boolean} Whether it is.
   */
  static _IsGraphRoot(object)
  {
    return BeClasses.DynamicCast(object, IRoot) !== null || BeClasses.DynamicCast(object, ICjsGraphRoot) !== null;
  }

  /**
   * Ours: whether a list member's declared item class is a graph root, so its items' values carry `_guid`
   * (`_WriteIRoot__Pointer`) and the list is edited by item.
   *
   * @param {import("./VarEntry.js").VarEntry} member The list's member row.
   * @returns {boolean} Whether its declared item class is a graph root.
   */
  static _HoldsGraphRoots(member)
  {
    return GraphUpdater._IsGraphRoot(getClassRegistration(member.edgeType[0]).type.prototype);
  }

  /**
   * Ours: the guid a list item's values match a held item by: an alias's own (`{ _ref, _guid }`), since an object first
   * written as an embedded member carries none on its definition, else its definition's.
   *
   * @param {?object} original The item's values as given: a definition, an alias or null.
   * @param {?object} value Its definition (`_ResolveValues`).
   * @returns {number|undefined} The guid, or undefined for an item without one.
   */
  static _ItemGuid(original, value)
  {
    if (original !== null && Object.hasOwn(original, "_guid")) return original._guid;
    return value !== null && Object.hasOwn(value, "_guid") ? value._guid : undefined;
  }

  /**
   * Ours: the objects an object list's values give, in order: an item with `_guid` (`_ItemGuid`) matches the first
   * held item of that guid, each held item once, so a guid given twice is matched once; an item without identity
   * matches the held item at its place.
   * @adapted JavaScript collections carry item type names and match held roots by session GUID or position; original aliases retain local key validation.
   *
   * @param {Array<?object>} items The items held.
   * @param {Array<?object>} values The items' values.
   * @param {string[]|null} [names=null] Declared object-array or live list item type names.
   * @param {string|null} [memberKey=null] The owning member key.
   * @returns {Generator<undefined, Array<?object>>} The items.
   */
  *_UpdateItems(items, values, names = null, memberKey = null)
  {
    const byGuid = new Map();
    for (const item of items)
    {
      if (item === null || !GraphUpdater._IsGraphRoot(item)) continue;
      const guid = item.GetGuid();
      if (!byGuid.has(guid)) byGuid.set(guid, item);
    }

    const next = [];
    for (let i = 0; i < values.length; i++)
    {
      if (this._timeSinceYield !== null && this._timeSinceYield.GetSeconds() > this._timeSlice)
      {
        yield;
        this._timeSinceYield.Reset();
      }
      const value = this._ResolveValues(values[i]);
      const guid = GraphUpdater._ItemGuid(values[i], value);
      let held = null;
      if (guid !== undefined)
      {
        held = byGuid.get(guid) ?? null;
        byGuid.delete(guid);
      }
      else if (i < items.length) held = items[i];
      next.push(yield* this._UpdateObject(held, value, values[i], names, memberKey));
    }
    return next;
  }

  /**
   * Ours: held native lists, list members that store a plain array, and reference arrays receive item edits during
   * Update. A native list of an object being made (`FromValues`, or an object `Update` makes) is filled as Carbon's
   * readers fill a new object's list: emptied with Remove(-1), its items appended with its notify off, then its
   * notify given back and told LOADFINISHED once (DictReader::ReadList, blue/src/DictReader.cpp:428-477;
   * BlackReader::ReadList, blue/src/BlackReader.cpp:483-511), so its owner hears no INSERTED before its other
   * members are set. Other collections are replaced whole in their array storage.
   *
   * @adapted live IList item inference uses its own canonical IID metadata; optional CLSID and owning row item names do not select a factory.
   * @adapted A refused Remove or Append fails the walk, where ReadList ignores both answers.
   * @adapted Only Update of held lists and reference arrays selects item edits; other population paths are unchanged.
   *   A list member whose declared item class is not a graph root carries no `_guid`s, so it is copied whole and
   *   by position, as Carbon's Copier copies (blueexposure/Copier.cpp:138-191).
   * @param {object} object The declaring owner.
   * @param {import("./VarEntry.js").VarEntry} member The list's member row.
   * @param {Iterable<?object>} list The list.
   * @param {Array<?object>} values Its items' values.
   * @param {string[]|null} [names=null] Declared object-array or live list item type names.
   * @param {import("./VarEntry.js").VarEntry|null} [item=null] The actual array item row, when present.
   * @param {boolean} [createdOwner=false] Whether this list belongs to a newly made object or its embedded storage.
   * @returns {Generator<undefined, boolean>} Whether its contents changed.
   * @throws {TypeError} When the values are not an array: a list is never released or replaced by values.
   */
  *_UpdateList(object, member, list, values, names = null, item = null, createdOwner = false)
  {
    if (!Array.isArray(values)) throw new TypeError(`GraphUpdater: ${member.key} takes an array of item values`);
    const nativeList = this._QueryThisInterface(list, IList);
    const info = {};
    if (nativeList !== null)
    {
      nativeList.GetInfo(info);
      const item = ClassInfo.getData(info.iid);
      const registration = item === null ? null : getClassRegistration(item.classId);
      names = registration !== null && registration.type === info.iid ? [ item.classId ] : [];
    }

    if (this._updateOperation !== null && !this._copying && !createdOwner
      && (nativeList !== null || (member.collection === "list" && GraphUpdater._HoldsGraphRoots(member))
        || (item !== null && item.type === VARTYPE.IROOTPTR)))
      return yield* this._EditList(object, member, list, values, nativeList, names, item);

    const items = Array.from(list), next = yield* this._UpdateItems(items, values, names, member.key);
    const same = next.length === items.length && next.every((item, i) => item === items[i]);

    if (nativeList !== null)
    {
      // ReadList (DictReader.cpp:440-476, BlackReader.cpp:487-510): emptied, filled with its notify off, then its
      // notify back and one LOADFINISHED, sent for a list present in the values even when it is unchanged or empty.
      if (list.Remove(-1) === false) throw GraphUpdater._FAILED;
      list.SetNotify(null);
      for (const item of next) if (list.Append(item) === false) throw GraphUpdater._FAILED;
      // What the new contents leave out is overwritten, so it ends.
      for (const item of items) if (!list.includes(item)) BeClasses.graph.desMan.ReleaseChild(member, item);
      list.SetNotify(info.notify);
      if (info.notify) info.notify.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, list);
      return !same;
    }

    if (same) return false;
    list.length = 0;
    list.push(...next);
    return true;
  }

  /**
   * Ours: edits a held list by GUID: an item without one is appended, an item with a held one is updated in place,
   * `{ _guid, _delete: true }` removes that item, and every omitted item keeps its place. A removal is
   * the destruction manager's DestructItem without a notice of its own; the owner hears of the list once, in the
   * walk's final OnModified batch. With `listReplace` every held item the values do not match by `_guid` is removed
   * the same way, so the list holds what the values name. Values that name every item the list holds after the edits
   * also give its order: an item out of place is moved, a native list through its own Move (BlueListUtil.h:739-768);
   * values that name only some items leave the order as it is.
   * @adapted Values item edits use session identity; Carbon supplies native Append admission and insertion notices
   *   (BlueListUtil.h:594-615). Plain arrays admit through the row's item interfaces, as _copyObjectList does; a
   *   reference array stores through its item row's converter, a list member's plain array by push.
   * @param {object} object The declaring owner.
   * @param {import("./VarEntry.js").VarEntry} member The list's member row.
   * @param {Array<?object>} list The existing list storage.
   * @param {Array<?object>} values The item edits.
   * @param {?IList} nativeList The list's native interface, or null for plain array storage.
   * @param {string[]|null} names Declared array or live IID type names.
   * @param {import("./VarEntry.js").VarEntry|null} item The actual reference-array item row, or null for a list member.
   * @returns {Generator<undefined, boolean>} Whether an item was appended, removed or moved; nested object changes record themselves.
   * @throws {TypeError} When a GUID is not held, or a declared interface name is unregistered.
   */
  *_EditList(object, member, list, values, nativeList, names, item)
  {
    const byGuid = new Map();
    for (const held of list)
    {
      if (held === null || !GraphUpdater._IsGraphRoot(held)) continue;
      const guid = held.GetGuid();
      if (!byGuid.has(guid)) byGuid.set(guid, held);
    }

    const row = item ?? member, slot = BlueVariable.getBlueVariableFromVarType(VARTYPE.IROOTPTR), order = [];
    const before = this._listReplace ? Array.from(list) : null, matched = new Set();
    let changed = false;
    for (let i = 0; i < values.length; i++)
    {
      if (this._timeSinceYield !== null && this._timeSinceYield.GetSeconds() > this._timeSlice)
      {
        yield;
        this._timeSinceYield.Reset();
      }
      const value = this._ResolveValues(values[i]);
      const guid = GraphUpdater._ItemGuid(values[i], value);
      if (guid !== undefined)
      {
        const held = byGuid.get(guid);
        if (held === undefined) throw new TypeError(`GraphUpdater: ${member.key} has no item with guid ${guid}`);
        if (value._delete !== true)
        {
          yield* this._UpdateObject(held, value, values[i], names, member.key);
          order.push(held);
          matched.add(held);
          continue;
        }

        byGuid.delete(guid);
        const index = nativeList !== null ? nativeList.FindKey(held) : list.indexOf(held);
        this._updateOperation.desMan.DestructItem({ parent: object, member: member.key, item: held, index, skipNotify: true });
        changed = true;
        continue;
      }

      const next = yield* this._UpdateObject(null, value, values[i], names, member.key);
      if (nativeList !== null)
      {
        // The member's type admits it too: a list held under a list member takes what the member's type takes,
        // as Carbon's list, which is the member, does.
        if (next !== null && member.collection === "list") this._AdmitItem(next, row);
        if (nativeList.Append(next) === false) throw GraphUpdater._FAILED;
        order.push(next);
      }
      else
      {
        const admitted = next === null ? null : this._AdmitItem(next, row);
        // A plain array standing in for a BlueList appends as BlueList's Append stores, after the same admission.
        if (item === null) list.push(admitted);
        else if (!this._ConvertFrom(slot, item, list, list.length, admitted)) throw GraphUpdater._FAILED;
        order.push(admitted);
      }
      changed = true;
    }

    // listReplace: every held item the values did not match goes, as an explicit delete does.
    if (before !== null)
    {
      for (const held of before)
      {
        if (matched.has(held)) continue;
        const index = nativeList !== null ? nativeList.FindKey(held) : list.indexOf(held);
        if (index === -1) continue;
        this._updateOperation.desMan.DestructItem({ parent: object, member: member.key, item: held, index, skipNotify: true });
        changed = true;
      }
    }

    // Values naming every item give the list's order: each item out of place moves to its index, a native list by
    // its own Move, which tells its notify BELIST_MOVED (BlueListUtil.h:739-768). Values naming only some are a patch.
    if (order.length !== (nativeList !== null ? nativeList.GetSize() : list.length)) return changed;
    for (let i = 0; i < order.length; i++)
    {
      const from = nativeList !== null ? nativeList.FindKey(order[i], i) : list.indexOf(order[i], i);
      if (from === i) continue;
      if (nativeList !== null) nativeList.Move(from, i);
      else list.splice(i, 0, list.splice(from, 1)[0]);
      changed = true;
    }
    return changed;
  }

  /**
   * Ours: an array of objects (our STD_VECTOR or VALUES of object rows) from its values, as an object list.
   *
   * @adapted JavaScript object arrays supply their actual item row and creation fact; held reference arrays edit through its admission and converter.
   * @param {object} object The declaring owner.
   * @param {object} holder The member's holder.
   * @param {string|number} slot Its slot.
   * @param {?Array<?object>} current The array held, or null.
   * @param {?Array<?object>} values Its items' values, or null.
   * @param {import("./VarEntry.js").VarEntry} member The array's member row; its `item` is the object-item row.
   * @param {boolean} [createdOwner=false] Whether this list belongs to a newly made object or its embedded storage.
   * @returns {Generator<undefined, boolean>} Whether it changed.
   * @throws {TypeError} When an embedded array's item values name another class than the item held at their place.
   */
  *_UpdateObjectArray(object, holder, slot, current, values, member, createdOwner = false)
  {
    // A std::vector<X> holds its items by value: an item held is never replaced, so values of another class cannot
    // go into it, as an embedded object refuses them (_CopyToInternal; CopyTo, Copier.cpp:97-112).
    if (values !== null && current !== null && member.item.type === VARTYPE.IROOT)
    {
      for (let i = 0; i < values.length && i < current.length; i++)
      {
        const classId = ClassInfo.exposeToBlue(current[i].constructor).classId;
        if (Object.hasOwn(values[i], "_type") && values[i]._type !== classId)
          throw new TypeError(`GraphUpdater: values of ${values[i]._type} cannot go into a ${classId}`);
      }
    }

    if (values === null || current === null)
    {
      const next = values === null ? null : yield* this._UpdateItems([], values, member.item.edgeType, member.key);
      if (next === current) return false;
      holder[slot] = next;
      return true;
    }
    return yield* this._UpdateList(object, member, current, values, member.item.edgeType, member.item, createdOwner);
  }

  /**
   * Ours: replaces differing structure records through the owner's conversion and append doors. A list of an object
   * the walk makes keeps the rows its constructor put there and has the records appended after them, its notify off,
   * as DictReader::ReadStructureList reads into a new object (DictReader.cpp:533-654; CE-240).
   * Values retain Carbon's script route (BlueStructureList.h:271-288); JSON uses each declared field's JSON pair.
   * @adapted a record's key that names no field is reported (`_ReportUnknownKey`: a warning, or thrown when strict) and
   *   left out, before equality and mutation; converter bodies are unchanged.
   * @adapted A record may carry `_type`, which must name the list's item class; it is taken off before the
   *   comparison and the converters, which read only the definition's members.
   *
   * @param {BlueStructureList} list The structure list.
   * @param {object[]} values Its script or JSON records.
   * @param {boolean} [created=false] Whether the list belongs to an object this walk made.
   * @returns {boolean} Whether its records changed.
   * @throws {TypeError} When a record's `_type` names another class, or, when strict, it holds a key that is not a field.
   */
  _UpdateStructureList(list, values, created = false)
  {
    const json = this._jsonIn;
    const classId = ClassInfo.exposeToBlue(list.GetItemLayout().Item).classId;
    const fields = json ? list.GetItemLayout().fields : list.GetStructureDefinition();
    const records = [];
    for (const { _type = classId, ...record } of values)
    {
      if (_type !== classId) throw new TypeError(`GraphUpdater: values of ${_type} cannot go into a ${classId}`);
      if (!this._copying)
      {
        for (const key of Object.keys(record))
        {
          if (fields.some(field => field.name === key)) continue;
          this._ReportUnknownKey(`GraphUpdater: unknown structure key ${key}`);
          delete record[key];
        }
      }
      records.push(record);
    }
    const append = record =>
    {
      if (!json) return list.PyAppend(record);
      const item = new (list.GetItemLayout().Item)();
      BlueStructureList.blueStructureList_JSONObjectToStructure(list, record, item);
      list.Append(item);
    };

    if (created)
    {
      // DictReader::ReadStructureList (DictReader.cpp:562-652): each row appended with the list's notify off.
      // Quirk (DictReader.cpp:533-654; Carbon known defect CE-240): a constructor's rows stay in front of the values'.
      const notify = list.SetNotify(null);
      try
      {
        for (const record of records) append(record);
      }
      finally
      {
        list.SetNotify(notify);
      }
      return records.length !== 0;
    }

    if (GraphUpdater._SameValues(this._WriteStructureList(list, json, false), records)) return false;
    list.clear();
    for (const record of records) append(record);
    return true;
  }

  /**
   * Ours: whether a member equals its default, for SkipEquals: the row's `AreEqual`, and a vector of values (our
   * STD_VECTOR and VALUES, whose variable keeps Carbon's default never-equal, BlueVariable.cpp:111-114) element by
   * element through its item row's `AreEqual`, as BlueMemberIterator::IsEqual compares a member
   * (BlueMemberIterator.cpp:143-148).
   *
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @param {*} a The member.
   * @param {*} b The default's member.
   * @returns {boolean} Whether they are equal.
   */
  static _AreEqual(entry, a, b)
  {
    if (entry.type !== VARTYPE.STD_VECTOR && entry.type !== VARTYPE.VALUES) return entry.variable.AreEqual(entry, a, b);
    return a.length === b.length && a.every((element, i) => entry.item.variable.AreEqual(entry.item, element, b[i]));
  }

  /**
   * Ours: whether a row's values hold objects: an object pointer, a weak reference or an embedded object.
   *
   * @param {import("./VarEntry.js").VarEntry} item The item row.
   * @returns {boolean} Whether they do.
   */
  static _HoldsObjects(item)
  {
    return item.type === VARTYPE.IROOTPTR || item.type === VARTYPE.IROOTWEAKREF || item.type === VARTYPE.IROOT;
  }

  /**
   * Ours: whether two values are the same: numbers by value (NaN as NaN, -0 as 0), arrays and typed arrays element by
   * element, objects key by key.
   *
   * @param {*} a A value.
   * @param {*} b A value.
   * @returns {boolean} Whether they are the same.
   */
  static _SameValues(a, b)
  {
    if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true;
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
    if (Array.isArray(a) || ArrayBuffer.isView(a))
    {
      if (!(Array.isArray(b) || ArrayBuffer.isView(b)) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!GraphUpdater._SameValues(a[i], b[i])) return false;
      return true;
    }
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    for (const key of keys) if (!Object.hasOwn(b, key) || !GraphUpdater._SameValues(a[key], b[key])) return false;
    return true;
  }

  /**
   * Ours: what a failed walk throws to unwind to its door: a copy, to `CopyTo`, which answers null, as CopyToInternal's
   * false returns up through every nested copy (Copier.cpp:187-188, :197-198, :207-210); a patch whose OnModified
   * answered false, to `Update`, which answers false, as the attribute set fails (BluePyWrap.cpp:944-950).
   *
   * @type {object}
   */
  static _FAILED = {};

  /**
   * Ours: an item admitted as BlueList's Append admits one (BlueListUtil.h:594-615): through the first of the row's
   * item interfaces it answers, or as an IRoot where the row names none.
   *
   * @param {object} item The item.
   * @param {import("./VarEntry.js").VarEntry} row The list's member or item row.
   * @returns {object} The item as admitted.
   * @throws {symbol} `GraphUpdater._FAILED` when the row admits no such item.
   */
  _AdmitItem(item, row)
  {
    const interfaces = row.iids;
    const admitted = this._QueryThisInterface(item, interfaces.length === 0 ? IRoot : interfaces[0]);
    if (admitted === null) throw GraphUpdater._FAILED;
    return admitted;
  }

  /**
   * Delegates to BlueClasses.QueryThisInterface with the object's class and silent refusal.
   * Carbon: BlueClasses::QueryThisInterface (blueexposure/BlueClasses.cpp:376-400).
   *
   * @param {object} value The object.
   * @param {Function} Interface The interface.
   * @returns {?object} The object, or null.
   */
  _QueryThisInterface(value, Interface)
  {
    return BeClasses.QueryThisInterface(value, Interface, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
  }

  /**
   * Carbon: BlueMemberIterator::IsInteresting (blueexposure/BlueMemberIterator.cpp:151-176), writing: a member with
   * PERSIST.
   *
   * @param {import("./VarEntry.js").VarEntry} entry The row.
   * @returns {boolean} Whether the member is written.
   */
  static _IsInteresting(entry)
  {
    return (entry.editFlags & EDITFLAGS.PERSIST) !== 0;
  }
}

meta.define({ name: "GraphUpdater" })(GraphUpdater);
