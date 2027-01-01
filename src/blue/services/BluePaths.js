// Source: blue/src/BluePaths.h, blue/src/BluePaths.cpp
//
// The paths service: an ordered list of res file systems, asked in turn, with
// the local file system among them (BluePaths.cpp:52-64, :364-385), and the
// remote file cache consulted for the two questions that separate "listed" from
// "here":
//
// - `FileExists`: some file system can supply the file - for the remote cache,
//   its index lists it.
// - `FileExistsLocally`: the bytes are on this machine - in the remote cache's
//   folder, or on the local file system (cpp:170-206).
//
// `Tr2Mesh` and `TriTextureParameter` ask the second to decide whether to show
// a `_lowdetail` sibling while the authored file downloads.
//
// WHAT THE HOST SUPPLIES. Carbon creates its local file system over the disk.
// Here the host installs one - disk in Node, whatever byte store a browser page
// keeps - and the remote file cache, which Carbon reaches through the global
// `BeRemoteFileCache`. With neither installed nothing exists, which is Carbon's
// answer for an empty machine and what every caller is written for.
//
// Search paths, resolution and yielding reads stay refused, from IBluePaths:
// they belong to a local file system with search paths, which no host here
// provides yet.
//
// READING ROUTES BY PROTOCOL (ours). Carbon asks every file system in turn for
// a stream (cpp:259-266). Here each miss can cost a network round trip, so
// `GetStreamFromPath` asks only the file systems whose class declares the
// path's protocol (`IBlueResFileSystem.protocols`), in list order. The
// synchronous questions (`FileExists`, `IsDirectory`...) cost nothing and
// still ask every file system, as Carbon does.
//
// FORMS (ours). The caller says which forms it accepts, each file system
// declares the forms it produces (`IBlueResFileSystem.forms`), and the paths
// service asks for a form both sides share, or one a cheap bridge turns into
// an accepted one: bytes to text and back, a stream to bytes or text. No
// shared or bridgeable form is an error, never a guess.
import { type, meta } from "#schema";
import { normalizeResPath } from "#utils/path";
import { BlueFileUtil } from "./BlueFileUtil.js";
import { IBluePaths } from "../interfaces/IBluePaths.js";
import { BlueResFileSystemForm } from "../interfaces/IBlueResFileSystem.js";
import { exposure as be } from "#be";
import { CjsBlueResFileSystemFetch } from "../io/CjsBlueResFileSystemFetch.js";
import { BlueResFileSystemRemote } from "../io/BlueResFileSystemRemote.js";
import { RemoteFileCache } from "../io/RemoteFileCache.js";

const { BYTES, TEXT, STREAM, VALUE } = BlueResFileSystemForm;

/** Every form a file system may declare. */
const KNOWN_FORMS = new Set([ BYTES, TEXT, STREAM, VALUE ]);

/**
 * The cheap conversions, as `produced -> accepted -> convert`. Each costs at
 * most one pass over the bytes; nothing here decodes a file format.
 */
const BRIDGES = {
  [BYTES]: {
    [TEXT]: bytes => new TextDecoder().decode(bytes)
  },
  [TEXT]: {
    [BYTES]: text => new TextEncoder().encode(text)
  },
  [STREAM]: {
    [BYTES]: async stream => new Uint8Array(await new Response(stream).arrayBuffer()), // alloc: view over the read stream; does not copy
    [TEXT]: stream => new Response(stream).text()
  },
  [VALUE]: {}
};

/** `BluePaths::BeforeOrAfter` (BluePaths.h:24-28) - where `RegisterFileSystem` places a file system. */
export const BluePathsBeforeOrAfter = Object.freeze({ BEFORE: 0, AFTER: 1 });

/** `BluePaths` - res file systems asked in turn, and the remote cache for listed-versus-here.
 *
 * Carbon: BluePaths (blue/src/BluePaths.h:13)
 */
export class BluePaths extends IBluePaths
{
  /** @type {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem|null} */
  _localFileSystem = null;

  /** @type {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem[]} */
  _resFileSystems = [];

  /** @type {import("../io/RemoteFileCache.js").RemoteFileCache|null} */
  _remoteFileCache = null;

  /** Paths known to exist locally; Carbon never removes one (cpp:152-166). */
  _existingFiles = new Set();

  /** m_cacheFileExistance (bool) [READWRITE] */
  cacheFileExistance = true;

