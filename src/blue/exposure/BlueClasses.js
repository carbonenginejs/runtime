// Source: blueexposure/BlueClasses.h
// Source: blueexposure/BlueClasses.cpp
// Source: blueexposure/include/BlueTypes.h:409-419 (Be::ClassRegistration)
// Source: blueexposure/include/Find.h, blueexposure/Find.cpp (the Find functions, as statics)
import { exposure as be } from "#be";
//
// The registry behind `blue.classes` (`BeClasses`).
//
// The classes/registry leaf owns complete registration records for every
// BlueClasses instance and for each class define. Class metadata remains ClassInfo's;
// registering or removing a name never creates or discards that metadata.
// The first registration wins, and replacement requires explicit removal.
//
// It answers truthfully
// before anything is composed - an empty registry finds nothing, which is what
// Carbon returns for a class nobody registered - so the slot holds this class
// directly rather than a throwing interface.
//
// A REGISTRATION IS { name, type, createFn, flags }. `type`, `createFn` and
// `flags` are Carbon's `mType`, `mCreateFn` and `mFlags`. In JavaScript a
// class is its own type information, so `type` is the constructor itself:
// `GetClassRegistration("X").type` is how a caller reaches a class's statics
// or subclasses it without importing it. `name` is the class name Carbon's
// `ClassInfo` carries; it is given explicitly and never read from
// `type.name`, because a minifier renames classes and the lookup would
// then silently miss in production.
//
// A CLASS ID IS THE CLASS NAME. Carbon's `Be::Clsid` is a GUID paired with a
// module and name, and `FindClsid` already ignores the module ("we don't allow
// name clashes between modules", BlueClasses.cpp:340-343). With no GUIDs to
// carry, the name is the only identity there is.
//
// Source: blueexposure/BlueClasses_Blue.cpp:311-444 (the Python exposure:
// GetClassTypes, LiveCount, LockCount, GetWrapperList, LiveList,
// ProcessAllPendingDeletes, Copy, Find, GetTypeInfo, GetPersistedClassesReport),
// blueexposure/TypeInfo.cpp:66-190 (PyGetTypeInfo), blueexposure/Find.cpp:147-246
// (FindSingle, PyFindImpl).
import { createInstance, unregisterClass, getClassRegistration, getClassRegistrations, getRegisteredConstructor, BeClasses, setBeClasses } from "./registry.js";
import { meta, type } from "#schema";
import { setSettingValue } from "./meta.js";
import { IBlueClasses } from "./interfaces/IBlueClasses.js";
import { BlueRttiType } from "./BlueRttiType.js";
import { Copier } from "./Copier.js";
import { CjsBlueClassesGraph } from "./CjsBlueClassesGraph.js";
import { ClassInfo } from "./ClassInfo.js";
import { BlueMemberIterator } from "./BlueMemberIterator.js";
import { beMapMemberOffset } from "./blueUtil.js";
import { EDITFLAGS, VARTYPE } from "./consts/index.js";
import * as CcpLog from "#logging";


/** `BlueClasses` - the class registry `blue.classes` holds, per blueexposure/BlueClasses.cpp.
 *
 * Carbon: BlueClasses (blueexposure/BlueClasses.h:23)
 */
export class BlueClasses extends IBlueClasses
{

  /**
   * Ours: the graph root's values doors. Not exposed.
   *
   * @type {CjsBlueClassesGraph}
   */
  graph = new CjsBlueClassesGraph();

  /**
   * Register every entry of a table (BlueClasses.cpp:296-302).
   *
   * @adapted Carbon walks a null-terminated array; JavaScript takes any iterable of
   *   registrations.
   * @param {Array<{name: string, type: Function, createFn?: Function, flags?: number}>} table Registrations.
   */
  RegisterClasses(table)
  {
    for (const registration of table)
    {
      this._RegisterSingleClass(registration);
    }
  }

  /**
   * `RegisterClasses( std::vector<Be::ClassRegistration>& table )`: register
   * every entry of a vector (BlueClasses.cpp:314-320).
   *
   * @implemented
   * @param {Array<{name: string, type: Function, createFn?: Function, flags?: number}>} table Registrations.
   * @returns {void} Nothing: it returns the result of `RegisterClasses`, which has none.
   */
  RegisterClasses__Vector(table)
  {
    // Carbon (BlueClasses.cpp:296-320): both overloads register each entry; a JS array carries its length.
    return this.RegisterClasses(table);
  }

  /**
   * Remove every entry of a table (BlueClasses.cpp:304-310, 282-294).
   *
   * @implemented
   * @param {Array<{name: string}>} table Registrations to remove.
   */
  UnregisterClasses(table)
  {
    for (const registration of table)
    {
      this._UnregisterSingleClass(registration);
    }
  }

  /**
   * `UnregisterClasses( std::vector<Be::ClassRegistration>& table )`: remove
   * every entry of a vector (BlueClasses.cpp:323-329).
   *
   * @implemented
   * @param {Array<{name: string}>} table Registrations to remove.
   * @returns {void} Nothing: it returns the result of `UnregisterClasses`, which has none.
   */
  UnregisterClasses__Vector(table)
  {
    // Carbon (BlueClasses.cpp:305-329): both overloads remove each entry; a JS array carries its length.
    return this.UnregisterClasses(table);
  }

  /**
   * A copy of the shared registration, or null (BlueClasses.cpp:331-336).
   * Changing this returned record does not mutate the registered entry.
   *
   * @adapted A class id is the class name: there are no GUIDs to carry, and Carbon already
   *   forbids name clashes between modules.
   * @param {string} clsid Class id, which is the class name.
   * @returns {{name: string, type: Function, createFn: Function, flags: number}|null} Registration.
   */
  GetClassRegistration(clsid)
  {
    return this._GetClassRegImpl(clsid);
  }

  /**
   * `FindClsid( const char* name )`: the class id registered under a name, or
   * null (BlueClasses.cpp:355-364).
   *
   * @adapted the id is the class name; the registered spelling is returned
   *   where Carbon returns a pointer to the registered `Be::Clsid`.
   * @param {string} name Class name.
   * @returns {string|null} Class id.
   */
  FindClsid(name)
  {
    const registration = getClassRegistration(name);
    return registration === null ? null : registration.name;
  }

