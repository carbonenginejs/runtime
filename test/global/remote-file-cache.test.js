import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { BlueResFileSystemRemote, BluePaths, RemoteFileCache, CjsBlueResFileSystemFetch, IBlueResFileSystem } from "../../npm/dist/blue/index.js";
import { normalizeResPath } from "../../npm/dist/blue/services/path.js";
import { localFileSystem } from "../support/localFileSystem.js";
import { MarkerTag } from "../support/markerTags.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
const { methodRow } = classRows(ClassInfo);

// Carbon blue/src/RemoteFileCache.cpp, BlueResFileSystemRemote.cpp and
// BluePaths.cpp: an index says a file CAN be had; the cache folder says its
// bytes are HERE. The two answers differ, and the low-detail swap depends on
// the second.

const md5 = bytes => createHash("md5").update(bytes).digest("hex");
const bytesOf = text => new TextEncoder().encode(text);

const HULL = bytesOf("hull bytes");
const TEXTURE = bytesOf("texture bytes");

const INDEX = [
  `res:/model/ship/hull.gr2,ab/ab01_${md5(HULL)},${md5(HULL)},${HULL.byteLength},99`,
  `res:/model/ship/hull.black,cd/cd02_x,${md5(HULL)},${HULL.byteLength}`,
  `res:/texture/a.dds,ef/ef03_${md5(TEXTURE)},${md5(TEXTURE)},${TEXTURE.byteLength}\r`,
  ""
].join("\n");