  /**
   * Installs the local file system, at the front of the list where Carbon
   * creates its own (cpp:54-61). Null removes it.
   *
   * Custom: Carbon creates its local file system over the disk. A browser has
   * no disk, so the host supplies what "this machine" means.
   *
   * @param {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem|null} fileSystem Local file system.
   * @returns {BluePaths} This service.
   */
  SetLocalFileSystem(fileSystem)
  {
    if (fileSystem !== null) BluePaths._assertDeclared(fileSystem);
    if (this._localFileSystem !== null)
    {
      this._resFileSystems.splice(this._resFileSystems.indexOf(this._localFileSystem), 1);
    }
    this._localFileSystem = fileSystem;
    if (fileSystem !== null) this._resFileSystems.unshift(fileSystem);
    this._existingFiles.clear();
    return this;
  }

  /**
   * The installed local file system, or `null`.
   * `SetLocalFileSystem` installs it.
   *
   * @returns {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem|null} The local file system, or `null`.
   */
  GetLocalFileSystem()
  {
    return this._localFileSystem;
  }

  /**
   * Installs the remote file cache `FileExistsLocally` and `FileNeedsDownload`
   * consult. Null removes it.
   *
   * Custom: Carbon consults the global `BeRemoteFileCache`. A host serving
   * several builds holds a cache per build, so this service is given its own.
   * Registering the cache as a file system is separate, as in Carbon:
   * `RegisterFileSystem(new BlueResFileSystemRemote(cache), AFTER)`.
   *
   * @param {import("../io/RemoteFileCache.js").RemoteFileCache|null} remoteFileCache Remote file cache.
   * @returns {BluePaths} This service.
   */
  SetRemoteFileCache(remoteFileCache)
  {
    this._remoteFileCache = remoteFileCache;
    this._existingFiles.clear();
    return this;
  }

  /**
   * The installed remote file cache, or `null`.
   * `SetRemoteFileCache` installs it.
   *
   * @returns {import("../io/RemoteFileCache.js").RemoteFileCache|null} The remote file cache, or `null`.
   */
  GetRemoteFileCache()
  {
    return this._remoteFileCache;
  }

  /**
   * Appends each new file system in configuration order.
   * @adapted Hosts supply file system instances bound to their own sources.
   * @param {Object<string, import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem|null>} [fileSystems={}] Named file systems.
   */
  RegisterFileSystems(fileSystems = {})
  {
    for (const fileSystem of Object.values(fileSystems))
    {
      if (fileSystem !== null && !this.IsFileSystemRegistered(fileSystem)) this.RegisterFileSystem(fileSystem);
    }
  }

  /**
   * Registers each configured source in order, after loading its indices in order: a fetch file system at the
   * source's root, behind a remote file system when the source lists indices.
   * @adapted Browser hosts provide URL roots and complete index locations before Blue startup.
   * @param {Object<string, {root: string, indices?: string[]}[]>} [fileSources={}] Protocols mapped to ordered sources.
   * @returns {Promise<void>} Resolves when every source is registered.
   */
  async RegisterFileSources(fileSources = {})
  {
    for (const [ protocol, sources ] of Object.entries(fileSources))
    {
      const FetchFileSystem = class extends CjsBlueResFileSystemFetch
      {
        static protocols = [ protocol ];
      };
      const RemoteFileSystem = class extends BlueResFileSystemRemote
      {
        static protocols = [ protocol ];
      };
      for (const source of sources)
      {
        const fetchFileSystem = new FetchFileSystem();
        fetchFileSystem.SetPath(protocol, source.root);
        if (source.indices === undefined)
        {
          this.RegisterFileSystem(fetchFileSystem);
        }
        else
        {
          const remoteFileSystem = new RemoteFileSystem(new RemoteFileCache(), fetchFileSystem);
          await remoteFileSystem.LoadIndices(source.indices);
          this.RegisterFileSystem(remoteFileSystem);
        }
      }
    }
  }

  /**
   * `RegisterFileSystem` - adds a file system before or after the others
   * (cpp:364-385).
   *
   * @adapted takes the instance, where Carbon takes a class-name suffix and
   *   creates it, so a host can pass a file system bound to one build's cache.
   * @param {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem} fileSystem File system.
   * @param {number} [beforeOrAfter=BluePathsBeforeOrAfter.AFTER] `BluePathsBeforeOrAfter`.
   * @returns {BluePaths} This service.
   */
  RegisterFileSystem(fileSystem, beforeOrAfter = BluePathsBeforeOrAfter.AFTER)
  {
    BluePaths._assertDeclared(fileSystem);
    if (beforeOrAfter === BluePathsBeforeOrAfter.BEFORE) this._resFileSystems.unshift(fileSystem);
    else this._resFileSystems.push(fileSystem);
    return this;
  }

