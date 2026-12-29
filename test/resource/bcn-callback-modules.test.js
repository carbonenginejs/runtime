import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { BCN_CALLBACK_MODULES } from "@carbonenginejs/resources/codecs/bcn";
import { compressBitmapAsync } from "../../npm/dist/trinity/core/Tr2DxtCompressor.js";
import { IMAGE_DECODE_CALLBACK_MODULES } from "@carbonenginejs/resources/imageio/decode-callbacks";
import workerBundles from "../../rollup.workers.config.mjs";

// BeCallbackMan imports each registered callback module by URL, in a worker
// and on the main thread. A module missing from the published files only shows
// up at runtime, as a rejected job, so it is checked here. The worker entry is
// the runtime's; the callback modules are the resources package's. This file
// never starts BeCallbackMan, as a bare codec user would not.

const ROOT = new URL("../../", import.meta.url);
const PACKAGE_ROOT = new URL("node_modules/@carbonenginejs/resources/", ROOT);
const exported = url => new Set(Object.values(JSON.parse(readFileSync(new URL("package.json", url), "utf8")).exports).filter(value => typeof value === "string"));
const published = exported(ROOT);
const packagePublished = exported(PACKAGE_ROOT);
const bundled = new Set(workerBundles.map(config => config.input.replaceAll("\\", "/")));

test("every registered callback module (bcn, image decode) exists, exports its callback, and is published", async () =>
{
  const entry = "./src/blue/worker/blueCallbackManWorkerEntry.js";
  assert.ok(published.has(entry), "the default worker entry is a package export");
  assert.ok([ ...bundled ].some(input => input.endsWith("npm/dist/blue/worker/blueCallbackManWorkerEntry.js")), "the worker build bundles the worker entry");

  for (const [ name, url ] of Object.entries({ ...BCN_CALLBACK_MODULES, ...IMAGE_DECODE_CALLBACK_MODULES }))
  {
    const file = fileURLToPath(url);
    assert.ok(existsSync(file), `${name}: ${file} exists`);
    const module = await import(url);
    assert.equal(typeof module.callbacks[name], "function", `${name}: exported as a callback`);
    const source = `./${file.replaceAll("\\", "/").slice(fileURLToPath(PACKAGE_ROOT).replaceAll("\\", "/").length)}`;
    assert.ok(packagePublished.has(source), `${name}: ${source} is an export of the resources package`);
  }
});

test("a codec user who never started BeCallbackMan is told to compress synchronously", async () =>
{
  const packet = { description: { type: 0, width: 4, height: 4, depth: 1, mipCount: 1, arraySize: 1, format: 28 }, data: new Uint8Array(64) };
  await assert.rejects(compressBitmapAsync(packet, 7), /compress synchronously with compressBitmap or compressSurface/);
});
