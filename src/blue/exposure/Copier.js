// Source: blueexposure/include/Copier.h
// Source: blueexposure/Copier.cpp:14-213
import * as CcpLog from "#logging";
import { ClassInfo } from "./ClassInfo.js";
import { BlueMemberIterator } from "./BlueMemberIterator.js";
import { createInstance, getRegisteredConstructor } from "./registry.js";
import { VARTYPE } from "./consts/index.js";
import { ICopier } from "./interfaces/ICopier.js";
import { IInitialize } from "./interfaces/IInitialize.js";
import { INotify } from "./interfaces/INotify.js";
import { ICopierCustomAssignment } from "./interfaces/ICopierCustomAssignment.js";
import { exposure as be } from "#be";

const { OverrideResult } = ICopier;

/** Carbon's Copier: persisted member tables, per-type Copy and native callback interfaces. */
export class Copier extends ICopier
{
  /**
   * m_override: the copy-override callback, or null.
   *
   * @carbon
   */
  _override = null;

  /**
   * m_overrideContext: passed to the copy-override callback.
   *
   * @carbon
   */
  _overrideContext = null;

  /**
   * m_postCopy: the post-copy callback, or null.
   *
   * @carbon
   */
  _postCopy = null;

  /**
   * m_postCopyContext: passed to the post-copy callback.
   *
   * @carbon
   */
  _postCopyContext = null;

  /**
   * mLevel: the recursion depth of the CopyTo in progress.
   *
   * @carbon
   */
  _level = 0;

  /**
   * mPointers: source to destination for the current copy, created on first use.
   *
   * @carbon
   */
  _pointers = null;

  /**
   * Installs the copy-override callback and its context (Copier.cpp:23-27).
   * The callback receives the source, the requested destination (null to
   * create one), the copier and the context, and returns `{ result, dest }`:
   * SUCCESS with the object to use, FAILURE, or FALLBACK to let the copier
   * copy it.
   *
   * @adapted the callback returns `{ result, dest }`, where Carbon's writes
   *   the destination through its `dest` output parameter and returns the
   *   result.
   * @param {((source: object, dest: object|null, copier: Copier, context: *) => {result: number, dest?: object|null})|null} copyOverride
   * @param {*} context Passed to the callback as its last argument.
   * @returns {void}
   * @carbon
   */
  SetCopyOverrideCallback(copyOverride, context)
  {
    this._override = copyOverride;
    this._overrideContext = context;
  }

  /**
   * Installs the post-copy callback and its context (Copier.cpp:29-33),
   * called with the source, the destination, the copier and the context
   * after every successful copy, nested ones included.
   *
   * @implemented
   * @param {((source: object, dest: object, copier: Copier, context: *) => void)|null} postCopy
   * @param {*} context Passed to the callback as its last argument.
   * @returns {void}
   * @carbon
   */
  SetPostCopyCallback(postCopy, context)
  {
    this._postCopy = postCopy;
    this._postCopyContext = context;
  }

  /**
   * Carbon: Copier::CopyTo (Copier.cpp:46-132), including the successful outer copy's memo clear.
   * @adapted Returns the destination or null in place of bool and an output pointer. Configured JavaScript lists
   *   require an existing destination of the same template configuration. Source identities are JavaScript objects.
   * @param {object} source The source.
   * @param {?object} [dest=null] The existing destination, or null to allocate.
   * @returns {?object} The copy, or null after failure.
   */
  CopyTo(source, dest = null)
  {
    if (this._override)
    {
      const outcome = this._override(source, dest, this, this._overrideContext);
      if (Object.hasOwn(outcome, "dest")) dest = outcome.dest;
      if (outcome.result === OverrideResult.SUCCESS) return dest;
      if (outcome.result === OverrideResult.FAILURE) return null;
    }

    const sourceIsList = Copier._isList(source);
    if ((sourceIsList || Copier._isList(dest)) && !Copier._sameListType(source, dest)) return null;
    let target = dest;
    if (target !== null) this._Lock(target);
    let detached = false;
    try
    {
      const className = ClassInfo.exposeToBlue(source.constructor).classId;
      if (target === null)
      {
        const existing = this._pointers === null ? null : this._pointers.get(source);
        if (existing)
        {
          this._Lock(existing);
          return existing;
        }
        target = createInstance(className);
        if (target === null) return null;
        (this._pointers ??= new Map()).set(source, target);
      }
      else if (!sourceIsList && ClassInfo.exposeToBlue(target.constructor).classId !== className)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "%s", "In CopyTo, 'source' and 'dest' must be of same type. Source is " + className + ", dest is " + ClassInfo.exposeToBlue(target.constructor).classId);
        return null;
      }

