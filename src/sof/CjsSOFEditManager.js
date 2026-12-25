import { meta } from "#schema";
import { VarEntry } from "#exposure/VarEntry";
import { EDITFLAGS, VARTYPE } from "#consts/blue";
import { ClassInfo } from "#exposure/ClassInfo";
import { getRegisteredClassName } from "#exposure/className";

/** Every row origin, ours as well as Carbon's. */
const ALL_ROWS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/** The data manager's update door for each record class that takes a name (EveSOFDataMgr_Blue.cpp:27-67). */
const UPDATE_DOORS = {
  EveSOFDataHull: "UpdateHull",
  EveSOFDataFaction: "UpdateFaction",
  EveSOFDataRace: "UpdateRace",
  EveSOFDataMaterial: "UpdateMaterial",
  EveSOFDataPattern: "UpdatePattern",
  EveSOFDataLayout: "UpdateLayout"
};

/**
 * One synchronous receipt point for authored SOF edits, independent of UI and storage.
 * Ours: Carbon's INotify and IListNotify retain their native mutation duties;
 * this manager reports completed edits to one consumer.
 * It neither dispatches events nor applies DNA changes to scene objects.
 */
@meta.define("CjsSOFEditManager")
export class CjsSOFEditManager
{
  /** One direct receiver, or null when only mutation results are needed. */
  _receive = null;

  /**
   * The data manager that holds the edited records and made their derived data, told of each changed record through
   * its update door; null when the edited records are not a data manager's.
   * @type {import("./EveSOFDataMgr.js").EveSOFDataMgr|null}
   */
  _dataMgr = null;

  /**
   * Creates an edit manager with an optional receipt callback and data manager.
   *
   * @param {object} [options] Construction options.
   * @param {Function|null} [options.receive=null] Called with each reported edit, or null for none.
   * @param {import("./EveSOFDataMgr.js").EveSOFDataMgr|null} [options.dataMgr=null] The data manager whose records
   *   the edits change, or null for none.
   */
  constructor({ receive = null, dataMgr = null } = {})
  {
    if (receive !== null && typeof receive !== "function") throw new TypeError("SOF edit receiver must be a function.");
    this._receive = receive;
    this._dataMgr = dataMgr;
  }

  /**
   * Writes live authoring properties through their setters and stored fields through the object's SetValues.
   * The caller targets the actual edited object, not a nested graph patch.
   * @param {object} target Authored object.
   * @param {object} values Declared field names and replacement values.
   * @param {*} context Caller-owned record context, returned untouched.
   * @param {object|null} [record=null] The data manager's record that holds `target` (or is it), told to the data
   *   manager when the edit changes something; null for none.
   * @returns {boolean|Set<string>} SetValues' answer, whether anything changed, for stored-only edits; changed names
   *   for property or mixed edits.
   */
  SetValues(target, values, context = null, record = null)
  {
    const names = Object.keys(values);
    const fields = names.map(name => this._Field(target, name));
    for (let i = 0; i < fields.length; i++)
    {
      const field = fields[i];
      const name = field.name;
      if ((field.editFlags & EDITFLAGS.WRITE) === 0)
        throw new TypeError(`SOF field is not editable: ${name}`);
      // Structural editing has its own capability/ownership rules. A nested
      // values patch would hide which descendants changed from this receipt.
      if (field.edgeKind !== null || field.collection !== null || field.type === VARTYPE.RAWSTRUCT)
        throw new TypeError(`Use a structural edit for SOF field: ${name}`);
    }
    if (!fields.some(field => field.isProperty))
    {
      const patch = {};
      for (let i = 0; i < fields.length; i++)
      {
        const field = fields[i];
        patch[field.name] = values[field.name];
      }
      return this.Apply(target, names, () => target.SetValues(patch), context, "set", record);
    }
    return this.Apply(target, names, () =>
    {
      const changed = new Set();
      for (let i = 0; i < fields.length; i++)
      {
        const field = fields[i];
        const before = this._Read(target, field), value = values[field.name];
        if (field.isProperty)
        {
          if (field.index === -1) target[field.key] = value;
          else target[field.key][field.index] = value;
        }
        else target.SetValues({ [field.name]: value });
        if (!this._Equal(before, this._Read(target, field))) changed.add(field.name);
      }
      return changed;
    }, context, "set", record);
  }