/** A fetch answering from `served` (url to bytes), recording each url asked. */
function serve(served)
{
  const asked = [];
  const fetch = async url =>
  {
    asked.push(url);
    const bytes = served.get(url);
    return bytes
      ? { ok: true, arrayBuffer: async () => bytes.slice().buffer }
      : { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
  };
  return { fetch, asked };
}

function createCache(options = {})
{
  const store = options.store ?? localFileSystem();
  const cache = new RemoteFileCache({ localFileSystem: store, fetch: options.fetch, md5 });
  cache.SetServer("http://primary");
  cache.AddFileIndex(INDEX);
  return { cache, store };
}

test("normalizeResPath follows Carbon's NormalizeResPath", () =>
{
  assert.equal(normalizeResPath("res:\\Model\\\\Ship/./a/../Hull.GR2"), "res:/model/ship/hull.gr2");
  assert.equal(normalizeResPath("res:/a/../.."), null, "climbing above the root is invalid");
  assert.equal(normalizeResPath("cache:/ResFiles/x"), null, "only res: and dynamic: are res paths");
  assert.equal(normalizeResPath("dynamic:/Gradient_1D/AbC/="), "dynamic:/gradient_1d/AbC/=");
});

test("the index answers FileExists; the cache folder answers IsCachedLocally", () =>
{
  const { cache, store } = createCache();
  assert.equal(cache.FileExists("res:/Model/Ship/Hull.gr2"), true, "lookups normalize");
  assert.equal(cache.FileExists("res:/model/ship/missing.gr2"), false);

  assert.equal(cache.IsCachedLocally("res:/model/ship/hull.gr2"), false, "listed is not here");
  store.present.add(`cache:/ResFiles/ab/ab01_${md5(HULL)}`);
  assert.equal(cache.IsCachedLocally("res:/model/ship/hull.gr2"), true);

  assert.equal(cache.GetLocallyCachedName("res:/model/ship/hull.gr2"), `cache:/ResFiles/ab/ab01_${md5(HULL)}`);
  assert.equal(cache.GetLocallyCachedName("res:/unlisted.gr2"), "res:/unlisted.gr2");
});

test("index parsing reproduces Carbon's column split", () =>
{
  const { cache } = createCache();

  // A later entry for the same path replaces the earlier (cpp:368).
  cache.AddFileIndex("res:/model/ship/hull.gr2,zz/zz99,feed,7\n");
  assert.equal(cache.GetLocallyCachedName("res:/model/ship/hull.gr2"), "cache:/ResFiles/zz/zz99");

  // A short line wraps back to its start, because npos + 1 is 0: "a,b" reads
  // checksum "a" and size "b" (atoi 0). It is listed all the same.
  cache.AddFileIndex("res:/short.gr2,b");
  assert.equal(cache.FileExists("res:/short.gr2"), true);
  assert.equal(cache.GetLocallyCachedName("res:/short.gr2"), "cache:/ResFiles/b");
});

test("ListDir and IsDirectory answer from the folder index", () =>
{
  const { cache } = createCache();
  assert.equal(cache.IsDirectory("res:/model/ship"), true);
  assert.equal(cache.IsDirectory("res:/model/ship/hull.gr2"), false);
  assert.deepEqual(cache.ListDir("res:/model"), [ "ship" ]);
  assert.deepEqual(cache.ListDir("res:/model/ship/"), [ "hull.black", "hull.gr2" ]);
  assert.throws(() => cache.ListDir("res:/nothing"), /^Error: Directory not found$/u);
  assert.throws(() => cache.ListDir("cache:/x"), /^Error: Not a valid res path$/u);
});

test("a listed file downloads, verifies and is cached; the next read comes from the cache", async () =>
{
  const { fetch, asked } = serve(new Map([ [ `http://primary/res/ab/ab01_${md5(HULL)}`, HULL ] ]));
  const { cache, store } = createCache({ fetch });

  const first = await cache.GetStreamFromPathW("res:/model/ship/hull.gr2");
  assert.deepEqual(first, HULL);
  assert.equal(cache.filesDownloaded, 1);
  assert.equal(cache.filesCached, 1);
  assert.equal(cache.IsCachedLocally("res:/model/ship/hull.gr2"), true);

  const second = await cache.GetStreamFromPathW("res:/model/ship/hull.gr2");
  assert.deepEqual(second, HULL);
  assert.equal(asked.length, 1, "the cached copy was downloaded again");
  assert.equal(cache.filesUsedFromCache, 1);
  assert.equal(store.files.size, 1);

  await assert.rejects(cache.GetStreamFromPathW("res:/unlisted.gr2"), /^Error: File does not exist on remote server$/u);
});

test("a download that does not match the index is refused and not cached", async () =>
{
  // The index md5 and size are the ORIGINAL file's. Bytes in any other form -
  // a converted representation - fail here, and must not be stored under the
  // original's content address.
  const wrongSize = serve(new Map([ [ `http://primary/res/ab/ab01_${md5(HULL)}`, bytesOf("converted") ] ]));
  const sized = createCache({ fetch: wrongSize.fetch });
  await assert.rejects(sized.cache.GetStreamFromPathW("res:/model/ship/hull.gr2"), /^Error: Size does not match expected value$/u);
  assert.equal(sized.store.files.size, 0);

  const sameSize = bytesOf("hull BYTES");
  const wrongSum = serve(new Map([ [ `http://primary/res/ab/ab01_${md5(HULL)}`, sameSize ] ]));
  const summed = createCache({ fetch: wrongSum.fetch });
  await assert.rejects(summed.cache.GetStreamFromPathW("res:/model/ship/hull.gr2"), /^Error: Checksum does not match expected value$/u);
  assert.equal(summed.store.files.size, 0);
});

test("a corrupt cached copy is removed and downloaded again", async () =>
{
  const cachedName = `cache:/ResFiles/ab/ab01_${md5(HULL)}`;
  const store = localFileSystem([], new Map([ [ cachedName, bytesOf("corrupted!") ] ]));
  const { fetch, asked } = serve(new Map([ [ `http://primary/res/ab/ab01_${md5(HULL)}`, HULL ] ]));
  const { cache } = createCache({ fetch, store });

  assert.deepEqual(await cache.GetStreamFromPathW("res:/model/ship/hull.gr2"), HULL);
  assert.equal(asked.length, 1);
  assert.deepEqual(store.files.get(cachedName), HULL);
});

test("a failed primary download falls back to the backup server and reports both", async () =>
{
  const { fetch, asked } = serve(new Map([ [ `http://backup/res/ab/ab01_${md5(HULL)}`, HULL ] ]));
  const { cache } = createCache({ fetch });
  cache.backupServer = "http://backup";
  cache.primaryServerFailThreshold = 0;
  const reports = [];
  cache.RegisterOnServerFailedCallback((which, resPath, server) => reports.push([ which, resPath, server ]));

  assert.deepEqual(await cache.GetStreamFromPathW("res:/model/ship/hull.gr2"), HULL);
  assert.deepEqual(asked, [ `http://primary/res/ab/ab01_${md5(HULL)}`, `http://backup/res/ab/ab01_${md5(HULL)}` ]);
  // Past the threshold the backup replaces the primary before the report is
  // made, so the report names the backup (cpp:163-178).
  assert.equal(cache.server, "http://backup");
  assert.deepEqual(reports, [ [ "Primary", "res:/model/ship/hull.gr2", "http://backup" ] ]);
});

test("the remote file system substitutes black for red", async () =>
{
  const { cache } = createCache();
  const remote = new BlueResFileSystemRemote(cache);
  assert.equal(remote.FileExists("res:/model/ship/hull.red"), true);
  const results = new Set();
  remote.GetDirectoryContents("res:/model/ship", results);
  assert.deepEqual([ ...results ].sort(), [ "hull.gr2", "hull.red" ]);
  remote.GetDirectoryContents("res:/nothing", results);
  assert.equal(results.size, 2, "a missing directory adds nothing");
  assert.equal(await remote.GetStreamFromPath("res:/unlisted.gr2"), null);
  assert.equal(remote.ResolvePathW("res:/unlisted.gr2"), null);
});

test("paths separates listed from here, and neither is the resource manager's", () =>
{
  const { cache, store } = createCache();
  const paths = new BluePaths();
  const local = localFileSystem([ "res:/local/only.dds" ]);
  paths.SetLocalFileSystem(local);
  paths.SetRemoteFileCache(cache);
  paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));

  assert.equal(paths.FileExists("res:/model/ship/hull.gr2"), true, "listed");
  assert.equal(paths.FileExistsLocally("res:/model/ship/hull.gr2"), false, "listed is not here");
  assert.equal(paths.FileNeedsDownload("res:/model/ship/hull.gr2"), true);

  store.present.add(`cache:/ResFiles/ab/ab01_${md5(HULL)}`);
  assert.equal(paths.FileExistsLocally("res:/model/ship/hull.gr2"), true);
  assert.equal(paths.FileNeedsDownload("res:/model/ship/hull.gr2"), false);

  assert.equal(paths.FileExistsLocally("res:/local/only.dds"), true, "the local file system counts");
  assert.equal(paths.FileExists("res:/local/only.dds"), true);
  assert.equal(paths.FileNeedsDownload("res:/local/only.dds"), false);

  assert.equal(paths.IsDirectory("res:/model"), true);
  assert.deepEqual([ ...paths.GetDirectoryContents("res:/model") ], [ "ship" ]);

  const empty = new BluePaths();
  assert.equal(empty.FileExists("res:/model/ship/hull.gr2"), false, "nothing installed, nothing exists");
  assert.equal(empty.FileExistsLocally("res:/model/ship/hull.gr2"), false);
});

