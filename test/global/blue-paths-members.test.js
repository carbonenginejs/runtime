// BluePaths' members Carbon exposes (BluePaths_Blue.cpp:21-198): the search paths forward to the local file system,
// ResolvePath asks the registered file systems first, listdir sorts as Carbon's std::set, and open reads through them.
import assert from "node:assert/strict";
import test from "node:test";
import { BluePaths, BlueResFileSystemLocal, BlueResFileSystemRemote, RemoteFileCache } from "../../npm/dist/blue/index.js";

/** A local file system that serves res, as a host's does. */
class TestLocalFileSystem extends BlueResFileSystemLocal
{
  static protocols = [ "res" ];
}

/** BluePaths over a local file system whose search-path methods answer fixed values and record their calls. */
function withLocal(t)
{
  const paths = new BluePaths();
  const local = new TestLocalFileSystem();
  const calls = [];
  for (const [ name, result ] of [
    [ "InitializeStdAppPaths", undefined ],
    [ "SetSearchPathW", null ],
    [ "GetSearchPathW", "c:/res" ],
    [ "ClearSearchPaths", undefined ],
    [ "ResolvePathW", null ],
    [ "ResolvePathForWritingW", "c:/write/x" ],
    [ "ResolvePathToRootW", "res:/x" ],
    [ "GetAllSearchPaths", { res: "c:/res" } ],
    [ "GetExpandedSearchPaths", { res: [ "c:/res" ] } ],
    [ "GetExpandedSearchPaths__Key", [ "c:/res" ] ],
    [ "GetInitialWorkingDirectory", "c:/work" ],
    [ "LogPaths", undefined ]
  ])
  {
    t.mock.method(local, name, (...args) => { calls.push([ name, ...args ]); return result; });
  }
  paths.SetLocalFileSystem(local);
  return { paths, local, calls };
}

test("the search-path members forward to the local file system, as Carbon's BluePaths does (BluePaths.cpp:66-141, :349-352)", t =>
{
  const { paths, calls } = withLocal(t);

  paths.InitializeStdAppPaths();
  assert.equal(paths.SetSearchPath("res", "c:/res"), null);
  assert.equal(paths.GetSearchPath("res"), "c:/res");
  paths.ClearSearchPaths();
  assert.equal(paths.ResolvePathForWritingW("res:/x"), "c:/write/x");
  assert.equal(paths.ResolvePathToRootW("res", "c:/res/x"), "res:/x");
  assert.deepEqual(paths.GetAllSearchPathsAsDict(), { res: "c:/res" });
  assert.deepEqual(paths.GetExpandedSearchPathsAsDict(), { res: [ "c:/res" ] });
  assert.deepEqual(paths.GetExpandedSearchPaths("res"), [ "c:/res" ]);
  assert.equal(paths.initialWorkingDirectory, "c:/work");
  paths.LogPaths();

  assert.deepEqual(calls, [
    [ "InitializeStdAppPaths" ],
    [ "SetSearchPathW", "res", "c:/res" ],
    [ "GetSearchPathW", "res" ],
    [ "ClearSearchPaths" ],
    [ "ResolvePathForWritingW", "res:/x" ],
    [ "ResolvePathToRootW", "res", "c:/res/x" ],
    [ "GetAllSearchPaths" ],
    [ "GetExpandedSearchPaths" ],
    [ "GetExpandedSearchPaths__Key", "res" ],
    [ "GetInitialWorkingDirectory" ],
    [ "LogPaths" ]
  ]);
});

test("ResolvePathW takes the first file system that resolves the path, else where a write would go (BluePaths.cpp:81-94)", t =>
{
  const { paths } = withLocal(t);
  const remote = new BlueResFileSystemRemote(new RemoteFileCache());
  t.mock.method(remote, "ResolvePathW", path => (path === "res:/a" ? "cache:/a" : null));
  paths.RegisterFileSystemAfterLocal(remote);

  assert.equal(paths.ResolvePathW("res:/a"), "cache:/a");
  assert.equal(paths.ResolvePathW("res:/b"), "c:/write/x");

  const first = new BlueResFileSystemRemote(new RemoteFileCache());
  paths.RegisterFileSystemBeforeLocal(first);
  assert.equal(paths._resFileSystems[0], first, "before the local one");
  assert.equal(paths.IsFileSystemRegistered(first), true);
});

test("listdir is the directory's contents sorted as Carbon's std::set keeps them (BluePaths.cpp:271-280)", () =>
{
  const paths = new BluePaths();
  const cache = new RemoteFileCache();
  const files = [ "res:/dir/b.txt", "res:/dir/A.txt", "res:/dir/a.txt", "res:/dir/sub/c.txt" ];
  cache.AddFileIndex(files.map((path, index) => `${path},synthetic/${index},checksum,1`).join("\n"));
  paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));

  const listed = paths.listdir("res:/dir/");
  assert.ok(listed.length > 0);
  assert.deepEqual(listed, [ ...paths.GetDirectoryContents("res:/dir/", new Set()) ].sort());
  assert.deepEqual(listed, [ ...listed ].sort(), "by UTF-16 code unit");
});

test("open reads through the file systems, and fails to write or append without a disk (BluePaths.cpp:282-321)", async t =>
{
  const paths = new BluePaths();
  const stream = { name: "stream" };
  t.mock.method(paths, "GetStreamFromPath", async path => (path === "res:/found.bin" ? stream : null));

  assert.equal(await paths.Open("res:/found.bin"), stream);
  assert.equal(await paths.Open("res:/found.bin", "r"), stream);
  await assert.rejects(paths.Open("res:/missing.bin"), { message: "Couldn't open file" });
  await assert.rejects(paths.Open("res:/found.bin", "wb"), { message: "Couldn't create file" });
  await assert.rejects(paths.Open("res:/found.bin", "a"), { message: "Couldn't open file" });

  assert.equal(await paths.GetFileContentsWithYield("res:/found.bin"), stream);
  await assert.rejects(paths.GetFileContentsWithYield("res:/missing.bin"));
});