  /**
   * `UnregisterFileSystem` - removes a registered file system (cpp:387-400).
   *
   * @adapted by instance, where Carbon finds it by class name.
   * @param {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem} fileSystem The registered file system.
   * @throws {Error} "File system not found".
   */
  UnregisterFileSystem(fileSystem)
  {
    const index = this._resFileSystems.indexOf(fileSystem);
    if (index === -1) throw new Error("File system not found");
    this._resFileSystems.splice(index, 1);
  }

  /**
   * `IsFileSystemRegistered` - whether a file system is in the list (cpp:402-410).
   *
   * @adapted by instance, where Carbon matches the class name built from a suffix
   * @param {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem} fileSystem The file system.
   * @returns {boolean} Whether the instance is registered.
   */
  IsFileSystemRegistered(fileSystem)
  {
    return this._resFileSystems.includes(fileSystem);
  }

  /**
   * `RegisterFileSystemBeforeLocal` (cpp:354-357): a file system asked before the local one.
   *
   * @adapted takes the instance, as RegisterFileSystem does.
   * @param {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem} fileSystem File system.
   * @returns {BluePaths} This service.
   */
  RegisterFileSystemBeforeLocal(fileSystem)
  {
    return this.RegisterFileSystem(fileSystem, BluePathsBeforeOrAfter.BEFORE);
  }

  /**
   * `RegisterFileSystemAfterLocal` (cpp:359-362): a file system asked after the local one.
   *
   * @adapted takes the instance, as RegisterFileSystem does.
   * @param {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem} fileSystem File system.
   * @returns {BluePaths} This service.
   */
  RegisterFileSystemAfterLocal(fileSystem)
  {
    return this.RegisterFileSystem(fileSystem, BluePathsBeforeOrAfter.AFTER);
  }

  /**
   * `GetInitialWorkingDirectory` (BluePaths.h:86): the local file system's.
   *
   * @implemented
   * @returns {string} The directory.
   */
  GetInitialWorkingDirectory()
  {
    return this._localFileSystem.GetInitialWorkingDirectory();
  }

  /**
   * initialWorkingDirectory (MAP_PROPERTY_READONLY over GetInitialWorkingDirectory, BluePaths_Blue.cpp:21-27).
   *
   * @implemented
   * @returns {string} The directory.
   */
  get initialWorkingDirectory()
  {
    return this.GetInitialWorkingDirectory();
  }

  /**
   * `InitializeStdAppPaths` (cpp:349-352): the local file system's standard application search paths.
   *
   * @implemented
   * @returns {void}
   */
  InitializeStdAppPaths()
  {
    return this._localFileSystem.InitializeStdAppPaths();
  }

  /**
   * `SetSearchPathW` (cpp:66-69): binds a search-path key, through the local file system.
   *
   * @implemented
   * @param {string} key Search-path key.
   * @param {string} value Semicolon separated locations.
   * @returns {?string} Carbon's `Be::Result<std::string>`: null on success, else its message.
   */
  SetSearchPathW(key, value)
  {
    return this._localFileSystem.SetSearchPathW(key, value);
  }

  /**
   * IBluePaths' `SetSearchPath`: SetSearchPathW.
   *
   * @renamed SetSearchPathW
   * @param {string} key Search-path key.
   * @param {string} value Semicolon separated locations.
   * @returns {?string} Null on success, else the message.
   */
  SetSearchPath(key, value)
  {
    return this.SetSearchPathW(key, value);
  }

  /**
   * `GetSearchPathW` (cpp:71-74): the locations bound to a search-path key, from the local file system.
   *
   * @implemented
   * @param {string} key Search-path key.
   * @returns {string} The locations.
   */
  GetSearchPathW(key)
  {
    return this._localFileSystem.GetSearchPathW(key);
  }

  /**
   * IBluePaths' `GetSearchPath`: GetSearchPathW.
   *
   * @renamed GetSearchPathW
   * @param {string} key Search-path key.
   * @returns {string} The locations.
   */
  GetSearchPath(key)
  {
    return this.GetSearchPathW(key);
  }

