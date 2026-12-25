// Historical material assertions retained with the dropped classes; not an active runtime suite.
// Explicit source replay only. Former Map/root-door/generated-status assumptions are intentionally retained.
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { BeClasses } from "../../../src/blue/exposure/registry.js";
import { IRoot as ExposureRoot } from "../../../src/blue/exposure/IRoot.js";
import { ClassInfo } from "../../../src/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../../src/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../../src/blue/exposure/consts/index.js";
import { classRows } from "../../support/classRows.js";
import { exposedInterfaces } from "../../support/exposedInterfaces.js";
import { blue, BlueResMan, CjsLoadingObject, Copier, DictReader, IInitialize, INotify } from "../../../src/blue/index.js";
import { Tr2MaterialParameterStore } from "../../../src/trinity/dropped/Tr2MaterialParameterStore.js";
import { Tr2MaterialArea } from "../../../src/trinity/dropped/Tr2MaterialArea.js";
import { Tr2MaterialMesh } from "../../../src/trinity/dropped/Tr2MaterialMesh.js";
import { Tr2MaterialRes } from "../../../src/trinity/dropped/Tr2MaterialRes.js";
import "../../support/frameLoop.js";
const { memberRows, fieldRow } = classRows(ClassInfo);
const settle = () => new Promise(resolve => setImmediate(resolve));

test("material store retained its native nominal and query contracts", () =>
{
  const material = new Tr2MaterialParameterStore();
  assert.equal(Object.getPrototypeOf(Tr2MaterialParameterStore.prototype), IInitialize.prototype);
  assert.equal(BeClasses.DynamicCast(material, INotify), material);
  assert.deepEqual([...exposedInterfaces(Tr2MaterialParameterStore)], [ExposureRoot, Tr2MaterialParameterStore, INotify, IInitialize]);
  for (const store of [material])
    for (const name of ["SetValues", "UpdateValues", "GetResources", "Traverse", "OnEvent"])
      assert.equal(name in store, false, name);
});

test("material declarations retain native member order and persistence flags", () =>
{
  const members = memberRows(Tr2MaterialParameterStore);
  assert.deepEqual(members.map(field => field.name), ["name", "parentPath", "parent", "parameters"]);
  assert.deepEqual(members.map(field => VarEntry.typeNameOf(field)), ["string", "path", "rootRef", "map"]);
  assert.deepEqual(members.map(field => ((field.flags & EDITFLAGS.PERSIST) !== 0) === true), [true, true, false, true]);
  assert.equal(((members[1].flags & EDITFLAGS.NOTIFY) !== 0), true);
  assert.equal(((members[2].flags & EDITFLAGS.READ) !== 0), true);
  assert.notEqual(((members[2].flags & EDITFLAGS.WRITE) !== 0), true);
  assert.notEqual(((members[3].flags & EDITFLAGS.WRITE) !== 0), true);
});

test("declared material initialization loads once instead of per-member notification", async t =>
{
  const original = Tr2MaterialParameterStore.prototype.Initialize;
  let initialized = 0, notified = 0;
  t.mock.method(Tr2MaterialParameterStore.prototype, "Initialize", function() { initialized++; return original.call(this); });
  t.mock.method(Tr2MaterialParameterStore.prototype, "OnModified", function() { notified++; return true; });
  const previous = blue.resMan, paths = [];
  const parent = new Tr2MaterialParameterStore();
  blue.resMan = { LoadObject(path) { paths.push(path); return Promise.resolve(parent); } };
  t.after(() => { blue.resMan = previous; });
  const store = new DictReader().CreateObject({ _type: "Tr2MaterialParameterStore", name: "child", parentPath: "res:/parent.red" });
  await settle();
  assert.equal(initialized, 1);
  assert.equal(notified, 0);
  assert.deepEqual(paths, ["res:/parent.red"]);
  assert.equal(store.parent, parent);
});

test("material parent replacement rejects stale completion and clears immediately", async t =>
{
  const previous = blue.resMan, pending = [];
  blue.resMan = { LoadObject(path) { return new Promise(resolve => pending.push({ path, resolve })); } };
  t.after(() => { blue.resMan = previous; });
  const store = new Tr2MaterialParameterStore(), old = new Tr2MaterialParameterStore(), current = new Tr2MaterialParameterStore();
  store.parent = old;
  store.parentPath = "res:/same.red";
  const first = store._LoadParentResource();
  assert.equal(store.parent, null);
  const second = store._LoadParentResource();
  pending[1].resolve(current); await second;
  pending[0].resolve(old); await first;
  assert.equal(store.parent, current, "generation protects repeated requests for the same path");
  const third = store._LoadParentResource();
  store.parentPath = "";
  assert.equal(store.OnModified("parentPath"), true);
  assert.equal(store.parent, null);
  pending[2].resolve(old); await third;
  assert.equal(store.parent, null);
  const count = pending.length;
  assert.equal(store.OnModified("name"), true);
  assert.equal(pending.length, count);
});

