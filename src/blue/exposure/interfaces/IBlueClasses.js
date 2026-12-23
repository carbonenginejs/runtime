import { IRoot } from "../IRoot.js";
// Source: blueexposure/include/IBlueClasses.h
//
// The class registry as its CONSUMERS see it. Carbon reaches it through its
// own extern, `BeClasses` (`blueexposure/BlueClasses.cpp:28`), which is how a
// subsystem builds an object it does not import: `BlackReader.cpp:348` creates
// every loaded object through `BeClasses->CreateInstanceFromName`.
//
// That is also why it matters here. `resource` and `trinityal` are sibling
// layers that may not import each other; both may import `blue`, so a class
// one of them owns is reached by the other through this registry. A class
// nobody registered is simply not found, and the caller fails at the call.
import { meta } from "#schema";
import { exposure as be } from "#be";

/** `IBlueClasses` - class registration and creation by name, per blueexposure/include/IBlueClasses.h. */
export class IBlueClasses extends IRoot
{
  /**
   * `RegisterClasses( const Be::ClassRegistration table[] )` - register every
   * entry of a null-terminated class-registration table.
   *
   * @abstract
   * @param {Array<object>} _table Registrations.
   * @carbon
   */
  RegisterClasses(_table) {}

  /**
   * `RegisterClasses( std::vector<Be::ClassRegistration>& table )` - register
   * every entry of a registration vector.
   *
   * @abstract
   * @param {Array<object>} _table Registrations.
   * @carbon
   */
  RegisterClasses__Vector(_table) {}

  /**
   * `UnregisterClasses( const Be::ClassRegistration table[] )` - remove every
   * entry of a null-terminated class-registration table.
   *
   * @abstract
   * @param {Array<object>} _table Registrations to remove.
   * @carbon
   */
  UnregisterClasses(_table) {}

  /**
   * `UnregisterClasses( std::vector<Be::ClassRegistration>& table )` - remove
   * every entry of a registration vector.
   *
   * @abstract
   * @param {Array<object>} _table Registrations to remove.
   * @carbon
   */
  UnregisterClasses__Vector(_table) {}

  /**
   * `GetClassRegistration` - the registration for a class id, or null.
   *
   * @abstract
   * @param {string} _clsid Class id, which is the class name.
   * @carbon
   */
  GetClassRegistration(_clsid) {}

  /**
   * `FindClsid( const char* name )` - the class id registered under a name,
   * or null.
   *
   * @abstract
   * @param {string} _name Class name.
   * @returns {*} Class id, or null.
   * @carbon
   */
  FindClsid(_name) {}

  /**
   * `FindClsid( Be::Clsid& clsid, const char* module, const char* name )` -
   * the class id registered under a module and name, or null. Carbon writes
   * the id to its `clsid` output parameter and returns whether it found one;
   * the output parameter is the return value here, and null is Carbon's false.
   *
   * @abstract
   * @param {string} _module Module name.
   * @param {string} _name Class name.
   * @returns {*} Class id, or null.
   * @carbon
   */
  FindClsid__Module(_module, _name) {}

  /**
   * `CreateInstance` - a new instance of the class with this id, or null.
   *
   * @abstract
   * @param {string} _clsid Class id, which is the class name.
   * @carbon
   */
  CreateInstance(_clsid) {}

  /**
   * `CreateInstanceFromName` - a new instance of the class registered under this name, or null.
   *
   * @abstract
   * @param {string} _className Class name.
   * @carbon
   */
  CreateInstanceFromName(_className) {}

  /**
   * `QueryThisInterface( pThis, riid, ppv, type, options = BEQI_NONE )` - the
   * object when `type`'s exposure table maps the interface, otherwise null.
   * Carbon writes the interface pointer to its `ppv` output parameter; the
   * output parameter is the return value here.
   *
   * @abstract
   * @param {object} _self The object to query.
   * @param {Function} _riid The interface or class to ask for.
   * @param {Function|null} _type The class whose exposure table is walked.
   * @param {number} [_options] `BLUEQIOPT` flags; Carbon's default is `BEQI_NONE`.
   * @returns {object|null} The object, or null.
   * @carbon
   */
  QueryThisInterface(_self, _riid, _type, _options) {}