  /**
   * `ClearSearchPaths` (cpp:76-79): the local file system's.
   *
   * @implemented
   * @returns {void}
   */
  ClearSearchPaths()
  {
    return this._localFileSystem.ClearSearchPaths();
  }

  /**
   * `ResolvePathW` (cpp:81-94): where the first registered file system that resolves the path keeps it, else where a
   * write would go.
   *
   * @implemented
   * @param {string} path Res path.
   * @returns {string} The resolved path.
   */
  ResolvePathW(path)
  {
    for (const fileSystem of this._resFileSystems)
    {
      const result = fileSystem.ResolvePathW(path);
      if (result !== null) return result;
    }
    return this.ResolvePathForWritingW(path);
  }

  /**
   * `ResolvePathForWritingW` (cpp:96-99): the local file system's.
   *
   * @implemented
   * @param {string} path Res path.
   * @returns {string} The resolved path.
   */
  ResolvePathForWritingW(path)
  {
    return this._localFileSystem.ResolvePathForWritingW(path);
  }

  /**
   * `ResolvePathToRootW` (cpp:101-104): the local file system's.
   *
   * @implemented
   * @param {string} root The root's search-path key.
   * @param {string} path File-system path.
   * @returns {string} The res path under the root.
   */
  ResolvePathToRootW(root, path)
  {
    return this._localFileSystem.ResolvePathToRootW(root, path);
  }

  /**
   * IBluePaths' `GetExpandedSearchPaths( key, paths )`: the local file system's locations for a key.
   *
   * @implemented
   * @param {string} key Search-path key.
   * @returns {string[]} The locations.
   */
  GetExpandedSearchPaths(key)
  {
    return this._localFileSystem.GetExpandedSearchPaths__Key(key);
  }

  /**
   * `GetAllSearchPathsAsDict` (cpp:132-135): every search-path key and its locations, from the local file system.
   *
   * @implemented
   * @returns {object} Locations by key.
   */
  GetAllSearchPathsAsDict()
  {
    return this._localFileSystem.GetAllSearchPaths();
  }

  /**
   * `GetExpandedSearchPathsAsDict` (cpp:138-141): every key's expanded locations, from the local file system.
   *
   * @implemented
   * @returns {object} Location lists by key.
   */
  GetExpandedSearchPathsAsDict()
  {
    return this._localFileSystem.GetExpandedSearchPaths();
  }

  /**
   * IBluePaths' `LogPaths`: the local file system's.
   *
   * @implemented
   * @returns {void}
   */
  LogPaths()
  {
    return this._localFileSystem.LogPaths();
  }

  /**
   * Carbon `ListDirFromScript` (cpp:271-280), exposed as listdir: the directory's contents in the order Carbon's
   * `std::set<std::wstring>` keeps them, by UTF-16 code unit.
   *
   * @implemented
   * @param {string} dir Directory.
   * @returns {string[]} The names.
   */
  listdir(dir)
  {
    const results = new Set();
    this.GetDirectoryContents(dir, results);
    return [ ...results ].sort();
  }

  /**
   * `Open` (cpp:282-321): the file as a stream. Mode "w" creates it and "a" opens it to append, each through a file
   * stream on disk; any other mode reads it through the file systems.
   *
   * @adapted the read is asynchronous, as browser I/O is; a browser has no disk, so "w" and "a" fail as Carbon's do when
   *   the file stream cannot be made.
   * @param {string} filename File name.
   * @param {string} [mode] Open mode.
   * @returns {Promise<object>} The stream.
   * @throws {Error} Carbon's `Be::Result` message: "Couldn't create file", "Couldn't open file".
   */
  async Open(filename, mode = undefined)
  {
    if (mode !== undefined && mode.length > 0)
    {
      if (mode[0] === "w") throw new Error("Couldn't create file");
      if (mode[0] === "a") throw new Error("Couldn't open file");
    }
    const stream = await this.GetStreamFromPath(filename);
    if (stream === null) throw new Error("Couldn't open file");
    return stream;
  }

  /**
   * `GetFileContentsWithYield` (cpp:323-347): the file's contents, read in the background while the caller waits.
   *
   * @adapted asynchronous, as browser I/O is, where Carbon yields the calling tasklet to a background reader.
   * @param {string} path Res path.
   * @returns {Promise<object>} The contents, as a stream.
   * @throws {Error} The read's failure.
   */
  async GetFileContentsWithYield(path)
  {
    const stream = await this.GetStreamFromPath(path);
    if (stream === null) throw new Error("Couldn't open file");
    return stream;
  }

