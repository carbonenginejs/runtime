import { blue } from "../../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as Blue from "../../../npm/dist/blue/index.js";
import * as RuntimeResource from "../../../npm/dist/resource/index.js";
import * as RuntimeResourceFormat from "../../../npm/dist/resource/format/index.js";
import { CjsResManMainThreadLoader, CjsResManWorkerLoader, BlueResMan, BlueResManQueue } from "../../../npm/dist/blue/index.js";
import { CjsResManWorker } from "../../../npm/dist/blue/worker/CjsResManWorker.js";
import { LoadData } from "../../support/loadData.js";
import { RegisterDataLoader, TestDataRes } from "../../support/testDataRes.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const workerFormatUrl = pathToFileURL(
  path.join(root, "test", "resource", "runtime-resource", "fixtures", "worker-format.mjs")
).href;

test("the resource manager's worker is a Blue subpath", () => {
  const { exports } = JSON.parse(readFileSync(path.join(root, "npm", "package.json"), "utf8"));

  assert.equal(exports["./blue/worker/res-man"], "./dist/blue/worker/CjsResManWorker.js");
  assert.equal("./resource/worker" in exports, false);
});

test("the resource entry points export none of Blue's manager classes", () => {
  for (const name of [
    "CjsLoadingObject", "BlueAsyncRes", "ResourceHandlerMode", "CjsFormatRoute", "CjsFormatStore", "MotherLode",
    "getMotherLodeKey", "CjsResManMainThreadLoader", "CjsResManWorkerLoader", "BlueResManQueue", "BlueResMan"
  ]) {
    assert.ok(name in Blue, name);
    assert.equal(name in RuntimeResource, false, name);
    assert.equal(name in RuntimeResourceFormat, false, name);
  }
  assert.equal("CjsResourceMainThreadLoader" in RuntimeResource, false);
  assert.equal("CjsResourceWorkerLoader" in RuntimeResource, false);
  assert.equal("CjsResourceWorkerProtocol" in RuntimeResource, false);
  assert.equal("CjsResManWorkerProtocol" in RuntimeResource, false);
});

test("main-thread resource loader preserves structural source and format contracts", async () => {
  const loader = new CjsResManMainThreadLoader();
  const source = {
    Read(pathValue, options) {
      return { path: pathValue, marker: options.marker };
    }
  };
  class TestInlineFormat
  {
    static async readAsync(input, options) {
      return { input, options };
    }
  }

  assert.deepEqual(
    loader.Read(source, "res:/main.bin", { marker: 7 }),
    { path: "res:/main.bin", marker: 7 }
  );
  assert.deepEqual(
    await loader.ReadFormat(
      { Format: TestInlineFormat },
      new Uint8Array([ 1 ]),
      { emit: "raw" }
    ),
    { input: new Uint8Array([ 1 ]), options: { emit: "raw" } }
  );
  assert.equal(loader.CanReadFormat(), false);
  assert.equal(loader.GetPendingCount(), 0);
});

test("BlueResMan selects worker loading by default with an explicit main-thread override", () => {
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  assert.equal(resMan.IsWorkerLoading(), true);
  assert.equal(resMan.UseWorkerLoading(false), resMan);
  assert.equal(resMan.IsWorkerLoading(), false);
  assert.equal(resMan.UseWorkerLoading(true), resMan);
  assert.equal(resMan.IsWorkerLoading(), true);
});

