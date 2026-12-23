import assert from "node:assert/strict";
import test from "node:test";

// Blue's composition (the desMan that ends a thread status), as the library has it.
import "../../npm/dist/blue/index.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import { CjsResManWorkerLoader } from "../../npm/dist/blue/worker/CjsResManWorkerLoader.js";
import { CjsResManMainThreadLoader } from "../../npm/dist/blue/worker/CjsResManMainThreadLoader.js";
import { CjsResManWorker } from "../../npm/dist/blue/worker/CjsResManWorker.js";
import { BlueCallbackMan } from "../../npm/dist/blue/services/BlueCallbackMan.js";
import { BlueCallbackManWorker } from "../../npm/dist/blue/worker/BlueCallbackManWorker.js";
import { CjsDdsFormat } from "../../npm/dist/resource/formats/dds/index.js";
import { CjsPngFormat } from "../../npm/dist/resource/formats/png/index.js";
import {
  DECODE_BITMAP_CALLBACK,
  DecodeBitmap,
  IMAGE_DECODE_CALLBACK_MODULES
} from "../../npm/dist/resource/imageio/imageDecodeCallbacks.js";

// Not everyone can run workers, and a worker that fails must not fail the
// load: the job runs on the main thread instead. These
// cover each way a worker fails, for both dispatch paths - the resource
// worker (CjsResManWorkerLoader: GR2, DDS and the other declared formats) and
// BeCallbackMan (BlueCallbackMan: image decode, DXT/BC). Workers are faked
// in-process: a healthy one runs the real worker host on structured clones.
// A job that fails inside a healthy worker is the input's fault, and its error
// must reach the caller without a fallback.

const BROKEN_MODULE = new URL("./fixtures/absent-worker-module.mjs", import.meta.url).href;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

const { LOGTYPE_NOTICE: NOTICE, LOGTYPE_WARN: WARN } = CcpLog.LogType;

/**
 * Collects the notices and warnings logged on a channel while a test runs: a
 * platform with no Worker is a notice, a worker that fails is a warning.
 */
function recordWarnings(t, object)
{
  const lines = [];
  const echo = (channel, type, _userData, message) =>
  {
    if (channel.object === object && (type === NOTICE || type === WARN)) lines.push({ type, message });
  };
  CcpLog.RegisterLogEcho(echo, NOTICE);
  t.after(() => CcpLog.UnregisterLogEcho(echo));
  return lines;
}

/** A 4x4 uncompressed RGBA DDS, or twelve bytes that are no DDS when `short` is set. */
function ddsBytes({ short = false } = {})
{
  if (short) return new Uint8Array(12);
  const bytes = new Uint8Array(128 + 64);
  const view = new DataView(bytes.buffer);
  for (const [ offset, value ] of [ [ 0, 0x20534444 ], [ 4, 124 ], [ 8, 0x1007 ], [ 12, 4 ], [ 16, 4 ], [ 28, 1 ], [ 76, 32 ],
    [ 80, 0x41 ], [ 88, 32 ], [ 92, 255 ], [ 96, 65280 ], [ 100, 16711680 ], [ 104, 4278190080 ], [ 108, 0x1000 ] ])
  {
    view.setUint32(offset, value, true);
  }
  for (let i = 128; i < bytes.length; ++i) bytes[i] = (i * 29) & 255;
  return bytes;
}

const DDS = { Format: CjsDdsFormat };
const BITMAP = { emit: "bitmap" };

/** The main-thread read the fallback must equal. */
function mainThreadRead(descriptor, input, options)
{
  return new CjsResManMainThreadLoader().ReadFormat(descriptor, input, options);
}

/**
 * A resource worker run in-process: it installs the real `CjsResManWorker`
 * host. `rewrite` changes a request before the host sees it, as a worker that
 * resolves module URLs differently would. `crash` raises the worker's error
 * event instead of answering, and `load: false` never installs the host, as a
 * worker whose own module failed to load.
 */
class FakeResourceWorker
{
  constructor({ load = true, rewrite = null } = {})
  {
    this.listeners = new Map();
    this.hostListeners = new Set();
    this.posted = [];
    this.terminated = false;
    this.rewrite = rewrite;
    this.load = load;
    if (!load) return;
    CjsResManWorker.install({
      addEventListener: (_type, listener) => this.hostListeners.add(listener),
      removeEventListener: (_type, listener) => this.hostListeners.delete(listener),
      postMessage: message => setTimeout(() => this.Emit("message", { data: structuredClone(message) }))
    });
  }

  addEventListener(type, listener)
  {
    const listeners = this.listeners.get(type) || new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type, listener)
  {
    (this.listeners.get(type) ?? new Set()).delete(listener);
  }