  /**
   * `GetDirectoryContents` - every file system's entries for the directory
   * (cpp:111-117).
   *
   * @implemented
   * @param {string} directory Res path of the directory.
   * @param {Set<string>} [results=new Set()] Entry names, added to.
   * @returns {Set<string>} `results`.
   */
  GetDirectoryContents(directory, results = new Set())
  {
    for (const fileSystem of this._resFileSystems) fileSystem.GetDirectoryContents(directory, results);
    return results;
  }

  /**
   * Ours: lists matching resource files using GetDirectoryContents and IsDirectory.
   * Carbon IBluePaths (blue/include/IBluePaths.h:25-28) has those directory
   * primitives, but no Filter. No file bytes are read or downloaded.
   *
   * Filter(glob) requires a rooted res:/ glob. Filter(root, matcher) accepts a
   * relative glob, RegExp or synchronous predicate. Globs match the whole path:
   * * and ? stay within a segment; ** crosses segments. A globstar segment followed
   * by a slash also matches zero directories. Other characters are literal.
   * Walking starts at the glob's fixed directory prefix, or the explicit root.
   *
   * Matching is case-insensitive; predicates receive canonical lowercase paths.
   * Regexes are copied with the i flag and start at lastIndex 0 for each file,
   * without mutating the caller's regex. Only files are returned, sorted and
   * deduplicated across file systems. Names are as GetDirectoryContents reports
   * them; the remote file system lists stored .black as .red (Carbon).
   *
   * @param {string} path Rooted glob, or literal res:/ directory when matcher is supplied.
   * @param {string|RegExp|function(string):*|null} [matcher=null] Relative glob, regex or predicate.
   * @returns {string[]} Canonical lowercase res:/ file paths.
   * @throws {TypeError} For a missing root, invalid matcher or glob escaping its explicit root.
   * @example paths.Filter("res:/dx9/model/spaceobjectfactory/*.red")
   * @example paths.Filter("res:/graphics/character/female/", "*.prs")
   * @example paths.Filter("res:/graphics/character/", /\.color$/i)
   * @example paths.Filter("res:/graphics/character/", path => path.endsWith(".prs"))
   */
  Filter(path, matcher = null)
  {
    let root = BluePaths._filterResPath(path);
    let pattern = null;
    let test = matcher;
    let maxDepth = Infinity;

    if (matcher === null)
    {
      pattern = root;
    }
    else
    {
      if (/[?*]/u.test(root)) throw new TypeError("Filter: the explicit root must be a literal directory.");
      if (!root.endsWith("/")) root += "/";
      if (typeof matcher === "string")
      {
        if (!matcher || /^[\\/]|^[A-Za-z][A-Za-z0-9+.-]*:/u.test(matcher))
        {
          throw new TypeError("Filter: a glob after the root must be relative.");
        }
        pattern = BluePaths._filterResPath(root + matcher);
        if (!pattern.startsWith(root)) throw new TypeError("Filter: the glob escapes its root.");
      }
      else if (matcher instanceof RegExp)
      {
        const regex = new RegExp(matcher.source, matcher.flags.includes("i") ? matcher.flags : matcher.flags + "i");
        test = value =>
        {
          regex.lastIndex = 0;
          return regex.test(value);
        };
      }
      else if (typeof matcher !== "function")
      {
        throw new TypeError("Filter: expected a glob, RegExp or predicate after the root.");
      }
    }

    if (pattern !== null)
    {
      const wildcard = pattern.search(/[?*]/u);
      root = pattern.slice(0, pattern.lastIndexOf("/", wildcard === -1 ? pattern.length : wildcard) + 1);
      const tail = pattern.slice(root.length);
      if (!tail.includes("**")) maxDepth = tail.split("/").length - 1;
      const regex = BluePaths.filterGlob(pattern);
      test = value => regex.test(value);
    }

    const matches = new Set();
    const visited = new Set([root]);
    const pending = [[root, 0]];
    while (pending.length)
    {
      const [directory, depth] = pending.pop();
      for (const name of this.GetDirectoryContents(directory))
      {
        // A listed name is one path component, so the canonical directory and the lowercased name are the canonical
        // path; IsDirectory's file systems normalize it once more, as Carbon's do.
        const entry = directory + name.toLowerCase();
        if (this.IsDirectory(entry))
        {
          const child = entry + "/";
          if (depth < maxDepth && !visited.has(child))
          {
            visited.add(child);
            pending.push([child, depth + 1]);
          }
        }
        else if (!matches.has(entry) && test(entry)) matches.add(entry);
      }
    }
    return [...matches].sort();
  }