  /**
   * Runs an admitted operation and reports its actual direct field changes once.
   * Providers retain creation, ownership and list admission policy. No-op and
   * rejected operations report nothing; a partial mutation is reported even if
   * the operation then throws. This is not a rollback transaction.
   * @param {object} target Object whose declared fields are affected.
   * @param {string[]} names Direct field names; collection edits name the owner field.
   * @param {Function} mutate Synchronous operation, already admitted by its provider.
   * @param {*} context Caller-owned context.
   * @param {string} operation Descriptive operation such as add, delete or move.
   * @param {object|null} [record=null] The data manager's record that holds `target` (or is it), told to the data
   *   manager when the operation changes something; null for none.
   * @returns {*} The operation's result.
   */
  Apply(target, names, mutate, context = null, operation = "set", record = null)
  {
    const fields = [...new Set(names)].map(name => this._Field(target, name));
    const before = fields.map(field => this._Read(target, field));
    let result, failure = null;
    try { result = mutate(); }
    catch (error) { failure = error; }
    const changes = [];
    fields.forEach((field, index) =>
    {
      const after = this._Read(target, field), previous = before[index];
      if (!this._Equal(previous, after)) changes.push({ name: field.name, kind: VarEntry.typeNameOf(field), before: previous, after });
    });
    // The data manager made the record's derived data, so it is told first and generates it again.
    if (changes.length && record !== null && this._dataMgr !== null) this._UpdateRecord(record);
    if (changes.length && this._receive)
    {
      try { this._receive({ target, context, operation, changes }); }
      catch (error)
      {
        if (failure) throw new AggregateError([failure, error], "SOF edit and its receiver both failed.");
        throw error;
      }
    }
    if (failure) throw failure;
    return result;
  }

  /**
   * Hands a changed record back to the data manager through its update door, which generates the record's derived
   * data again.
   *
   * @param {object} record The changed record.
   */
  _UpdateRecord(record)
  {
    const className = getRegisteredClassName(record.constructor);
    if (className === "EveSOFDataGeneric") this._dataMgr.UpdateGeneric(record);
    else this._dataMgr[UPDATE_DOORS[className]](record.name, record);
  }

  /**
   * Reports a newly admitted root without inventing field changes: the receiver, if any, gets an `addRoot`
   * operation with no changes.
   *
   * @param {object} target The root that was added.
   * @param {*} context Caller-owned record context, passed on untouched.
   */
  Added(target, context = null)
  {
    if (this._receive) this._receive({ target, context, operation: "addRoot", changes: [] });
  }

  /**
   * The row an edit names: the live authoring property (a property row along the exposure chain, persisted or not)
   * before a same-name stored row, then a stored row by exposed name, then by its storage key; renamed and indexed
   * rows included.
   *
   * @param {object} target The edited object.
   * @param {string} name The edit's name.
   * @returns {import("#exposure/VarEntry").VarEntry} The row.
   * @throws {TypeError} When the class has no such row.
   */
  _Field(target, name)
  {
    const info = ClassInfo.exposeToBlue(target.constructor);
    let field = null;
    for (let level = info; level !== null && field === null; level = level.parentClassInfo)
    {
      for (let j = 0; j < level.memberTable.length; j++)
      {
        const row = level.memberTable[j];
        if (row.name === name && row.role === "property") { field = row; break; }
      }
    }
    const members = info.GetEntries(ClassInfo.allEditFlags, ALL_ROWS);
    for (let i = 0; i < members.length && field === null; i++) if (members[i].name === name) field = members[i];
    for (let i = 0; i < members.length && field === null; i++) if (members[i].key === name && members[i].index === -1) field = members[i];
    if (field === null) throw new TypeError(`Unknown authored SOF field: ${name}`);
    return field;
  }

  /**
   * Snapshots direct values; list items remain object identities, never cloned graphs.
   *
   * @param {object} target The edited object.
   * @param {import("#exposure/VarEntry").VarEntry} field The row to read.
   * @returns {*} The row's value; an array or typed array comes back as a new array, a Map as a new Map.
   */
  _Read(target, field)
  {
    const stored = target[field.key];
    const value = field.index === -1 ? stored : stored[field.index];
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return Array.from(value);
    if (value instanceof Map) return new Map(value);
    return value;
  }

  /**
   * Compares scalar/vector values and collection membership/order.
   *
   * @param {*} a One snapshot.
   * @param {*} b The other snapshot.
   * @returns {boolean} True when both are the same value, or are Maps or arrays holding the same entries in the
   *   same order.
   */
  _Equal(a, b)
  {
    if (Object.is(a, b)) return true;
    if (a instanceof Map && b instanceof Map)
    {
      if (a.size !== b.size) return false;
      const entries = [...b];
      return [...a].every(([key, value], index) => Object.is(key, entries[index][0]) && Object.is(value, entries[index][1]));
    }
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  }
}