  /**
   * `FindClsid( Be::Clsid& clsid, const char* module, const char* name )`: the
   * class id registered under a module and name, or null
   * (BlueClasses.cpp:338-353). Carbon writes the id to its `clsid` output
   * parameter and returns whether it found one; the output parameter is the
   * return value here, and null is Carbon's false.
   *
   * @adapted the id is the class name, as in `FindClsid(name)`.
   * @param {string} _module Module name; Carbon ignores it.
   * @param {string} name Class name.
   * @returns {string|null} Class id.
   */
  FindClsid__Module(_module, name)
  {
    // Carbon (BlueClasses.cpp:340-345): the module is ignored and the name looked up, as FindClsid(name).
    return this.FindClsid(name);
  }

  /**
   * A new instance of the class with this id, or null (BlueClasses.cpp:429-445).
   *
   * @adapted Carbon returns bool and writes the instance through ppv after a QueryInterface
   *   for riid; JavaScript returns the instance or null, with no interface id to query.
   * @param {string} clsid Class id, which is the class name.
   * @returns {object|null} New instance.
   */
  CreateInstance(clsid)
  {
    return createInstance(clsid);
  }

  /**
   * A new instance of the class registered under a name, or null (BlueClasses.cpp:448-464).
   *
   * @adapted Carbon returns bool and writes the instance through ppv after a QueryInterface
   *   for riid; JavaScript returns the instance or null, with no interface id to query.
   * @param {string} className Class name.
   * @returns {object|null} New instance.
   */
  CreateInstanceFromName(className)
  {
    // Carbon (BlueClasses.cpp:448-464) looks the name up itself; a class id is the name here, so CreateInstance answers.
    return this.CreateInstance(className);
  }

