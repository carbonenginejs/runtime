import { IRoot } from "#exposure/IRoot";
// Source: blue/include/IBluePaths.h
//
// Paths as its CONSUMERS see it, and a separate service from the resource
// manager on purpose: Carbon reaches it through its own extern, `BePaths`
// (`:49`), beside `BeResMan`. "Does this res file exist" is a question about
// the machine, not about fetching, and keeping the two apart is what stops a
// caller needing the manager to ask it.
//
// Carbon declares only wide-character forms of most methods. The resolve
// methods keep Carbon's `W` names; `SetSearchPath`, `GetSearchPath` and
// `GetStreamFromPath` still carry the script spelling, marked `renamed`.
import { meta } from "#schema";
import { exposure as be } from "#be";

/** `IBluePaths` - search paths, resolution, existence and streams, per blue/include/IBluePaths.h. */
export class IBluePaths extends IRoot
{
  /**
   * `InitializeStdAppPaths` - install the standard application search paths.
   *
   * @abstract
   * @carbon
   */
  InitializeStdAppPaths() {}

  /**
   * `SetSearchPath` - bind a search-path key to a location.
   *
   * @renamed SetSearchPathW
   * @abstract
   * @param {string} _key Search-path key.
   * @param {string} _value Semicolon separated list of locations.
   * @carbon
   */
  SetSearchPath(_key, _value) {}

  /**
   * `GetSearchPath` - the location bound to a search-path key.
   *
   * @renamed GetSearchPathW
   * @abstract
   * @param {string} _key Search-path key.
   * @carbon
   */
  GetSearchPath(_key) {}

  /**
   * `ResolvePathW` - a res path resolved through the search paths.
   *
   * @abstract
   * @param {string} _path Res path.
   * @returns {string} The resolved path.
   * @carbon
   */
  ResolvePathW(_path) {}

  /**
   * `ResolvePathForWritingW` - a res path resolved to where a write may go.
   *
   * @abstract
   * @param {string} _path Res path.
   * @returns {string} The resolved path.
   * @carbon
   */
  ResolvePathForWritingW(_path) {}

  /**
   * `ResolvePathToRootW` - a file-system path resolved back to a res path
   * under one named root.
   *
   * @abstract
   * @param {string} _root Root key.
   * @param {string} _path File-system path.
   * @returns {string} The res path, or an empty string.
   * @carbon
   */
  ResolvePathToRootW(_root, _path) {}

  /**
   * `GetExpandedSearchPaths` - every location a search-path key expands to.
   *
   * @abstract
   * @param {string} _key Search-path key.
   * @carbon
   */
  GetExpandedSearchPaths(_key) {}

  /**
   * `GetDirectoryContents` - what a directory holds.
   *
   * @abstract
   * @param {string} _directory Res path of the directory.
   * @carbon
   */
  GetDirectoryContents(_directory) {}

  /**
   * `IsDirectory` - whether a path is a directory.
   *
   * @abstract
   * @param {string} _path Res path.
   * @carbon
   */
  IsDirectory(_path) {}

  /**
   * `FileExists` - whether a file is reachable at all, including a black file standing in for a red one.
   *
   * @abstract
   * @param {string} _path Res path.
   * @carbon
   */
  FileExists(_path) {}

  /**
   * `FileExistsLocally` - whether a file is on the local machine, rather than in a stuff file or a remote cache.
   *
   * @abstract
   * @param {string} _path Res path.
   * @carbon
   */
  FileExistsLocally(_path) {}

  /**
   * `FileNeedsDownload` - whether reaching a file would require a download.
   *
   * @abstract
   * @param {string} _path Res path.
   * @carbon
   */
  FileNeedsDownload(_path) {}

  /**
   * `GetStreamFromPath` - a stream over the file at a res path.
   *
   * @renamed GetStreamFromPathW
   * @abstract
   * @param {string} _path Res path.
   * @carbon
   */
  GetStreamFromPath(_path) {}

  /**
   * `GetFileContentsWithYield` - the contents of a file, yielding while it is read.
   *
   * @abstract
   * @param {string} _path Res path.
   * @carbon
   */
  GetFileContentsWithYield(_path) {}

  /**
   * `LogPaths` - write the current search paths to the log.
   *
   * @abstract
   * @carbon
   */
  LogPaths() {}
}

for (const method of [
  "InitializeStdAppPaths", "SetSearchPath", "GetSearchPath", "ResolvePathW", "ResolvePathForWritingW",
  "ResolvePathToRootW", "GetExpandedSearchPaths", "GetDirectoryContents", "IsDirectory", "FileExists",
  "FileExistsLocally", "FileNeedsDownload", "GetStreamFromPath", "GetFileContentsWithYield", "LogPaths"
])
{
  meta.decorateMethod(IBluePaths, method, meta.abstract);
}

// Carbon declares only the wide-character forms; a JS string covers both.

be.interface("IBluePaths")(IBluePaths);
