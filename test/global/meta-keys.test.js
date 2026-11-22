import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);
const be = CjsSchema.exposure;


test("an attribute row maps an external name without changing storage, and has no storage index", () =>
{
    class Record
    {
        ssao = false;
        Primary = 7;
        ordinary = 3;
    }
    meta.decorateField(Record, "ssao", type.boolean);
    meta.decorateField(Record, "Primary", type.int32);
    meta.decorateField(Record, "ordinary", type.int32);
    meta.define(Record, {
        name: "KeyMetadataRecord",
        members: [
            [ be.ATTR, "Primary", be.READWRITE | be.PERSIST ],
            [ be.ATTR, "ordinary", be.READWRITE | be.PERSIST ],
            [ meta.ATTR, "SSAO", meta.READWRITE | meta.PERSIST, "ssao" ]
        ]
    });
        const renamed = memberRows(Record).find(field => field.name === "SSAO");
    assert.equal(renamed.key, "ssao");
    const primary = memberRows(Record).find(field => field.name === "Primary");
    // An attribute row stores the whole member: it has no storage index.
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

test("meta has no key or alias decorators, and an ATTR_INDEX row rejects an invalid index", () =>
{
    for (const name of ["key", "keyAlias", "alias", "keyIndex"]) assert.equal(Object.hasOwn(meta, name), false);
    // Each pass its own class and name, so each refusal is the index's and not a name a previous pass took.
    for (const [ pass, value ] of [undefined, null, -1, 0.5, "0", Infinity, Number.MAX_SAFE_INTEGER + 1].entries())
    {
        class Indexed {}
        meta.decorateField(Indexed, "values", type.vec2);
        assert.throws(() => meta.define(Indexed, { name: `KeyMetadataIndexed${pass}`, members: [ [ meta.ATTR_INDEX, "x", meta.NONE, value, "values" ] ] }),
            /ATTR_INDEX requires the element index/);
    }
});

test("Stage-3 external keys preserve the JS key", () =>
{
    // The row is a line of the bag; the member's decorator declares its type.
    const metadata = {};
    type.boolean(undefined, { metadata, name: "ssao", kind: "field", addInitializer() {} });
    class Record { ssao = true; }
    meta.define({ name: "Stage3Key", members: [ [ be.ATTR, "SSAO", be.PERSIST, "ssao" ] ] })(Record, { metadata, kind: "class" });
    const field = memberRows(Record)[0];
    assert.equal(field.name, "SSAO");
    assert.equal(field.key, "ssao");
    assert.deepEqual(CjsGraph.get(new Record(), { full: true, persistOnly: false }), { SSAO: true });
});
