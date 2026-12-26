// Source: blue/src/BlueResFileSystemLocal.h, blue/src/BlueResFileSystemLocal.cpp,
import { exposure as be } from "#be";
//   blue/src/BlueResFileSystemLocal_Blue.cpp
//
// The local disk as a res file system: search paths per protocol
// (`SetSearchPathW("res", "C:/eve/res/;...")`), expanded once, and a path
// resolved to the first search-path folder that holds it.
//
// NOT AVAILABLE IN A BROWSER, which has no disk. Every member is Carbon's and
// throws here; a Node or Electron host extends this class, implements the
// members over its own file system, and declares the protocols its search
// paths serve. Because the protocols are the host's, this class declares none
// and the paths service refuses to register it as it is.
//
// Carbon's paths service creates its local file system itself (BluePaths.cpp:
// 52-64); here the orchestrator registers one, or none.
import { type, meta } from "#schema";
import { BlueResFileSystemForm, IBlueResFileSystem } from "../interfaces/IBlueResFileSystem.js";

/**
 * `BlueResFileSystemLocal` - the local disk as a res file system. Every member
 * throws until a host extends the class; see the top of this file.
 */
export class BlueResFileSystemLocal extends IBlueResFileSystem
{
  /** Ours: a host declares the protocols its search paths serve (see IBlueResFileSystem.js). */
  static protocols = null;

  /** Ours: a disk read produces bytes (see IBlueResFileSystem.js). */
  static forms = [ BlueResFileSystemForm.BYTES ];

  /**
   * `FileExists` - whether a search path holds the file (cpp).
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @param {string} _filename Res path.
   */
  FileExists(_filename) { return BlueResFileSystemLocal._noDisk("FileExists"); }

  /**
   * `IsDirectory` - whether a search path holds a directory at the path.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @param {string} _dir Res path of the directory.
   */
  IsDirectory(_dir) { return BlueResFileSystemLocal._noDisk("IsDirectory"); }

  /**
   * `GetDirectoryContents` - adds the entries every search path holds for the directory.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @param {string} _dir Res path of the directory.
   * @param {Set<string>} _results Entry names, added to.
   * @carbon
   */
  GetDirectoryContents(_dir, _results) { return BlueResFileSystemLocal._noDisk("GetDirectoryContents"); }

  /**
   * `GetStreamFromPathW` - the file's bytes from the first search path that holds it.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @param {string} _resPath Res path.
   * @param {import("../interfaces/IBlueResFileSystem.js").BlueResFileSystemRequest} _request The form to answer in, and a signal.
   * @renamed GetStreamFromPathW
   * @carbon
   */
  async GetStreamFromPath(_resPath, _request) { return BlueResFileSystemLocal._noDisk("GetStreamFromPath"); }

  /**
   * `ResolvePathW` - the disk path of the file in the first search path that
   * holds it, or of the path itself when it names an existing file. Carbon
   * writes the path to its `resolvedPath` output parameter and returns
   * whether it did; the output parameter is the return value here, and
   * `null` is Carbon's false.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @param {string} _path Res path.
   * @returns {string|null} The absolute disk path, or `null`.
   * @carbon
   */
  ResolvePathW(_path) { return BlueResFileSystemLocal._noDisk("ResolvePathW"); }

  /**
   * `ResolvePath` - the disk path of the file, or an empty string when
   * `ResolvePathW` finds none.
   *
   * @implemented
   * @param {string} path Res path.
   * @returns {string} The absolute disk path, or `""`.
   */
  ResolvePath(path)
  {
    // Carbon (BlueResFileSystemLocal.cpp:626-631): ResolvePathW into an empty string.
    const result = this.ResolvePathW(path);
    return result === null ? "" : result;
  }

  /**
   * `Initialize` - records the initial working directory and sets the default search paths.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @param {string} _initialPath The initial working directory.
   * @carbon
   */
  Initialize(_initialPath) { return BlueResFileSystemLocal._noDisk("Initialize"); }

