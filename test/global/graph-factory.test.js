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
  assert.equal(ClassInfo.of(Record).createFn, null);
  assert.equal(CjsGraph.from(Record, {}).value, 7);
  assert.equal(Object.getPrototypeOf(CjsGraph.from(null, { _type: "FactoryGraphOnly" })), Record.prototype);
});

test("the graph default library uses the registered factory, independently of registration flags", () =>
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
    assert.equal(ClassInfo.of(Record).createFn(), null);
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

test("the default library reads late registration and the first remaining factory from the shared record", () =>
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

test("newer class libraries retain creation priority and do not fall back after refusal", () =>
{
  class Record {}
  const base = new Record(), override = new Record();
  registerClassInfo({ name: "FactoryLibraryPriority", type: Record, createFn: () => base });
  CjsGraph.define(Record, { name: "FactoryLibraryPriority" });
  let result = override, calls = 0;
  CjsGraph.registerLibrary({
    Get(name) { return name === "FactoryLibraryPriority" ? Record : null; },
    Create() { calls++; return result; }
  });
  assert.equal(CjsGraph.from(Record, {}), override);
  result = null;
  assert.equal(CjsGraph._create("FactoryLibraryPriority"), null);
  assert.throws(() => CjsGraph.from(Record, {}), TypeError);
  assert.equal(calls, 3);
});
