import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { classDonorComments } from "../../scripts/lib/carbon-donor-comments.js";
import assert from "node:assert/strict";
import test from "node:test";
import { blue, CjsBlue, BlueOS, BlueResMan, BlueClasses, BluePaths, BlueCallbackMan } from "../../npm/dist/blue/index.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";
import * as blueModule from "../../npm/dist/blue/blue.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { AudGameObjResource } from "../../npm/dist/audio/trinity/audio/AudGameObjResource.js";
import { CjsWwiseSoundEngineStub } from "../../npm/dist/audio/CjsWwiseSoundEngineStub.js";
import { freshOS } from "../support/freshOS.js";

/** The folder each named module lives in, under src/blue and npm/dist/blue. */
const SOURCE_FOLDER = { BlueResMan: "resman", CjsLoadingObject: "resman", BlueAsyncRes: "resman", MotherLode: "resman", BlueClasses: "exposure", blue: "." };

test("Blue composition owns the resource manager and the one holder keeps inert shared registries", () =>
{
  assert.throws(() => new CjsBlue(), /singleton/);
  assert.equal(CjsBlue.instance, blue);
  const value = blue;
  assert.equal(blue.resMan.constructor, BlueResMan);
  assert.equal(value.classes.constructor, BlueClasses);
  assert.equal(value.paths.constructor, BluePaths);
  assert.equal(value.os.constructor, BlueOS);
  assert.equal(value.enums, blue.enums);
  assert.equal("sof" in value, false, "the SOF is the library's");
  assert.equal("Fetch" in value, false, "Blue has no Fetch; the library's routes");
  assert.equal("audio" in value, false, "audio is the library's, not Blue's");
  assert.equal(value.os.IsRegisteredForTicks(value.resMan), false);
  assert.equal(value.os.GetInfo().pumpTicksTotal, 0);
  assert.equal(blue.resMan.workerLoader.worker, null);
  assert.equal(blue.resMan.GetPendingLoads(), 0);
  for (const [Class, name, donor] of [[BlueResMan, "BlueResMan", "BlueResMan"], [BlueClasses, "BlueClasses", "BlueClasses"]])
  {
    assert.equal(getRegisteredClassName(Class), name);
    assert.equal(getRegisteredConstructor(name), Class);
    const source = readFileSync(new URL(`../../src/blue/${SOURCE_FOLDER[name]}/${name}.js`, import.meta.url), "utf8");
    const declared = classDonorComments(source).find(c => c.name === name);
    assert.deepEqual(declared.entries.map(e => [e.kind, e.name]), [["Carbon", donor]]);
  }
});

function startupFixture(t)
{
  const keys = [ "resMan", "paths", "os", "callbackMan", "desMan", "traversal" ];
  const previous = Object.fromEntries(keys.map(key => [ key, blue[key] ]));
  const useWorkers = BlueCallbackMan.useWorkers;
  Object.assign(blue, {
    resMan: new BlueResMan(),
    paths: new BluePaths(),
    os: freshOS(),
    callbackMan: new BlueCallbackMan(),
    desMan: new CjsBlueDesMan(),
    traversal: new CjsBlueTraversal()
  });
  BlueCallbackMan.useWorkers = false;
  t.after(() =>
  {
    Object.assign(blue, previous);
    BlueCallbackMan.useWorkers = useWorkers;
  });
}

test("explicit Blue startup starts its own children and keeps its core services", async t =>
{
  startupFixture(t);
  const core = [ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan, blue.traversal ];
  assert.equal(await blue.Initialize(), blue);
  assert.equal(blue.os._tickers.filter(row => row.cookie === "BeResMan").length, 1);
  assert.equal(blue.os._tickers.filter(row => row.cookie === "BeCallbackMan").length, 1);
  assert.deepEqual([ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan, blue.traversal ], core);
  assert.equal(blue.resMan.GetPendingLoads(), 0);
});

test("Blue holds neither audio, characters nor the SOF: audio's slot is AudGameObjResource's own", () =>
{
  assert.equal("characterLibrary" in blue, false);
  assert.equal("sof" in blue, false);
  assert.equal("audio" in blue, false);
  assert.equal(AudGameObjResource.backend.constructor, CjsWwiseSoundEngineStub);
});

test("the retired service installer is absent", () =>
{
  assert.equal("installBlueServices" in blueModule, false);
});

for (const entry of ["BlueResMan", "CjsLoadingObject", "BlueAsyncRes", "MotherLode", "BlueClasses", "blue"])
{
  test(`the built modules load with this one first: ${entry}`, () =>
  {
    const first = new URL(`../../npm/dist/blue/${SOURCE_FOLDER[entry]}/${entry}.js`, import.meta.url).href;
    const holder = new URL("../../npm/dist/blue/index.js", import.meta.url).href;
    const program = `import ${JSON.stringify(first)};
import { blue } from ${JSON.stringify(holder)};
if (!blue.resMan || blue.resMan.GetPendingLoads() !== 0) throw new Error("inert manager missing");`;
    const child = spawnSync(process.execPath, ["--input-type=module", "--eval", program], { encoding: "utf8", timeout: 10000, windowsHide: true });
    assert.equal(child.status, 0, child.stderr || (child.error ?? {}).message);
  });
}