test("worker loader correlates results and preserves transferable requests", async () => {
  const worker = new FakeWorker();
  const loader = new CjsResManWorkerLoader({ worker });
  const firstBuffer = new ArrayBuffer(2);
  const first = loader.Execute("test.first", { value: 1 }, {
    transfer: [ firstBuffer ]
  });
  const second = loader.Execute("test.second", { value: 2 });

  assert.equal(loader.GetPendingCount(), 2);
  assert.equal(worker.messages[0].message.id, 1);
  assert.equal(worker.messages[0].message.operation, "test.first");
  assert.deepEqual(worker.messages[0].transfer, [ firstBuffer ]);
  assert.equal(worker.messages[1].message.id, 2);

  worker.Emit("message", {
    data: {
      type: CjsResManWorker.Message.RESULT,
      id: 2,
      ok: true,
      result: "second"
    }
  });
  worker.Emit("message", {
    data: {
      type: CjsResManWorker.Message.RESULT,
      id: 1,
      ok: true,
      result: "first"
    }
  });

  assert.equal(await first, "first");
  assert.equal(await second, "second");
  assert.equal(loader.GetPendingCount(), 0);
});

test("worker loader honors clone-safe format output declarations", () => {
  const worker = new FakeWorker();
  const loader = new CjsResManWorkerLoader({ worker });
  class TestRestrictedWorkerFormat
  {
    static worker = {
      module: workerFormatUrl,
      exportName: "TestWorkerFormat",
      outputTypes: [ "json" ],
      defaultOutput: "json"
    };
  }
  const descriptor = { Format: TestRestrictedWorkerFormat };

  assert.equal(loader.CanReadFormat(descriptor, {}), true);
  assert.equal(loader.CanReadFormat(descriptor, { emit: "json" }), true);
  assert.equal(loader.CanReadFormat(descriptor, { emit: "runtime" }), false);
});

test("worker loader aborts requests and rejects every request on fatal worker failure", async () => {
  const worker = new FakeWorker();
  const loader = new CjsResManWorkerLoader({ worker });
  const controller = new AbortController();
  const aborted = loader.Execute("test.abort", null, { signal: controller.signal });
  const failing = loader.Execute("test.failure", null);

  controller.abort("cancelled by test");
  await assert.rejects(
    aborted,
    error => error.name === "AbortError" && /cancelled by test/u.test(error.message)
  );
  assert.equal(worker.messages.some(entry =>
    entry.message.type === CjsResManWorker.Message.CANCEL
    && entry.message.id === 1
  ), true);

  const fatal = new Error("worker crashed");
  worker.Emit("error", { error: fatal });
  await assert.rejects(failing, error => error === fatal);
  assert.equal(worker.terminated, true);
  assert.equal(loader.GetPendingCount(), 0);
  assert.equal(loader.IsAvailable(), false);
});

test("BlueResMan loads through the worker when its source offers a worker request", async () => {
  const worker = new FakeWorker();
  const source = {
    Read() {
      throw new Error("main-thread read should not run");
    },
    CreateWorkerRequest(url, options = {}) {
      return {
        operation: CjsResManWorker.Operation.FETCH,
        payload: { url, path: options.resourcePath || url, responseType: "arraybuffer", options: {} },
        signal: options.signal || null
      };
    }
  };
  const resMan = new BlueResMan({
    source,
    workerLoader: new CjsResManWorkerLoader({ worker })
  });
  blue.resMan = resMan;
  RegisterDataLoader(resMan, "bin", input => new Uint8Array(input));

  const operation = LoadData(resMan, "res:/worker/default.bin");
  assert.equal(resMan.PumpBackgroundQueue(), true);
  await WaitUntil(() => worker.messages.length === 1);
  const request = worker.messages[0].message;
  assert.equal(request.operation, CjsResManWorker.Operation.FETCH);
  assert.equal(request.payload.path, "res:/worker/default.bin");
  // resMan hands sources the path; URLs belong to the file systems now.
  assert.equal(request.payload.url, "res:/worker/default.bin");

  const buffer = new Uint8Array([ 6, 7 ]).buffer;
  worker.Emit("message", {
    data: {
      type: CjsResManWorker.Message.RESULT,
      id: request.id,
      ok: true,
      result: buffer
    }
  });
  await WaitUntil(() => resMan.GetPendingPrepares() === 1);
  for (let stage = 0; stage < 1; stage++) {
    assert.equal(
      resMan.PumpMainThreadQueue(),
      true
    );
    await Promise.resolve();
    await Promise.resolve();
  }

  assert.deepEqual(await operation, new Uint8Array([ 6, 7 ]));
});

