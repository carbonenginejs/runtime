import test from "node:test";
import assert from "node:assert/strict";
import { meta, type } from "../../src/blue/schema/index.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";


test("schema-only values use canonical member names without Blue services", () =>
{
    class Record { value = 1; }
    meta.decorateField(Record, "value", type.int32);
    meta.define(Record, { name: "SchemaOnlyKeyRecord", members: [
        [ meta.ATTR, "Value", meta.READWRITE, "value" ]
    ] });
    const item = new Record();
    CjsGraph.set(item, { Value: 4 });
    assert.equal(item.value, 4);
    assert.deepEqual(CjsGraph.get(item, { full: true, persistOnly: false }), { Value: 4 });
});