      this._level++;
      const result = this._CopyToInternal(source, target);
      this._level--;
      if (!result) return null;
      if (dest === null) detached = true;
      // Bug (Copier.cpp:112-129; Carbon known defect CE-259): failed partial allocations remain in mPointers.
      if (this._level === 0 && this._pointers !== null) this._pointers.clear();
      if (this._postCopy) this._postCopy(source, target, this, this._postCopyContext);
      return target;
    }
    finally
    {
      if (target !== null && !detached) this._Unlock(target);
    }
  }

  /**
   * Copies preserving topology - which `CopyTo` already does (Copier.cpp:36-40).
   *
   * @adapted Carbon returns bool and writes the destination through an
   *   IRoot**; JavaScript returns the destination or null.
   * @param {object} source The object to copy.
   * @param {object|null} [dest=null] An existing object of the same class, or null.
   * @returns {object|null} The destination, or null when the copy failed.
   * @carbon
   */
  CloneTo(source, dest = null)
  {
    return this.CopyTo(source, dest);
  }

  /**
   * Carbon: Copier::CopyToInternal (Copier.cpp:138-213).
   * @adapted Shared rows and their storage keys replace native member offsets. JavaScript references stand for
   *   interface offsets; every successful interface acquisition is balanced at the native smart-pointer scope.
   *   The rows walked are Carbon's and our imposter rows (`ClassInfo.valuesOrigins`): readers, writers and the
   *   Copier accept only BLUE and BLUE_IMPOSTER rows.
   * @param {object} source The source.
   * @param {object} dest The existing destination.
   * @returns {boolean} Whether all changed rows, custom assignment and initialization succeeded.
   */
  _CopyToInternal(source, dest)
  {
    let notify = this._QueryInterface(dest, INotify);
    const init = this._QueryInterface(dest, IInitialize);
    let assignment = null;
    if (init !== null && notify !== null)
    {
      this._Unlock(notify);
      notify = null;
    }
    try
    {
      for (const it = new BlueMemberIterator(dest, ClassInfo.valuesOrigins); !it.Eof(); it.Next())
      {
        const entry = it.Entry();
        // Native property and binary-block rows have mSize=0: memcmp always skips them.
        if ((entry.origin === ClassInfo.Origin.BLUE && entry.isProperty) || entry.type === VARTYPE.BINARYBLOCK) continue;
        const src = Copier._memberStorage(source, entry), dst = Copier._memberStorage(dest, entry);
        // Template identity matters even when two differently configured JavaScript lists are empty.
        if (entry.type === VARTYPE.IROOT && (Copier._isList(src.value) || Copier._isList(dst.value))
          && !Copier._sameListType(src.value, dst.value)) return false;
        if (Copier._isUnchanged(entry, src.value, dst.value)) continue;
        if (!entry.variable.Copy(entry, dst.target, src.target, entry.slot, this)) return false;
        // The row's JavaScript key identifies the member in place of Carbon's destination address (Copier.cpp:190).
        if (notify !== null && notify.OnModified(entry.key) === false) return false;
      }

      assignment = this._QueryInterface(source, ICopierCustomAssignment);
      if (assignment !== null)
      {
        const target = this._QueryInterface(dest, ICopierCustomAssignment);
        try
        {
          if (assignment.AssignTo(target, this) === false) return false;
        }
        finally
        {
          if (target !== null) this._Unlock(target);
        }
      }
      return init !== null ? init.Initialize() !== false : true;
    }
    finally
    {
      if (assignment !== null) this._Unlock(assignment);
      if (init !== null) this._Unlock(init);
      if (notify !== null) this._Unlock(notify);
    }
  }

  /**
   * Queries the native registered interface and takes its temporary reference (BlueCastPtr/BluePtr).
   * @adapted Exact constructor registration and the shared interface table replace native IID/offset dispatch;
   *   a raw Copier need not initialize the BlueClasses service. The class's own table answers, as
   *   QueryThisInterface's does; its class hierarchy does not.
   * @param {object} value The object queried.
   * @param {Function} Interface The native interface.
   * @returns {?object} The acquired interface, or null.
   */
  _QueryInterface(value, Interface)
  {
    if (Interface === null) return null;
    if (!Copier._mapsInterface(value.constructor, ClassInfo.getData(Interface).classId, Interface)) return null;
    this._Lock(value);
    return value;
  }

  /**
   * Acquires a native object's reference at a native smart-pointer acquisition point.
   * @adapted Our plain meta.define values classes have no IRoot reference-count API. This boundary does nothing
   *   for them; Carbon classes and a values class declaring IRoot ancestry call their Lock. Counting remains
   *   unimplemented by IRoot itself.
   * @param {object} value The acquired object.
   * @returns {void}
   */
  _Lock(value)
  {
    const info = ClassInfo.exposeToBlue(value.constructor);
    if (info.blue === true || info.compiled.bases.includes(getRegisteredConstructor("IRoot"))) value.Lock();
  }

  /**
   * Releases a native object's reference at a native smart-pointer release point.
   * @adapted Plain meta.define values classes have no native release operation. This does not destroy objects,
   *   inspect JavaScript liveness or supply the deferred lifetime policy.
   * @param {object} value The released object.
   * @returns {void}
   */
  _Unlock(value)
  {
    const info = ClassInfo.exposeToBlue(value.constructor);
    if (info.blue === true || info.compiled.bases.includes(getRegisteredConstructor("IRoot"))) value.Unlock();
  }

  /**
   * Resolves a registered native IID through the ClassInfo interface table and exposure chain of the class's nearest
   * declared class: a class with no define of its own answers as its nearest declared ancestor, as an unexposed C++
   * subclass inherits ClassType() and the virtual QueryInterface.
   *
   * Carbon: BlueClasses::QueryThisInterface (blueexposure/BlueClasses.cpp:376-400).
   *
   * @param {Function} Constructor The instance constructor.
   * @param {string} name The interface name.
   * @param {?Function} [Required=null] The exact registration owner, when required.
   * @returns {boolean} Whether the native table maps the interface.
   */
  static _mapsInterface(Constructor, name, Required = null)
  {
    if (Required !== null && getRegisteredConstructor(name) !== Required) return false;
    for (let current = Constructor; typeof current === "function"; current = Object.getPrototypeOf(current))
    {
      const info = ClassInfo.getData(current);
      if (info !== null) return ClassInfo.ready(info).compiled.interfaces.has(name);
    }
    return false;
  }

  /**
   * Queries the declared native list contract without accepting array-shaped objects.
   * @param {*} value The possible list.
   * @returns {boolean} Whether its native table maps IList.
   */
  static _isList(value)
  {
    return value !== null && typeof value === "object" && Copier._mapsInterface(value.constructor, "IList");
  }

  /**
   * Adapts native template-class equality for an explicitly configured list.
   * Constructor and ItemType/IID identity, optional CLSID and list-operation
   * flags must agree; observer ownership is deliberately not copied.
   * Only the source's mapped custom-assignment contract supplies the operation.
   * @param {object} source The source list.
   * @param {?object} dest The existing destination list.
   * @returns {boolean} Whether both list configurations agree.
   */
  static _sameListType(source, dest)
  {
    if (!Copier._isList(source) || !Copier._isList(dest)
      || source.constructor !== dest.constructor
      || !Copier._mapsInterface(source.constructor, "ICopierCustomAssignment", ICopierCustomAssignment)) return false;
    const sourceInfo = {};
    const destInfo = {};
    source.GetInfo(sourceInfo);
    dest.GetInfo(destInfo);
    return sourceInfo.iid === destInfo.iid && sourceInfo.clsid === destInfo.clsid
      && sourceInfo.listOps === destInfo.listOps;
  }

  /**
   * Resolves a stored member's JavaScript equivalent of its native offset (`BLUEMAPMEMBEROFFSET`): the row's key,
   * and its element when the row names one (`index` 0 or more). A row read through an accessor (`role` "property":
   * an attribute over an accessor path; `_CopyToInternal` leaves Carbon's properties out) resolves to that accessor.
   *
   * @param {object} instance The source or destination.
   * @param {import("./VarEntry.js").VarEntry} member The member's row.
   * @returns {{target: object, key: (string|number), value: *}} The slot and its value.
   */
  static _memberStorage(instance, member)
  {
    if (member.role === "property" && typeof member.key === "string" && member.key)
    {
      return { target: instance, key: member.key, value: instance[member.key] };
    }
    if (member.role !== "member" || typeof member.key !== "string" || !member.key)
    {
      throw new TypeError("Copier storage requires a canonical member and JavaScript key.");
    }
    let target = instance;
    let key = member.key;
    let value = Copier._dataValue(target, key);
    if (member.index >= 0)
    {
      if (!Number.isInteger(member.index))
      {
        throw new TypeError(`Copier member ${member.name} has an invalid storage index.`);
      }
      if (!Array.isArray(value) && !(ArrayBuffer.isView(value) && !(value instanceof DataView)))
      {
        throw new TypeError(`Copier member ${member.name} requires existing indexed storage.`);
      }
      if (member.index >= value.length)
      {
        throw new RangeError(`Copier member ${member.name} exceeds its indexed storage length.`);
      }
      target = value;
      key = member.index;
      value = Copier._dataValue(target, key);
    }
    return { target, key, value };
  }

  /**
   * Reads data through the prototype chain without executing an accessor.
   * @param {object} target The storage holder.
   * @param {string|number} key The storage key.
   * @returns {*} The stored value, or undefined when absent.
   */
  static _dataValue(target, key)
  {
    for (let current = target; current !== null; current = Object.getPrototypeOf(current))
    {
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (!descriptor) continue;
      if (!Object.hasOwn(descriptor, "value"))
      {
        throw new TypeError(`Copier storage ${String(key)} is an accessor; declare its backing key.`);
      }
      return descriptor.value;
    }
    return undefined;
  }

  /**
   * Copier.cpp:171-181 skips equal storage bytes, not BlueVariable.AreEqual's tolerant numeric comparison.
   * @adapted JavaScript scalars use exact stored values and references use identity; typed buffers compare bytes.
   *   JS strings have no separately observable allocation address, and embedded empty containers retain the port's
   *   empty-storage equivalence. CHARARRAY compares its string prefix through the first NUL.
   * @param {object} entry The row.
   * @param {*} from Source storage.
   * @param {*} to Destination storage.
   * @returns {boolean} Whether the stored representation is unchanged.
   */
  static _isUnchanged(entry, from, to)
  {
    if (Object.is(from, to)) return true;
    if (from === null || to === null) return false;
    if (entry.type === VARTYPE.FLOAT) return Object.is(Math.fround(from), Math.fround(to));
    if (entry.type === VARTYPE.CHARARRAY)
      return from.split("\0", 1)[0] === to.split("\0", 1)[0];
    if (ArrayBuffer.isView(from) && ArrayBuffer.isView(to))
    {
      if (from.byteLength !== to.byteLength) return false;
      const a = new Uint8Array(from.buffer, from.byteOffset, from.byteLength); // alloc: view of source bytes.
      const b = new Uint8Array(to.buffer, to.byteOffset, to.byteLength); // alloc: view of destination bytes.
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    }
    if (entry.type === VARTYPE.IROOT && from !== null && to !== null)
    {
      if (entry.collection === "list") return from.length === 0 && to.length === 0;
    }
    return false;
  }
}

be.define({ name: "Copier", inherit: [ ICopier ], interfaces: [ ICopier ] })(Copier);