  /**
   * `InitializeStdAppPaths` - ensures the standard app paths exist, with defaults.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   */
  InitializeStdAppPaths() { return BlueResFileSystemLocal._noDisk("InitializeStdAppPaths"); }

  /**
   * `ExpandSearchPaths` (private, BlueResFileSystemLocal.cpp:470-497): expands every protocol's search path into
   * absolute folders, which SetSearchPathW (:196) and its sibling (:614) refresh.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @carbon
   */
  _ExpandSearchPaths() { return BlueResFileSystemLocal._noDisk("ExpandSearchPaths"); }

  /**
   * `SetSearchPathW` - sets a protocol's search path: a semicolon-separated
   * list of folders or prefixes. An empty value removes the protocol's path.
   *
   * Carbon: BlueResFileSystemLocal::SetSearchPathW (blue/src/BlueResFileSystemLocal.cpp:170-202;
   * blue/src/BlueResFileSystemLocal.h:30). Exposed as "SetSearchPath"
   * (blue/src/BlueResFileSystemLocal_Blue.cpp:28-35, MAP_METHOD_AND_WRAP).
   *
   * @notSupported A browser has no disk, so a host must implement it (see the head of this file). `const char*` and `const wchar_t*` are both JS
   *   strings, so this returns the `SetSearchPath` call. Carbon returns a
   *   `Be::Result`; a host reports its failure ("Search paths contain a
   *   circular reference", "Unexpected error during search path expansion")
   *   by throwing an `Error` with that message.
   * @param {string} key Path prefix.
   * @param {string} value Semicolon separated list of paths or prefixes.
   * @returns {void}
   */
  SetSearchPathW(key, value)
  {
    return this.SetSearchPath(key, value);
  }

  /**
   * `SetSearchPath` - the body of `SetSearchPathW`, under the name Carbon exposes it by; a host overrides this. Ours, not a Carbon method.
   *
   * @notSupported a browser has no disk, so a host overrides it
   * @param {string} _key Path prefix.
   * @param {string} _value Semicolon separated list of paths or prefixes.
   */
  SetSearchPath(_key, _value) { return BlueResFileSystemLocal._noDisk("SetSearchPath"); }

  /**
   * `GetSearchPathW` - a protocol's search path as set.
   *
   * Carbon: BlueResFileSystemLocal::GetSearchPathW (blue/src/BlueResFileSystemLocal.cpp:204-207;
   * blue/src/BlueResFileSystemLocal.h:31). Exposed as "GetSearchPath"
   * (blue/src/BlueResFileSystemLocal_Blue.cpp:37-44, MAP_METHOD_AND_WRAP).
   *
   * @notSupported A browser has no disk, so a host must implement it (see the head of this file). Both string kinds are JS strings, so this returns
   *   the `GetSearchPath` call. Quirk, for a host to reproduce (cpp:206):
   *   Carbon reads `m_searchPaths[key]` with the key as given, not lower-cased
   *   as `SetSearchPathW` stores it, and `operator[]` inserts an empty entry for
   *   an unknown key.
   * @param {string} key Path prefix.
   * @returns {string} The value associated with the key.
   */
  GetSearchPathW(key)
  {
    return this.GetSearchPath(key);
  }

  /**
   * `GetSearchPath` - the body of `GetSearchPathW`, under the name Carbon exposes it by; a host overrides this. Ours, not a Carbon method.
   *
   * @notSupported a browser has no disk, so a host overrides it
   * @param {string} _key Path prefix.
   */
  GetSearchPath(_key) { return BlueResFileSystemLocal._noDisk("GetSearchPath"); }

  /**
   * `ClearSearchPaths` - removes every search path.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   */
  ClearSearchPaths() { return BlueResFileSystemLocal._noDisk("ClearSearchPaths"); }

