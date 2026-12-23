// Source: blue/src/BlueResFileSystemRemote.h, blue/src/BlueResFileSystemRemote.cpp
//
// The remote file cache as one of the paths service's file systems. Every
// index question goes to the cache; a `.red` path is asked about as its `.black`
// twin, and a listing reports `.black` files back as `.red`, since the cache
// holds only the compiled form.
//
// Adapted: it is given its cache, where Carbon's always asks the one global
// `BeRemoteFileCache`, so a host serving several builds can hold one per build.
// An explicitly supplied Fetch file system reads indexed browser sources; without
// it, the native-shaped host cache remains the byte delivery owner.
import { exposure as be } from "#be";
import { BlueFileUtil } from "../services/BlueFileUtil.js";
import { BlueResFileSystemForm, IBlueResFileSystem } from "../interfaces/IBlueResFileSystem.js";

const { substituteBlackForRedInFilename, substituteRedForBlackInFilename } = BlueFileUtil;

/** `BlueResFileSystemRemote` - a `RemoteFileCache` as a res file system. */
@be.define({
  name: "BlueResFileSystemRemote",
  // BlueResFileSystemRemote.h:9: the C++ base list, in Carbon's order.
  inherit: [ IBlueResFileSystem ],
  interfaces: [ IBlueResFileSystem ]
})
export class BlueResFileSystemRemote extends IBlueResFileSystem
{
  /** Ours: the index lists `res:` paths (see IBlueResFileSystem.js). */
  static protocols = [ "res" ];

  /** Ours: the cache holds bytes (see IBlueResFileSystem.js). */
  static forms = [ BlueResFileSystemForm.BYTES ];

  /** @type {import("./RemoteFileCache.js").RemoteFileCache} */
  _remoteFileCache = null;

  /** The concrete browser transport, or null for the native host cache route.
   * @type {import("./CjsBlueResFileSystemFetch.js").CjsBlueResFileSystemFetch|null}
   */
  _fetchFileSystem = null;

  /**
   * @adapted The host supplies the index owner and, for browser sources, the existing Fetch transport.
   * @param {import("./RemoteFileCache.js").RemoteFileCache} remoteFileCache The index/cache owner.
   * @param {import("./CjsBlueResFileSystemFetch.js").CjsBlueResFileSystemFetch|null} [fetchFileSystem=null] Browser delivery, explicitly selected.
   */
  constructor(remoteFileCache, fetchFileSystem = null)
  {
    super();
    this._remoteFileCache = remoteFileCache;
    this._fetchFileSystem = fetchFileSystem;
  }

  /**
   * @adapted Browser source indices are full URLs read by Fetch rather than native relative cache downloads.
   * Loads full index URLs through this source's browser transport in declared order.
   * The cache parser owns replacement of earlier entries; no bytes are stored here.
   * @param {string[]} indices Full index URLs.
   * @returns {Promise<void>} Resolves after every index has been applied.
   */
  async LoadIndices(indices)
  {
    for (const url of indices)
    {
      const result = await this._fetchFileSystem.GetStreamFromPath(url, { form: BlueResFileSystemForm.TEXT, signal: null });
      if (result === null) throw new Error(`File index does not exist: ${url}`);
      this._remoteFileCache.AddFileIndex(result.data);
    }
  }

  /**
   * @adapted Browser source protocols are routed separately while published index paths stay res:/.
   * Maps this source's declared protocol to the published res:/ index vocabulary.
   * Native host cache callers keep their original path.
   * @param {string} path Resource path already routed to this filesystem.
   * @returns {string|null} Index lookup path, or null for another source protocol.
   */
  _ToIndexPath(path)
  {
    if (this._fetchFileSystem === null) return path;
    const separator = path.indexOf(":");
    if (path.slice(0, separator).toLowerCase() !== this.constructor.protocols[0]) return null;
    return `res:${path.slice(separator + 1)}`;
  }

  /**
   * The cache this file system asks.
   * The cache is given to the constructor.
   *
   * @returns {import("./RemoteFileCache.js").RemoteFileCache} The cache.
   */
  GetRemoteFileCache()
  {
    return this._remoteFileCache;
  }