  postMessage(message)
  {
    this.posted.push(message);
    if (!this.load)
    {
      setTimeout(() => this.Emit("error", { type: "error", message: "module script failed to load" }));
      return;
    }
    const delivered = structuredClone(message);
    if (this.rewrite && delivered.type === CjsResManWorker.Message.EXECUTE) this.rewrite(delivered.payload);
    setTimeout(() => { for (const listener of this.hostListeners) listener({ data: delivered }); });
  }

  terminate()
  {
    this.terminated = true;
  }

  Emit(type, event)
  {
    for (const listener of this.listeners.get(type) || []) listener(event);
  }
}

/** Format reads posted to a fake resource worker. */
const formatReads = worker => worker.posted.filter(message => message.operation === CjsResManWorker.Operation.FORMAT_READ);

test("resource worker: no Worker global reads on the main thread, logs once, and never retries", async t =>
{
  assert.equal(typeof globalThis.Worker, "undefined", "Node has no Worker global");
  const warnings = recordWarnings(t, "ResMan");
  const loader = new CjsResManWorkerLoader();
  const expected = await mainThreadRead(DDS, ddsBytes(), BITMAP);

  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.equal(loader.failed, true);
  assert.equal(loader.IsAvailable(), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /Resource worker unavailable \(Browser Worker is not available\.\)/u);
  assert.equal(warnings[0].type, NOTICE);
});

test("resource worker: a Worker constructor that throws reads on the main thread, logs once, and is not called again", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  let constructed = 0;
  const loader = new CjsResManWorkerLoader({
    workerFactory()
    {
      ++constructed;
      throw new DOMException("Refused by the content security policy", "SecurityError");
    }
  });
  const expected = await mainThreadRead(DDS, ddsBytes(), BITMAP);

  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.equal(constructed, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /content security policy/u);
  assert.equal(warnings[0].type, WARN);
});

test("resource worker: a worker whose module fails to load hands its reads to the main thread, and later reads skip it", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker({ load: false });
  let constructed = 0;
  const loader = new CjsResManWorkerLoader({ workerFactory: () => { ++constructed; return worker; } });
  const expected = await mainThreadRead(DDS, ddsBytes(), BITMAP);

  const [ first, second ] = await Promise.all([
    loader.ReadFormat(DDS, ddsBytes(), BITMAP),
    loader.ReadFormat(DDS, ddsBytes(), BITMAP)
  ]);
  assert.deepEqual(first, expected, "an in-flight read falls back instead of rejecting");
  assert.deepEqual(second, expected);
  assert.equal(worker.terminated, true);
  assert.equal(loader.GetPendingCount(), 0);

  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.equal(formatReads(worker).length, 2, "the later read never reached the worker");
  assert.equal(constructed, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /module script failed to load/u);
  assert.equal(warnings[0].type, WARN);
});

test("resource worker: a source fetch held by a failing worker is read from the source on the main thread", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker({ load: false });
  const loader = new CjsResManWorkerLoader({ worker });
  let mainThreadReads = 0;
  const source = {
    Read(path) { ++mainThreadReads; return `main:${path}`; },
    CreateWorkerRequest(path)
    {
      return {
        operation: CjsResManWorker.Operation.FETCH,
        payload: { url: path, path, responseType: "arraybuffer", options: {} }
      };
    }
  };

  assert.equal(await loader.Read(source, "res:/a.bin"), "main:res:/a.bin");
  assert.equal(await loader.Read(source, "res:/b.bin"), "main:res:/b.bin");
  assert.equal(worker.posted.length, 1, "the second read skipped the failed worker");
  assert.equal(mainThreadReads, 2);
  assert.equal(warnings.length, 1);
});

test("resource worker: a worker that dies during a job hands that job to the main thread", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker();
  const loader = new CjsResManWorkerLoader({ worker });
  const expected = await mainThreadRead(DDS, ddsBytes(), BITMAP);
  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected, "the worker answers a first read");

  // The host would answer the next read; the worker dies first.
  worker.hostListeners.clear();
  const held = loader.ReadFormat(DDS, ddsBytes(), BITMAP);
  await tick();
  worker.Emit("error", { error: new Error("worker ran out of memory") });
  assert.deepEqual(await held, expected);

  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.equal(formatReads(worker).length, 2, "reads after the failure skip the worker");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /out of memory/u);
  assert.equal(warnings[0].type, WARN);
});