test("worker operation host executes fetch and dynamic format modules", async () => {
  const bytes = new Uint8Array([ 3, 4, 5 ]);
  const fetched = await CjsResManWorker.execute(
    CjsResManWorker.Operation.FETCH,
    {
      url: "https://example.invalid/data.bin",
      path: "res:/data.bin",
      responseType: "arraybuffer",
      options: { credentials: "omit" }
    },
    {
      fetch: async (url, options) => {
        assert.equal(url, "https://example.invalid/data.bin");
        assert.equal(options.credentials, "omit");
        return {
          ok: true,
          arrayBuffer: async () => bytes.buffer
        };
      }
    }
  );
  assert.equal(fetched, bytes.buffer);

  const formatted = await CjsResManWorker.execute(
    CjsResManWorker.Operation.FORMAT_READ,
    {
      module: workerFormatUrl,
      exportName: "TestWorkerFormat",
      input: bytes,
      options: { emit: "test" },
      context: {
        ext: "yaml",
        fileName: "metadata.yaml",
        path: "res:/character/metadata.yaml",
        resFilePath: "res:/character/metadata.yaml",
        url: null
      }
    }
  );
  assert.deepEqual(formatted, {
    bytes: [ 3, 4, 5 ],
    context: {
      ext: "yaml",
      fileName: "metadata.yaml",
      path: "res:/character/metadata.yaml",
      resFilePath: "res:/character/metadata.yaml",
      url: null
    },
    options: { emit: "test" },
    worker: true
  });
});

test("worker entry installs the execute/result message envelope", async () => {
  let onMessage;
  const responses = [];
  const scope = {
    addEventListener(type, listener) {
      if (type === "message") onMessage = listener;
    },
    removeEventListener(type, listener) {
      if (type === "message" && onMessage === listener) onMessage = null;
    },
    postMessage(message, transfer) {
      responses.push({ message, transfer });
    }
  };
  const uninstall = CjsResManWorker.install(scope);

  await onMessage({
    data: {
      type: CjsResManWorker.Message.EXECUTE,
      id: 42,
      operation: CjsResManWorker.Operation.FORMAT_READ,
      payload: {
        module: workerFormatUrl,
        exportName: "TestWorkerFormat",
        input: new Uint8Array([ 9 ]),
        options: { emit: "test" }
      }
    }
  });

  assert.equal(responses.length, 1);
  assert.equal(responses[0].message.type, CjsResManWorker.Message.RESULT);
  assert.equal(responses[0].message.id, 42);
  assert.equal(responses[0].message.ok, true);
  assert.deepEqual(responses[0].message.result.bytes, [ 9 ]);
  uninstall();
  assert.equal(onMessage, null);
});

test("worker helpers collect unique buffers and serialize cloneable errors", () => {
  const first = new Uint8Array([ 1, 2 ]);
  const second = new ArrayBuffer(3);
  assert.deepEqual(
    CjsResManWorker.collectTransferables({
      first,
      alias: new Uint8Array(first.buffer),
      nested: [ second ]
    }),
    [ first.buffer, second ]
  );

  const failure = new Error("bad worker operation");
  failure.code = "TEST_WORKER";
  failure.path = "res:/bad.bin";
  assert.deepEqual(
    CjsResManWorker.serializeError(failure, "test"),
    {
      name: "Error",
      message: "bad worker operation",
      code: "TEST_WORKER",
      operation: "test",
      path: "res:/bad.bin",
      status: undefined,
      statusText: undefined
    }
  );
});

