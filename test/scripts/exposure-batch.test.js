import assert from "node:assert/strict";
import test from "node:test";
import { batchStatus, captureRuntime, compareRuntime, compareSnapshots, donorRowsFor, normalizeExposure, readBatchDeclaration } from "../../scripts/graph/exposure-batch.mjs";

const donor = (kind, fields, order = 0) => ({ kind, source: "fixture/Fixture_Blue.cpp", line: order + 1, order, condition: null, ...fields });
const attr = (name, order = 0) => donor("ATTR", { name, macro: "MAP_ATTRIBUTE", member: `m_${name}`, flags: [ "READ" ] }, order);
const snapshot = () => ({ members: [], methods: [], interfaces: [ "IRoot", "Fixture" ], chainTo: null, accessors: [] });

test("explicit coverage rejects absent, duplicate and mixed declarations", () =>
{
    assert.equal(readBatchDeclaration('@be.define("Fixture") export class Fixture {}', "Fixture").form, "legacy");
    assert.equal(readBatchDeclaration('@be.define({name:"Fixture",members:[]}) export class Fixture {}', "Fixture").form, "bag");
    assert.throws(() => readBatchDeclaration('@be.define("Other") class Other {}', "Fixture"), /found 0/);
    assert.throws(() => readBatchDeclaration('@be.define("Fixture") class A {} @be.define("Fixture") class B {}', "Fixture"), /found 2/);
    assert.throws(() => readBatchDeclaration('@be.define({name:"Fixture",members:[]}) class A { @be.mapAttribute(be.READ) x=0; }', "Fixture"), /mixed/);
    assert.throws(() => readBatchDeclaration('be.define("Fixture")(Fixture);', "Fixture"), /found 0/);
});

test("runtime capture uses actual table order and preserves duplicates, indexes, chooser null and method aliases", () =>
{
    class Fixture {}
    const rows = [ { name: "second", key: "values", index: 2, editFlags: 3 }, { name: "first", key: "first", index: -1, editFlags: 1 }, { name: "second", key: "other", index: -1, editFlags: 1 } ];
    const ci = { memberTable: rows, declarationOf: row => ({ exposure: { macro: row.name === "first" ? "MAP_ATTRIBUTE_WITH_CHOOSER" : "MAP_ATTRIBUTE", flags: 1, ...(row.name === "first" ? { chooser: null } : {}) } }),
        interfaceTable: [ "IRoot", "Fixture" ], pyMethodTable: [ { name: "inherited", key: "Inherited", origin: 1 } ] };
    const schema = { methods: [ { name: "Run", exposure: { macro: "MAP_METHOD_AND_WRAP", name: "RunNow", aliases: [ { macro: "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", name: "RunLater", numOptional: 2 } ] } } ] };
    const result = captureRuntime(Fixture, { getDeclaredSchema: () => schema, getClassName: C => C.name }, { exposeToBlue: () => ci }, () => []);
    assert.deepEqual(result.members.map(r => r.name), [ "second", "first", "second" ]);
    assert.equal(result.members[0].index, 2);
    assert.equal(result.members[0].flags, 3);
    assert.equal(result.members[0].declarationFlags, 1);
    assert.ok(compareRuntime("Fixture", result, [ attr("first") ]).some(f => f.key === "members:second compiled flags"));
    assert.equal(result.members[1].chooser, null);
    assert.equal(result.methods[1].numOptional, 2);
    assert.equal(result.methods[1].key, "Run");
    assert.deepEqual(result.methods.map(r => r.name), [ "RunNow", "RunLater" ]);
    assert.equal(result.pyMethods[0].name, "inherited");
});

test("runtime optional counts and unknown macros cannot silently pass", () =>
{
    assert.throws(() => normalizeExposure("Run", "Run", { macro: "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS" }), /count/);
    assert.throws(() => normalizeExposure("Run", "Run", { macro: "UNKNOWN" }), /unsupported/);
});

test("legacy parity compares separate ordered projections and exposes macro and target differences", () =>
{
    const state = snapshot();
    state.members = [ normalizeExposure("b", "b", { macro: "MAP_ATTRIBUTE", flags: 1 }), normalizeExposure("a", "a", { macro: "MAP_ATTRIBUTE", flags: 1 }) ];
    state.methods = [ normalizeExposure("Run", "Different", { macro: "MAP_METHOD_AND_WRAP" }) ];
    const rows = [ attr("a"), donor("METHOD", { name: "Run", target: "Run", macro: "MAP_METHOD_AND_WRAP" }, 1), attr("b", 2) ];
    assert.deepEqual(compareRuntime("Fixture", state, rows).map(f => f.key), [ "members:order", "methods:method Run key" ]);
    state.members.reverse();
    state.methods[0].key = "Run";
    assert.deepEqual(compareRuntime("Fixture", state, rows), []);
    state.members[0] = normalizeExposure("a", "a", { macro: "MAP_PROPERTY_READONLY", flags: 1 });
    assert.deepEqual(compareRuntime("Fixture", state, rows).map(f => f.key), [ "members:property a extra", "members:attribute a missing" ]);
});

test("generated IRoot/self membership cannot conceal an omitted explicit interface", () =>
{
    const rows = [ donor("INTERFACE", { name: "IPythonMethods", macro: "MAP_INTERFACE" }) ];
    assert.deepEqual(compareRuntime("Fixture", snapshot(), rows).map(f => f.key), [ "runtime interface IPythonMethods missing" ]);
});

test("duplicate donor overlap must be identical and ICACHEABLE expansion stays unresolved", () =>
{
    const report = rows => ({ classes: [ { name: "Fixture", blue: { exposures: [ { source: "fixture.cpp", line: 1 } ], rows } } ] });
    assert.deepEqual(donorRowsFor([ report([ attr("a") ]), report([ attr("a") ]) ], "Fixture"), [ attr("a") ]);
    assert.throws(() => donorRowsFor([ report([ attr("a") ]), report([ attr("b") ]) ], "Fixture"), /conflicting/);
    assert.throws(() => donorRowsFor([ { classes: [] } ], "Fixture"), /no scanned/);
    assert.throws(() => compareRuntime("Fixture", snapshot(), [ donor("ICACHEABLE", { macro: "MAP_ICACHEABLE_METHODS" }) ]), /qualification/);
});

test("before/after evidence rejects changed coverage/donors and retains payload changes", () =>
{
    const before = { complete: true, reportHashes: { first: "abc" }, classes: [ { name: "Fixture", file: "src/Fixture.js", runtime: { members: [ { name: "a", index: 1, chooser: "Enum.A" } ] }, findings: [ { key: "old" } ] } ] };
    const after = structuredClone(before);
    after.classes[0].runtime.members[0].index = 2;
    after.classes[0].runtime.members[0].chooser = "Enum.B";
    after.classes[0].findings = [ { key: "new" } ];
    assert.deepEqual(compareSnapshots(before, after), [ { name: "Fixture", changedTables: [ "members" ], addedFindings: [ "new" ], resolvedFindings: [ "old" ], retainedFindings: [] } ]);
    assert.throws(() => compareSnapshots(before, { ...after, complete: false }), /incomplete/);
    assert.throws(() => compareSnapshots(before, { ...after, reportHashes: {} }), /donor/);
    assert.throws(() => compareSnapshots(before, { ...after, classes: [] }), /coverage/);
    before.classes[0].findings = [];
    after.classes[0].findings = [];
    after.delta = compareSnapshots(before, after);
    assert.equal(batchStatus(after), "differences", "unreviewed index/chooser changes cannot be clean even with no donor findings");
    assert.equal(batchStatus(before), "clean");
});