test("resource worker: a format module the worker cannot import reads on the main thread, and that module skips the worker after", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker({
    rewrite: payload => { if (payload.module === CjsDdsFormat.worker.module) payload.module = BROKEN_MODULE; }
  });
  const loader = new CjsResManWorkerLoader({ worker });
  const expected = await mainThreadRead(DDS, ddsBytes(), BITMAP);

  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.equal(loader.CanReadFormat(DDS, BITMAP), false);
  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), expected);
  assert.equal(formatReads(worker).length, 1, "the second read never reached the worker");
  assert.equal(loader.IsAvailable(), true, "the worker itself stays in use for other modules");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /cannot import .*CjsDdsFormat\.js/u);
  assert.equal(warnings[0].type, WARN);

  loader.Reset();
  assert.equal(loader.CanReadFormat(DDS, BITMAP), true, "Reset clears the module for another try");
});

test("resource worker: a format module without the export reads on the main thread", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker({ rewrite: payload => { payload.exportName = "NotTheFormat"; } });
  const loader = new CjsResManWorkerLoader({ worker });

  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), await mainThreadRead(DDS, ddsBytes(), BITMAP));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /Worker format export was not found: NotTheFormat/u);
  assert.equal(warnings[0].type, WARN);
});

test("resource worker: bad input in a healthy worker rejects with the worker's error and no fallback", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker();
  const loader = new CjsResManWorkerLoader({
    worker,
    fallback: {
      ReadFormat() { throw new Error("the fallback must not run"); },
      Read() { throw new Error("the fallback must not run"); }
    }
  });

  const mainThreadError = await mainThreadRead(DDS, ddsBytes({ short: true }), BITMAP).then(() => null, error => error);
  assert.ok(mainThreadError, "the bytes are bad on the main thread too");

  await assert.rejects(loader.ReadFormat(DDS, ddsBytes({ short: true }), BITMAP),
    error => error.code === mainThreadError.code && error.message === mainThreadError.message);
  assert.equal(warnings.length, 0);
  assert.equal(loader.IsAvailable(), true);
  assert.equal(loader.CanReadFormat(DDS, BITMAP), true);
  assert.deepEqual(await loader.ReadFormat(DDS, ddsBytes(), BITMAP), await mainThreadRead(DDS, ddsBytes(), BITMAP));
  assert.equal(formatReads(worker).length, 2, "the next read still goes to the worker");
});

test("resource worker: a fetch that fails in a healthy worker rejects with that failure and no fallback", async t =>
{
  const warnings = recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker();
  const loader = new CjsResManWorkerLoader({ worker });
  const source = {
    Read() { throw new Error("the fallback must not run"); },
    CreateWorkerRequest: path => ({ operation: CjsResManWorker.Operation.FETCH, payload: { url: path, path } })
  };
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 404, statusText: "Not Found" });
  t.after(() => { globalThis.fetch = previousFetch; });

  await assert.rejects(loader.Read(source, "res:/missing.bin"),
    error => error.code === "CJS_RESOURCE_FETCH_FAILED" && error.status === 404 && error.path === "res:/missing.bin");
  assert.equal(warnings.length, 0);
  assert.equal(loader.IsAvailable(), true);
});

/**
 * BeCallbackMan workers run in-process: each installs the real
 * `BlueCallbackManWorker` host, unless `load` is false, when the worker never
 * loads and `fail` raises its error event. `rewrite` changes a run message
 * before the host sees it. `throwOnCreate(n)` makes the n-th construction
 * throw.
 */
function createCallbackWorkers({ load = true, rewrite = null, throwOnCreate = () => false } = {})
{
  const built = [];
  const make = (_module, options) =>
  {
    if (throwOnCreate(built.length)) throw new DOMException("Refused by the content security policy", "SecurityError");
    const listeners = new Map();
    const hostListeners = new Set();
    const worker = {
      name: options.name, terminated: false, posted: [],
      addEventListener: (type, listener) => listeners.set(type, listener),
      postMessage: message =>
      {
        worker.posted.push(message);
        const delivered = structuredClone(message);
        if (rewrite && delivered.kind === "run") rewrite(delivered);
        setTimeout(() => { for (const listener of hostListeners) listener({ data: delivered }); });
      },
      terminate: () => { worker.terminated = true; },
      fail: message => listeners.get("error")({ type: "error", message })
    };
    if (load)
    {
      BlueCallbackManWorker.install({
        addEventListener: (_type, listener) => hostListeners.add(listener),
        removeEventListener: (_type, listener) => hostListeners.delete(listener),
        postMessage: message => setTimeout(() => listeners.get("message")({ data: structuredClone(message) }))
      });
    }
    built.push(worker);
    return worker;
  };
  return { make, built };
}

