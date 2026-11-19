// Source: blueexposure/BlueClasses.cpp:72-231 (BlueRttiType)
// Source: blueexposure/include/IBlueRtti.h:14-35 (BlueRttiValue, IBlueRtti)
import { EDITFLAGS } from "../../global/consts/blue.js";
import { IBlueRtti } from "./IBlueRtti.js";
import { BlueRttiValue } from "./BlueRttiValue.js";
import { meta } from "#schema";

/**
 * A class's run-time type information, read from its canonical ClassInfo rows.
 * BlueClasses.GetRtti keeps this view on the record (BlueClasses.cpp:586-593).
 * Lookups follow Carbon's attribute-before-method and derived-first precedence.
 *
 * Carbon: BlueRttiType (blueexposure/BlueClasses.cpp:72-231)
 *
 * @carbon
 * @adapted Queries walk the current record instead of flattening name maps. Each result wraps the canonical row
 * anew; no member offsets or generic Python thunkers are kept, and hideInherited filters parent rows.
 */
export class BlueRttiType extends IBlueRtti
{
  /** The canonical record; a held RTTI view observes its later recompiles. */
  _classInfo = null;

  /**
   * BlueRttiType(const Be::ClassInfo* ci) (BlueClasses.cpp:74-77).
   *
   * @adapted Retains the class record instead of a flattened snapshot.
   * @param {import("../../global/blueexposure/ClassInfo.js").ClassInfo} ci The class.
   */
  constructor(ci)
  {
    super();
    this.Init(ci);
  }

  /**
   * Binds the class whose rows answer subsequent queries (BlueClasses.cpp:82-187).
   *
   * @adapted No name maps or cached result wrappers are built.
   * @param {import("../../global/blueexposure/ClassInfo.js").ClassInfo} ci The class.
   */
  Init(ci)
  {
    this._classInfo = ci;
  }

  /**
   * Finds the first visible attribute row along the exposure chain (BlueClasses.cpp:104-125).
   *
   * @adapted Reads canonical rows directly; hideInherited additionally excludes parent keys.
   * @param {string} name Exposed name.
   * @returns {import("../../global/blueexposure/VarEntry.js").VarEntry|null} The member or property row.
   */
  _FindAttribute(name)
  {
    const ci = this._classInfo;
    for (let owner = ci; owner; owner = owner.parentClassInfo)
    {
      for (const row of owner.memberTable)
      {
        if (row.name !== name || (row.editFlags & EDITFLAGS.HIDDEN)) continue;
        if (owner !== ci && ci.hiddenInherited.has(row.key)) continue;
        return row;
      }
    }
    return null;
  }

  /**
   * GetMethodsAsList() (BlueClasses.cpp:191-207): names that resolve to methods.
   *
   * @adapted Returns an array in method-table order; visible attributes take names before methods.
   * @returns {string[]} Method names.
   */
  GetMethodsAsList()
  {
    const list = [], names = new Set();
    for (const method of this._classInfo.pyMethodTable)
    {
      if (names.has(method.name)) continue;
      names.add(method.name);
      if (this._FindAttribute(method.name) === null) list.push(method.name);
    }
    return list;
  }

  /**
   * FindAttribute(const char* name) (BlueClasses.cpp:209-218).
   *
   * @adapted Returns a fresh tagged wrapper around the current canonical row.
   * @param {string} name Exposed name.
   * @returns {BlueRttiValue|null} The member or property, or null.
   */
  FindAttribute(name)
  {
    const row = this._FindAttribute(name);
    if (row === null) return null;
    const value = new BlueRttiValue();
    if (row.getProperty)
    {
      value.type = BlueRttiValue.Type.pyproperty;
      value.pyProperty = row;
    }
    else
    {
      value.var = row;
    }
    return value;
  }

  /**
   * FindMethod(const char* name) (BlueClasses.cpp:220-229): any entry, member or method.
   *
   * @adapted Searches current attributes before methods and wraps the canonical row anew.
   * @param {string} name Exposed name.
   * @returns {BlueRttiValue|null} The entry, or null.
   */
  FindMethod(name)
  {
    const attribute = this.FindAttribute(name);
    if (attribute !== null) return attribute;
    for (const method of this._classInfo.pyMethodTable)
    {
      if (method.name !== name) continue;
      const value = new BlueRttiValue();
      value.type = BlueRttiValue.Type.pymethod;
      value.pyMethod = method;
      return value;
    }
    return null;
  }

  /**
   * Ours: the registered name, which minification cannot change.
   *
   * @implemented
   */
  static className = "BlueRttiType";
}

// A C++ struct with no Blue exposure (BlueClasses.cpp:72): IBlueRtti, its only base, is the extends.
meta.define("BlueRttiType")(BlueRttiType);