test("GetStreamFromPathW is Carbon's method, exposed as GetStreamFromPath (RemoteFileCache_Blue.cpp:167-174)", async () =>
{
  const { fetch } = serve(new Map([ [ `http://primary/res/ab/ab01_${md5(HULL)}`, HULL ] ]));
  const { cache } = createCache({ fetch });

  assert.deepEqual(await cache.GetStreamFromPathW("res:/model/ship/hull.gr2"), HULL);
  assert.equal(Object.hasOwn(RemoteFileCache.prototype, "GetStreamFromPath"), false, "one method for the exposed member");
  await assert.rejects(cache.GetStreamFromPathW("res:/unlisted.gr2"), /^Error: File does not exist on remote server$/u);

  const row = methodRow(RemoteFileCache, "GetStreamFromPathW");
  assert.equal(row.macro, "MAP_METHOD_AND_WRAP");
  assert.equal(row.name, "GetStreamFromPath");
  assert.equal(MarkerTag("RemoteFileCache", row.key), "adapted");
});

/** A concrete Fetch-backed indexed filesystem, with its declared source protocol. */
function indexedSource(protocol, fetch)
{
  const FetchSource = class extends CjsBlueResFileSystemFetch
  {
    static protocols = [protocol];
  };
  const RemoteSource = class extends BlueResFileSystemRemote
  {
    static protocols = [protocol];
  };
  const transport = new FetchSource({fetch, retries:0, paths:{[protocol]:"https://bytes.example/root/"}});
  const cache = new RemoteFileCache();
  return {transport, cache, fileSystem:new RemoteSource(cache, transport)};
}

