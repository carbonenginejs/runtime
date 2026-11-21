import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { meta } from "../../src/blue/schema/index.js";
import { registerClassInfo } from "../../src/global/blueexposure/compileRecord.js";
import { unregisterClass } from "../../src/blue/exposure/classes/registry.js";

test("a defined class registers its ordinary constructor as its factory", () =>
{
  class Record { value = 7; }
  meta.define({ name: "FactoryGraphOnly" })(Record);
  assert.equal(typeof ClassInfo.getData(Record).createFn, "function");
  assert.equal(CjsGraph.from(Record, {}).value, 7);
  assert.equal(Object.getPrototypeOf(CjsGraph.from(null, { _type: "FactoryGraphOnly" })), Record.prototype);
});

test("the graph uses the registered factory, independently of registration flags", () =>
{
  let constructed = 0, called = 0;
  class Record { constructor() { constructed++; } }
  const made = Object.create(Record.prototype);
  meta.define({ name: "FactoryCustomRecord" })(Record);
  registerClassInfo({ name: "FactoryCustomAlias", type: Record, flags: 1, createFn: () => { called++; return made; } });
  try
  {
    assert.equal(CjsGraph.from(null, { _type: "FactoryCustomAlias" }), made);
    assert.equal(called, 1);
    assert.equal(constructed, 0);
  }
  finally
  {
    unregisterClass("FactoryCustomAlias");
  }
});

test("abstract and interface declaration factories refuse graph creation without invoking constructors", () =>
{
  for (const flag of [ "abstract", "interface" ])
  {
    let constructed = 0;
    class Record { constructor() { constructed++; } }
    const name = `FactoryRefused${flag}`;
    meta.define(Record, { name, [flag]: true });
    assert.equal(ClassInfo.getData(Record).createFn(), null);
    assert.equal(CjsGraph._create(name), null);
    assert.throws(() => CjsGraph.from(Record, {}), TypeError);
    assert.equal(constructed, 0);
  }
});

test("a registered factory exception propagates without constructor fallback", () =>
{
  let constructed = 0;
  class Record { constructor() { constructed++; } }
  const failure = new Error("factory failed");
  meta.define({ name: "FactoryThrows" })(Record);
  registerClassInfo({ name: "FactoryThrowsAlias", type: Record, createFn: () => { throw failure; } });
  try
  {
    assert.throws(() => CjsGraph.from(null, { _type: "FactoryThrowsAlias" }), error => error === failure);
    assert.equal(constructed, 0);
  }
  finally
  {
    unregisterClass("FactoryThrowsAlias");
  }
});

test("the graph reads late registration and the first remaining factory from the shared record", () =>
{
  class Record {}
  meta.define({ name: "FactoryLate" })(Record);
  const info = CjsGraph.getClassInfo(Record);
  assert.equal(Object.getPrototypeOf(CjsGraph.from(Record, {})), Record.prototype);
  const second = new Record();
  registerClassInfo({ name: "FactoryLateAlias", type: Record, createFn: () => second });
  try
  {
    assert.notEqual(CjsGraph.from(Record, {}), second, "the define's registration is the first");
    unregisterClass("FactoryLate");
    assert.equal(CjsGraph.from(Record, {}), second);
    unregisterClass("FactoryLateAlias");
    assert.equal(info.createFn, null);
    assert.equal(Object.getPrototypeOf(CjsGraph.from(Record, {})), Record.prototype);
    assert.equal(CjsGraph.getClassInfo(Record), info);
  }
  finally
  {
    unregisterClass("FactoryLate");
    unregisterClass("FactoryLateAlias");
  }
});

test("an exact alias uses its own factory, including refusal and failure", () =>
{
  class Record {}
  const primary = "FactoryExactPrimary", alias = "FactoryExactAlias";
  const special = new Record();
  const failure = new Error("alias factory failed");
  let aliasFactory = () => special;
  meta.define({ name: primary })(Record);
  assert.equal(registerClassInfo({ name: alias, type: Record, createFn: () => aliasFactory() }), true);
  try
  {
    assert.equal(Object.getPrototypeOf(CjsGraph.from(Record, {})), Record.prototype);
    assert.equal(CjsGraph.from(null, { _type: alias }), special);
    assert.equal(CjsGraph.isType(special, alias), true);

    aliasFactory = () => null;
    assert.equal(CjsGraph._create(alias), null);
    assert.throws(() => CjsGraph.from(null, { _type: alias }), TypeError);

    aliasFactory = () => { throw failure; };
    assert.throws(() => CjsGraph.from(null, { _type: alias }), error => error === failure);

    assert.equal(unregisterClass(alias), true);
    assert.throws(() => CjsGraph.from(null, { _type: alias }), /Unknown graph class: FactoryExactAlias/);
    assert.throws(() => CjsGraph.isType(special, alias), /Unknown graph class: FactoryExactAlias/);
    assert.equal(Object.getPrototypeOf(CjsGraph.from(Record, {})), Record.prototype);
  }
  finally
  {
    unregisterClass(alias);
    unregisterClass(primary);
  }
});

test("Blue's metadata store keeps graph values' metadata", async () =>
{
  const { BeObjectMetadata } = await import("../../src/blue/services/BlueObjectMetadata.js");
  const previous = CjsGraph._metadata;
  class Record {}
  meta.define({ name: "FactoryGraphMetadata" })(Record);
  const metadata = { note: "kept through the Blue side table" };

  try
  {
    CjsGraph.setMetadataStore(BeObjectMetadata);
    const record = CjsGraph.from(Record, { __bluemetadata__: metadata });
    assert.equal(BeObjectMetadata.GetMetadata(record)?.note, metadata.note);
    assert.deepEqual(CjsGraph.get(record, { metadata: true, full: true }), { __bluemetadata__: metadata });
  }
  finally
  {
    CjsGraph.setMetadataStore(previous);
  }
});