/** A manager like BeCallbackMan, with the image decode registered. */
function imageManager(make = null, threads = 1)
{
  const man = new BlueCallbackMan();
  man.SetName("FallbackTest");
  man.SetThreadCount(threads);
  man.RegisterCallbackModule(DECODE_BITMAP_CALLBACK, IMAGE_DECODE_CALLBACK_MODULES[DECODE_BITMAP_CALLBACK]);
  man.SetWorkerModule("entry.js");
  if (make !== null) man.SetWorkerFactory(make);
  return man;
}

/** Runs Update until the job settles, as the manager's owner ticks it. */
async function drain(man, job)
{
  let settled = false;
  job.then(() => { settled = true; }, () => { settled = true; });
  for (let i = 0; i < 100 && !settled; ++i)
  {
    if (!man.IsRunningOwnThreads()) man.Update();
    await tick();
  }
  return job;
}

const pngPixels = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => (i * 41 + 3) & 255);
const pngBytes = await CjsPngFormat.writeAsync({ width: 3, height: 2, data: pngPixels });
const decodeJob = () => ({ format: CjsPngFormat.getID(), input: pngBytes, source: "res:/fallback.png" });
const badDecodeJob = () => ({ format: CjsPngFormat.getID(), input: new Uint8Array([ 0x89, 0x50, 0x4e, 0x47, 1, 2, 3 ]), source: "res:/bad.png" });
const expectedBitmap = await DecodeBitmap(decodeJob());

test("callback manager: no Worker global decodes through Update, logging once", async t =>
{
  assert.equal(typeof globalThis.Worker, "undefined", "Node has no Worker global");
  const warnings = recordWarnings(t, "CallbackMan");
  const man = imageManager().Start(true);

  assert.equal(man.IsRunningOwnThreads(), false);
  assert.deepEqual(await drain(man, man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob())), expectedBitmap);
  assert.deepEqual(await drain(man, man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob())), expectedBitmap);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /no worker could be created \(Worker is not defined\); entries run through Update/u);
  assert.equal(warnings[0].type, NOTICE);
});

test("callback manager: a Worker constructor that throws decodes through Update, logging once", async t =>
{
  const warnings = recordWarnings(t, "CallbackMan");
  const { make, built } = createCallbackWorkers({ throwOnCreate: () => true });
  let attempts = 0;
  const man = imageManager((module, options) => { ++attempts; return make(module, options); }, 2).Start(true);

  assert.equal(man.IsRunningOwnThreads(), false);
  assert.deepEqual(await drain(man, man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob())), expectedBitmap);
  assert.deepEqual(await drain(man, man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob())), expectedBitmap);
  assert.equal(attempts, 1, "no worker is tried again");
  assert.equal(built.length, 0);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /content security policy/u);
  assert.equal(warnings[0].type, WARN);
});

test("callback manager: a replacement worker that cannot be created hands its entry to this thread", async t =>
{
  const warnings = recordWarnings(t, "CallbackMan");
  const { make, built } = createCallbackWorkers({ throwOnCreate: index => index > 0 });
  const man = imageManager(make).Start(true);
  await tick();
  built[0].fail("worker crashed while idle");
  assert.equal(built[0].terminated, true);

  assert.deepEqual(await drain(man, man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob())), expectedBitmap);
  assert.equal(man.IsRunningOwnThreads(), false, "the only thread is dead, so the manager runs through Update");
  assert.deepEqual(await drain(man, man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob())), expectedBitmap);
  assert.equal(built.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /no worker loaded \(Refused by the content security policy\)/u);
  assert.equal(warnings[0].type, WARN);
});

test("callback manager: workers whose module fails to load hand their entries to Update, logging once", async t =>
{
  const warnings = recordWarnings(t, "CallbackMan");
  const { make, built } = createCallbackWorkers({ load: false });
  const man = imageManager(make, 2).Start(true);

  const jobs = [ man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob()), man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob()) ];
  await tick();
  built[0].fail("module script failed to load");
  built[1].fail("module script failed to load");
  assert.equal(man.IsRunningOwnThreads(), false);

  assert.deepEqual(await drain(man, jobs[0]), expectedBitmap);
  assert.deepEqual(await drain(man, jobs[1]), expectedBitmap);
  assert.deepEqual(await drain(man, man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob())), expectedBitmap);
  assert.equal(built.length, 2, "dead workers are not replaced");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /no worker loaded \(module script failed to load\); entries run through Update/u);
  assert.equal(warnings[0].type, WARN);
});