test("material parent accepts exposed store identity and survives load errors", async t =>
{
  const previous = blue.resMan;
  t.after(() => { blue.resMan = previous; });
  const store = new Tr2MaterialParameterStore();
  store.parentPath = "res:/wrong.red";
  blue.resMan = { LoadObject() { return Promise.resolve({ FindParameter() {}, parameters: new Map() }); } };
  assert.equal(await store._LoadParentResource(), null);
  assert.equal(store.parent, null);
  blue.resMan = { LoadObject() { throw new Error("fixture rejection"); } };
  assert.equal(await store._LoadParentResource(), null);
  assert.equal(store.parent, null);
  blue.resMan = { LoadObject() { return Promise.reject(new Error("async fixture rejection")); } };
  assert.equal(await store._LoadParentResource(), null);
});

test("real manager builder hydrates independent material parents through shared Blue reader", async t =>
{
  const previous = blue.resMan;
  t.after(() => { blue.resMan = previous; });
  let reads = 0, builds = 0;
  const payload = new TextEncoder().encode(JSON.stringify({ _type: "Tr2MaterialParameterStore", name: "loaded", parameters: { Glow: { _type: "Tr2FloatParameter", name: "Glow", value: 2 } } }));
  const manager = new BlueResMan({ source: { Read() { reads++; return payload; } } });
  CjsLoadingObject.registerObjectBuilder("storefixture", bytes =>
  {
    const dictionary = JSON.parse(new TextDecoder().decode(bytes));
    return { *CreateObjectWithYield() { builds++; return new DictReader().CreateObject(dictionary); } };
  });
  blue.resMan = manager;
  const first = new Tr2MaterialParameterStore(), second = new Tr2MaterialParameterStore();
  first.parentPath = second.parentPath = "res:/parent.storefixture";
  await first._LoadParentResource(); await second._LoadParentResource();
  assert.equal(reads, 1); assert.equal(builds, 2);
  assert.notEqual(first.parent, second.parent);
  assert.equal(first.FindParameter("Glow").value, 2);
  first.parameters.set("Glow", null);
  assert.equal(first.FindParameter("Glow"), null, "local null shadows inherited value");
  first.parameters.set("Glow", new DictReader().CreateObject({ _type: "Tr2FloatParameter", name: "Glow", value: 3 }));
  const area = new Tr2MaterialArea();
  area.material = first;
  const copy = new Copier().CopyTo(area);
  for (let turn = 0; turn < 20 && !copy.material.parent; turn++)
  {
    manager.PumpMainThreadQueue();
    await settle();
  }
  assert.notEqual(copy.material, first);
  assert.equal(copy.material.parentPath, first.parentPath);
  assert.equal(copy.material.parent.name, "loaded");
  assert.equal(copy.material.FindParameter("Glow").value, 3);
  assert.notEqual(copy.material.FindParameter("Glow"), first.FindParameter("Glow"));
  assert.equal(first.parent.name, "loaded");
});

test("Tr2MaterialParameterStore resolves local overrides before parent values", () =>
{
  const parent = new Tr2MaterialParameterStore();
  const child = new Tr2MaterialParameterStore();
  const parentValue = { name: "Glow", value: 1 };
  const childValue = { name: "Glow", value: 2 };

  parent.parameters.set("Glow", parentValue);
  child.parent = parent;
  assert.equal(child.FindParameter("Glow"), parentValue);
  child.parameters.set("Glow", childValue);
  assert.equal(child.FindParameter("Glow"), childValue);
  assert.equal(child.FindParameter("Missing"), null);
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2MaterialParameterStore, "parameters")), "map");
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2MaterialParameterStore, "parentPath")), "path");
});

test("material store replaced its generated staging file", () =>
{
  const families = new Map([["Tr2MaterialParameterStore", "trinityCore"]]);
  const summary = JSON.parse(readFileSync(new URL("../../../src/trinity/generated/summary.json", import.meta.url), "utf8"));
  const skipped = new Map(summary.skipped.map(entry => [entry.className, entry]));

  for (const [className, family] of families)
  {
    assert.equal(existsSync(new URL(`../../../src/trinity/generated/${family}/${className}.js`, import.meta.url)), false, className);
    assert.equal(skipped.get(className)?.reason, "hand-maintained source exists", className);
  }
});