  /**
   * `IsDirectory` - whether any file system has a directory at the path (cpp:119-130).
   *
   * @implemented
   * @param {string} path Res path.
   * @returns {boolean} Whether any registered file system reports a directory there.
   */
  IsDirectory(path)
  {
    for (const fileSystem of this._resFileSystems)
    {
      if (fileSystem.IsDirectory(path)) return true;
    }
    return false;
  }

  /**
   * `FileExists` - whether any file system can supply the file: the others
   * first, then the local one, remembering a local hit (cpp:143-168).
   *
   * @implemented
   * @param {string} filename Res path.
   * @returns {boolean} Whether any file system can supply the file.
   */
  FileExists(filename)
  {
    for (const fileSystem of this._resFileSystems)
    {
      if (fileSystem !== this._localFileSystem && fileSystem.FileExists(filename)) return true;
    }
    if (this.cacheFileExistance && this._existingFiles.has(filename)) return true;
    if (this._localFileSystem === null) return false;

    const exists = this._localFileSystem.FileExists(filename);
    if (exists && this.cacheFileExistance) this._existingFiles.add(filename);
    return exists;
  }

  /**
   * `FileExistsLocally` - whether the file's bytes are on this machine: in the
   * remote cache's folder, or on the local file system (cpp:170-206).
   *
   * Not whether the resource manager has loaded it: that is a different
   * cache, one level up.
   *
   * @implemented
   * @param {string} filename Res path.
   * @returns {boolean} Whether the bytes are in the remote cache's folder or on the local file system.
   */
  FileExistsLocally(filename)
  {
    if (this.cacheFileExistance && this._existingFiles.has(filename)) return true;

    if (this._remoteFileCache !== null
      && this._remoteFileCache.FileExists(filename)
      && this._remoteFileCache.IsCachedLocally(filename))
    {
      if (this.cacheFileExistance) this._existingFiles.add(filename);
      return true;
    }

    if (this._localFileSystem !== null && this._localFileSystem.FileExists(filename))
    {
      if (this.cacheFileExistance) this._existingFiles.add(filename);
      return true;
    }

    return false;
  }

  /**
   * `FileNeedsDownload` - whether the remote cache lists the file but does not hold its bytes (cpp:208-220).
   *
   * @implemented
   * @param {string} filename Res path.
   * @returns {boolean} False when no remote cache is installed.
   */
  FileNeedsDownload(filename)
  {
    return this._remoteFileCache !== null
      && this._remoteFileCache.FileExists(filename)
      && !this._remoteFileCache.IsCachedLocally(filename);
  }

  /**
   * `GetStreamFromPathW` - the file from the first file system that supplies
   * it, in a form the caller accepts, or `null` when none has it
   * (cpp:227-268).
   *
   * @adapted asynchronous; routed by protocol and matched by form (see the top
   *   of this file); and without Carbon's language-code substitution
   *   (`AdjustFilenameForLanguageCode`), which picks a localized sibling of a
   *   `res:` path, since nothing here localizes resources. A file system's
   *   rejection (a server error, an abort) ends the read: only "not here" moves
   *   on to the next file system.
   * @renamed GetStreamFromPathW
   * @param {string} path Res path.
   * @param {object} [options={}] Read options.
   * @param {string[]} [options.accept=["bytes"]] Accepted `BlueResFileSystemForm`s, preferred first.
   * @param {AbortSignal|null} [options.signal=null] Cancels the read.
   * @returns {Promise<import("../interfaces/IBlueResFileSystem.js").BlueResFileSystemResult|null>} The file, or `null`.
   * @throws {TypeError} When the path has no protocol.
   * @throws {Error} `CJS_BEPATHS_NO_FILE_SYSTEM` when no file system serves the protocol,
   *   `CJS_BEPATHS_NO_FORM` when none that does can produce an accepted form.
   */
  async GetStreamFromPath(path, options = {})
  {
    const accept = options.accept ?? [ BYTES ];
    const signal = options.signal ?? null;

    // Route: the file systems that serve the path's protocol, in list order.
    const protocol = BlueFileUtil.getResProtocol(path);
    if (protocol === null) throw new TypeError(`BePaths: "${path}" has no protocol.`);
    const key = protocol.toLowerCase();
    const serving = this._resFileSystems.filter(fileSystem => fileSystem.constructor.protocols.includes(key));
    if (serving.length === 0)
    {
      throw BluePaths._pathsError("CJS_BEPATHS_NO_FILE_SYSTEM", path, `BePaths: no file system serves "${protocol}:" (${path}).`);
    }

    // Match: each one's form to ask for, and the bridge to an accepted form.
    const plans = [];
    for (const fileSystem of serving)
    {
      const plan = BluePaths._matchForm(fileSystem.constructor.forms, accept);
      if (plan) plans.push({ fileSystem, ...plan });
    }
    if (plans.length === 0)
    {
      throw BluePaths._pathsError("CJS_BEPATHS_NO_FORM", path,
        `BePaths: no file system for "${protocol}:" produces a form in [${accept.join(", ")}] (${path}).`);
    }

    // Read: the first that has the file answers.
    for (const { fileSystem, produce, bridge } of plans)
    {
      const request = { form: produce, signal };
      if (options.offset !== undefined)
      {
        request.offset = options.offset;
        request.byteLength = options.byteLength;
      }
      const result = await fileSystem.GetStreamFromPath(path, request);
      if (result === null) continue;
      if (result.form !== produce)
      {
        throw new TypeError(`BePaths: asked for "${produce}" and got "${result.form}" (${path}).`);
      }
      return bridge ? { ...result, form: bridge.to, data: await bridge.convert(result.data) } : result;
    }
    return null;
  }

