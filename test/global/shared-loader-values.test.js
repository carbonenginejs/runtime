import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { BlueResMan } from "../../npm/dist/blue/resman/BlueResMan.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { EveSOFData, EveSOFDataGeneric, EveSOFDataHullDecalSetItem } from "../../npm/dist/sof/index.js";
import { EveChildParticleSystem, Tr2DynamicEmitter, ITr2GenericEmitter, EveThrottleable, Tr2Effect, Tr2Controller, Tr2TimelineController } from "../../npm/dist/trinity/index.js";
import { blue, IInitialize, INotify } from "../../npm/dist/blue/index.js";
import { StubResMan } from "../support/stubResMan.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { clientResources } from "../support/clientResources.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { readBlack } from "../support/blackReader.js";

// The client's SOF data.black through BePaths; its bytes change per build, so none are pinned.
const sofData = await clientResources();

const host = JSON.parse(readFileSync(new URL("../support/crisisParticleHost.json", import.meta.url), "utf8"));

/** Hydrating the Crisis host acquires its instanced mesh's geometry; Carbon's manager always answers with a TriGeometryRes. */
function WithStubResMan(t)
{
  const manager = blue.resMan;
  blue.resMan = new StubResMan();
  t.after(() => { blue.resMan = manager; });
}

test("shared schema loader resolves the real Crisis particle graph before initialization", (t) =>
{
  WithStubResMan(t);
  const built = EveChildParticleSystem.from(structuredClone(host));
  const emitter = built.particleEmitters[0];
  assert.equal(emitter.particleSystem, built.particleSystems[0]);
  assert.equal(emitter.particleSystem.isValid, true);
  assert.equal(emitter.isValid, true);

  // Negative control: the original failure bound the emitter before its system.
  const control = Object.assign(new DictReader(), { doInitialize: false }).CreateObject(structuredClone(host));
  const early = control.particleEmitters[0];
  early.Initialize();
  assert.equal(early.isValid, false, "binding before system initialization must fail");
  early.particleSystem.Initialize();
  early.Initialize();
  assert.equal(early.isValid, true, "dependency-first initialization restores binding");
});

test("real SOF generic and decal data retain concrete nested records through the shared loader", {
  skip: sofData.skip ?? false
}, async t =>
{
  const bytes = await sofData.Read("res:/dx9/model/spaceobjectfactory/data.black");
  // Parity values come from the built object; an inspection payload retains decoded binary blocks.
  const raw = readBlack(bytes).GetValues({ skipGUIDs: true });
  const catalog = EveSOFData.from({ generic: raw.generic });
  assert.equal(catalog.constructor, EveSOFData);
  assert.equal(catalog.generic.constructor, EveSOFDataGeneric);
  assert.ok(catalog.generic.areaShaders.length > 0);
  assert.equal(getRegisteredClassName(catalog.generic.areaShaders[0].constructor), "EveSOFDataGenericShader");
  let count = 0;
  hulls: for (const hull of raw.hull)
  {
    for (const set of hull.decalSets ?? []) for (const payload of set.items ?? [])
    {
      if (!(payload.indexBuffers ?? []).length) continue;
      // The payload is the read objects' values, which carry a binary block as its member's storage type, the indices.
      assert.ok(payload.indexBuffers.every(buffer => Array.isArray(buffer.indexBuffer) && buffer.indexBuffer.every(Number.isInteger)));
      const values = payload;
      const decal = EveSOFDataHullDecalSetItem.from(values);
      assert.equal(decal.constructor, EveSOFDataHullDecalSetItem);
      assert.equal(getRegisteredClassName(decal.indexBuffers[0].constructor), "EveSOFDataDecalIndexBuffer");
      assert.notEqual(decal.indexBuffers[0], values.indexBuffers[0]);
      count++;
      if (count >= 3) break hulls;
    }

  }
  assert.equal(count, 3, "exercise three actual decals with typed index records");
  t.diagnostic("real SOF catalog/generic plus three authored decal records hydrated");
});


test("mapped initialization suppresses construction notifications while later edits still notify", () =>
{
  class Record
  {
    first = 0;
    second = 0;
    calls = [];
    OnModified(member) { this.calls.push([member, this.second]); return true; }
    Initialize() { this.calls.push(["initialize", this.second]); }
  }
  meta.decorateField(Record, "first", type.int32);
  meta.decorateField(Record, "second", type.int32);
  meta.define(Record, { name: "SharedLoaderConstructionRecord", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "first", be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "second", be.PERSIST | be.NOTIFY ]
  ] });
  const values = { first: 1, second: 2 };
  const built = blue.classes.graph.ClassFrom(Record, values);
  assert.deepEqual(built.calls, [["initialize", 2]]);
  assert.equal(built.__state, undefined, "construction creates no legacy dirty state");
  blue.classes.graph.SetValues(built, { first: 3, second: 4 });
  assert.deepEqual(built.calls, [["initialize", 2], [["first", "second"], 4]]);
});


test("dynamic emitters and throttle owners expose only their native lifecycle identities", (t) =>
{
  WithStubResMan(t);
  assert.deepEqual(exposedInterfaces(Tr2DynamicEmitter), new Set([ExposureRoot, Tr2DynamicEmitter, ITr2GenericEmitter, INotify, IInitialize]));
  assert.deepEqual(exposedInterfaces(EveThrottleable), new Set([ExposureRoot, EveThrottleable]));
  for (const Type of [Tr2Controller, Tr2TimelineController])
  {
    assert.equal(exposedInterfaces(Type).has(IInitialize), false);
    assert.equal(Type.from({}).constructor, Type);
  }
  const values = structuredClone(host);
  const emitter = EveChildParticleSystem.from(values).particleEmitters[0];
  assert.equal(emitter.isValid, true);
});


test("the real Crisis effect custom setter initializes once after population, and honors skipInitialize", t =>
{
  WithStubResMan(t);
  const values = structuredClone(host.mesh.transparentAreas[0].effect);
  const observations = [];
  const initialize = Tr2Effect.prototype.Initialize;
  t.mock.method(Tr2Effect.prototype, "Initialize", function (...args)
  {
    observations.push({ instance: this, options: this.options.length, path: this.effectFilePath });
    return Reflect.apply(initialize, this, args);
  });
  const effect = Tr2Effect.from(values);
  assert.equal(observations.length, 1);
  assert.equal(observations[0].instance, effect);
  assert.equal(observations[0].options, values.options.length);
  assert.equal(observations[0].path, values.effectFilePath);
  const disabled = Tr2Effect.from(structuredClone(values), { skipInitialize: true });
  assert.equal(disabled.effectFilePath, values.effectFilePath);
  assert.equal(observations.length, 1, "disabled initialization must not escape through OnModified");
  // Negative control: ordinary editor notifications reinitialize immediately.
  const control = new Tr2Effect();
  control.SetValues(structuredClone(values));
  assert.ok(observations.length > 1, "an unsuppressed setter reproduces early initialization");
});