test("BlueResMan sends worker-safe reads off the main queue and publishes on it", async () => {
  let resolveFormat;
  let pendingWorkers = 0;
  const workerLoader = {
    Read(source, pathValue, options) {
      return source.Read(pathValue, options);
    },
    CanReadFormat() {
      return true;
    },
    ReadFormat(descriptor, input, options, context) {
      pendingWorkers += 1;
      return new Promise(resolve => {
        resolveFormat = () => {
          pendingWorkers -= 1;
          resolve({ context, input, options, format: descriptor.Format.name });
        };
      });
    },
    GetPendingCount() {
      return pendingWorkers;
    },
    // The rest of CjsResManWorkerLoader's surface, which resMan calls directly.
    Reset() {},
    SetFallback() {}
  };
  class TestWorkerQueueFormat
  {
    static extensions = Object.freeze([ ".workerqueue" ]);
    static outputs = Object.freeze({ "raw": Object.freeze({ output: "raw" }), "json": Object.freeze({ output: "json" }) })
  }
  const resMan = new BlueResMan({
    source: { Read() { return new Uint8Array([ 8 ]); } },
    workerLoader,
    useWorkerLoading: true
  }).RegisterFormat(TestWorkerQueueFormat);
  resMan.RegisterExtension("workerqueue", TestDataRes);
  blue.resMan = resMan;

  const operation = LoadData(resMan, "res:/worker/queue.workerqueue", {
    emit: "raw"
  });
  assert.equal(resMan.IsWorkerLoading(), true);
  assert.equal(resMan.PumpBackgroundQueue(), true);
  await WaitUntil(() => typeof resolveFormat === "function");
  assert.equal(resMan.GetPendingPrepares(), 0);
  assert.equal(resMan.GetPendingWorkers(), 1);
  assert.equal(resMan.IsLoading(), true);

  resolveFormat();
  await WaitUntil(() => resMan.GetPendingPrepares() === 1);
  assert.equal(
    resMan.PumpMainThreadQueue(),
    true
  );

  const result = await operation;
  assert.deepEqual(result.context, {
    path: "res:/worker/queue.workerqueue",
    resFilePath: "res:/worker/queue.workerqueue",
    ext: "workerqueue",
    fileName: "queue.workerqueue",
    url: null
  });
  assert.deepEqual(result.input, new Uint8Array([ 8 ]));
  assert.equal(result.options.emit, "raw");
  assert.equal(result.format, "TestWorkerQueueFormat");
  assert.equal(resMan.GetQueueStats(BlueResManQueue.BRMQ_MAIN).pending, 0);
  assert.equal(resMan.GetPendingWorkers(), 0);
  assert.equal(resMan.IsLoading(), false);
});

test("BNK and WEM format facades declare worker module identities; Black has no worker", async () => {
  const [{ CjsBlackFormat }, { CjsBnkFormat }, { CjsWemFormat }] = await Promise.all([
    import("../../../npm/dist/blue/formats/black/index.js"),
    import("../../../npm/dist/resource/formats/bnk/index.js"),
    import("../../../npm/dist/resource/formats/wem/index.js")
  ]);

  for (const Format of [ CjsBnkFormat, CjsWemFormat ]) {
    assert.equal(typeof Format.worker.module, "string");
    assert.equal(Format.worker.module.startsWith("file:"), true);
    assert.equal(Format.worker.exportName, Format.getID());
  }
  // BlackReader builds the classes Blue's registry holds, which a worker does not have.
  assert.equal(CjsBlackFormat.worker, null);
});

class FakeWorker
{
  constructor() {
    this.listeners = new Map();
    this.messages = [];
    this.terminated = false;
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type, listener) {
    (this.listeners.get(type) ?? new Set()).delete(listener);
  }

  postMessage(message, transfer = []) {
    this.messages.push({ message, transfer });
  }

  terminate() {
    this.terminated = true;
  }

  Emit(type, value) {
    for (const listener of this.listeners.get(type) || []) listener(value);
  }
}

async function WaitUntil(predicate, attempts = 100) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  assert.fail("Timed out waiting for condition.");
}

let previousManager;
beforeEach(() => { previousManager = blue.resMan; });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previousManager; } });
