import assert from "node:assert/strict";
import test from "node:test";
import { classes, runtime } from "./support.mjs";
const { CjsAvatarNextBuildData } = await runtime("character/avatar/library-next/CjsAvatarNextBuildData.js");
const { CjsAvatarFactory } = await runtime("character/avatar/CjsAvatarFactory.js");
const { CjsAvatarDataMgr } = await runtime("character/avatar/data/CjsAvatarDataMgr.js");
const { CjsAvatarBuildBody } = await runtime("character/avatar/build/CjsAvatarBuildBody.js");
const { CjsAvatarBuildLayer } = await runtime("character/avatar/build/CjsAvatarBuildLayer.js");

test("both sexes retain the nine build steps with the declared eyelash input", () =>
{
    const library = new classes.CjsAvatarNextLibrary();
    const manager = new CjsAvatarDataMgr();
    manager.SetData(CjsAvatarDataMgr.shippedData());
    const fields = step => ({ buildClass: step.buildClass, partTypes: Array.from(step.partTypes),
        partModels: step.partModels, partModelRequired: step.partModelRequired, partEffects: step.partEffects,
        meshesFirst: step.meshesFirst, reads: step.reads.map(({ name, value }) => ({ name, value })) });
    const expected = manager.GetGenericData().buildOrder.map(fields);
    assert.deepEqual(expected[0].partTypes, ["archetype"]);
    expected[0].partTypes.push("eyelashes"); // Newly owned input, still consumed by the one body step.
    for (const sex of ["female", "male"])
    {
        const actual = CjsAvatarNextBuildData.buildOrder(library.generic, library[sex]);
        assert.deepEqual(actual, expected);
        actual[0].partTypes.push("test");
        actual[0].reads[0].value = "changed";
        assert.deepEqual(CjsAvatarNextBuildData.buildOrder(library.generic, library[sex]), expected);
    }
});

test("mixed build classes preserve adjacent groups, repeated classes and explicit steps", () =>
{
    const step = { buildClass: "", partTypes: ["a", "b", "c", "d"], partModels: true,
        partModelRequired: true, partEffects: false, reads: [{ name: "body", value: "foundation" }] };
    const explicit = { ...step, buildClass: "Final", partTypes: [] };
    const generic = { buildOrder: [step, explicit] };
    const before = structuredClone(generic);
    const actual = CjsAvatarNextBuildData.buildOrder(generic,
        { a: { buildClass: "A" }, b: { buildClass: "A" }, c: { buildClass: "B" }, d: { buildClass: "A" } });
    assert.deepEqual(actual.map(row => [row.buildClass, row.partTypes]), [["A", ["a", "b"]], ["B", ["c"]], ["A", ["d"]], ["Final", []]]);
    assert.ok(actual.every(row => row.partModels && row.partModelRequired && !row.partEffects));
    actual[1].reads[0].value = "changed";
    assert.equal(actual[0].reads[0].value, "foundation");
    assert.deepEqual(generic, before);
});

test("prepared execution retains phase order, exact failures/options and the old entry's reads", t =>
{
    const factory = new CjsAvatarFactory(), events = [], definition = {};
    const rules = { parts: ["skin"] }, failures = [{ name: "hair", path: "failed", read: false }];
    const options = new Map([["skin", { path: "skin/test" }]]), reads = { foundation: "same" };
    const data = { rules, failures, consumers: new Map(), sex: { root: "res:/test/" },
        generic: { buildOrder: [{ buildClass: "CjsAvatarBuildBody" }, { buildClass: "CjsAvatarBuildLayer" }] } };
    const doll = { MoveMeshesFirst(names) { assert.deepEqual(names, []); events.push("first"); },
        AddConsumers(value) { assert.equal(value, data.consumers); events.push("consumers"); },
        SetDebugData(value) { assert.equal(value, data.generic); events.push("debug"); } };
    for (const [owner, name, event] of [[CjsAvatarBuildBody, "setup", "body"], [CjsAvatarBuildLayer, "setup", "layer"],
        [CjsAvatarBuildLayer, "compose", "compose"], [CjsAvatarBuildLayer, "bind", "bind"]])
        t.mock.method(owner, name, handed => { assert.equal(handed, data); events.push(event); });
    t.mock.method(factory, "_GetReads", (def, handed, opts) => {
        assert.equal(def, definition); assert.equal(handed, data); assert.equal(opts, options); events.push("reads"); return reads;
    });
    factory.BuildPrepared(definition, doll, data, options, "res:/test/archetypes/aashape");
    assert.deepEqual(events, ["body", "layer", "first", "consumers", "compose", "bind", "debug", "reads"]);
    assert.deepEqual(doll.build, { rules, failures, options, archetype: "res:/test/archetypes/aashape", reads });
    assert.equal(doll.build.failures, failures);
    assert.equal(doll.build.options, options);
    events.length = 0;
    t.mock.method(factory, "GetArchetypeName", () => "archetype");
    t.mock.method(factory, "_ApplyBuildRules", (def, failed, select) => {
        assert.equal(def, definition); assert.deepEqual(failed, []);
        assert.deepEqual(select({ parts: ["archetype", "skin"] }), ["skin"]);
        events.push("rules"); return { rules, failures };
    });
    t.mock.method(factory, "ReadBuildData", (def, result, failed) => {
        assert.equal(result, rules); assert.equal(failed, failures); events.push("data"); return data;
    });
    t.mock.method(factory, "_GetOptionFolders", () => options);
    t.mock.method(factory, "_GetArchetypePath", () => "res:/test/archetypes/aashape");
    factory.BuildFromDefinition(definition, doll);
    assert.deepEqual(events, ["rules", "data", "body", "layer", "first", "consumers", "compose", "bind", "debug", "reads"]);
    assert.equal(doll.build.failures, failures);
});

test("a failed prepared step prevents composition and publication of build state", t =>
{
    const factory = new CjsAvatarFactory(), failure = new Error("step failed"), doll = {};
    t.mock.method(CjsAvatarBuildBody, "setup", () => { throw failure; });
    t.mock.method(CjsAvatarBuildLayer, "compose", () => assert.fail("must not compose"));
    assert.throws(() => factory.BuildPrepared({}, doll,
        { rules: {}, failures: [], generic: { buildOrder: [{ buildClass: "CjsAvatarBuildBody" }] } }, new Map(), "res:/test"), error => error === failure);
    assert.equal(Object.hasOwn(doll, "build"), false);
});
