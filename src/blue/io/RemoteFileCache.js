// Source: blue/src/RemoteFileCache.h, blue/src/RemoteFileCache.cpp,
//   blue/src/RemoteFileCache_Blue.cpp
//
// A build's file index, and the downloads it drives. The index maps each res
// path to the name its bytes are stored under - content-addressed, so two
// builds shipping the same bytes share one stored file - with the md5 and size
// of those bytes. Two questions come out of it, and they are different:
//
// - `FileExists`: the index lists the path, so the file can be had;
// - `IsCachedLocally`: its bytes are already in the cache folder
//   (`cache:/ResFiles/<cachedName>`), so it can be had without downloading.
//
// `GetStreamFromPathW` answers from the cache folder when it can, and otherwise
// downloads from the server - falling back to a backup server - verifies,
// stores and returns the bytes.
//
// INSTANCES, NOT ONE GLOBAL. Carbon has one, `BeRemoteFileCache`
// (ResourceLoading.cpp:17-19), because a client runs one build. A host serving
// several builds at once holds one of these per build; they may share the
// local file system, since stored names are content addresses.
//
// WHAT THE HOST SUPPLIES. Carbon reaches the disk through `BePaths` and
// `BlueFileStream`, and the network through `BlueRemoteStream`. Here the host
// passes all three in:
//
// - `localFileSystem`: the byte store, as an `IBlueResFileSystem` producing
//   bytes, plus `WriteFile(path, bytes)` and `RemoveFile(path)`. Writing must be atomic -
//   Carbon writes a `.tmp` and renames it (cpp:507-583) - and that is the
//   host's job, because only the host has a file system to rename on.
// - `fetch`: a WHATWG fetch.
// - `md5`: bytes to a lowercase hex digest. Runtime computes no digests
//   (`global/utils/resFile.js`), so a host that verifies supplies one.
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { normalizeResPath } from "#utils/path";
import { BlueResFileSystemForm } from "../interfaces/IBlueResFileSystem.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../global/statistics/CcpStatisticsStopwatch.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { BlueStatistics } from "../services/BlueStatistics.js";

