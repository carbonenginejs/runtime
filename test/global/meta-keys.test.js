import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);
const be = CjsSchema.exposure;


test("member maps external names without changing storage and keyIndex is not a storage index", () =>
{
    class Record
    {
        ssao = false;
        Primary = 7;
        ordinary = 3;
    }
    meta.define(Record, {
        name: "KeyMetadataRecord",
        fields: {
            ssao: [meta.mapAttribute(meta.NONE, "SSAO"), type.boolean, be.mapAttribute(be.READWRITE | be.PERSIST)],
            Primary: [meta.keyIndex(0), type.int32, be.mapAttribute(be.READWRITE | be.PERSIST)],
            ordinary: [type.int32, be.mapAttribute(be.READWRITE | be.PERSIST)]
        }
    });
        const renamed = memberRows(Record).find(field => field.name === "SSAO");
    assert.equal(renamed.key, "ssao");
    const primary = memberRows(Record).find(field => field.name === "Primary");
    // keyIndex names a key position, not a storage index: the row stores the whole member.
    assert.equal(primary.index, -1);
    for (const field of memberRows(Record).filter(field => field !== renamed))
    {
        assert.equal(field.key, field.name, "every declaration stores its JS key");
    }
    const value = new Record();
    CjsGraph.set(value, { SSAO: true, Primary: 19 });
    assert.equal(value.ssao, true);
    assert.equal(value.Primary, 19);
    assert.equal(Object.hasOwn(value, "SSAO"), false);
    assert.deepEqual(CjsGraph.get(value, { full: true, persistOnly: false }), { SSAO: true, Primary: 19, ordinary: 3 });
});

test("meta has no key or alias decorators and keyIndex rejects invalid indexes", () =>
{
    for (const name of ["key", "keyAlias", "alias"]) assert.equal(Object.hasOwn(meta, name), false);
    for (const value of [undefined, null, -1, 0.5, "0", Infinity, Number.MAX_SAFE_INTEGER + 1])
        assert.throws(() => meta.keyIndex(value), TypeError);
});

test("Stage-3 external keys preserve the JS key in either decorator order", () =>
{
    for (const reverse of [false, true])
    {
        const metadata = {};
        const decorators = [type.boolean, meta.mapAttribute(meta.NONE, "SSAO"), be.mapAttribute(be.PERSIST)];
        if (reverse) decorators.reverse();
        for (const decorator of decorators)
            decorator(undefined, { metadata, name: "ssao", kind: "field", addInitializer() {} });
        class Record { ssao = true; }
        meta.define({ name: `Stage3Key${reverse}` })(Record, { metadata, kind: "class" });
        const field = memberRows(Record)[0];
        assert.equal(field.name, "SSAO");
        assert.equal(field.key, "ssao");
        assert.deepEqual(CjsGraph.get(new Record(), { full: true, persistOnly: false }), { SSAO: true });
    }
});
