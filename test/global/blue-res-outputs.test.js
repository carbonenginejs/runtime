// The outputs service: written files routed to an output by the path's
// protocol, as the paths service routes reads (ours; see ICjsBlueResOutput.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import { blue, BlueResMan, BluePaths, CjsBlueResOutputMemory, CjsBlueResOutputs } from "../../npm/dist/blue/index.js";
import { cjs } from "../../npm/dist/core/index.js";
import "../support/frameLoop.js";
import { freshOS } from "../support/freshOS.js";

/** A memory output for a second protocol. */
class TestCacheOutput extends CjsBlueResOutputMemory
{
  static protocols = [ "cache" ];
}

test("Write goes to the first output that takes the path's protocol", async () =>
{
  const res = new CjsBlueResOutputMemory(), cache = new TestCacheOutput(), later = new CjsBlueResOutputMemory();
  const outputs = new CjsBlueResOutputs().RegisterOutput(cache).RegisterOutput(res).RegisterOutput(later);
  const bytes = new Uint8Array([ 1, 2, 3 ]);

  await outputs.Write("res:/graphics/a.black", bytes);
  await outputs.Write("RES:/graphics/b.black", bytes);
  await outputs.Write("cache:/c.bin", bytes);

  assert.equal(res.Read("res:/graphics/a.black"), bytes);
  assert.equal(res.Read("RES:/graphics/b.black"), bytes, "the protocol matches in any case");
  assert.equal(cache.Read("cache:/c.bin"), bytes);
  assert.equal(cache.Read("res:/graphics/a.black"), null);
  assert.equal(later.Read("res:/graphics/a.black"), null, "only the first output that takes it");
});

test("Write with no output for the path throws naming it", async () =>
{
  const outputs = new CjsBlueResOutputs().RegisterOutput(new CjsBlueResOutputMemory());

  for (const path of [ "cache:/c.bin", "graphics/no-protocol.black" ])
  {
    await assert.rejects(outputs.Write(path, new Uint8Array()), error =>
      error.code === "CJS_BLUE_NO_OUTPUT" && error.path === path && error.message.includes(path));
  }
});

test("the memory output reads back the last bytes written", async () =>
{
  const memory = new CjsBlueResOutputMemory();
  const outputs = new CjsBlueResOutputs().RegisterOutput(memory);

  await outputs.Write("res:/a.black", new Uint8Array([ 1 ]));
  await outputs.Write("res:/a.black", new Uint8Array([ 2, 3 ]));

  assert.deepEqual([ ...memory.Read("res:/a.black") ], [ 2, 3 ]);
  assert.equal(memory.Read("res:/missing.black"), null);
});

test("Unregister and IsOutputRegistered follow the paths service's", () =>
{
  const memory = new CjsBlueResOutputMemory(), outputs = new CjsBlueResOutputs().RegisterOutput(memory);

  assert.equal(outputs.IsOutputRegistered(memory), true);
  outputs.UnregisterOutput(memory);
  assert.equal(outputs.IsOutputRegistered(memory), false);
  assert.throws(() => outputs.UnregisterOutput(memory), /Output not found/);
});

test("CjsLibrary's outputs configuration registers on blue.outputs and refuses another value", async t =>
{
  const memory = new CjsBlueResOutputMemory();
  const library = cjs;
  const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os };
  Object.assign(blue, { resMan: new BlueResMan(), paths: new BluePaths(), os: freshOS() });
  t.after(async () =>
  {
    await library.Shutdown();
    blue.outputs.UnregisterOutput(memory);
    Object.assign(blue, previous);
  });

  await library.Initialize({ library: { outputs: { files: memory } } });

  assert.equal(blue.outputs.IsOutputRegistered(memory), true);
  await blue.outputs.Write("res:/written.black", new Uint8Array([ 7 ]));
  assert.deepEqual([ ...memory.Read("res:/written.black") ], [ 7 ]);
  await assert.rejects(library.AcquireBackend({ library: { outputs: { files: {} } } }), /Invalid configuration entry: outputs\.files/);
});