// RemoteFileCache.cpp:18-23: the remote file cache's statistics.
const remoteFileCacheGetStream = new CcpStaticStatisticsEntry("Blue/RemoteFileCache/GetStreamFromPath", false, CcpStatisticsType_t.CST_TIME, "Total time spent in RemoteFileCache::GetStreamFromPathW");
const remoteFileCacheGetStreamCount = new CcpStaticStatisticsEntry("Blue/RemoteFileCache/GetStreamFromPathCount", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of calls to RemoteFileCache::GetStreamFromPathW");
const remoteFileCacheFailedPrimary = new CcpStaticStatisticsEntry("Blue/RemoteFileCache/FailedPrimary", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of failed downloads from primary server");
const remoteFileCacheFailedBackup = new CcpStaticStatisticsEntry("Blue/RemoteFileCache/FailedBackup", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of failed downloads from backup server");
const remoteFileCacheCorruptDownloads = new CcpStaticStatisticsEntry("Blue/RemoteFileCache/CorruptDownloads", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of corrupt downloads");
const remoteFileCacheCorruptFiles = new CcpStaticStatisticsEntry("Blue/RemoteFileCache/CorruptFiles", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of corrupt files in the cache");

// BlueRemoteStream.cpp:27-28: the long-download thresholds in seconds, shared by every cache as Carbon's globals are.
// Nothing reads them yet: the remote stream's warning (:687) and abort (:700-719) are not ported (`_OpenRemote`).
let thresholdForWarningLongDownloadTime = 3.0;
let thresholdForAbortingLongDownloadTime = 30.0;

/**
 * `RemoteFileCache` - a build's file index, and the downloads and local cache
 * it drives. One instance per build.
 */
@be.define({
  name: "RemoteFileCache",
  // RemoteFileCache.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "server", be.READWRITE ],
    [ be.ATTR, "backupServer", be.READWRITE ],
    [ be.ATTR, "prefix", be.READWRITE ],
    [ be.ATTR, "cacheFolder", be.READWRITE ],
    [ be.ATTR, "registerDownloadErrors", be.READWRITE ],
    [ be.ATTR, "primaryServerFailThreshold", be.READWRITE ],
    [ be.ATTR, "bytesDownloaded", be.READ ],
    [ be.ATTR, "filesDownloaded", be.READ ],
    [ be.ATTR, "bytesCached", be.READ ],
    [ be.ATTR, "filesCached", be.READ ],
    [ be.ATTR, "filesUsedFromCache", be.READ ],
    [ be.ATTR, "fullHeaderLogging", be.READWRITE ],
    [ be.ATTR, "verifyContentsOnSave", be.READWRITE ],
    [ be.ATTR, "verifyContentsOnLoad", be.READWRITE ],
    [ be.METHOD, "RegisterOnServerFailedCallback", be.WRAP ],
    [ be.METHOD, "DownloadFileIndex", be.WRAP ],
    [ be.METHOD, "AddFileIndex", be.WRAP ],
    [ be.METHOD, "FileExists", be.WRAP ],
    [ be.METHOD, "GetStreamFromPath", be.WRAP, "GetStreamFromPathW" ],
    [ be.METHOD, "ListDir", be.WRAP ],
    [ be.METHOD, "isdir", be.WRAP, "IsDirectory" ],
    [ be.PROP, "thresholdForWarningLongDownloads" ],
    [ be.PROP, "thresholdForAbortingLongDownloads" ]
  ]
})
export class RemoteFileCache extends IRoot
{
  /** Server, and optionally port, to get files from. */
  @type.string
  server = "http://127.0.0.1:5000";

  /** Backup server to get files from when the download from `server` fails. Empty for none. */
  @type.string
  backupServer = "";

  /** Prefix added to file names requested from the server. */
  @type.string
  prefix = "/res/";

  /** Folder where downloaded files are cached. */
  @type.wstring
  cacheFolder = "cache:/ResFiles";

  /** Whether to call the server-failed callback when a download from the primary server fails. */
  @type.boolean
  registerDownloadErrors = true;

  /** Failures from the primary server before the backup server replaces it; -1 never. */
  @type.int32
  primaryServerFailThreshold = 10;

  /** Bytes successfully downloaded from the server. */
  @type.uint64
  bytesDownloaded = 0;

  /** Files successfully downloaded from the server. */
  @type.uint32
  filesDownloaded = 0;

  /** Bytes successfully cached after download. */
  @type.uint64
  bytesCached = 0;

  /** Files successfully cached after download. */
  @type.uint32
  filesCached = 0;

  /** Files used from the cache rather than downloaded. */
  @type.uint32
  filesUsedFromCache = 0;

  /** Log all headers received from the server on network problems. */
  @type.boolean
  fullHeaderLogging = false;

  /** Verify downloaded contents against the md5 before caching them. */
  @type.boolean
  verifyContentsOnSave = true;

  /** Verify cached contents against the md5 the first time they are used. */
  @type.boolean
  verifyContentsOnLoad = true;

  /** @carbon */
  _numSequentialPrimaryServerDownloadErrors = 0;

  /**
   * @type {Map<string, {cachedName: string, checksum: string, size: number, verified: boolean}>}
   * @carbon
   */
  _fileIndex = new Map();

  /**
   * @type {Map<string, Set<string>>}
   * @carbon
   */
  _folderIndex = new Map();

  /** Ours: the host's callback told of a failed download, when registerDownloadErrors is set. */
  _onServerFailedCallback = null;

  /** Ours: the host's file system the cache keeps downloaded files in, or null. */
  _localFileSystem = null;

  /** Ours: the host's fetch the cache downloads with, or null. */
  _fetch = null;

  /** Ours: the host's md5 function the cache verifies contents with, or null. */
  _md5 = null;

  /**
   * @param {object} [options={}] Host I/O.
   * @param {object|null} [options.localFileSystem=null] Byte store: `IBlueResFileSystem` plus `WriteFile` and `RemoveFile`.
   * @param {Function|null} [options.fetch=null] WHATWG fetch.
   * @param {((bytes: Uint8Array) => string)|null} [options.md5=null] Lowercase hex md5 of bytes.
   */
  constructor(options = {})
  {
    super();
    this._localFileSystem = options.localFileSystem ?? null;
    this._fetch = options.fetch ?? null;
    this._md5 = options.md5 ?? null;
  }

  /**
   * `DownloadFileIndex` - adds the index at `server + prefix + index`, using
   * the copy in the cache folder when there is one and caching it when there
   * is not (cpp:48-91).
   *
   * @adapted asynchronous, and the index text is decoded as UTF-8 where Carbon
   *   reads bytes. Carbon caches the downloaded index without checking it; so
   *   does this.
   * @param {string} index Index file name.
   * @returns {Promise<boolean>} Whether an index was added.
   */
  async DownloadFileIndex(index)
  {
    const url = this.server + this.prefix + index;
    const cachedName = `${this.cacheFolder}/${index}`;

    let bytes = null;
    if (this._localFileSystem.FileExists(cachedName))
    {
      bytes = await this._CreateFileStreamForCachedFile(cachedName, "");
    }

    if (bytes === null)
    {
      bytes = await this._OpenRemote(url);
      if (bytes === null) return false;
      await this._CacheContentsOfRemoteStream(bytes, cachedName, "remote file index");
    }

    this._AddFileIndexImpl(new TextDecoder().decode(bytes));
    return true;
  }

  /**
   * `AddFileIndex` - adds an index from its text.
   *
   * @implemented
   * @param {string} fileIndex Index contents.
   */
  AddFileIndex(fileIndex)
  {
    this._AddFileIndexImpl(fileIndex);
  }

  /**
   * `SetCacheFolder` - sets the folder downloaded files are cached in.
   *
   * @implemented
   * @param {string} folderName The cache folder.
   * @carbon
   */
  SetCacheFolder(folderName)
  {
    this.cacheFolder = folderName;
  }

  /**
   * `SetServer` - sets the server files are downloaded from.
   *
   * @implemented
   * @param {string} url Server, and optionally port.
   * @carbon
   */
  SetServer(url)
  {
    this.server = url;
  }

  /**
   * `SetPrefix` - sets the prefix added to file names requested from the server.
   *
   * @implemented
   * @param {string} prefix The prefix.
   * @carbon
   */
  SetPrefix(prefix)
  {
    this.prefix = prefix;
  }

  /**
   * `GetStreamFromPathW` - the file's bytes, from the cache folder when they
   * are there and verify, otherwise downloaded, verified and cached.
   *
   * Carbon: RemoteFileCache::GetStreamFromPathW (blue/src/RemoteFileCache.cpp:108-227;
   * blue/src/RemoteFileCache.h:27). Exposed as "GetStreamFromPath"
   * (blue/src/RemoteFileCache_Blue.cpp:167-174, MAP_METHOD_AND_WRAP).
   *
   * Quirk, reproduced (cpp:158-196): the count of sequential primary-server
   * failures resets only when a download fails with no backup server set -
   * never on a success - so with a backup server it counts every failure
   * since start, sequential or not.
   *
   * @adapted asynchronous, returning the bytes and rejecting with Carbon's
   *   failure message where Carbon returns a `Be::Result` beside an out-stream.
   *   The scoped time (cpp:111) spans the awaits, the wall time Carbon's blocking call takes.
   * @param {string} resPath Res path.
   * @returns {Promise<Uint8Array>} The file's bytes.
   * @throws {Error} "File does not exist on remote server", "Size does not match
   *   expected value", "Checksum does not match expected value" or
   *   "Couldn't download file".
   */
  async GetStreamFromPathW(resPath)
  {
    const stopwatchStart = CcpStatisticsStopwatch.begin();
    try
    {
      remoteFileCacheGetStreamCount.Inc();

      const info = this._GetFileInfo(resPath);
      if (!info) throw new Error("File does not exist on remote server");

      const resId = info.cachedName;
      const cachedName = `${this.cacheFolder}/${resId}`;

      if (this._localFileSystem.FileExists(cachedName))
      {
        const checksum = this.verifyContentsOnLoad && !info.verified ? info.checksum : "";
        try
        {
          const bytes = await this._CreateFileStreamForCachedFile(cachedName, checksum);
          info.verified = true;
          return bytes;
        }
        catch
        {
          await this._localFileSystem.RemoveFile(cachedName);
        }
      }

      const expectedSize = info.size;
      let bytes = await this._TryDownload(this.server, resId, expectedSize, resPath);
      if (bytes === null)
      {
        remoteFileCacheFailedPrimary.Inc();

        if (this.backupServer !== "")
        {
          if (this.primaryServerFailThreshold > -1)
          {
            this._numSequentialPrimaryServerDownloadErrors++;
            if (this._numSequentialPrimaryServerDownloadErrors > this.primaryServerFailThreshold)
            {
              this.server = this.backupServer;
            }
          }

          if (this.registerDownloadErrors && this._onServerFailedCallback)
          {
            this._onServerFailedCallback("Primary", resPath, this.server);
          }

          bytes = await this._TryDownload(this.backupServer, resId, expectedSize, resPath);
          if (bytes === null)
          {
            if (this.registerDownloadErrors && this._onServerFailedCallback)
            {
              this._onServerFailedCallback("Backup", resPath, this.backupServer);
            }

            remoteFileCacheFailedBackup.Inc();
          }
        }
        else
        {
          this._numSequentialPrimaryServerDownloadErrors = 0;
        }
      }

      if (bytes === null) throw new Error("Couldn't download file");

      const size = bytes.byteLength;
      ++this.filesDownloaded;
      this.bytesDownloaded += size;

      if (size !== info.size)
      {
        remoteFileCacheCorruptDownloads.Inc();
        throw new Error("Size does not match expected value");
      }

      if (this.verifyContentsOnSave && this._Md5(bytes) !== info.checksum)
      {
        throw new Error("Checksum does not match expected value");
      }

      await this._CacheContentsOfRemoteStream(bytes, cachedName, resPath);
      return bytes;
    }
    finally
    {
      CcpStatisticsStopwatch.end(remoteFileCacheGetStream, stopwatchStart);
    }
  }

  /**
   * `FileExists` - whether the index lists the file, so it can be had
   * (cpp:285-288). Says nothing about whether its bytes are here.
   *
   * @implemented
   * @param {string} resPath Res path.
   * @returns {boolean} Whether the index has an entry for the path.
   */
  FileExists(resPath)
  {
    return this._GetFileInfo(resPath) !== null;
  }

  /**
   * `IsCachedLocally` - whether the file's bytes are in the cache folder
   * (cpp:290-293).
   *
   * @adapted asks the local file system directly, where Carbon asks
   *   `BePaths->FileExistsLocally`. The answer is the same: a cache-folder name
   *   is never in an index, so Carbon's paths service falls through to its local
   *   file system.
   * @param {string} resPath Res path.
   * @returns {boolean} Whether the local file system has the file's cached name.
   * @carbon
   */
  IsCachedLocally(resPath)
  {
    return this._localFileSystem.FileExists(this.GetLocallyCachedName(resPath));
  }

  /**
   * @adapted Browser delivery needs the indexed stored name without opening a native local cache file.
   * Returns the index's stored name for browser filesystem delivery, without
   * consulting or creating a local cache file. The parser retains the entry.
   * @param {string|null} resPath Published res:/ index path, or null for a routing miss.
   * @returns {string|null} Stored name, or null when the index has no entry.
   */
  GetStoredName(resPath)
  {
    const info = this._GetFileInfo(resPath);
    return info === null ? null : info.cachedName;
  }

  /**
   * `GetLocallyCachedName` - where the file's bytes are cached, or the path
   * itself when the index does not list it (cpp:295-309).
   *
   * @implemented
   * @param {string} resPath Res path.
   * @returns {string} `<cacheFolder>/<cachedName>`, or `resPath` when the index has no entry.
   * @carbon
   */
  GetLocallyCachedName(resPath)
  {
    const info = this._GetFileInfo(resPath);
    if (!info) return resPath;
    return `${this.cacheFolder}/${info.cachedName}`;
  }

  /**
   * `IsDirectory` - whether any listed path is under this one (cpp:470-485).
   *
   * @implemented
   * @param {string} resPath Res path.
   * @returns {boolean} Whether the folder index has the path, with a trailing slash; false for an invalid path.
   */
  IsDirectory(resPath)
  {
    let validatedPath = normalizeResPath(resPath);
    if (validatedPath === null) return false;
    if (!validatedPath.endsWith("/")) validatedPath += "/";
    return this._folderIndex.has(validatedPath);
  }

  /**
   * `ListDir` - a directory's files and folders, folders without their
   * trailing slash (cpp:421-456).
   *
   * @adapted returns the names, and throws Carbon's failure message, where
   *   Carbon fills a list and returns a `Be::Result`. Sorted as `std::set`
   *   orders them.
   * @param {string} resPath Res path of the directory.
   * @returns {string[]} Entry names.
   * @throws {Error} "Not a valid res path" or "Directory not found".
   */
  ListDir(resPath)
  {
    let validatedPath = normalizeResPath(resPath);
    if (validatedPath === null) throw new Error("Not a valid res path");
    if (!validatedPath.endsWith("/")) validatedPath += "/";

    const entries = this._folderIndex.get(validatedPath);
    if (!entries) throw new Error("Directory not found");

    const contents = [];
    for (const name of [ ...entries ].sort())
    {
      contents.push(name.endsWith("/") ? name.slice(0, -1) : name);
    }
    return contents;
  }

  /**
   * `RegisterOnServerFailedCallback` - called with `("Primary"|"Backup",
   * resPath, server)` when a download fails and a backup server is set.
   *
   * @implemented
   * @param {((which: string, resPath: string, server: string) => void)|null} callback Callback.
   */
  RegisterOnServerFailedCallback(callback)
  {
    this._onServerFailedCallback = callback;
  }

  /**
   * `GetThresholdForWarningLongDownloadTime` (RemoteFileCache.h:84): seconds a download may take before it warns; 0
   * never warns.
   *
   * @carbon
   * @implemented
   * @returns {number} Seconds.
   */
  GetThresholdForWarningLongDownloadTime()
  {
    return thresholdForWarningLongDownloadTime;
  }

  /**
   * `SetThresholdForWarningLongDownloadTime` (RemoteFileCache.h:85). Every cache shares it, as Carbon's global.
   *
   * @carbon
   * @implemented
   * @param {number} val Seconds.
   */
  SetThresholdForWarningLongDownloadTime(val)
  {
    thresholdForWarningLongDownloadTime = val;
  }

  /**
   * `GetThresholdForAbortingLongDownloadTime` (RemoteFileCache.h:87): seconds without data before a download
   * aborts; 0 disables it.
   *
   * @carbon
   * @implemented
   * @returns {number} Seconds.
   */
  GetThresholdForAbortingLongDownloadTime()
  {
    return thresholdForAbortingLongDownloadTime;
  }

  /**
   * `SetThresholdForAbortingLongDownloadTime` (RemoteFileCache.h:88). Every cache shares it, as Carbon's global.
   *
   * @carbon
   * @implemented
   * @param {number} val Seconds.
   */
  SetThresholdForAbortingLongDownloadTime(val)
  {
    thresholdForAbortingLongDownloadTime = val;
  }

  /**
   * The `thresholdForWarningLongDownloads` property (RemoteFileCache_Blue.cpp:192-197), over
   * GetThresholdForWarningLongDownloadTime.
   *
   * @implemented
   * @returns {number} Seconds.
   */
  @type.float64
  get thresholdForWarningLongDownloads()
  {
    return this.GetThresholdForWarningLongDownloadTime();
  }

  /**
   * Sets `thresholdForWarningLongDownloads` through SetThresholdForWarningLongDownloadTime.
   *
   * @implemented
   * @param {number} value Seconds.
   */
  set thresholdForWarningLongDownloads(value)
  {
    this.SetThresholdForWarningLongDownloadTime(value);
  }

  /**
   * The `thresholdForAbortingLongDownloads` property (RemoteFileCache_Blue.cpp:199-204), over
   * GetThresholdForAbortingLongDownloadTime.
   *
   * @implemented
   * @returns {number} Seconds.
   */
  @type.float64
  get thresholdForAbortingLongDownloads()
  {
    return this.GetThresholdForAbortingLongDownloadTime();
  }

  /**
   * Sets `thresholdForAbortingLongDownloads` through SetThresholdForAbortingLongDownloadTime.
   *
   * @implemented
   * @param {number} value Seconds.
   */
  set thresholdForAbortingLongDownloads(value)
  {
    this.SetThresholdForAbortingLongDownloadTime(value);
  }

  /**
   * `CreateFileStreamForCachedFile` - the cached bytes, verified against
   * `checksum` unless it is empty (cpp:253-283).
   *
   * @adapted one read, where Carbon retries opening five times, 10 ms apart,
   *   against another process still writing. A host store writes atomically, so
   *   a file that exists is complete.
   * @param {string} cachedName Path of the cached file in the local file system.
   * @param {string} checksum Expected lowercase hex md5, or an empty string to skip the check.
   * @returns {Promise<Uint8Array|null>} The bytes, or `null` when the file cannot be read.
   * @throws {Error} "File is corrupt" when the checksum does not match.
   * @carbon
   */
  async _CreateFileStreamForCachedFile(cachedName, checksum)
  {
    // BLUE_STATS_ZONE (RemoteFileCache.cpp:256).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "RemoteFileCache::CreateFileStreamForCachedFile");
    try
    {
      const result = await this._localFileSystem.GetStreamFromPath(cachedName, { form: BlueResFileSystemForm.BYTES, signal: null });
      if (result === null) return null;
      const bytes = result.data;
      if (checksum !== "" && this._Md5(bytes) !== checksum)
      {
        remoteFileCacheCorruptFiles.Inc();
        throw new Error("File is corrupt");
      }
      ++this.filesUsedFromCache;
      return bytes;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `GetFileInfo` - the index entry for a res path, after normalizing it (cpp:311-326).
   *
   * @implemented
   * @param {string} resPath Res path.
   * @returns {{cachedName: string, checksum: string, size: number, verified: boolean}|null} The entry, or null for an invalid or unlisted path.
   * @carbon
   */
  _GetFileInfo(resPath)
  {
    const validatedPath = normalizeResPath(resPath);
    if (validatedPath === null) return null;
    return this._fileIndex.get(validatedPath) ?? null;
  }

  /**
   * `AddFileIndexImpl` - reads `resPath,cachedName,checksum,size` lines into
   * the index; a later entry for a path replaces an earlier one (cpp:328-377).
   *
   * Reproduced exactly: keys are stored as written, not normalized, so an
   * index must already hold normalized paths; a `\r` is kept on the last
   * column read; and a line with fewer than four columns wraps back to its
   * start, because `npos + 1` is 0 - `a,b` reads checksum `a` and size `b`.
   *
   * @adapted takes the index as one string split at `\n`, where Carbon walks a byte buffer of a given size that also ends a line at a NUL
   * @param {string} contents Index text, one entry per line.
   * @carbon
   */
  _AddFileIndexImpl(contents)
  {
    for (const line of contents.split("\n"))
    {
      if (line === "") continue;

      let start = 0;
      let commaPos = RemoteFileCache._find(line, ",", start);
      const resPath = RemoteFileCache._substr(line, start, commaPos === -1 ? -1 : commaPos - start);

      start = commaPos + 1;
      commaPos = RemoteFileCache._find(line, ",", start);
      const cachedName = RemoteFileCache._substr(line, start, commaPos === -1 ? -1 : commaPos - start);

      start = commaPos + 1;
      commaPos = RemoteFileCache._find(line, ",", start);
      const checksum = RemoteFileCache._substr(line, start, commaPos === -1 ? -1 : commaPos - start);

      start = commaPos + 1;
      commaPos = RemoteFileCache._find(line, ",", start);
      const sizeAsString = RemoteFileCache._substr(line, start, commaPos === -1 ? -1 : commaPos - start);

      this._fileIndex.set(resPath, { cachedName, checksum, size: RemoteFileCache._atoi(sizeAsString), verified: false });
      this._AddResPathToFolderIndex(resPath);
    }
  }

  /**
   * `AddResPathToFolderIndex` - records each folder of a path with the entry
   * under it; folder entries keep their trailing slash (cpp:389-419).
   *
   * @adapted a folder's entries are a JS `Set` in insertion order, where Carbon's `std::set` sorts them; `ListDir` sorts on read
   * @param {string} resPath Res path as the index stores it.
   * @carbon
   */
  _AddResPathToFolderIndex(resPath)
  {
    let slashIx = resPath.indexOf("/");
    while (slashIx !== -1)
    {
      const folder = resPath.slice(0, slashIx + 1);
      const start = slashIx + 1;
      slashIx = resPath.indexOf("/", start);
      const component = slashIx === -1 ? resPath.slice(start) : resPath.slice(start, slashIx + 1);

      let entries = this._folderIndex.get(folder);
      if (!entries)
      {
        entries = new Set();
        this._folderIndex.set(folder, entries);
      }
      entries.add(component);
    }
  }

  /**
   * `CacheContentsOfRemoteStream` - stores downloaded bytes under their cached
   * name, unless something already has (cpp:503-583).
   *
   * @adapted the host's `WriteFile` does Carbon's write-to-`.tmp`-then-rename,
   *   and reports whether it stored the bytes.
   * @param {Uint8Array} bytes The downloaded bytes.
   * @param {string} cachedName Path to store them under in the local file system.
   * @param {string} _resPath Res path the bytes belong to; unused.
   * @returns {Promise<void>} Settles once the bytes are stored or skipped.
   * @carbon
   */
  async _CacheContentsOfRemoteStream(bytes, cachedName, _resPath)
  {
    // BLUE_STATS_ZONE (RemoteFileCache.cpp:506).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "RemoteFileCache::CacheContentsOfRemoteStream");
    try
    {
      if (this._localFileSystem.FileExists(cachedName)) return;
      if (await this._localFileSystem.WriteFile(cachedName, bytes))
      {
        ++this.filesCached;
        this.bytesCached += bytes.byteLength;
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `TryDownload` - the bytes at `server + prefix + filename`, or `null` (cpp:600-607).
   *
   * @adapted fetches and returns the bytes or `null`, where Carbon opens the caller's `BlueRemoteStream` with the expected size and res path and returns whether it opened
   * @param {string} server Server to download from.
   * @param {string} filename Stored name of the file.
   * @param {number} _expectedSize Expected byte size; unused.
   * @param {string} _resPath Res path of the file; unused.
   * @returns {Promise<Uint8Array|null>} The response bytes, or null when the request fails.
   * @carbon
   */
  _TryDownload(server, filename, _expectedSize, _resPath)
  {
    return this._OpenRemote(server + this.prefix + filename);
  }

  /**
   * `BlueRemoteStream::Open` as the cache uses it: the response bytes, or
   * `null` when the request fails.
   *
   * Adapted: the remote stream's long-download warning and abort (BlueRemoteStream.cpp:687, :700-719) are not
   * ported; the thresholds they read are kept (GetThresholdForWarningLongDownloadTime and its kin).
   *
   * @param {string} url URL to fetch.
   * @returns {Promise<Uint8Array|null>} The response bytes, or null for a failed request or a status that is not ok.
   */
  async _OpenRemote(url)
  {
    try
    {
      const response = await this._fetch(url);
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    }
    catch
    {
      return null;
    }
  }

  /**
   * The md5 of bytes, from the host.
   *
   * @param {Uint8Array} bytes Bytes to digest.
   * @returns {string} The host's lowercase hex md5.
   * @throws {Error} When verification needs a digest and the host supplied none.
   */
  _Md5(bytes)
  {
    if (!this._md5) throw new Error("RemoteFileCache verifies contents, and needs an md5 from its host to do so.");
    return this._md5(bytes);
  }

  /**
   * `atoi`: leading whitespace, an optional sign, then digits; 0 when there are
   * none. Carbon reads the size column with it (cpp:371).
   *
   * @param {string} text Text to read.
   * @returns {number} The integer read, or 0.
   */
  static _atoi(text)
  {
    const match = /^[\t\n\v\f\r ]*([+-]?\d+)/u.exec(text);
    return match ? Number.parseInt(match[1], 10) : 0;
  }

  /**
   * `std::string::find` from `start`, with `npos` as -1. Carbon's column split
   * relies on `npos + 1` wrapping to 0 (cpp:356-366), so a caller emulates that.
   *
   * @param {string} text Text to search.
   * @param {string} character Character to find.
   * @param {number} start Index to start from.
   * @returns {number} The index found, or -1.
   */
  static _find(text, character, start)
  {
    if (start > text.length) return -1;
    return text.indexOf(character, start);
  }

  /**
   * `std::string::substr(start, count)`, where a count of -1 is `npos`.
   *
   * @param {string} text Text to cut.
   * @param {number} start Index of the first character.
   * @param {number} count Characters to take, or -1 for the rest.
   * @returns {string} The substring.
   */
  static _substr(text, start, count)
  {
    return count === -1 ? text.slice(start) : text.slice(start, start + count);
  }
}