  /**
   * The form to ask a file system for: the first accepted form it produces;
   * failing that, the first accepted form a bridge reaches from one it
   * produces; failing both, `null`.
   *
   * @param {string[]} produces The file system's declared forms.
   * @param {string[]} accept The caller's accepted forms, preferred first.
   * @returns {{produce: string, bridge: {to: string, convert: Function}|null}|null} The plan, or `null`.
   */
  static _matchForm(produces, accept)
  {
    for (const form of accept)
    {
      if (produces.includes(form)) return { produce: form, bridge: null };
    }

    for (const form of accept)
    {
      for (const produced of produces)
      {
        const convert = BRIDGES[produced][form];
        if (convert) return { produce: produced, bridge: { to: form, convert } };
      }
    }
    return null;
  }

  /**
   * Refuses a file system whose class does not declare its protocols and forms.
   *
   * @param {import("../interfaces/IBlueResFileSystem.js").IBlueResFileSystem} fileSystem The file system to check.
   * @throws {TypeError} Naming what is missing.
   */
  static _assertDeclared(fileSystem)
  {
    const { protocols, forms } = fileSystem.constructor;
    if (!Array.isArray(protocols) || protocols.length === 0)
    {
      throw new TypeError("BePaths: a file system's class must declare the protocols it serves (static protocols).");
    }
    if (!Array.isArray(forms) || forms.length === 0 || !forms.every(form => KNOWN_FORMS.has(form)))
    {
      throw new TypeError(`BePaths: a file system's class must declare the forms it produces from [${[ ...KNOWN_FORMS ].join(", ")}] (static forms).`);
    }
  }

  /**
   * A paths-service error with its code and path.
   * The error is returned, not thrown.
   *
   * @param {string} code The error code.
   * @param {string} path The path the error is about.
   * @param {string} message The error message.
   * @returns {Error} The error, with `code` and `path` set.
   */
  static _pathsError(code, path, message)
  {
    const error = new Error(message);
    error.code = code;
    error.path = path;
    return error;
  }

  /**
   * Canonicalizes a rooted res path without guessing a protocol or root.
   * The path is lower-cased and normalized.
   *
   * @param {string} path The path.
   * @returns {string} The normalized lower-case path, starting with `res:/`.
   * @throws {TypeError} When the path is not a string or not a rooted `res:/` path.
   */
  static _filterResPath(path)
  {
    const normalized = typeof path === "string" ? normalizeResPath(path.toLowerCase()) : null;
    if (normalized === null || !normalized.startsWith("res:/"))
    {
      throw new TypeError("Filter: a rooted res:/ path is required.");
    }
    return normalized;
  }