  /**
   * `ResolvePathForWritingW` - the first disk path a file could be written to,
   * existing or not: the first expansion of the protocol's search path joined
   * to the rest, else the absolute path of the input.
   *
   * Carbon: BlueResFileSystemLocal::ResolvePathForWritingW (blue/src/BlueResFileSystemLocal.cpp:283-316;
   * blue/src/BlueResFileSystemLocal.h:34). Exposed as "ResolvePathForWriting"
   * (blue/src/BlueResFileSystemLocal_Blue.cpp:62-72, MAP_METHOD_AND_WRAP).
   *
   * @notSupported A browser has no disk, so a host must implement it (see the head of this file). Both string kinds are JS strings, so this returns
   *   the `ResolvePathForWriting` call.
   * @param {string} path Res path.
   * @returns {string} Path usable for the underlying file system.
   */
  ResolvePathForWritingW(path)
  {
    return this.ResolvePathForWriting(path);
  }

  /**
   * `ResolvePathForWriting` - the body of `ResolvePathForWritingW`, under the name Carbon exposes it by; a host overrides this. Ours, not a Carbon method.
   *
   * @notSupported a browser has no disk, so a host overrides it
   * @param {string} _path Res path.
   */
  ResolvePathForWriting(_path) { return BlueResFileSystemLocal._noDisk("ResolvePathForWriting"); }

  /**
   * `ResolvePathToRootW` - a disk path back to a res path under the given
   * protocol; an empty string when no search-path folder of that protocol
   * matches.
   *
   * Carbon: BlueResFileSystemLocal::ResolvePathToRootW (blue/src/BlueResFileSystemLocal.cpp:318-355;
   * blue/src/BlueResFileSystemLocal.h:35). Exposed as "ResolvePathToRoot"
   * (blue/src/BlueResFileSystemLocal_Blue.cpp:74-82, MAP_METHOD_AND_WRAP).
   *
   * @notSupported A browser has no disk, so a host must implement it (see the head of this file). Both string kinds are JS strings, so this returns
   *   the `ResolvePathToRoot` call. Quirk, for a host to reproduce (cpp:28-35,
   *   338): `AreStringsEqualIgnoringCase` is a prefix test under MSVC
   *   (`_wcsnicmp` over `a.size()` characters) but a whole-string test
   *   elsewhere (`wcscasecmp`), so the same call matches a path under a
   *   search-path folder on one and only the folder itself on the other.
   * @param {string} root Path prefix.
   * @param {string} path Physical file path.
   * @returns {string} A path based on the given root, or `""`.
   */
  ResolvePathToRootW(root, path)
  {
    return this.ResolvePathToRoot(root, path);
  }

  /**
   * `ResolvePathToRoot` - the body of `ResolvePathToRootW`, under the name Carbon exposes it by; a host overrides this. Ours, not a Carbon method.
   *
   * @notSupported a browser has no disk, so a host overrides it
   * @param {string} _root Path prefix.
   * @param {string} _path Physical file path.
   */
  ResolvePathToRoot(_root, _path) { return BlueResFileSystemLocal._noDisk("ResolvePathToRoot"); }

  /**
   * `GetExpandedSearchPaths()` - every protocol's expanded search path.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @returns {Map<string, string[]>} Expanded folders by lower-case protocol.
   * @carbon
   */
  GetExpandedSearchPaths() { return BlueResFileSystemLocal._noDisk("GetExpandedSearchPaths"); }

  /**
   * `GetExpandedSearchPaths(key, paths)` - one protocol's expanded search
   * path. Carbon appends it to the caller's `paths` output parameter; the
   * output parameter is the return value here, a new array.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @param {string} _key Protocol, compared lower-case.
   * @returns {string[]} The protocol's expanded folders; empty when it has none.
   * @carbon
   */
  GetExpandedSearchPaths__Key(_key) { return BlueResFileSystemLocal._noDisk("GetExpandedSearchPaths__Key"); }

