import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { registerClassInfo } from "../../src/blue/schema/compileClassInfo.js";
import { unregisterClass } from "../../src/blue/exposure/classes/registry.js";

test("graph-only declarations retain their ordinary constructor when no factory is registered", () =>
{
  class Record { value = 7; }
  CjsGraph.define(Record, { name: "FactoryGraphOnly" });
  assert.equal(ClassInfo.getData(Record).createFn, null);
  assert.equal(CjsGraph.from(Record, {}).value, 7);
  assert.equal(Object.getPrototypeOf(CjsGraph.from(null, { _type: "FactoryGraphOnly" })), Record.prototype);
});

test("the graph uses the registered factory, independently of registration flags", () =>
{
  let constructed = 0, called = 0;
  class Record { constructor() { constructed++; } }
  const made = Object.create(Record.prototype);
  registerClassInfo({ name: "FactoryCustomRecord", type: Record, flags: 1, createFn: () => { called++; return made; } });
  CjsGraph.define(Record, { name: "FactoryCustomRecord" });
  assert.equal(CjsGraph.from(null, { _type: "FactoryCustomRecord" }), made);
  assert.equal(called, 1);
  assert.equal(constructed, 0);
});

test("abstract and interface declaration factories refuse graph creation without invoking constructors", () =>
{
  for (const flag of [ "abstract", "interface" ])
  {
    let constructed = 0;
    class Record { constructor() { constructed++; } }
    const name = `FactoryRefused${flag}`;
    CjsSchema.define(Record, { name, [flag]: true });
    CjsGraph.define(Record, { name });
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
  registerClassInfo({ name: "FactoryThrows", type: Record, createFn: () => { throw failure; } });
  CjsGraph.define(Record, { name: "FactoryThrows" });
  assert.throws(() => CjsGraph.from(Record, {}), error => error === failure);
  assert.equal(constructed, 0);
});

test("the graph reads late registration and the first remaining factory from the shared record", () =>
{
  class Record {}
  CjsGraph.define(Record, { name: "FactoryLate" });
  const info = CjsGraph.getClassInfo(Record);
  assert.equal(Object.getPrototypeOf(CjsGraph.from(Record, {})), Record.prototype);
  const first = new Record(), second = new Record();
  registerClassInfo({ name: "FactoryLate", type: Record, createFn: () => first });
  registerClassInfo({ name: "FactoryLateAlias", type: Record, createFn: () => second });
  try
  {
    assert.equal(CjsGraph.from(Record, {}), first);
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
  const base = new Record(), special = new Record();
  const failure = new Error("alias factory failed");
  let aliasFactory = () => special;
  CjsGraph.define(Record, { name: primary });
  assert.equal(registerClassInfo({ name: primary, type: Record, createFn: () => base }), true);
  assert.equal(registerClassInfo({ name: alias, type: Record, createFn: () => aliasFactory() }), true);
  try
  {
    assert.equal(CjsGraph.from(Record, {}), base);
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
    assert.equal(CjsGraph.from(Record, {}), base);
  }
  finally
  {
    unregisterClass(alias);
    unregisterClass(primary);
  }
});

test("the Blue graph adapter installs metadata support for graph values", async () =>
{
  const { CjsBlueGraph } = await import("../../src/blue/formats/graph/CjsBlueGraph.js");
  const { BeObjectMetadata } = await import("../../src/blue/services/BlueObjectMetadata.js");
  const previous = CjsGraph._metadata;
  class Record {}
  CjsGraph.define(Record, { name: "FactoryGraphMetadata" });
  const metadata = { note: "kept through the Blue side table" };

  try
  {
    CjsBlueGraph.register();
    const record = CjsGraph.from(Record, { __bluemetadata__: metadata });
    assert.equal(BeObjectMetadata.GetMetadata(record)?.note, metadata.note);
    assert.deepEqual(CjsGraph.get(record, { metadata: true, full: true }), { __bluemetadata__: metadata });
  }
  finally
  {
    CjsGraph.setMetadataStore(previous);
  }
});