test("callback manager: a callback module the worker cannot import runs on this thread, and its later entries skip the worker", async t =>
{
  const warnings = recordWarnings(t, "CallbackMan");
  const { make, built } = createCallbackWorkers({ rewrite: message => { message.module = BROKEN_MODULE; } });
  const man = imageManager(make).Start(true);
  t.after(() => man.Stop());

  assert.deepEqual(await man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob()), expectedBitmap);
  assert.deepEqual(await man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob()), expectedBitmap);
  assert.equal(built[0].posted.filter(message => message.kind === "run").length, 1, "the second entry never reached the worker");
  assert.equal(man.IsRunningOwnThreads(), true, "the worker stays for other modules");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /a worker cannot import .*imageDecodeCallbacks\.js/u);
  assert.equal(warnings[0].type, WARN);
});

test("callback manager: a worker that dies during an entry hands it to this thread, and is replaced", async t =>
{
  const warnings = recordWarnings(t, "CallbackMan");
  const { make, built } = createCallbackWorkers();
  const man = imageManager(make).Start(true);
  t.after(() => man.Stop());
  await tick(); // the worker reports ready

  // The worker takes the entry and dies before it answers.
  built[0].postMessage = message => { built[0].posted.push(message); };
  const job = man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob());
  await tick();
  built[0].fail("worker ran out of memory");
  assert.deepEqual(await job, expectedBitmap);

  assert.deepEqual(await man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob()), expectedBitmap);
  assert.equal(built.length, 2, "a worker that had loaded is replaced");
  assert.equal(built[1].posted.filter(message => message.kind === "run").length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /worker FallbackTest failed: worker ran out of memory; its entry runs on this thread/u);
  assert.equal(warnings[0].type, WARN);
});

test("callback manager: bad input in a healthy worker rejects with the callback's error and no fallback", async t =>
{
  const warnings = recordWarnings(t, "CallbackMan");
  const { make, built } = createCallbackWorkers();
  const man = imageManager(make).Start(true);
  t.after(() => man.Stop());

  let mainThreadError = null;
  try { await DecodeBitmap(badDecodeJob()); } catch (error) { mainThreadError = error; }
  assert.ok(mainThreadError, "the bytes are bad on the main thread too");

  await assert.rejects(man.Add__Name(DECODE_BITMAP_CALLBACK, badDecodeJob()),
    error => error.message === mainThreadError.message && error.code === mainThreadError.code);
  assert.equal(warnings.length, 0);
  assert.equal(man._loadedModules.size, 0, "the main thread never loaded the decode module");
  assert.deepEqual(await man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob()), expectedBitmap);
  assert.equal(built.length, 1);
  assert.equal(built[0].posted.filter(message => message.kind === "run").length, 2, "the next entry still runs on the worker");
});

test("callback manager: a context the worker cannot clone rejects instead of waiting forever", async t =>
{
  const { make } = createCallbackWorkers();
  const man = imageManager(make).Start(true);
  t.after(() => man.Stop());

  await assert.rejects(man.Add__Name(DECODE_BITMAP_CALLBACK, { format: CjsPngFormat.getID(), input: () => {} }), { name: "DataCloneError" });
  assert.deepEqual(await man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob()), expectedBitmap);
});

test("resource worker: a failing worker that was handed a transferred buffer rejects instead of rereading it", async t =>
{
  recordWarnings(t, "ResMan");
  const worker = new FakeResourceWorker({ load: false });
  const loader = new CjsResManWorkerLoader({ worker });
  let mainThreadReads = 0;
  const buffer = new ArrayBuffer(8);
  const source = {
    Read(path) { ++mainThreadReads; return `main:${path}`; },
    CreateWorkerRequest(path)
    {
      return {
        operation: CjsResManWorker.Operation.FETCH,
        payload: { url: path, path, responseType: "arraybuffer", options: {}, buffer },
        transfer: [ buffer ]
      };
    }
  };

  await assert.rejects(loader.Read(source, "res:/a.bin"));
  assert.equal(mainThreadReads, 0, "the detached buffer is never read again");
});

test("callback manager: an entry with transferred data whose worker never loads rejects instead of running through Update", async t =>
{
  recordWarnings(t, "CallbackMan");
  const { make, built } = createCallbackWorkers({ load: false });
  const man = imageManager(make, 1).Start(true);

  const buffer = new ArrayBuffer(8);
  const entry = man.Add__Name(DECODE_BITMAP_CALLBACK, decodeJob(), undefined, null, [ buffer ]);
  await tick();
  built[0].fail("module script failed to load");

  await assert.rejects(drain(man, entry), { code: "CJS_CALLBACKMAN_WORKER_FAILED" });
});