  /**
   * `LogPaths` - writes the search paths to the log.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @carbon
   */
  LogPaths() { return BlueResFileSystemLocal._noDisk("LogPaths"); }

  /**
   * `GetInitialWorkingDirectory` - the working directory when the file system was initialized.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @carbon
   */
  GetInitialWorkingDirectory() { return BlueResFileSystemLocal._noDisk("GetInitialWorkingDirectory"); }

  /**
   * initialWorkingDirectory (MAP_PROPERTY_READONLY): Carbon's property over GetInitialWorkingDirectory, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (blue/src/BlueResFileSystemLocal_Blue.cpp:14).
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @returns {string} The value of `GetInitialWorkingDirectory`.
   */
  get initialWorkingDirectory()
  {
    return this.GetInitialWorkingDirectory();
  }

  /**
   * `GetAllSearchPaths` - every protocol's search path as set.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   */
  GetAllSearchPaths() { return BlueResFileSystemLocal._noDisk("GetAllSearchPaths"); }

  /**
   * `GetExpandedSearchPathsAsDict` (Blue name `GetExpandedSearchPaths`) -
   * every protocol's expanded search path, for script.
   *
   * @implemented
   * @returns {Map<string, string[]>} Expanded folders by lower-case protocol.
   */
  GetExpandedSearchPathsAsDict()
  {
    // Carbon (BlueResFileSystemLocal.cpp:633-636): returns GetExpandedSearchPaths().
    return this.GetExpandedSearchPaths();
  }

  /**
   * `listdir` - a directory's entries, for script: Carbon's glue ListDirFromScript, which takes the exposed name as no
   * other method has it.
   *
   * @notImplemented a page has no disk: a Node or Electron host's subclass implements it
   * @renamed ListDirFromScript
   * @param {string} _dir Res path of the directory.
   */
  listdir(_dir) { return BlueResFileSystemLocal._noDisk("listdir"); }

  /**
   * Throws the "no disk" error for one member.
   * It never returns.
   *
   * @param {string} member The member name, for the message.
   * @returns {never}
   * @throws {Error} Always.
   */
  static _noDisk(member)
  {
    throw new Error(`BlueResFileSystemLocal.${member}: a host must implement the local file system; a browser has no disk.`);
  }
}

meta.decorateField(BlueResFileSystemLocal, "initialWorkingDirectory", type.wstring);
be.define({
  name: "BlueResFileSystemLocal",
  // BlueResFileSystemLocal.h:10: the C++ base list, in Carbon's order.
  inherit: [ IBlueResFileSystem ],
  interfaces: [ IBlueResFileSystem ],
  members: [
    [ be.PROP_RO, "initialWorkingDirectory" ],
    [ be.METHOD, "InitializeStdAppPaths", be.WRAP ],
    [ be.METHOD, "SetSearchPath", be.WRAP, "SetSearchPathW" ],
    [ be.METHOD, "GetSearchPath", be.WRAP, "GetSearchPathW" ],
    [ be.METHOD, "ClearSearchPaths", be.WRAP ],
    [ be.METHOD, "ResolvePath", be.WRAP ],
    [ be.METHOD, "ResolvePathForWriting", be.WRAP, "ResolvePathForWritingW" ],
    [ be.METHOD, "ResolvePathToRoot", be.WRAP, "ResolvePathToRootW" ],
    [ be.METHOD, "GetAllSearchPaths", be.WRAP ],
    [ be.METHOD, "GetExpandedSearchPaths", be.WRAP, "GetExpandedSearchPathsAsDict" ],
    [ be.METHOD, "listdir", be.WRAP ],
    [ be.METHOD, "isdir", be.WRAP, "IsDirectory" ],
    [ be.METHOD, "exists", be.WRAP, "FileExists" ]
  ]
})(BlueResFileSystemLocal);
