import assert from "node:assert/strict";
import test from "node:test";
import { blue, BeCallbackMan, BlueCallbackMan } from "../../npm/dist/blue/index.js";

/** Blue's own children, put back after each test that stands in for them. */
const real = Object.fromEntries([ "callbackMan", "resMan", "desMan" ]
  .map(name => [ name, blue[name] ]));

/** The one `blue` with logging stand-ins for its children; the test's end puts the real ones back. */
function isolated(t, log)
{
  const holder = blue;
  t.after(() => Object.assign(blue, real));
  for (const name of [ "callbackMan", "resMan", "desMan" ])
  {
    holder[name] = {
      async Initialize(received)
      {
        assert.equal(received, holder);
        log.push(name);
      }
    };
  }
  return holder;
}

test("Blue composition attaches one callback manager and does not initialize the desMan on import", () =>
{
  assert.equal(blue.callbackMan, BeCallbackMan);
  assert.equal(blue.desMan._scheduler, null);
  assert.equal(blue.desMan._claimsPlan, null);
  assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), false);
  assert.equal("audio" in blue, false, "audio is the library's, not Blue's");
});

test("Blue awaits each child in dependency order and retains its composed core instances", async t =>
{
  const log = [];
  const holder = isolated(t, log);
  const original = [ holder.callbackMan, holder.resMan, holder.desMan, holder.paths, holder.os ];
  let release;
  const wait = new Promise(resolve =>
  {
    release = resolve;
  });
  holder.callbackMan.Initialize = async received =>
  {
    assert.equal(received, holder);
    log.push("callback-start");
    await wait;
    log.push("callback-end");
  };
  const started = holder.Initialize();
  assert.deepEqual(log, [ "callback-start" ]);
  release();
  assert.equal(await started, holder);
  assert.deepEqual(log, [ "callback-start", "callback-end", "resMan", "desMan" ]);
  assert.deepEqual([ holder.callbackMan, holder.resMan, holder.desMan, holder.paths, holder.os ], original);
});

test("child failure propagates without invoking later children or restoring providers", async t =>
{
  const log = [];
  const holder = isolated(t, log);
  const error = new Error("resource startup failure");
  holder.resMan.Initialize = async () =>
  {
    throw error;
  };
  await assert.rejects(holder.Initialize(), caught => caught === error);
  assert.deepEqual(log, [ "callbackMan" ]);
});

test("explicit global startup initializes actual core owners without loading domains", async t =>
{
  const previous = BlueCallbackMan.useWorkers;
  BlueCallbackMan.useWorkers = false;
  try
  {
    assert.equal(await blue.Initialize(), blue);
    assert.equal(blue.callbackMan, BeCallbackMan);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
    assert.equal(blue.os.IsRegisteredForTicks(BeCallbackMan._ticker), true);
    assert.equal(blue.desMan._scheduler, blue.os.scheduler);
    assert.equal(blue.os.scheduler.traversal, blue.traversal);
    assert.equal(blue.desMan._scenes, blue.scenes);
    assert.notEqual(blue.desMan._claimsPlan, null);
    assert.equal("sof" in blue, false, "the SOF is the library's");
    assert.equal(blue.resMan.GetPendingLoads(), 0);
  }
  finally
  {
    BlueCallbackMan.useWorkers = previous;
  }
});