  /**
   * `QueryThisInterface( pThis, riid, ppv, type, options = BEQI_NONE )`: the
   * object when `type`'s exposure table maps the interface, otherwise null
   * (BlueClasses.cpp:376-415). The table is the class's own entries followed by
   * each `chainTo` parent's, which is the order Carbon walks
   * `mParentClassInfo`. A miss is logged unless `BEQI_SILENT` is set, and
   * only when a type was given, as Carbon logs only for a non-null `type`.
   *
   * @adapted Carbon writes the offset-adjusted pointer to its `ppv` output
   *   parameter and returns bool; the output parameter is the return value
   *   here, and JavaScript has no offsets, so it is `self` or null. `type` is
   *   the class itself, a JavaScript class being its own type information. The
   *   log names the class without Carbon's module prefix, which JavaScript
   *   classes do not carry. The graph compiles table/chain membership into a flat set of IID names; Carbon's
   *   identity compare is the asked class being the record ClassInfo keeps under its name, so a second class
   *   defined under a taken name is refused. A class with no define of its own answers
   *   as its nearest declared ancestor, as an unexposed C++ subclass inherits ClassType() and the virtual
   *   QueryInterface; a class with its own define answers with its own table only.
   * @param {object} self The object to query.
   * @param {Function} riid The interface or class to ask for.
   * @param {Function|null} type The class whose exposure table is walked, usually `self.constructor`.
   * @param {number} [options=BEQI_NONE] `BLUEQIOPT` flags.
   * @returns {object|null} `self`, or null.
   */
  QueryThisInterface(self, riid, type, options = BlueClasses.BLUEQIOPT.BEQI_NONE)
  {
    const info = ClassInfo.getData(riid), typeInfo = ClassInfo.findNearest(type);
    if (typeInfo !== null && info !== null && ClassInfo.getData(info.classId) === info
      && typeInfo.compiled.interfaces.has(info.classId)) return self;
    if (type && (options & BlueClasses.BLUEQIOPT.BEQI_SILENT) === 0)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Interface %s not found on class %s",
        info === null ? null : info.classId, typeInfo === null ? null : typeInfo.classId);
    }
    return null;
  }

  /**
   * C++ `dynamic_cast<Contract*>( value )`: the value when its class is `Contract` or has it among its C++ bases,
   * otherwise null. The bases are the class record's C++ base list (the define's `inherit`), in order; a class with
   * no record of its own answers with its nearest recorded ancestor's, as an unexposed C++ subclass keeps its parent's
   * bases. A value whose class has no record in its ancestry is no Blue object and answers null.
   *
   * Not `QueryThisInterface`, which asks the exposure's interface table.
   *
   * @adapted JavaScript's `instanceof` cannot see a second C++ base, so the record's base list answers what `instanceof` cannot.
   * @param {*} value The value to cast.
   * @param {Function} Contract The class to cast to.
   * @returns {*} The value on a match, otherwise null.
   */
  DynamicCast(value, Contract)
  {
    if (value === null || value === undefined) return null;
    if (typeof Contract !== "function" || !Contract.prototype)
      throw new TypeError("BlueClasses.DynamicCast requires a contract class.");
    // The JavaScript chain is the first C++ base's.
    if (value instanceof Contract) return value;

    const info = ClassInfo.findNearest(value.constructor);
    return info !== null && info.compiled.bases.includes(Contract) ? value : null;
  }

  /**
   * `CopyTo( source, dest )`: `CopyTo__Callbacks` with Carbon's default
   * callbacks and contexts, all null (IBlueClasses.h:72-79).
   *
   * @implemented
   * @param {object} source The object to copy.
   * @param {object|null} dest An existing object of the same class, which is filled and returned, or null for a new one.
   * @returns {object|null} The destination, or null when the copy failed.
   */
  CopyTo(source, dest)
  {
    // Carbon (IBlueClasses.h:72-79): copyOverride, overrideContext, postCopy and postCopyContext default to nullptr.
    return this.CopyTo__Callbacks(source, dest, null, null, null, null);
  }

  /**
   * `CopyTo( source, dest, copyOverride, overrideContext, postCopy, postCopyContext )`:
   * copies `source` into `dest`, or into a new instance of its class when
   * `dest` is null, through a fresh Copier given both callbacks and their
   * contexts (BlueClasses.cpp:498-510).
   *
   * @adapted Carbon returns bool and writes the destination to its `dest`
   *   output parameter; the output parameter is the return value here, the
   *   destination or null.
   * @param {object} source The object to copy.
   * @param {object|null} dest An existing object of the same class, which is filled and returned, or null for a new one.
   * @param {Function|null} [copyOverride=null] See `Copier.SetCopyOverrideCallback`.
   * @param {*} [overrideContext=null] Passed to `copyOverride` as its last argument.
   * @param {Function|null} [postCopy=null] See `Copier.SetPostCopyCallback`.
   * @param {*} [postCopyContext=null] Passed to `postCopy` as its last argument.
   * @returns {object|null} The destination, or null when the copy failed.
   */
  CopyTo__Callbacks(source, dest, copyOverride = null, overrideContext = null, postCopy = null, postCopyContext = null)
  {
    const copier = new Copier();
    copier.SetCopyOverrideCallback(copyOverride, overrideContext);
    copier.SetPostCopyCallback(postCopy, postCopyContext);
    return copier.CopyTo(source, dest);
  }

  /**
   * Copies preserving topology, through a fresh Copier (BlueClasses.cpp:512-516).
   *
   * @adapted Carbon returns bool and writes the destination to its `dest`
   *   output parameter; the output parameter is the return value here, the
   *   destination or null.
   * @param {object} source The object to copy.
   * @param {object|null} dest An existing object of the same class, which is filled and returned, or null for a new one.
   * @returns {object|null} The destination, or null when the copy failed.
   */
  CloneTo(source, dest)
  {
    return new Copier().CloneTo(source, dest);
  }

  /**
   * `GetRtti( const Be::ClassInfo *ci )` (BlueClasses.cpp:586-593): the
   * class's run-time type information view, built on the first request
   * and kept on the class info. The view reads its current canonical rows.
   *
   * @implemented
   * @param {import("./ClassInfo.js").ClassInfo} ci The class information, from `ClassInfo.exposeToBlue(Class)`.
   * @returns {BlueRttiType} The class's RTTI.
   */
  GetRtti(ci)
  {
    return ci.rtti ? ci.rtti : (ci.rtti = new BlueRttiType(ci));
  }

  /**
   * `GetClassTypes` - Blue's `PyGetClassTypes` (BlueClasses_Blue.cpp:84-114):
   * the type info of every registered class, in registration order.
   *
   * @adapted a module name throws rather than filtering, because a JavaScript registration carries no module (see FindClsid)
   * @param {string|null} [moduleName=null] Carbon's optional module filter.
   * @returns {Array<Array<object>>} One GetTypeInfo record per class.
   * @throws {TypeError} When a module name is given.
   */
  GetClassTypes(moduleName = null)
  {
    if (moduleName !== null)
    {
      throw new TypeError("GetClassTypes: registrations carry no module, so a module filter cannot be applied.");
    }
    return getClassRegistrations().map(registration => BlueClasses._typeInfo(registration.type, 0));
  }

  /**
   * `LiveCount` (BlueClasses_Blue.cpp:162-184): live instances per class.
   *
   * @notSupported Carbon counts construction and destruction in each
   *   ClassInfo. JavaScript objects are released by the garbage collector, which
   *   reports neither, so no count exists.
   * @returns {never}
   * @throws {Error} Always.
   */
  LiveCount()
  {
    throw new Error("LiveCount: JavaScript garbage collection does not report object lifetimes, so live counts are not kept.");
  }

  /**
   * `LockCount` (BlueClasses_Blue.cpp:187-207): reference locks per class.
   *
   * @notSupported JavaScript has no reference counts (see IRoot).
   * @returns {never}
   * @throws {Error} Always.
   */
  LockCount()
  {
    throw new Error("LockCount: JavaScript objects carry no reference counts.");
  }

  /**
   * `GetWrapperList` (BlueClasses_Blue.cpp:232-239, row :350-354): every Blue object wrapped for Python. Carbon's
   * body is `return BlueWrapper::GetWrapperList()` (BluePyWrap.cpp:245-261).
   *
   * @notImplemented BlueWrapper.getWrapperList keeps no set of live wrappers yet, so this throws.
   *   Delegating needs BlueWrapper imported here, and BlueWrapper reads BlueClasses while it loads (BlueWrapper.js:38):
   *   resolve that cycle when the list is ported.
   * @returns {never}
   * @throws {Error} Always.
   */
  GetWrapperList()
  {
    throw new Error("GetWrapperList: BlueWrapper keeps no set of live wrappers yet.");
  }

  /**
   * `LiveList` (BlueClasses_Blue.cpp:116-160, `BLUE_LIVELIST_ENABLED` builds
   * only): live and lock counts per class and per tracked instance.
   *
   * Not used: live-object enumeration is a `BLUE_LIVELIST_ENABLED` debugging aid, and it reports
   * LiveCount's and LockCount's numbers, which JavaScript does not keep.
   *
   * @notUsed
   * @returns {never}
   * @throws {Error} Always.
   */
  LiveList()
  {
    throw new Error("LiveList: JavaScript keeps no live or lock counts.");
  }

  /**
   * `ProcessAllPendingDeletes` (BlueClasses.cpp:549-560): ends every pending
   * delete, with no time limit.
   *
   * @adapted the pending objects are the desMan's, so this runs its
   *   ProcessAllPendingDeletes, which walks the claims before each pass, as
   *   JavaScript has no reference count to say nothing holds an object.
   * @returns {void}
   */
  ProcessAllPendingDeletes()
  {
    this.graph.desMan.ProcessAllPendingDeletes();
  }

  /**
   * `m_maxTimeForPendingDeletes( 1.0f )` (BlueClasses.cpp:241) [READWRITE]: the milliseconds a frame spends ending
   * pending deletes. Reading gives the desMan's, which ends them here (`CjsBlueDesMan.maxTimeForPendingDeletes`);
   * writing sets it at once, as Carbon's row does, and in the setting `desManMaxTimeForPendingDeletes`, in the same
   * milliseconds, which the scheduler gives the desMan each Tick, so the value stays.
   *
   * @adapted the desMan holds the value, so this reads the desMan's
   * @returns {number} Milliseconds.
   */
  get maxTimeForPendingDeletes()
  {
    return this.graph.desMan.maxTimeForPendingDeletes;
  }

  /**
   * Sets `maxTimeForPendingDeletes`.
   *
   * @adapted the scheduler writes the desMan's value each Tick from its setting, so this writes the setting too
   * @param {number} value Milliseconds.
   */
  set maxTimeForPendingDeletes(value)
  {
    setSettingValue("desManMaxTimeForPendingDeletes", value);
    this.graph.desMan.maxTimeForPendingDeletes = value;
  }

  /**
   * `m_maxPendingDeletes( 10000 )` (BlueClasses.cpp:242) [READWRITE]: above this many waiting, a frame keeps ending
   * past its time; held by the desMan (`CjsBlueDesMan.maxPendingDeletes`).
   *
   * @adapted the desMan holds the value, so this reads the desMan's
   * @returns {number} The count.
   */
  get maxPendingDeletes()
  {
    return this.graph.desMan.maxPendingDeletes;
  }

  /**
   * Sets `maxPendingDeletes`.
   *
   * @adapted the desMan holds the value, so this writes the desMan's
   * @param {number} value The count.
   */
  set maxPendingDeletes(value)
  {
    this.graph.desMan.maxPendingDeletes = value;
  }

  /**
   * `SetPendingDeletesEnabled` (BlueClasses.cpp:563-566): whether objects end at the end of the frame rather than at
   * once.
   *
   * @adapted JavaScript has no reference count to tell that nothing else uses an object, so deletion always waits for the claims walk
   * @param {boolean} _b Ignored.
   * @returns {void}
   */
  SetPendingDeletesEnabled(_b)
  {
  }

  /**
   * `IsPendingDeletesEnabled` (BlueClasses.cpp:568-571): true, as deletion always waits.
   *
   * @adapted JavaScript has no reference count to tell that nothing else uses an object, so deletion always waits for the claims walk
   * @returns {boolean} True.
   */
  IsPendingDeletesEnabled()
  {
    return true;
  }

  /**
   * Blue's `pendingDeletesEnabled` property (BlueClasses_Blue.cpp:391-398), over IsPendingDeletesEnabled and
   * SetPendingDeletesEnabled.
   *
   * @implemented
   * @returns {boolean} True.
   */
  get pendingDeletesEnabled()
  {
    return this.IsPendingDeletesEnabled();
  }

  /**
   * Sets `pendingDeletesEnabled` through SetPendingDeletesEnabled.
   *
   * @implemented
   * @param {boolean} value Ignored, as SetPendingDeletesEnabled ignores it.
   */
  set pendingDeletesEnabled(value)
  {
    this.SetPendingDeletesEnabled(value);
  }

  /**
   * `Copy` - Blue's `PyCopy` (BlueClasses_Blue.cpp:219-240): a copy of an
   * object through its persisted members, by `CopyTo`.
   *
   * @implemented
   * @param {object} src The object to copy.
   * @returns {object} The copy.
   * @throws {TypeError} When `src` is not an object, Carbon's "Value is not a Blue object".
   * @throws {Error} When the copy fails, Carbon's "Couldn't copy object".
   */
  Copy(src)
  {
    if (src === null || typeof src !== "object") throw new TypeError("Value is not a Blue object");

    const dst = this.CopyTo(src, null);
    if (!dst) throw new Error("Couldn't copy object");
    return dst;
  }

  /**
   * `Find` - Blue's `PyFind` -> `PyFindImpl` -> `FindSingle`
   * (BlueClasses_Blue.cpp:242-264, Find.cpp:193-246, 313-349): every object
   * below `obj`, itself included, whose class or a class its exposure chains to
   * is one of `className`. Only persisted members are followed. `maxLevel` stops
   * the descent at that depth; `prune` does not look below a match. Results are
   * in Carbon's stack order.
   *
   * @adapted a class id is `module.Name` as Carbon requires
   *   (`Clsid::InitFromString`, BlueTypes.cpp:55-80), but the module is ignored,
   *   as FindClsid ignores it; JavaScript registrations carry none.
   * @param {object} obj Root object.
   * @param {string|string[]} className Class id or ids, e.g. "trinity.Tr2Effect".
   * @param {number} [maxLevel=-1] Maximum depth; negative is unlimited.
   * @param {boolean} [prune=false] Do not look below a match.
   * @returns {object[]} The matching objects.
   * @throws {TypeError} When obj is not an object, or a class id has no module part.
   */
  Find(obj, className, maxLevel = -1, prune = false)
  {
    if (obj === null || typeof obj !== "object") throw new TypeError("First argument is not a Blue object");

    const names = (Array.isArray(className) ? className : [ className ]).map(id =>
    {
      if (typeof id !== "string") throw new TypeError("first argument must be string or sequence of strings");
      const dot = id.indexOf(".");
      if (dot < 0) throw new TypeError(`Cannot convert "${id}" to a valid class id`);
      return id.slice(dot + 1);
    });

    const result = [];
    const stack = [ { obj, level: 0 } ];
    const seen = new Set();
    while (stack.length)
    {
      const e = stack.pop();
      if (seen.has(e.obj)) continue;
      seen.add(e.obj);

      if (BlueClasses._isMatch(e.obj, names))
      {
        result.push(e.obj);
        if (prune) continue;
      }

      if (maxLevel >= 0 && e.level >= maxLevel) continue;

      const level = e.level + 1;
      BlueClasses.EnumerateChildren(
        e.obj,
        child => stack.push({ obj: child, level }),
        child => stack.push({ obj: child, level }),
        child => stack.push({ obj: child, level }),
        // Carbon's own PERSIST bit (Find.cpp:243): a Carbon READ row that our values path persists is not followed.
        row => (row.editFlags & EDITFLAGS.PERSIST) !== 0
      );
    }
    return result;
  }

  /**
   * `GetTypeInfo` - Blue's `PyTypeInfo` -> `PyGetTypeInfo`
   * (BlueClasses_Blue.cpp:266-280, TypeInfo.cpp:66-190): four records, the
   * class, its interfaces, its members and its methods.
   *
   * @adapted `module` is empty and
   *   `autovar` is 0: registrations carry no module, and JavaScript objects
   *   have no IRoot flags. Method documentation and `signatures` are empty: no
   *   docstrings or signatures are kept.
   * @param {object} obj The object.
   * @returns {Array<object>} `[classInfo, interfaces, members, methods]`.
   * @throws {TypeError} When obj is not an object, Carbon's "Value is not a Blue object".
   */
  GetTypeInfo(obj)
  {
    if (obj === null || typeof obj !== "object") throw new TypeError("Value is not a Blue object");
    return BlueClasses._typeInfo(obj.constructor, 0);
  }

  /**
   * `GetPersistedClassesReport` (BlueClasses.cpp:607-669): every class with a
   * persisted member, sorted by name, listing each persisted member and its type.
   * Float, double and integer arrays also list their element counts.
   *
   * @adapted Registration aliases retain their registered names; Carbon writes each ClassInfo class ID.
   * @returns {string} The report.
   */
  GetPersistedClassesReport()
  {
    const classes = [];
    for (const registration of getClassRegistrations())
    {
      const ci = registration.classInfo;
      if (!BlueMemberIterator.create__ClassInfo(ci).Eof()) classes.push({ name: registration.name, ci });
    }
    classes.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    let result = "";
    for (const { name, ci } of classes)
    {
      result += `${name}:\n`;
      const members = BlueMemberIterator.create__ClassInfo(ci);
      for (; !members.Eof(); members.Next())
      {
        const row = members.Entry();
        result += `-   ${row.name}:\n    -   ${row.type}\n`;
        switch (row.type)
        {
          case VARTYPE.FLOATARRAY: result += `    -   ${row.GetFloatArraySize()}\n`; break;
          case VARTYPE.DOUBLEARRAY: result += `    -   ${row.GetDoubleArraySize()}\n`; break;
          case VARTYPE.INTARRAY: result += `    -   ${row.GetIntArraySize()}\n`; break;
        }
      }
    }
    return result;
  }

  /**
   * `RegisterSingleClass( cr )` (protected, BlueClasses.cpp:266-280):
   * registers one entry, refusing a name already taken; Carbon logs
   * "Class %s.%s is already registered!" and keeps the first.
   *
   * @adapted Carbon inserts into its own `m_classes` and `m_classesByName`
   *   maps keyed by `Be::Clsid`. Here a class id is its name, and the table is
   *   the registry leaf's (`classes/registry.js`), so declarations can register
   *   before the registry instance exists; `registerClassInfo` adds the ClassInfo and `registerClass` does the check, the
   *   log and the insert.
   * @param {{name: string, type: Function, createFn?: Function, flags?: number}} registration
   *   The entry: its name, its class, an optional factory and its
   *   `Be::ClassRegistration::Flags`.
   * @returns {void}
   */
  _RegisterSingleClass(registration)
  {
    ClassInfo.registerClassInfo(registration);
  }

  /**
   * `UnregisterSingleClass( cr )` (private, BlueClasses.cpp:282-294): removes one entry from both tables.
   *
   * @adapted the table is the registry leaf's, keyed by name (see _RegisterSingleClass); Carbon's check that the name is
   *   registered is a CCP_ASSERT_M, compiled out of the release build
   * @param {{name: string}} registration The entry.
   * @returns {void}
   */
  _UnregisterSingleClass(registration)
  {
    unregisterClass(registration.name);
  }

  /**
   * `GetClassRegImpl( clsid )` (private, BlueClasses.cpp:366-374): the registration under a class id, or null.
   *
   * @adapted a class id is the class name, and the registration is a copy from the registry leaf (see
   *   GetClassRegistration)
   * @param {string} clsid Class id, which is the class name.
   * @returns {{name: string, type: Function, createFn: Function, flags: number}|null} Registration.
   */
  _GetClassRegImpl(clsid)
  {
    return getClassRegistration(clsid);
  }

  /**
   * `BlueClasses::Initialize()` (BlueClasses.cpp:257-264): makes the one
   * registry `BeClasses`. Carbon's instance is a function static, so a
   * second call keeps it; so does this.
   *
   * @adapted Carbon also records the main thread's id here; JavaScript runs
   *   Blue on one thread, so there is none to record.
   * @returns {boolean} True.
   */
  static initialize()
  {
    if (!BeClasses) setBeClasses(new BlueClasses());
    return true;
  }

  /**
   * `IsMatch( IRoot*, const idvector_t& )` (Find.cpp:147-156): the object's
   * class, or any class its exposure chains to, has one of the names.
   *
   * @param {object} obj The object.
   * @param {string[]} names Class names.
   * @returns {boolean} Whether it matches.
   */
  static _isMatch(obj, names)
  {
    for (let type = ClassInfo.exposeToBlue(obj.constructor); type !== null; type = type.parentClassInfo)
    {
      if (names.includes(type.classId)) return true;
    }
    return false;
  }

  /**
   * `PyGetTypeInfo` (TypeInfo.cpp:66-190) for a class: a projection of its
   * ClassInfo and each one along `mParentClassInfo`. Every row is written into
   * the members dict by name, so a repeated name holds the last row written, at
   * the place of its first (TypeInfo.cpp:108-160).
   *
   * @implemented
   * @param {Function} Constructor The class.
   * @param {number} flags IRoot flags; only the autovar bit is read.
   * @returns {Array<object>} `[classInfo, interfaces, members, methods]`.
   */
  static _typeInfo(Constructor, flags)
  {
    // An object's ClassType() is virtual (BlueClasses_Blue.cpp:304): an unexposed subclass answers as its nearest
    // exposed ancestor.
    const ci = ClassInfo.exposeToBlue(Constructor);
    const classInfo = {
      module: "",
      classname: ci.classId,
      // Carbon's EXPOSURE_BEGIN doc string is a separate question; our class prose lives in the JSDoc.
      description: "",
      autovar: flags & 0x1 ? 1 : 0,
      signatures: {}
    };

    const interfaces = {};
    // Project the qualified IID names already compiled from the exposure tables and their chain.
    for (const name of ci.compiled.interfaces) interfaces[name] = 0;

    // TypeInfo.cpp:118-148 walks mMemberTable up mParentClassInfo.
    const members = {};
    for (let level = ci; level; level = level.parentClassInfo)
    {
      for (const row of level.memberTable)
      {
        // PyGetTypeInfo lists what Carbon's EXPOSURE table holds; our own rows are not in it.
        if (row.origin !== ClassInfo.Origin.BLUE) continue;
        members[row.name] = {
          type: row.type,
          iid_name: row.iid ?? "",
          iid_ver: 0,
          description: row.description,
          editflags: row.editFlags,
          min: null,
          max: null,
          // PyGetChooserInfo (TypeInfo.cpp:28-68) reads mChooserTable whatever the edit flags say.
          choosers: row.chooserTable
        };
      }
    }

    // The PyMethodDef table, which only the MAP_METHOD* macros fill (TypeInfo.cpp:155-160).
    const methods = {};
    for (const method of ci.pyMethodTable) if (method.origin === ClassInfo.Origin.BLUE) methods[method.name] = "";

    return [ classInfo, interfaces, members, methods ];
  }

  /**
   * `FindRoute` (Find.cpp:436-463): every route from one object to another.
   * Each route is a list of steps `[parent, type, key]`, type 0 for an
   * attribute (key = member name) and 1 for an index (key = index or map key).
   * Carbon's search marks each object seen once, so a node shared by two routes
   * yields only the first route through it.
   *
   * Carbon: Find (blueexposure/include/Find.h:61)
   *
   * @adapted a step into a collection item is the two steps Carbon would take,
   *   `[owner, 0, member]` then `[collection, 1, index]`, because a JavaScript
   *   collection is not a Blue object in the enumeration.
   * @param {object} from Start of the routes.
   * @param {object} to End of the routes.
   * @returns {Array<Array<Array<*>>>} Every route; `[[]]` when from is to.
   * @throws {Error} When either argument is null, as Carbon's ValueError.
   */
  static findRoute(from, to)
  {
    if (!from || !to) throw new Error("neither from nor to parameter can be None");

    const result = [];
    BlueClasses._enumerateRoutes(from, to, stack =>
    {
      result.push(BlueClasses._routeOf(stack));
      return true;
    });
    return result;
  }

  /**
   * `FindFirstRoute` - Blue's exposure is `PyFindFirstRoute`
   * (Find.cpp:466-504): the first route found from one object to another, in
   * FindRoute's step format.
   *
   * Not supported: Carbon's C++ overload filling a `std::vector<RouteStep>`
   * (Find.cpp:400-433) and the RouteStep class are not ported; nothing here
   * replays a route.
   *
   * Carbon: Find (blueexposure/include/Find.h:54)
   *
   * @adapted a step into a collection item is two steps, as in findRoute, because a JavaScript collection is not a Blue object in the enumeration
   * @param {object} from Start of the route.
   * @param {object} to End of the route.
   * @returns {Array<Array<*>>} The route; empty when from is to.
   * @throws {TypeError} When either argument is null.
   * @throws {Error} When no route exists, as Carbon's ValueError.
   */
  static findFirstRoute(from, to)
  {
    if (!from || !to) throw new TypeError("Argument 'from' or 'to' are not of type IRoot.");
    if (from === to) return [];

    let path = null;
    BlueClasses._enumerateRoutes(from, to, stack =>
    {
      path = BlueClasses._routeOf(stack);
      return false;
    });

    if (path) return path;
    throw new Error("No valid route found.");
  }

  /**
   * `FindAllReferences` (Find.cpp:551-599): every object in a tree, mapped to
   * the references that reach it, each `[parent, type, key]` as FindRoute's
   * steps.
   *
   * Carbon: Find (blueexposure/include/Find.h:63)
   *
   * @adapted Carbon returns a Python dict keyed by object; this returns a Map.
   *   A collection item's reference names its collection and index, as Carbon
   *   names the list object; the collection itself is not a key. The walk
   *   uses the five-callback `EnumerateChildren`, where Carbon uses the
   *   one-callback form (Find.cpp:578-596), because only it gives the collection.
   * @param {IRoot} root Root of the tree.
   * @returns {Map<object, Array<Array<*>>>} References per reached object.
   * @throws {TypeError} For a null root, which Carbon dereferences unchecked (Find.cpp:555), as EnumerateChildren does.
   */
  static findAllReferences(root)
  {
    const result = new Map();
    const record = (child, reference) =>
    {
      let found = result.get(child);
      if (!found)
      {
        found = [];
        result.set(child, found);
      }
      found.push(reference);
    };

    const stack = [ root ];
    const seen = new Set();
    while (stack.length)
    {
      const obj = stack.pop();
      if (seen.has(obj)) continue;
      seen.add(obj);

      BlueClasses.EnumerateChildren(
        obj,
        (child, _type, member) =>
        {
          stack.push(child);
          record(child, [ obj, 0, member.name ]);
        },
        (child, index, _member, collection) =>
        {
          stack.push(child);
          record(child, [ collection, 1, index ]);
        },
        (child, key, _member, map) =>
        {
          stack.push(child);
          record(child, [ map, 1, key ]);
        },
        () => true
      );
    }
    return result;
  }

  /**
   * `FindInterface` (Find.cpp:352-396): every object in an object's hierarchy
   * that maps the named interface, in Carbon's stack order.
   *
   * Carbon known defect CE-114, reproduced: `IsMatch( IRoot*, const Be::IID& )`
   * (Find.cpp:159-173) loops up `mParentClassInfo` but reads the concrete
   * class's `mInterfaceTable` on every pass, so an interface mapped only by a
   * chained parent never matches. Only the object's own table is tested here.
   *
   * Carbon: Find (blueexposure/include/Find.h:57)
   *
   * @adapted the table's entries are registered names, resolved through the registry.
   * @param {object|null} obj Root object.
   * @param {string} iidName Interface name.
   * @returns {object[]} Objects mapping the interface.
   */
  static findInterface(obj, iidName)
  {
    const result = [];
    if (!obj) return result;

    const Interface = getRegisteredConstructor(iidName);
    const stack = [ obj ];
    const seen = new Set();
    while (stack.length)
    {
      const current = stack.pop();
      if (seen.has(current)) continue;
      seen.add(current);

      if (Interface)
      {
        for (let Constructor = current.constructor; typeof Constructor === "function" && Constructor !== Function.prototype; Constructor = Object.getPrototypeOf(Constructor))
        {
          const record = ClassInfo._byType.get(Constructor);
          // A JavaScript subclass with no own table uses its native parent's; an own table never follows chainTo.
          if (record === undefined || !record.exposed || record.interfaceTable.length === 0) continue;
          if (record.interfaceTable.some(name => getRegisteredConstructor(name) === Interface)) result.push(current);
          break;
        }
      }

      BlueClasses.EnumerateChildren__OnChild(current, child => stack.push(child));
    }
    return result;
  }

  /**
   * `FindReference` (Find.cpp:507-548): whether one object is reachable from
   * another.
   *
   * Carbon: Find (blueexposure/include/Find.h:62)
   *
   * @implemented
   * @param {object|null} from Source object.
   * @param {object|null} to Destination object.
   * @returns {boolean} True when `to` is `from` or is referenced below it.
   */
  static findReference(from, to)
  {
    if (from === to) return true;
    if (!from || !to) return false;

    const stack = [ from ];
    const seen = new Set();
    while (stack.length)
    {
      const current = stack.pop();
      if (seen.has(current)) continue;
      seen.add(current);

      if (current === to) return true;

      BlueClasses.EnumerateChildren__OnChild(current, child => stack.push(child));
    }
    return false;
  }

  /**
   * `EnumerateChildren( obj, onAttribute, onListItem, onDictItem, filter )`: one object's children. Walks each
   * class's member table along `mParentClassInfo`, the object's class first; a member that holds an object and passes
   * `filter` gives its object to `onAttribute`, and a collection member gives each object it holds to `onListItem`
   * (list, array, set). A null member or item is skipped. `onDictItem` is Carbon's, for a dictionary's items; no member
   * holds a dictionary (no member type is a Map, a Set or a BlueDict), so it is not called.
   *
   * Carbon: EnumerateChildren (blueexposure/include/Find.h:67)
   *
   * @adapted Carbon reaches a list's items through the list object's own IList or IBlueDict interface
   *   (Find.h:95-135); a JavaScript collection is the member's storage, not an object reached as a child, so its items
   *   are given here, from the member that holds it, with the row and the collection. A walk rooted at a list or dictionary does not enumerate its items, where
   *   Carbon walks the object's interface table (Find.h:95-135). `type` is the class whose table holds the row; the
   *   offset is 0.
   * @param {object} obj Object whose immediate children are enumerated.
   * @param {function(object, Function, object, number): void} onAttribute Direct member child, its class, row and offset.
   * @param {function(object, number, object, (Array<*>|Set<*>)): void} onListItem List or set item, its index, row and collection.
   * @param {function(object, *, object, object): void} onDictItem A dictionary item, its key, row and dictionary: not called.
   * @param {function(object): boolean} filter Row test, given each member's row that holds objects.
   * @returns {void}
   * @throws {TypeError} For a null obj, which Carbon dereferences unchecked (`obj->ClassType()`, Find.h:72).
   * @throws {TypeError} For an object whose class has no record ("Missing class definition: Name.").
   */
  static EnumerateChildren(obj, onAttribute, onListItem, onDictItem, filter)
  {
    for (let type = ClassInfo.exposeToBlue(obj.constructor); type !== null; type = type.parentClassInfo)
    {
      for (const row of type.memberTable)
      {
        // Carbon's table holds only its own exposure; a row of ours (BLUE_IMPOSTER, CJS) is not in it.
        if (row.origin === ClassInfo.Origin.BLUE) BlueClasses._enumerateRow(obj, type, row, onAttribute, onListItem, onDictItem, filter);
      }
    }
  }

  /**
   * `EnumerateChildren( obj, onChild )`: every child, `onChild( child, row, 0 )` for a member and
   * `onChild( child, null, index )` for a collection item, with no filter.
   *
   * Carbon: EnumerateChildren (blueexposure/include/Find.h:140)
   *
   * @adapted a map item's index is its key, as `EnumerateChildren` gives it.
   * @param {object} obj Object whose immediate children are enumerated.
   * @param {function(object, ?object, *): void} onChild Receives the child, the member's row or null, and the index.
   * @returns {void}
   */
  static EnumerateChildren__OnChild(obj, onChild)
  {
    BlueClasses.EnumerateChildren(
      obj,
      (child, _type, row) => onChild(child, row, 0),
      (child, index) => onChild(child, null, index),
      (child, index) => onChild(child, null, index),
      () => true
    );
  }

  /**
   * One row of `EnumerateChildren`: the objects it holds (Find.h:78-92).
   *
   * @adapted Carbon takes a row with a size (`mSize`, which a property row lacks) whose type is IROOT or IROOTPTR; here
   *   that is a row without accessors and with an embed or ref edge. A raw struct and a structure list hold records,
   *   not objects, and an embedded member of no declared class is opaque storage: none is entered. An attribute is read
   *   through its key, a JavaScript getter included, which may throw. An unset member or slot is skipped like a null
   *   one: a C++ member always exists, a JavaScript field may not.
   * @param {object} obj The object holding the member.
   * @param {ClassInfo} type The class whose table holds the row.
   * @param {object} row The member's row.
   * @param {function(object, Function, object, number): void} onAttribute Direct member child.
   * @param {function(object, number, object, (Array<*>|Set<*>)): void} onListItem List or set item.
   * @param {function(object, *, object, object): void} onDictItem A dictionary item: not called.
   * @param {function(object): boolean} filter Row test.
   * @returns {void}
   */
  static _enumerateRow(obj, type, row, onAttribute, onListItem, onDictItem, filter)
  {
    const edge = row.edgeKind;
    if (row.isProperty || edge === null || edge === "weak" || row.type === VARTYPE.RAWSTRUCT
      || row.iid === "IBlueStructureList" || (edge === "embed" && row.edgeType.length === 0)) return;
    if (!filter(row)) return;

    // BLUEMAPMEMBEROFFSET (Find.h:80).
    const value = beMapMemberOffset(obj, row)[row.slot];
    if (value === null || typeof value !== "object") return;
    switch (row.collection)
    {
      case null:
        onAttribute(value, type.ctor, row, 0);
        return;

      case "list":
      case "array":
      {
        if (!Array.isArray(value)) return;
        for (let i = 0; i < value.length; i++)
        {
          const entry = Object.getOwnPropertyDescriptor(value, i);
          if (entry && entry.value !== null && typeof entry.value === "object") onListItem(entry.value, i, row, value);
        }
        return;
      }
    }
  }

  /**
   * `EnumerateRoutes` (Find.cpp:250-308): Carbon's depth-first route walk.
   * Entries keep their parent's stack index, so the stack itself is the route
   * when `to` is reached; the level comparison pops finished branches.
   *
   * @adapted the anonymous-namespace template becomes a private method; its
   *   stack entry type is one record shape.
   * @param {object} from Start object.
   * @param {object} to End object.
   * @param {function(object[]): boolean} operation Receives the stack at each
   *   arrival; false stops the walk.
   * @returns {void}
   */
  static _enumerateRoutes(from, to, operation)
  {
    const stack = [];
    if (from === to)
    {
      operation(stack);
      return;
    }

    const seen = new Set();
    stack.push({ obj: from, level: 0, parent: -1, member: null, index: 0, collection: null });
    let prevLevel = 0;

    while (stack.length)
    {
      const e = stack[stack.length - 1];
      if (e.level < prevLevel)
      {
        prevLevel = e.level;
        stack.pop();
        continue;
      }
      prevLevel = e.level + 1;

      const obj = e.obj;
      if (obj === to)
      {
        if (!operation(stack)) return;
      }
      else
      {
        if (seen.has(obj)) continue;
        seen.add(obj);

        const parent = stack.length - 1;
        const level = e.level + 1;
        BlueClasses.EnumerateChildren(
          obj,
          (child, _type, member) => stack.push({ obj: child, level, parent, member, index: 0, collection: null }),
          (child, index, member, collection) => stack.push({ obj: child, level, parent, member, index, collection }),
          (child, key, member, map) => stack.push({ obj: child, level, parent, member, index: key, collection: map }),
          () => true
        );
      }
    }
  }

  /**
   * The route a stack describes, as `GetPathItem` steps (Find.cpp:176-190).
   *
   * @param {object[]} stack EnumerateRoutes' stack at an arrival.
   * @returns {Array<Array<*>>} Steps from the start object.
   * @implemented
   */
  static _routeOf(stack)
  {
    const path = [];
    let idx = stack.length - 1;
    while (idx > 0)
    {
      const step = stack[idx];
      const parent = stack[step.parent].obj;
      if (step.collection) path.unshift([ parent, 0, step.member.name ], [ step.collection, 1, step.index ]);
      else path.unshift([ parent, 0, step.member.name ]);
      idx = step.parent;
    }
    return path;
  }

  /**
   * Carbon's `Be::ClassRegistration::Flags` (BlueTypes.h:415-418): a
   * registration's flag word. `DISABLE_PYTHON_CONSTRUCTION` keeps the class
   * out of its Python module, so Python cannot construct it
   * (BlueRegistrationPython.cpp:297-302).
   *
   * @enum {number}
   */
  static Flags = {
    DISABLE_PYTHON_CONSTRUCTION: 1
  };

  /**
   * Carbon's `BLUEQIOPT` (BlueTypes.h:468-472): the options
   * `QueryThisInterface` takes. `BEQI_SILENT` suppresses the log on a miss.
   *
   * @enum {number}
   */
  static BLUEQIOPT = {
    BEQI_NONE: 0x0,
    BEQI_SILENT: 0x1
  };

}