  /**
   * `FindVariable` - the exposed member entry for a name on a class type.
   *
   * @abstract
   * @param {string} _name Member name.
   * @param {import("../ClassInfo.js").ClassInfo} _type The class information to search.
   * @carbon
   */
  FindVariable(_name, _type) {}

  /**
   * `UpdateObjectCount` - adjust the live and lock counts of an object's class.
   *
   * @abstract
   * @param {object} _obj The object.
   * @param {number} _inst Change to the live count.
   * @param {number} _lock Change to the lock count.
   * @carbon
   */
  UpdateObjectCount(_obj, _inst, _lock) {}

  /**
   * `CopyTo( source, dest )` - copy an object through its persisted members,
   * into `dest` or a new instance, with Carbon's default null callbacks.
   *
   * @abstract
   * @param {object} _source The object to copy.
   * @param {object|null} _dest An existing object, or null.
   * @returns {object|null} The destination, or null.
   * @carbon
   */
  CopyTo(_source, _dest) {}

  /**
   * `CopyTo( source, dest, copyOverride, overrideContext, postCopy, postCopyContext )`
   * - copy an object through its persisted members, into `dest` or a new
   * instance, with copy callbacks and their contexts. Carbon writes the
   * destination to its `dest` output parameter; the output parameter is the
   * return value here.
   *
   * @abstract
   * @param {object} _source The object to copy.
   * @param {object|null} _dest An existing object, or null.
   * @param {Function|null} [_copyOverride] Copy-override callback.
   * @param {*} [_overrideContext] Its context.
   * @param {Function|null} [_postCopy] Post-copy callback.
   * @param {*} [_postCopyContext] Its context.
   * @returns {object|null} The destination, or null.
   * @carbon
   */
  CopyTo__Callbacks(_source, _dest, _copyOverride, _overrideContext, _postCopy, _postCopyContext) {}

  /**
   * `CloneTo` - copy an object preserving topology; the same as `CopyTo`.
   *
   * @abstract
   * @param {object} _source The object to copy.
   * @param {object|null} _dest An existing object, or null.
   * @returns {object|null} The destination, or null.
   * @carbon
   */
  CloneTo(_source, _dest) {}

  /**
   * `ProcessPendingDeletes` - release objects whose deletion was deferred.
   *
   * @abstract
   * @carbon
   */
  ProcessPendingDeletes() {}

  /**
   * `ProcessAllPendingDeletes` - release every deferred deletion.
   *
   * @abstract
   * @carbon
   */
  ProcessAllPendingDeletes() {}

  /**
   * `SetPendingDeletesEnabled` - turn deferred deletion on or off.
   *
   * @abstract
   * @param {boolean} _enabled Whether deletion is deferred.
   * @carbon
   */
  SetPendingDeletesEnabled(_enabled) {}

  /**
   * `IsPendingDeletesEnabled` - whether deletion is deferred.
   *
   * @abstract
   * @carbon
   */
  IsPendingDeletesEnabled() {}

  /**
   * `RegisterThunker` - register a script method-thunk table for an interface.
   *
   * @abstract
   * @param {Array<object>} _defs Method definitions added to objects with the interface.
   * @param {Function} _riid The interface.
   * @carbon
   */
  RegisterThunker(_defs, _riid) {}

  /**
   * `GetRtti` - the runtime type information for a class type.
   *
   * @abstract
   * @param {import("../ClassInfo.js").ClassInfo} _type The class information.
   * @carbon
   */
  GetRtti(_type) {}
}

for (const method of [
  "RegisterClasses", "RegisterClasses__Vector", "UnregisterClasses", "UnregisterClasses__Vector",
  "GetClassRegistration", "FindClsid", "FindClsid__Module", "CreateInstance",
  "CreateInstanceFromName", "QueryThisInterface", "FindVariable", "UpdateObjectCount", "CopyTo", "CopyTo__Callbacks",
  "CloneTo", "ProcessPendingDeletes", "ProcessAllPendingDeletes", "SetPendingDeletesEnabled",
  "IsPendingDeletesEnabled", "RegisterThunker", "GetRtti"
])
{
  meta.decorateMethod(IBlueClasses, method, meta.abstract);
}

be.interface("IBlueClasses")(IBlueClasses);