test("indexed browser sources load full URLs sequentially and later index entries replace earlier ones", async () =>
{
  const calls = [];
  const {cache, fileSystem} = indexedSource("res", async url =>
  {
    calls.push(url);
    if (url === "https://first-index.example/A.txt") return new Response("res:/a.bin,old.bin,old,1\n");
    if (url === "https://second-index.example/B.txt")
    {
      assert.equal(cache.GetStoredName("res:/a.bin"), "old.bin", "first index was applied before reading the second");
      return new Response("res:/a.bin,Case/Stored.bin,new,2\n");
    }
    assert.equal(url, "https://bytes.example/root/Case/Stored.bin");
    return new Response(Uint8Array.of(9,10));
  });
  await fileSystem.LoadIndices(["https://first-index.example/A.txt", "https://second-index.example/B.txt"]);
  assert.equal(cache.GetStoredName("res:/a.bin"), "Case/Stored.bin");
  assert.equal(cache.GetStoredName("res:/absent.bin"), null);
  assert.equal(fileSystem.FileExists("res:/a.bin"), true);
  assert.equal(fileSystem.ResolvePathW("res:/a.bin"), "https://bytes.example/root/Case/Stored.bin");
  assert.deepEqual(Array.from((await fileSystem.GetStreamFromPath("res:/a.bin", {form:"bytes"})).data), [9,10]);
  assert.deepEqual(calls, ["https://first-index.example/A.txt", "https://second-index.example/B.txt", "https://bytes.example/root/Case/Stored.bin"]);
});

test("indexed source protocols stay isolated for existence directories and byte reads", async () =>
{
  const calls = [];
  const {cache, fileSystem} = indexedSource("app", async url => { calls.push(url); return new Response(Uint8Array.of(3)); });
  cache.AddFileIndex("res:/folder/a.black,Case/A.red,hash,1\n");
  const paths = new BluePaths();
  paths.RegisterFileSystem(fileSystem);
  assert.equal(paths.FileExists("app:/folder/a.red"), true);
  assert.equal(paths.FileExists("res:/folder/a.red"), false);
  assert.equal(paths.FileExists("other:/folder/a.red"), false);
  assert.equal(paths.IsDirectory("app:/folder"), true);
  assert.equal(paths.IsDirectory("res:/folder"), false);
  assert.deepEqual([...paths.GetDirectoryContents("app:/folder")], ["a.red"]);
  assert.deepEqual([...paths.GetDirectoryContents("res:/folder")], []);
  assert.equal(await fileSystem.GetStreamFromPath("other:/folder/a.red", {form:"bytes"}), null);
  assert.equal(fileSystem.ResolvePathW("other:/folder/a.red"), null);
  assert.deepEqual(calls, []);
  assert.deepEqual(Array.from((await paths.GetStreamFromPath("app:/folder/a.red", {accept:["bytes"]})).data), [3]);
  assert.deepEqual(calls, ["https://bytes.example/root/Case/A.red"], "stored address is not rewritten as a logical .red path");
});

test("indexed browser reads forward the exact request and preserve partial response coverage", async t =>
{
  const controller = new AbortController();
  const request = {form:"bytes", offset:4, byteLength:3, signal:controller.signal};
  const {cache, transport, fileSystem} = indexedSource("res", async (url, options) =>
  {
    assert.equal(url, "https://bytes.example/root/Stored.bin");
    assert.equal(options.headers.Range, "bytes=4-6");
    return new Response(Uint8Array.of(4,5,6), {status:206, headers:{"Content-Range":"bytes 4-6/20"}});
  });
  cache.AddFileIndex("res:/a.bin,Stored.bin,hash,20\n");
  const read = transport.GetStreamFromPath;
  t.mock.method(transport, "GetStreamFromPath", function(path, actual)
  {
    assert.equal(actual, request);
    return read.call(this, path, actual);
  });
  const result = await fileSystem.GetStreamFromPath("res:/a.bin", request);
  assert.deepEqual(result, {form:"bytes", data:Uint8Array.of(4,5,6), offset:4, totalByteLength:20});
});

test("indexed browser whole200 range fallback stays complete for BufferRes slicing", async () =>
{
  const {cache, fileSystem} = indexedSource("res", async () => new Response(Uint8Array.of(1,2,3,4)));
  cache.AddFileIndex("res:/a.bin,stored.bin,hash,4\n");
  assert.deepEqual(await fileSystem.GetStreamFromPath("res:/a.bin", {form:"bytes", offset:1, byteLength:2}),
    {form:"bytes", data:Uint8Array.of(1,2,3,4), offset:0, totalByteLength:4, rangeIgnored:true});
});