// Carbon's exposure: BlueClasses_Blue.cpp:311-444.
meta.decorateField(BlueClasses, "maxTimeForPendingDeletes", type.float32);
meta.decorateField(BlueClasses, "maxPendingDeletes", type.uint32);
meta.decorateField(BlueClasses, "pendingDeletesEnabled", type.boolean);
be.define({
  name: "BlueClasses",
  // BlueClasses.h:23: the C++ base list, in Carbon's order.
  inherit: [ IBlueClasses ],
  unused: [
    "FindVariable", "UpdateObjectCount",
    "ProcessPendingDeletes",
    "RegisterThunker"
  ],
  interfaces: [ IBlueClasses ],
  members: [
    [ be.METHOD, "GetClassTypes" ],
    [ be.METHOD, "CreateInstance" ],
    [ be.METHOD, "LiveCount" ],
    [ be.METHOD, "LockCount" ],
    [ be.METHOD, "GetWrapperList" ],
    [ be.METHOD, "LiveList" ],
    [ be.METHOD, "ProcessAllPendingDeletes", be.WRAP ],
    [ be.ATTR, "maxTimeForPendingDeletes", be.READWRITE ],
    [ be.ATTR, "maxPendingDeletes", be.READWRITE ],
    [ be.PROP, "pendingDeletesEnabled" ],
    [ be.METHOD, "Copy" ],
    [ be.METHOD, "Find" ],
    [ be.METHOD, "GetTypeInfo" ],
    [ be.METHOD, "GetPersistedClassesReport", be.WRAP ]
  ]
})(BlueClasses);
// The method rows first, so the table keeps Carbon's order; then our marker on one of them.
meta.decorateMethod(BlueClasses, "LiveList", meta.notUsed);

// Carbon's `BeClassesInitializer doTheInit` (BlueClasses.cpp:40-55) runs `BlueClasses::Initialize()` during static
// initialization, so `BeClasses` exists before anything asks for it; module evaluation is the JavaScript equivalent.
BlueClasses.initialize();