  /**
   * `FileExists` - whether the cache's index lists the file (cpp:13-16).
   *
   * @adapted Browser source protocols address the same published res:/ index.
   * @param {string} filename Res path; a `.red` path is looked up as `.black`.
   * @returns {boolean} Whether the index lists the file.
   * @carbon
   */
  FileExists(filename)
  {
    return this._remoteFileCache.FileExists(this._ToIndexPath(substituteBlackForRedInFilename(filename)));
  }

  /**
   * `IsDirectory` - whether the cache's index has anything under the path (cpp:18-21).
   *
   * @adapted Browser source protocols address the same published res:/ index.
   * @param {string} dir Res path of the directory.
   * @returns {boolean} Whether the index has anything under the path.
   * @carbon
   */
  IsDirectory(dir)
  {
    return this._remoteFileCache.IsDirectory(this._ToIndexPath(dir));
  }

  /**
   * `GetDirectoryContents` - adds the directory's entries, `.black` reported
   * as `.red`; a directory the cache does not have adds nothing (cpp:23-36).
   *
   * @adapted Browser source protocols address the same published res:/ index.
   * @param {string} dir Res path of the directory.
   * @param {Set<string>} results Entry names, added to.
   * @carbon
   */
  GetDirectoryContents(dir, results)
  {
    let contents;
    try
    {
      contents = this._remoteFileCache.ListDir(this._ToIndexPath(dir));
    }
    catch
    {
      return;
    }
    for (const name of contents) results.add(substituteRedForBlackInFilename(name));
  }

  /**
   * `GetStreamFromPathW` - the file's bytes through the cache, or `null` when
   * the cache fails (cpp:38-43).
   *
   * @adapted Browser sources resolve the stored name, then forward the exact request
   * to Fetch; its missing-file and cancellation/error behavior remain unchanged.
   * Without that explicit transport, the native host cache branch is unchanged:
   * cache failure means "not here", so the next file system is asked.
   * @renamed GetStreamFromPathW
   * @param {string} resPath Res path.
   * @param {import("../interfaces/IBlueResFileSystem.js").BlueResFileSystemRequest} request Bytes form with any bounds and cancellation signal.
   * @returns {Promise<import("../interfaces/IBlueResFileSystem.js").BlueResFileSystemResult|null>} The bytes, or `null`.
   * @carbon
   */
  async GetStreamFromPath(resPath, request)
  {
    if (this._fetchFileSystem !== null)
    {
      const name = this._remoteFileCache.GetStoredName(this._ToIndexPath(substituteBlackForRedInFilename(resPath)));
      if (name === null) return null;
      const url = this._fetchFileSystem.GetPath(this.constructor.protocols[0]) + name;
      return this._fetchFileSystem.GetStreamFromPath(url, request);
    }

    try
    {
      const data = await this._remoteFileCache.GetStreamFromPathW(substituteBlackForRedInFilename(resPath));
      return { form: BlueResFileSystemForm.BYTES, data };
    }
    catch
    {
      return null;
    }
  }

  /**
   * `ResolvePathW` - the file's cache-folder name, or `null` when the index
   * does not list it (cpp:45-53).
   *
   * Quirk, reproduced (cpp:47-49): the existence check substitutes `.black`
   * for `.red` but the name lookup does not, so a `.red` path resolves to
   * itself.
   *
   * @adapted A browser source returns its stored-name URL. The native host route
   * keeps the cache-folder name; resolving its folder alias belongs to the host.
   * @param {string} path Res path.
   * @returns {string|null} The stored-name URL or cache-folder name, or `null` when the index does not list the file.
   * @carbon
   */
  ResolvePathW(path)
  {
    if (this._fetchFileSystem !== null)
    {
      const name = this._remoteFileCache.GetStoredName(this._ToIndexPath(substituteBlackForRedInFilename(path)));
      return name === null ? null : this._fetchFileSystem.GetPath(this.constructor.protocols[0]) + name;
    }

    if (!this._remoteFileCache.FileExists(substituteBlackForRedInFilename(path))) return null;
    return this._remoteFileCache.GetLocallyCachedName(path);
  }
}