test("indexed browser misses do not use native cache and only absent transport results fall through", async t =>
{
  let status = 404;
  let calls = 0;
  const {cache, fileSystem} = indexedSource("res", async () => { calls++; return new Response(null, {status}); });
  t.mock.method(cache, "GetStreamFromPathW", () => assert.fail("browser delivery must not enter the native host cache"));
  cache.AddFileIndex("res:/a.bin,stored.bin,hash,1\n");
  assert.equal(await fileSystem.GetStreamFromPath("res:/not-indexed.bin", {form:"bytes"}), null);
  assert.equal(calls, 0);
  assert.equal(await fileSystem.GetStreamFromPath("res:/a.bin", {form:"bytes"}), null);
  status = 401;
  await assert.rejects(fileSystem.GetStreamFromPath("res:/a.bin", {form:"bytes"}), error => error.code === "CJS_RESOURCE_FETCH_FAILED" && error.status === 401);
  assert.equal(calls, 2);
});

test("indexed browser cancellation preserves the caller reason without cache fallback", async t =>
{
  const {cache, fileSystem} = indexedSource("res", async () => assert.fail("already aborted request cannot fetch"));
  t.mock.method(cache, "GetStreamFromPathW", () => assert.fail("cancellation cannot fall back to the native cache"));
  cache.AddFileIndex("res:/a.bin,stored.bin,hash,1\n");
  const controller = new AbortController();
  const reason = new Error("synthetic source cancellation");
  controller.abort(reason);
  await assert.rejects(fileSystem.GetStreamFromPath("res:/a.bin", {form:"bytes", signal:controller.signal}), error => error === reason);
});

test("missing full index fails before a later index is read", async () =>
{
  const calls = [];
  const {fileSystem} = indexedSource("res", async url => { calls.push(url); return new Response(null, {status:404}); });
  await assert.rejects(fileSystem.LoadIndices(["https://indices.example/missing.txt", "https://indices.example/later.txt"]),
    /^Error: File index does not exist: https:\/\/indices.example\/missing.txt$/u);
  assert.deepEqual(calls, ["https://indices.example/missing.txt"]);
});

test("filesystem metadata and native cache field rows remain registered", () =>
{
  const cache = new RemoteFileCache();
  const remote = new BlueResFileSystemRemote(cache);
  const fetch = new CjsBlueResFileSystemFetch({fetch:async () => new Response()});
  for (const [Class, instance] of [[BlueResFileSystemRemote, remote], [CjsBlueResFileSystemFetch, fetch]])
  {
    assert.equal(ClassInfo.exposeToBlue(Class).classId, Class.name);
    assert.equal(BeClasses.DynamicCast(instance, IBlueResFileSystem), instance);
  }
  const {fieldRow} = classRows(ClassInfo);
  for (const key of ["server", "backupServer", "prefix", "cacheFolder", "registerDownloadErrors", "primaryServerFailThreshold",
    "bytesDownloaded", "filesDownloaded", "bytesCached", "filesCached", "filesUsedFromCache", "fullHeaderLogging",
    "verifyContentsOnSave", "verifyContentsOnLoad"])
    assert.equal(fieldRow(RemoteFileCache, key).key, key);
  assert.equal(methodRow(RemoteFileCache, "GetStoredName"), null, "browser lookup adds no native exposed method");
});
test("the long-download thresholds are Carbon's two properties over values every cache shares (RemoteFileCache_Blue.cpp:192-204)", () =>
{
  const first = new RemoteFileCache(), second = new RemoteFileCache();
  try
  {
    assert.equal(first.thresholdForWarningLongDownloads, 3, "BlueRemoteStream.cpp:27");
    assert.equal(first.thresholdForAbortingLongDownloads, 30, "BlueRemoteStream.cpp:28");
    first.thresholdForWarningLongDownloads = 5;
    second.SetThresholdForAbortingLongDownloadTime(0);
    assert.equal(second.GetThresholdForWarningLongDownloadTime(), 5, "a global: every cache reads the same value");
    assert.equal(first.thresholdForAbortingLongDownloads, 0);
    const { propertyRows } = classRows(ClassInfo);
    const names = propertyRows(RemoteFileCache).map(row => row.name);
    assert.deepEqual(names.filter(name => name.startsWith("threshold")), [ "thresholdForWarningLongDownloads", "thresholdForAbortingLongDownloads" ]);
  }
  finally
  {
    first.SetThresholdForWarningLongDownloadTime(3);
    first.SetThresholdForAbortingLongDownloadTime(30);
  }
});
