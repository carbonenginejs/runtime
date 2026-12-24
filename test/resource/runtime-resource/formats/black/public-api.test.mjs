// CjsBlackFormat reads a Black file's authored records as plain data; objects load through resMan (GetReaderForStream).
import { test } from "node:test";
import assert from "node:assert/strict";
// Composes Blue: a pointer member claims the object it takes through the desMan.
import { IRoot } from "../../../../../npm/dist/blue/index.js";
import { meta, type } from "../../../../../npm/dist/blue/exposure/index.js";
import { exposure as be } from "../../../../../npm/dist/blue/exposure/be.js";
import { CjsBlackFormat } from "../../../../../npm/dist/blue/formats/black/index.js";
import * as CjsBlackFormatModule from "../../../../../npm/dist/blue/formats/black/index.js";
import { BlackReader } from "../../../../../npm/dist/blue/formats/black/BlackReader.js";
import { blackBuilder, readBlack } from "../../../../support/blackReader.js";
import { Fixture, f32, i64 } from "../../../../support/blackFixture.js";

let constructed = 0;
class Child extends IRoot { name = ""; weight = 0; constructor() { super(); constructed++; } }
meta.decorateField(Child, "name", type.string);
meta.decorateField(Child, "weight", type.float32);
meta.define(Child, { name: "BlackFormatApiChild", members: [
    [ be.ATTR, "name", be.PERSIST ],
    [ be.ATTR, "weight", be.PERSIST ]
] });
class Parent extends IRoot { first = null; second = null; constructor() { super(); constructed++; } }
meta.decorateField(Parent, "first", type.rootRef());
meta.decorateField(Parent, "second", type.rootRef());
meta.define(Parent, { name: "BlackFormatApiParent", members: [
    [ be.ATTR, "first", be.PERSIST ],
    [ be.ATTR, "second", be.PERSIST ]
] });

class Masked extends IRoot { mask = 0n; }
meta.decorateField(Masked, "mask", type.uint64);
meta.define(Masked, { name: "BlackFormatApiMasked", members: [ [ be.ATTR, "mask", be.PERSIST ] ] });

/** A parent whose two members share one child. */
function parentBytes()
{
    const f = new Fixture();
    return f.Finish(f.Object(1, "BlackFormatApiParent", [
        [ "first", f.Object(2, "BlackFormatApiChild", [ [ "name", f.S("child") ], [ "weight", f32(2.5) ] ]) ],
        [ "second", f.Object(2) ]
    ]));
}

test("the package root exports the format and the writer", () =>
{
    assert.deepEqual(Object.keys(CjsBlackFormatModule).sort(), [ "BlackWriter", "CjsBlackFormat" ]);
    assert.equal("default" in CjsBlackFormatModule, false);
});

test("the format exposes the standard profile API", () =>
{
    assert.deepEqual(Object.getOwnPropertyNames(CjsBlackFormat.prototype).sort(),
        [ "GetConfiguration", "Read", "ReadPayload", "SetConfiguration", "ToJSON", "constructor" ].sort());
    for (const name of [ "read", "readPayload", "toJSON", "probeSupport" ])
    {
        assert.equal(typeof CjsBlackFormat[name], "function", name);
    }
    for (const name of [ "readRuntime", "inspect", "createObjectBuilder", "createBlackObjectBuilder" ])
    {
        assert.equal(Object.hasOwn(CjsBlackFormat, name), false, name);
    }
    assert.equal(CjsBlackFormat.getID(), "CjsBlackFormat");
    assert.deepEqual(Object.keys(CjsBlackFormat.outputs).sort(), [ "json", "payload" ]);
    assert.equal(new CjsBlackFormat().GetConfiguration().emit, "json");
    assert.equal(new CjsBlackFormat({ emit: "payload" }).GetConfiguration().emit, "payload");
});

test("the support probe recognizes Black's magic without parsing the body", () =>
{
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setUint32(0, CjsBlackFormat.fourCC, true);
    assert.equal(CjsBlackFormat.is(null, bytes), true);
    assert.equal(CjsBlackFormat.is(null, bytes.subarray(1)), false);
    assert.equal(CjsBlackFormat.is(null, new Uint8Array([ 1, 2, 3 ])), false);
});

test("an object load through resMan builds the registered classes, sharing what the file shares", () =>
{
    const root = readBlack(parentBytes());
    assert.equal(root.constructor, Parent);
    assert.equal(root.first.constructor, Child);
    assert.equal(root.first, root.second);
    assert.equal(root.first.weight, 2.5);
    const builder = blackBuilder(parentBytes());
    assert.equal(builder.constructor, BlackReader);
    assert.notEqual(builder.CreateObject(0), builder.CreateObject(0));
});

test("the payload reads authored records without constructing runtime objects", () =>
{
    const before = constructed;
    const { object } = CjsBlackFormat.readPayload(parentBytes());
    assert.equal(constructed, before);
    assert.equal(object._type, "BlackFormatApiParent");
    assert.equal(object.first._type, "BlackFormatApiChild");
    assert.equal(object.first.name, "child");
    assert.equal(object.first.weight, 2.5);
    assert.ok(Object.hasOwn(object.first, "_id"));
    assert.deepEqual(object.second, { _ref: object.first._id });
    // The default output is the same payload as JSON-compatible data.
    assert.deepEqual(CjsBlackFormat.read(parentBytes()).object, CjsBlackFormat.toJSON(object));
});

test("a 64-bit member reads to JSON as its exact decimal string", () =>
{
    const f = new Fixture();
    const mask = 2n ** 60n + 3n;
    const bytes = f.Finish(f.Object(1, "BlackFormatApiMasked", [ [ "mask", i64(mask) ] ]));
    const { object } = CjsBlackFormat.read(bytes);
    assert.equal(object.mask, "1152921504606846979");
    assert.equal(JSON.parse(JSON.stringify(object)).mask, "1152921504606846979");
    assert.equal(CjsBlackFormat.readPayload(bytes).object.mask, mask);
});

test("a failed read carries BlackReader's message", () =>
{
    const f = new Fixture();
    const bytes = f.Finish(f.Object(1, "BlackFormatApiChild", [ [ "unknown", f32(1) ] ]));
    assert.throws(() => readBlack(bytes), /Invalid attribute: unknown/);
    assert.throws(() => CjsBlackFormat.readPayload(bytes), /Invalid attribute: unknown/);
});

test("unknown options and outputs are refused", () =>
{
    for (const option of [ "schema", "classes", "payloadRootFields", "adapter" ])
    {
        assert.throws(() => CjsBlackFormat.read(parentBytes(), { [option]: null }), new RegExp(`unknown option "${option}"`));
    }
    for (const emit of [ "document", "raw", "runtime" ]) assert.throws(() => CjsBlackFormat.read(parentBytes(), { emit }), /unknown output/);
});