  /**
   * Ours: Filter's glob grammar, compiled, for a caller that lists a directory once and matches many globs in memory.
   * `*` and `?` stay within a segment, `**` crosses segments, and a `**` segment followed by a slash also matches no
   * directory; every other character is literal. The glob is canonicalized as Filter's is.
   *
   * @param {string} glob A rooted res:/ glob.
   * @returns {RegExp} An expression matching a whole canonical path, case-insensitively.
   * @throws {TypeError} When the glob is not a rooted res:/ path.
   * @example BluePaths.filterGlob("res:/graphics/character/**\/*.prs").test(path)
   */
  static filterGlob(glob)
  {
    const pattern = BluePaths._filterResPath(glob);
    let source = "^";
    for (let index = 0; index < pattern.length; index++)
    {
      const character = pattern[index];
      if (character === "*")
      {
        if (pattern[index + 1] === "*")
        {
          index++;
          if ((index === 1 || pattern[index - 2] === "/") && pattern[index + 1] === "/")
          {
            source += "(?:.*/)?";
            index++;
          }
          else source += ".*";
        }
        else source += "[^/]*";
      }
      else if (character === "?") source += "[^/]";
      else source += /[\\^$.*+?()[\]{}|]/u.test(character) ? "\\" + character : character;
    }
    return new RegExp(source + "$", "iu");
  }

  /**
   * Ours: the literal text every canonical path that `filterGlob`'s expression matches starts and ends with: the
   * canonical glob before its first wildcard and after its last, or the whole glob where it has none. Each is empty
   * where it holds a character beyond ASCII, since the expression's Unicode case folding matches more than a plain
   * string test there (U+017F matches "s").
   *
   * @param {string} glob A rooted res:/ glob.
   * @returns {{ prefix: string, suffix: string }} The literal start and end.
   * @throws {TypeError} When the glob is not a rooted res:/ path.
   */
  static filterGlobLiterals(glob)
  {
    const pattern = BluePaths._filterResPath(glob), ascii = /^[\x00-\x7f]*$/u;
    const first = pattern.search(/[*?]/u), last = Math.max(pattern.lastIndexOf("*"), pattern.lastIndexOf("?"));
    const prefix = first === -1 ? pattern : pattern.slice(0, first);
    const suffix = last === -1 ? pattern : pattern.slice(last + 1);
    return { prefix: ascii.test(prefix) ? prefix : "", suffix: ascii.test(suffix) ? suffix : "" };
  }
}

meta.decorateField(BluePaths, "cacheFileExistance", type.boolean);
// Carbon's rows: BluePaths_Blue.cpp:21-198.
be.define({
  name: "BluePaths",
  // BluePaths.h:13: the C++ base list, in Carbon's order.
  inherit: [ IBluePaths ],
  interfaces: [ IBluePaths ],
  members: [
    [ be.PROP_RO, "initialWorkingDirectory" ],
    [ be.ATTR, "cacheFileExistance", be.READWRITE ],
    [ be.METHOD, "InitializeStdAppPaths", be.WRAP ],
    [ be.METHOD, "SetSearchPath", be.WRAP, "SetSearchPathW" ],
    [ be.METHOD, "GetSearchPath", be.WRAP, "GetSearchPathW" ],
    [ be.METHOD, "ClearSearchPaths", be.WRAP ],
    [ be.METHOD, "ResolvePath", be.WRAP, "ResolvePathW" ],
    [ be.METHOD, "ResolvePathForWriting", be.WRAP, "ResolvePathForWritingW" ],
    [ be.METHOD, "ResolvePathToRoot", be.WRAP, "ResolvePathToRootW" ],
    [ be.METHOD, "GetAllSearchPaths", be.WRAP, "GetAllSearchPathsAsDict" ],
    [ be.METHOD, "GetExpandedSearchPaths", be.WRAP, "GetExpandedSearchPathsAsDict" ],
    [ be.METHOD, "listdir", be.WRAP ],
    [ be.METHOD, "isdir", be.WRAP, "IsDirectory" ],
    [ be.METHOD, "exists", be.WRAP, "FileExists" ],
    [ be.METHOD, "open", be.WRAP_OPTIONAL_ARGS, 1, "Open" ],
    [ be.METHOD, "GetFileContentsWithYield", be.WRAP ],
    [ be.METHOD, "FileExistsLocally", be.WRAP ],
    [ be.METHOD, "RegisterFileSystemBeforeLocal", be.WRAP ],
    [ be.METHOD, "RegisterFileSystemAfterLocal", be.WRAP ],
    [ be.METHOD, "UnregisterFileSystem", be.WRAP ],
    [ be.METHOD, "IsFileSystemRegistered", be.WRAP ]
  ]
})(BluePaths);

