import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { CjsSchema, type, meta } from "../../src/blue/schema/index.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { exposure as be } from "../../src/blue/exposure/be.js";
import { BlueList } from "../../src/blue/exposure/BlueList.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { IListNotify } from "../../src/blue/exposure/IListNotify.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { BLUELISTEVENT } from "../../src/global/consts/blue.js";
import { BlackReader } from "../../src/blue/formats/black/BlackReader.js";
import { CjsBlackRecordReader } from "../../src/blue/formats/black/CjsBlackRecordReader.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { IBlueObjectProxy } from "../../src/blue/interfaces/IBlueObjectProxy.js";
import { ICustomPersist } from "../../src/blue/exposure/ICustomPersist.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";


import { Fixture, bytesOf, concat, u8, u16, i32, u32, f32, i64, floats } from "../support/blackFixture.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

/**
 * Types each field with its decorator and gives each a MAP_ATTRIBUTE row: PERSIST, and NOTIFY for those listed.
 *
 * @param {Function} Constructor The class.
 * @param {Object<string, Function>} fields Each field's type decorator.
 * @param {string[]} [notified] The fields whose row also has NOTIFY.
 * @returns {Array[]} The rows, in the fields' order.
 */
function persisted(Constructor, fields, notified = [])
{
    const members = [];
    for (const [ key, decorator ] of Object.entries(fields))
    {
        meta.decorateField(Constructor, key, decorator);
        members.push([ be.ATTR, key, notified.includes(key) ? be.PERSIST | be.NOTIFY : be.PERSIST ]);
    }
    return members;
}

class Leaf
{
    value = 0;
    initialized = 0;
    Initialize() { this.initialized++; return true; }
}
meta.define(Leaf, { name: "BlackPortLeaf", interfaces: [ Leaf, IInitialize ], members: persisted(Leaf, { value: type.uint32 }) });

class Other {}
meta.define(Other, { name: "BlackPortOther" });

class Record
{
    position = new Float32Array(3);
    weight = 0;
    name = "";
}
meta.decorateField(Record, "position", meta.struct.FLOAT32_3(0));
meta.decorateField(Record, "weight", meta.struct.FLOAT32_1(12));
meta.decorateField(Record, "name", meta.struct.SHAREDSTRING_1(16));
meta.struct.define({ size: 24 })(Record);
meta.define(Record, { name: "BlackPortRecord" });

class Inner
{
    value = 0;
    OnModified() {}
}
// Its own interface table maps the class alone, so INotify is not mapped.
meta.define(Inner, { name: "BlackPortInner", interfaces: [ Inner ], members: persisted(Inner, { value: type.uint32 }) });

class Owner
{
    count = 0;
    negative = 0;
    big = 0;
    flag = false;
    wideName = "";
    position = new Float32Array(3);
    transform = new Float32Array(16);
    leaf = null;
    typed = null;
    embedded = new Inner();
    array = [];
    held = [ "old" ];
    unique = new Set();
    named = new Map();
    records = [];
    list = new BlueList(Leaf, { className: "BlackPortLeaf" });
    notified = [];
    _prop = 0;
    get prop() { return this._prop; }
    set prop(value) { this._prop = value + 1; }
    OnModified(name) { this.notified.push(name); }
}
CjsSchema.exposure.define({ name: "BlackPortOwner", interfaces: [ INotify ], members: persisted(Owner, {
    count: type.uint32,
    negative: type.int16,
    big: type.int64,
    flag: type.boolean,
    wideName: type.wstring,
    position: type.vec3,
    transform: type.mat4.wrapped("TriMatrix"),
    leaf: type.rootRef(),
    typed: type.rootRef("BlackPortLeaf"),
    embedded: type.object.embed(),
    array: type.array("BlackPortLeaf"),
    held: type.list("BlackPortLeaf"),
    unique: type.set("BlackPortLeaf"),
    named: type.map("BlackPortLeaf"),
    records: type.structList("BlackPortRecord"),
    list: type.list("BlackPortLeaf"),
    // MAP_ATTRIBUTE on the accessor: read and written through it.
    prop: type.uint32
}, [ "count", "list" ]) })(Owner);

const read = bytes =>
{
    const reader = new BlackReader();
    const root = reader.ReadFromStream(bytes);
    assert.equal(reader.GetErrorMessage(), "");
    return root;
};
const failure = bytes =>
{
    const reader = new BlackReader();
    assert.equal(reader.ReadFromStream(bytes), null);
    return reader.GetErrorMessage();
};

test("scalars, strings and float arrays land in the member, arrays filled in place", () =>
{
    const f = new Fixture();
    const bytes = f.Finish(f.Object(1, "BlackPortOwner", [
        [ "count", u32(0xffffffff) ],
        [ "negative", bytesOf(2, view => view.setInt16(0, -2, true)) ],
        [ "big", i64(-5n) ],
        [ "flag", u8(1) ],
        [ "wideName", f.W("wide") ],
        [ "position", floats([ 1, 2, 3 ]) ]
    ]));

    const defaults = new Owner();
    const root = read(bytes);
    assert.equal(root.count, 0xffffffff);
    assert.equal(root.negative, -2);
    assert.equal(root.big, -5);
    assert.equal(root.flag, true);
    assert.equal(root.wideName, "wide");
    assert.ok(root.position instanceof Float32Array);
    assert.deepEqual(Array.from(root.position), [ 1, 2, 3 ]);
    assert.deepEqual(root.transform, defaults.transform);
});

test("a math wrapper's elements fill the member's array, and those the file omits keep their values", () =>
{
    const f = new Fixture();
    const bytes = f.Finish(f.Object(1, "BlackPortOwner", [
        [ "transform", f.Embedded("TriMatrix", [ [ "_12", f32(5) ], [ "_44", f32(2) ] ]) ]
    ]));
    const root = read(bytes);
    assert.equal(root.transform[1], 5);
    assert.equal(root.transform[15], 2);
    assert.equal(root.transform[0], 0);
});

test("HandleAttribute notifies a NOTIFY member of an object without IInitialize, in file order", () =>
{
    const f = new Fixture();
    const root = read(f.Finish(f.Object(1, "BlackPortOwner", [
        [ "count", u32(3) ], [ "flag", u8(1) ], [ "list", f.List([]) ]
    ])));
    assert.deepEqual(root.notified, [ "count", "list" ]);
});

test("a persisted property goes through its setter (Fixes CE-179)", () =>
{
    const f = new Fixture();
    assert.equal(read(f.Finish(f.Object(1, "BlackPortOwner", [ [ "prop", u32(4) ] ]))).prop, 5);
});

test("references: null, shared and repeated objects, and Initialize once per object", () =>
{
    const f = new Fixture();
    const root = read(f.Finish(f.Object(1, "BlackPortOwner", [
        [ "leaf", f.Object(2, "BlackPortLeaf", [ [ "value", u32(7) ] ]) ],
        [ "typed", f.Object(2) ],
        [ "array", f.List([ f.Object(2), f.Object(0) ]) ]
    ])));
    assert.equal(root.leaf.value, 7);
    assert.equal(root.typed, root.leaf);
    assert.equal(root.leaf.initialized, 1);
    assert.deepEqual(root.array, [ root.leaf, null ], "an array member keeps null items");
});

test("SetDoInitialize(false) stops Initialize", () =>
{
    const f = new Fixture();
    const reader = new BlackReader();
    reader.SetDoInitialize(false);
    assert.equal(reader.ReadFromStream(f.Finish(f.Object(1, "BlackPortLeaf"))).initialized, 0);
});

test("CreateObject builds a new graph from the cached file each time", () =>
{
    const f = new Fixture();
    const reader = new BlackReader();
    assert.equal(reader.ReadForCachingFromStream(f.Finish(f.Object(1, "BlackPortLeaf", [ [ "value", u32(1) ] ]))), true);
    const first = reader.CreateObject(0, null), second = reader.CreateObject(0, null);
    assert.notEqual(first, second);
    assert.equal(second.value, 1);
});

test("an embedded object is read into the one already there, whatever name the file gives", () =>
{
    const f = new Fixture();
    const owner = new Owner();
    const bytes = f.Finish(f.Object(1, "BlackPortOwner", [ [ "embedded", f.Embedded("BlackPortInner", [ [ "value", u32(9) ] ]) ] ]));
    const root = read(bytes);
    assert.equal(root.embedded.value, 9);
    assert.ok(root.embedded instanceof Inner);
    assert.notEqual(root.embedded, owner.embedded);
});

test("ReadList goes through the list's own methods, silently, then says load finished", () =>
{
    const events = [];
    class Observer extends IListNotify
    {
        OnListModified(event) { events.push(event); }
    }
    class Wired extends Owner
    {
        constructor() { super(); this.list.SetNotify(new Observer()); }
    }
    meta.define(Wired, { name: "BlackPortWired", interfaces: [ INotify ], chainTo: Owner });
    // Its members are Owner's, reached as Carbon reaches a parent's: through EXPOSURE_CHAINTO.

    const f = new Fixture();
    const root = read(f.Finish(f.Object(1, "BlackPortWired", [
        [ "list", f.List([ f.Object(2, "BlackPortLeaf"), f.Object(0), f.Object(2) ]) ]
    ])));
    assert.equal(root.list.GetSize(), 2, "a null is not appended; a repeat is");
    assert.equal(root.list[0], root.list[1]);
    assert.equal(events.at(-1), BLUELISTEVENT.BELIST_LOADFINISHED);
    assert.equal(events.filter(event => event === BLUELISTEVENT.BELIST_LOADFINISHED).length, 1);
});

test("a list member holding a plain array keeps its identity and drops nulls", () =>
{
    const f = new Fixture();
    const root = read(f.Finish(f.Object(1, "BlackPortOwner", [ [ "held", f.List([ f.Object(0), f.Object(2, "BlackPortLeaf") ]) ] ])));
    assert.equal(root.held.length, 1);
    assert.ok(root.held[0] instanceof Leaf);
});

test("a dictionary keeps old entries and skips nulls; a set takes its items", () =>
{
    const f = new Fixture();
    const dict = concat([ i32(2), f.S("a"), f.Object(2, "BlackPortLeaf"), f.S("b"), f.Object(0) ]);
    const root = read(f.Finish(f.Object(1, "BlackPortOwner", [
        [ "named", dict ],
        [ "unique", f.List([ f.Object(2), f.Object(0) ]) ]
    ])));
    assert.deepEqual([ ...root.named.keys() ], [ "a" ]);
    assert.deepEqual([ ...root.unique ], [ root.named.get("a") ]);
});

test("a structure list becomes item instances; a short record keeps later members' defaults", () =>
{
    const record = (x, weight, name) => concat([ floats([ x, 2, 3 ]), f32(weight), name, new Uint8Array(6) ]);
    const f = new Fixture();
    const full = concat([ i32(2), u16(24), record(1, .5, f.S("first")), record(4, .25, f.S("second")) ]);
    const short = concat([ i32(1), u16(16), floats([ 7, 8, 9 ]), f32(.75) ]);

    const records = read(f.Finish(f.Object(1, "BlackPortOwner", [ [ "records", full ] ]))).records;
    assert.equal(records.length, 2);
    assert.ok(records[0] instanceof Record);
    assert.deepEqual([ records[1].position[0], records[1].weight, records[1].name ], [ 4, .25, "second" ]);

    const g = new Fixture();
    const shortRecords = read(g.Finish(g.Object(1, "BlackPortOwner", [ [ "records", short ] ]))).records;
    assert.equal(shortRecords[0].weight, .75);
    assert.equal(shortRecords[0].name, "");
});

test("errors read as Carbon's, wrapped with each attribute on the way out", () =>
{
    let f = new Fixture();
    assert.equal(failure(f.Finish(f.Object(1, "BlackPortMissing"))), "Failed to create an instance of BlackPortMissing");

    f = new Fixture();
    assert.equal(failure(f.Finish(f.Object(1, "BlackPortOwner", [ [ "nothing", u32(0) ] ]))), "Invalid attribute: nothing");

    f = new Fixture();
    assert.equal(failure(f.Finish(f.Object(1, "BlackPortOwner", [ [ "typed", f.Object(2, "BlackPortOther") ] ]))),
        "typed: Incorrect type for member");

    f = new Fixture();
    assert.equal(failure(f.Finish(f.Object(1, "BlackPortOwner", [
        [ "embedded", f.Embedded("BlackPortInner", [ [ "missing", u32(0) ] ]) ]
    ]))), "embedded: Invalid attribute: missing");

    f = new Fixture();
    assert.equal(failure(f.Finish(f.Object(1, "BlackPortOwner", [ [ "records", concat([ i32(1), u16(19) ]) ] ]))),
        "records: Structure is not compatible with data in file");

    f = new Fixture();
    assert.equal(failure(f.Finish(concat([ u32(1), u32(100) ]))), "Reading out of bounds");
});

test("a file that is not version 1 Black is refused", () =>
{
    const reader = new BlackReader();
    assert.equal(reader.ReadForCachingFromStream(concat([ u32(1), u32(1) ])), false);
    assert.equal(reader.GetErrorMessage(), "Invalid file");
    assert.equal(reader.ReadForCachingFromStream(concat([ u32(0xb1acf11e), u32(2) ])), false);
    assert.equal(reader.GetErrorMessage(), "Invalid file");
    assert.deepEqual(reader.GetVersionsSupported(), [ 1 ]);
});

test("the string tables must hold exactly what they say", () =>
{
    const f = new Fixture();
    f.S("one");
    const bytes = f.Finish(u32(0));
    new DataView(bytes.buffer).setUint16(12, 2, true);
    const reader = new BlackReader();
    assert.equal(reader.ReadForCachingFromStream(bytes), false);
    assert.equal(reader.GetErrorMessage(), "String table is invalid");
});

test("a record is the file's values: names, new storage, markers, and nothing constructed", () =>
{
    const before = new Leaf();
    const f = new Fixture();
    const { object, comments } = new CjsBlackRecordReader().ReadRecord(f.Finish(f.Object(1, "BlackPortOwner", [
        [ "big", i64(5n) ],
        [ "position", floats([ 1, 2, 3 ]) ],
        [ "transform", f.Embedded("TriMatrix", [ [ "_12", f32(5) ] ]) ],
        [ "leaf", f.Object(2, "BlackPortLeaf", [ [ "value", u32(7) ] ]) ],
        [ "typed", f.Object(2) ],
        [ "embedded", f.Embedded("BlackPortInner", [ [ "value", u32(9) ] ]) ],
        [ "list", f.List([ f.Object(0), f.Object(2) ]) ],
        [ "named", concat([ i32(1), f.S("__proto__"), f.Object(0) ]) ],
        [ "records", concat([ i32(1), u16(16), floats([ 7, 8, 9 ]), f32(.75) ]) ]
    ])));

    assert.deepEqual(comments, []);
    assert.equal(Object.getPrototypeOf(object), null);
    assert.equal(object._type, "BlackPortOwner");
    assert.equal(object.big, 5n);
    assert.deepEqual(object.position, [ 1, 2, 3 ]);
    assert.deepEqual(object.transform, [ 1, 5, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
    assert.equal(object.leaf._type, "BlackPortLeaf");
    assert.equal(object.leaf._id, 2);
    assert.equal(object.leaf.initialized, undefined, "Initialize does not run");
    assert.deepEqual({ ...object.typed }, { _ref: 2 });
    assert.equal(object.embedded.value, 9);
    assert.deepEqual([ object.list[0], { ...object.list[1] } ], [ null, { _ref: 2 } ]);
    assert.equal(Object.hasOwn(object.named, "__proto__"), true);
    assert.deepEqual(object.records, [ { position: [ 7, 8, 9 ], weight: .75 } ]);
    assert.equal(before.initialized, 0);
});

class Either
{
    held = null;
    weakHeld = null;
    spare = null;
    inner = null;
}
const eitherMembers = [];
for (const [ name, decorator ] of [
    [ "held", type.object.ref([ "BlackPortLeaf", "BlackPortInner" ]) ],
    [ "weakHeld", type.object.weak([ "BlackPortLeaf", "BlackPortInner" ]) ],
    [ "spare", type.object.ref.weak([ "BlackPortLeaf", "BlackPortInner", "BlackPortLeaf" ]) ],
    [ "inner", type.object.embed([ "BlackPortInner", "BlackPortLeaf" ]) ]
])
{
    meta.decorateField(Either, name, decorator);
    eitherMembers.push([ be.ATTR, name, be.READWRITE | be.PERSIST ]);
}
be.define({ name: "BlackPortEither", members: eitherMembers })(Either);

test("every object kind takes a list of accepted classes: the first is className, and accepts holds them all", () =>
{
    // The row's edge: the classes it accepts, the declared one first, and how it holds them.
    const rows = new Map(memberRows(Either).map(member => [ member.name, member ]));
    for (const name of [ "held", "weakHeld", "spare" ])
    {
        assert.equal(rows.get(name).edgeType[0], "BlackPortLeaf");
        assert.deepEqual(rows.get(name).edgeType, [ "BlackPortLeaf", "BlackPortInner" ]);
    }
    assert.equal(rows.get("spare").edgeKind, "refWeak");
    assert.equal(rows.get("inner").edgeType[0], "BlackPortInner");
    assert.throws(() => type.object.ref([]), /at least one class/);
    assert.throws(() => type.object.ref([ 1 ]), /a class or its name/);
});

test("Carbon's type check accepts any listed class and still refuses the rest", () =>
{
    for (const member of [ "held", "weakHeld" ])
    {
        for (const className of [ "BlackPortLeaf", "BlackPortInner" ])
        {
            const f = new Fixture();
            assert.equal(getRegisteredClassName(read(f.Finish(f.Object(1, "BlackPortEither", [ [ member, f.Object(2, className) ] ])))[member].constructor), className);
        }
        const f = new Fixture();
        assert.equal(failure(f.Finish(f.Object(1, "BlackPortEither", [ [ member, f.Object(2, "BlackPortOther") ] ]))), `${member}: Incorrect type for member`);
    }
});

class Numbers
{
    single = 0;
    wide = 0;
    position = new Float32Array(3);
    transform = new Float32Array(16);
    records = [];
}
meta.define(Numbers, { name: "BlackPortNumbers", members: persisted(Numbers, {
    single: type.float32,
    wide: type.float64,
    position: type.vec3,
    transform: type.mat4.wrapped("TriMatrix"),
    records: type.structList("BlackPortRecord")
}) });

const f64 = value => bytesOf(8, view => view.setFloat64(0, value, true));
const nonFinite = f => f.Object(1, "BlackPortNumbers", [
    [ "single", f32(NaN) ],
    [ "wide", f64(Infinity) ],
    [ "position", floats([ 1, -Infinity, 3 ]) ],
    [ "transform", f.Embedded("TriMatrix", [ [ "_12", f32(NaN) ] ]) ],
    [ "records", concat([ i32(1), u16(16), floats([ NaN, 8, 9 ]), f32(Infinity) ]) ]
]);

test("a non-finite number in a file reads as 0, wherever a float is read", () =>
{
    const f = new Fixture();
    const reader = new BlackReader();
    reader.SetFileName("res:/numbers.black");
    const root = reader.ReadFromStream(f.Finish(nonFinite(f)));
    assert.equal(root.single, 0);
    assert.equal(root.wide, 0);
    assert.deepEqual(Array.from(root.position), [ 1, 0, 3 ]);
    assert.equal(root.transform[1], 0);
    assert.equal(root.records[0].position[0], 0);
    assert.equal(root.records[0].weight, 0);
    assert.equal(reader._loggedNonFinite, true);
});

test("a plain record gets the same 0s", () =>
{
    const f = new Fixture();
    const { object } = new CjsBlackRecordReader().ReadRecord(f.Finish(nonFinite(f)));
    assert.equal(object.single, 0);
    assert.equal(object.wide, 0);
    assert.deepEqual(object.position, [ 1, 0, 3 ]);
    assert.equal(object.transform[1], 0);
    assert.deepEqual(object.records, [ { position: [ 0, 8, 9 ], weight: 0 } ]);
});

test("the first non-finite number marks the file as logged, and a finite file is never marked", () =>
{
    const reader = new BlackReader();
    assert.equal(reader._ReplaceNonFinite("a"), 0);
    assert.equal(reader._loggedNonFinite, true);

    const f = new Fixture();
    const clean = new BlackReader();
    clean.ReadFromStream(f.Finish(f.Object(1, "BlackPortNumbers", [ [ "single", f32(-0) ], [ "wide", f64(1.5) ] ])));
    assert.equal(clean._loggedNonFinite, false);
});

for (const [ kind, declare ] of [ [ "Strong", type.object.ref ], [ "Weak", type.object.weak ] ])
{
    test(`an unresolved ${kind.toLowerCase()} edge rejects objects but permits null and later registration`, () =>
    {
        const targetName = `BlackPortLate${kind}`;
        const hostName = `BlackPortLate${kind}Host`;
        class Host { held = null; }
        meta.decorateField(Host, "held", declare(targetName));
        be.define({ name: hostName, members: [
            [ be.ATTR, "held", be.READWRITE | be.PERSIST ]
        ] })(Host);
        const entry = ClassInfo.exposeToBlue(Host).entries.get("held");
        const data = childName =>
        {
            const f = new Fixture();
            return f.Finish(f.Object(1, hostName, [ [ "held", childName === null ? f.Object(0) : f.Object(2, childName) ] ]));
        };
        const expected = { name: "TypeError", message: `Graph edge type '${targetName}' is not registered.` };

        assert.equal(read(data(null)).held, null);
        assert.throws(() => new BlackReader().ReadFromStream(data("BlackPortOther")), expected);
        assert.throws(() => entry.iids, expected);

        class Late {}
        be.define(targetName)(Late);
        assert.deepEqual(entry.iids, [ Late ], "the same row resolves after failed reads without caching a miss");
        assert.ok(read(data(targetName)).held instanceof Late);
        assert.equal(failure(data("BlackPortOther")), "held: Incorrect type for member");
    });
}

test("a partially unresolved union rejects even a currently matching object and recovers after registration", () =>
{
    class Host { held = null; }
    meta.decorateField(Host, "held", type.object.ref([ "BlackPortLeaf", "BlackPortLateUnion" ]));
    be.define({ name: "BlackPortLateUnionHost", members: [
        [ be.ATTR, "held", be.READWRITE | be.PERSIST ]
    ] })(Host);
    const entry = ClassInfo.exposeToBlue(Host).entries.get("held");
    const data = childName =>
    {
        const f = new Fixture();
        return f.Finish(f.Object(1, "BlackPortLateUnionHost", [ [ "held", f.Object(2, childName) ] ]));
    };
    assert.throws(() => new BlackReader().ReadFromStream(data("BlackPortLeaf")), {
        name: "TypeError", message: "Graph edge type 'BlackPortLateUnion' is not registered."
    });

    class Late {}
    be.define("BlackPortLateUnion")(Late);
    assert.deepEqual(entry.iids, [ Leaf, Late ], "a partial resolution must not poison the row cache");
    assert.ok(read(data("BlackPortLeaf")).held instanceof Leaf);
    assert.ok(read(data("BlackPortLateUnion")).held instanceof Late);
});

test("explicitly untyped strong and weak edges still accept objects and null", () =>
{
    class Host { strong = null; weak = null; }
    meta.decorateField(Host, "strong", type.object.ref());
    meta.decorateField(Host, "weak", type.object.weak());
    be.define({ name: "BlackPortUntypedEdges", members: [
        [ be.ATTR, "strong", be.READWRITE | be.PERSIST ],
        [ be.ATTR, "weak", be.READWRITE | be.PERSIST ]
    ] })(Host);
    for (const childName of [ "BlackPortOther", null ])
    {
        const f = new Fixture();
        const root = read(f.Finish(f.Object(1, "BlackPortUntypedEdges", [
            [ "strong", childName === null ? f.Object(0) : f.Object(2, childName) ],
            [ "weak", childName === null ? f.Object(0) : f.Object(3, childName) ]
        ])));
        for (const key of [ "strong", "weak" ])
        {
            if (childName === null) assert.equal(root[key], null);
            else assert.ok(root[key] instanceof Other);
        }
    }
});

for (const [ name, notify, expected ] of [
    [ "INotify", false, [] ], [ "IInitialize", true, [ "value" ] ], [ "IBlueObjectProxy", false, [] ]
])
{
    test(`an unregistered ${name} spelling does not authorize reader behavior`, () =>
    {
        class Unregistered { static className = name; }
        class Host
        {
            value = 0;
            calls = [];
            Initialize() { this.calls.push("initialize"); return true; }
            OnModified(member) { this.calls.push(member); return true; }
        }
        const className = `BlackPortSpoof${name}`;
        meta.decorateField(Host, "value", type.uint32);
        be.define({ name: className, interfaces: notify ? [ Unregistered, INotify ] : [ Unregistered ], members: [
            [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ]
        ] })(Host);

        const f = new Fixture();
        const root = read(f.Finish(f.Object(1, className, [ [ "value", u32(7) ] ])));
        assert.equal(root.value, 7);
        assert.deepEqual(root.calls, expected);
    });
}

test("native IInitialize ancestry does not bypass an own exposure table that omits it", () =>
{
    class Host extends IInitialize
    {
        value = 0;
        calls = [];
        Initialize() { this.calls.push("initialize"); return true; }
        OnModified(member) { this.calls.push(member); return true; }
    }
    meta.decorateField(Host, "value", type.uint32);
    be.define({ name: "BlackPortNativeInitialize", interfaces: [ INotify ], members: [
        [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ]
    ] })(Host);
    assert.ok(new Host() instanceof IInitialize);

    const f = new Fixture();
    const root = read(f.Finish(f.Object(1, "BlackPortNativeInitialize", [ [ "value", u32(7) ] ])));
    assert.equal(root.value, 7);
    assert.deepEqual(root.calls, [ "value" ]);
});

function queryInterface(object, Interface)
{
    return new BlueClasses().QueryThisInterface(object, Interface, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
}

for (const Interface of [ IInitialize, INotify, IBlueObjectProxy, ICustomPersist ])
{
    test(`${getRegisteredClassName(Interface)} requires the registered exposed interface`, () =>
    {
        const name = getRegisteredClassName(Interface);
        class Registered {}
        be.define({ name: `BlackPortRegistered${name}`, interfaces: [ Interface ] })(Registered);
        const registered = new Registered();
        assert.equal(queryInterface(registered, Interface), registered);

        class Unregistered { static className = name; }
        class Spoofed {}
        be.define({ name: `BlackPortUnregistered${name}`, interfaces: [ Unregistered ] })(Spoofed);
        assert.equal(queryInterface(new Spoofed(), Interface), null);
    });
}

test("an absent graph declaration grants no reader capability from names or methods", () =>
{
    class Undeclared
    {
        Initialize() {}
        OnModified() {}
        SetBuilder() {}
        AllocateReadBuffer() {}
    }
    const object = new Undeclared();
    for (const Interface of [ IInitialize, INotify, IBlueObjectProxy, ICustomPersist ])
    {
        assert.equal(queryInterface(object, Interface), null);
    }
    assert.equal(ClassInfo.getData(Undeclared), null, "reading capabilities makes no record");
});

test("an undeclared subclass inherits a genuine exposed interface table without fabricating its own", () =>
{
    class ExposedBase {}
    be.define({ name: "BlackPortInheritedInitializeBase", interfaces: [ IInitialize ] })(ExposedBase);
    class Inherited extends ExposedBase {}
    const object = new Inherited();
    assert.equal(queryInterface(object, IInitialize), object);
    assert.equal(queryInterface(object, INotify), null);
    assert.equal(ClassInfo.getData(Inherited), null, "the subclass answers with its parent's record and gets none of its own");
});

for (const [ kind, declare ] of [ [ "Strong", type.object.ref ], [ "Weak", type.object.weak ] ])
{
    test(`a warm ${kind.toLowerCase()} edge observes registration removal and restoration`, () =>
    {
        const targetName = `BlackPortWarm${kind}Contract`;
        const hostName = `BlackPortWarm${kind}Host`;
        const valueName = `BlackPortWarm${kind}Value`;
        class Contract {}
        class Value {}
        class Host { held = null; }
        meta.define(Contract, { name: targetName });
        be.define({ name: valueName, interfaces: [ Contract ] })(Value);
        meta.decorateField(Host, "held", declare(targetName));
        be.define({ name: hostName, members: [
            [ be.ATTR, "held", be.READWRITE | be.PERSIST ]
        ] })(Host);
        const data = childName =>
        {
            const f = new Fixture();
            return f.Finish(f.Object(1, hostName, [ [ "held", f.Object(2, childName) ] ]));
        };
        const entry = ClassInfo.exposeToBlue(Host).entries.get("held");
        assert.ok(read(data(valueName)).held instanceof Value);
        assert.deepEqual(entry.iids, [ Contract ]);
        const classes = new BlueClasses();
        const registration = classes.GetClassRegistration(targetName);

        try
        {
            classes.UnregisterClasses([ { name: targetName } ]);
            assert.throws(() => new BlackReader().ReadFromStream(data(valueName)), {
                name: "TypeError", message: `Graph edge type '${targetName}' is not registered.`
            });
        }
        finally
        {
            classes.UnregisterClasses([ { name: targetName } ]);
            classes.RegisterClasses([ registration ]);
        }

        assert.deepEqual(entry.iids, [ Contract ]);
        assert.ok(read(data(valueName)).held instanceof Value);
    });
}

test("an explicit edge constructor does not require a named registration", () =>
{
    class DirectContract {}
    const entry = new VarEntry();
    entry.edgeType = [ DirectContract ];
    assert.deepEqual(entry.iids, [ DirectContract ]);
    assert.deepEqual(entry.iids, [ DirectContract ]);
});

for (const [ kind, declare ] of [ [ "Strong", type.object.ref ], [ "Weak", type.object.weak ] ])
{
    test(`a ${kind.toLowerCase()} edge alias cannot bypass the requested IID's own registration`, () =>
    {
        const canonicalName = `BlackPortAlias${kind}Contract`;
        const aliasName = `BlackPortAlias${kind}Target`;
        const hostName = `BlackPortAlias${kind}Host`;
        const valueName = `BlackPortAlias${kind}Value`;
        class Contract {}
        class Value {}
        class Host { held = null; }
        const classes = new BlueClasses();
        meta.define(Contract, { name: canonicalName });
        const registration = classes.GetClassRegistration(canonicalName);
        classes.RegisterClasses([ { ...registration, name: aliasName } ]);
        be.define({ name: valueName, interfaces: [ Contract ] })(Value);
        meta.decorateField(Host, "held", declare(aliasName));
        be.define({ name: hostName, members: [
            [ be.ATTR, "held", be.READWRITE | be.PERSIST ]
        ] })(Host);
        const f = new Fixture();
        const data = f.Finish(f.Object(1, hostName, [ [ "held", f.Object(2, valueName) ] ]));

        try
        {
            assert.ok(read(data).held instanceof Value);
            classes.UnregisterClasses([ { name: canonicalName } ]);
            assert.equal(getRegisteredConstructor(aliasName), Contract);
            assert.equal(classes.QueryThisInterface(new Value(), Contract, Value, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
            assert.equal(failure(data), "held: Incorrect type for member");
            classes.RegisterClasses([ registration ]);
            assert.ok(read(data).held instanceof Value);
        }
        finally
        {
            classes.UnregisterClasses([ { name: aliasName } ]);
            if (!classes.GetClassRegistration(canonicalName)) classes.RegisterClasses([ registration ]);
        }
    });

    test(`a ${kind.toLowerCase()} edge uses the version selected at first canonical registration`, () =>
    {
        const prefix = `BlackPortSelected${kind}`;
        class VersionOne { version = 1; }
        class VersionTwo { version = 2; }
        const versions = [ VersionOne, VersionTwo ];
        const Selected = versions[1];
        be.define(`${prefix}Contract`)(Selected);
        class Mapped {}
        be.define({ name: `${prefix}Mapped`, interfaces: [ Selected ] })(Mapped);
        class Parent {}
        be.define({ name: `${prefix}Parent`, interfaces: [ Selected ] })(Parent);
        class Chained extends Parent {}
        be.define({ name: `${prefix}Chained`, chainTo: Parent })(Chained);
        class Suppressed extends Parent {}
        be.define(`${prefix}Suppressed`)(Suppressed);
        class NativeOnly extends Selected {}
        be.define(`${prefix}NativeOnly`)(NativeOnly);
        class Host { held = null; }
        meta.decorateField(Host, "held", declare(`${prefix}Contract`));
        be.define({ name: `${prefix}Host`, members: [
            [ be.ATTR, "held", be.READWRITE | be.PERSIST ]
        ] })(Host);
        const data = childName =>
        {
            const f = new Fixture();
            return f.Finish(f.Object(1, `${prefix}Host`, [ [ "held", f.Object(2, childName) ] ]));
        };

        const selected = read(data(`${prefix}Contract`)).held;
        assert.ok(selected instanceof VersionTwo);
        assert.equal(selected.version, 2);
        assert.ok(read(data(`${prefix}Mapped`)).held instanceof Mapped);
        assert.ok(read(data(`${prefix}Chained`)).held instanceof Chained);
        assert.equal(failure(data(`${prefix}Suppressed`)), "held: Incorrect type for member");
        assert.equal(failure(data(`${prefix}NativeOnly`)), "held: Incorrect type for member");
    });
}

test("standalone BlackReader initializes canonical QI without starting domain services", () =>
{
    const readerURL = new URL("../../src/blue/formats/black/BlackReader.js", import.meta.url).href;
    const schemaURL = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const fixtureURL = new URL("../support/blackFixture.js", import.meta.url).href;
    const probe = spawnSync(process.execPath, [ "--input-type=module", "--eval", `
        import assert from "node:assert/strict";
        import { registerHooks } from "node:module";
        registerHooks({ load(url, context, nextLoad) {
            if (/\\/(?:src|dist)\\/(?:audio|character|trinity|trinityal|sof)\\//.test(url)) throw new Error("Unexpected domain import: " + url);
            return nextLoad(url, context);
        } });
        for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"]) {
            globalThis[name] = () => { throw new Error("Unexpected startup: " + name); };
        }
        const { BlackReader } = await import(process.argv[1]);
        const { CjsSchema, type, meta } = await import(process.argv[2]);
        const { Fixture } = await import(process.argv[3]);
        const be = CjsSchema.exposure;
        class Contract {}
        meta.define(Contract, {name: "StandaloneBlackContract"});
        class Value {}
        meta.define(Value, { name: "StandaloneBlackValue", interfaces: [ Contract ] });
        class Host { strong = null; weak = null; }
        meta.decorateField(Host, "strong", type.object.ref("StandaloneBlackContract"));
        meta.decorateField(Host, "weak", type.object.weak("StandaloneBlackContract"));
        meta.define(Host, { name: "StandaloneBlackHost", members: [
            [ be.ATTR, "strong", be.READWRITE | be.PERSIST ],
            [ be.ATTR, "weak", be.READWRITE | be.PERSIST ]
        ] });
        const f = new Fixture();
        const data = f.Finish(f.Object(1, "StandaloneBlackHost", [
            ["strong", f.Object(2, "StandaloneBlackValue")], ["weak", f.Object(3, "StandaloneBlackValue")]
        ]));
        const reader = new BlackReader();
        const result = reader.ReadFromStream(data);
        assert.ok(result, reader.GetErrorMessage());
        assert.ok(result.strong instanceof Value);
        assert.ok(result.weak instanceof Value);
    `, readerURL, schemaURL, fixtureURL ], { encoding: "utf8", timeout: 15000 });
    assert.equal(probe.status, 0, probe.error?.message ?? (probe.stderr || probe.stdout));
});

test("embedded list dispatch follows canonical IList admission in an isolated registry", () =>
{
    const readerURL = new URL("../../src/blue/formats/black/BlackReader.js", import.meta.url).href;
    const schemaURL = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const fixtureURL = new URL("../support/blackFixture.js", import.meta.url).href;
    const listURL = new URL("../../src/blue/exposure/IList.js", import.meta.url).href;
    const classesURL = new URL("../../src/blue/exposure/BlueClasses.js", import.meta.url).href;
    const probe = spawnSync(process.execPath, [ "--input-type=module", "--eval", `
        import assert from "node:assert/strict";
        const { BlackReader } = await import(process.argv[1]);
        const { CjsSchema, type, meta } = await import(process.argv[2]);
        const { Fixture } = await import(process.argv[3]);
        const { IList } = await import(process.argv[4]);
        const { BlueClasses } = await import(process.argv[5]);
        const be = CjsSchema.exposure;
        class Item {}
        be.define("BlackListDispatchItem")(Item);
        class Storage
        {
            items = [];
            calls = [];
            Remove(key) { assert.equal(key, -1); this.calls.push("remove"); this.items.length = 0; }
            GetInfo(info) { info.notify = { OnListModified: () => this.calls.push("finished") }; }
            SetNotify(value) { this.calls.push(value === null ? "silence" : "restore"); }
            Append(value) { this.calls.push("append"); this.items.push(value); }
        }
        be.define({ name: "BlackListDispatchStorage", interfaces: [ IList ] })(Storage);
        class Chained extends Storage {}
        be.define({ name: "BlackListDispatchChained", chainTo: Storage })(Chained);
        class Omitted extends Storage {}
        be.define("BlackListDispatchOmitted")(Omitted);
        class NativeOnly extends IList {}
        be.define("BlackListDispatchNativeOnly")(NativeOnly);
        let held;
        function bytesFor(name, create)
        {
            class Owner { list = held = create(); }
            meta.decorateField(Owner, "list", type.list("BlackListDispatchItem"));
            be.define({ name, members: [
                [ be.ATTR, "list", be.READWRITE | be.PERSIST ]
            ] })(Owner);
            const f = new Fixture();
            return f.Finish(f.Object(1, name, [["list", f.List([
                f.Object(0), f.Object(2, "BlackListDispatchItem"), f.Object(2)
            ])]]));
        }
        function read(data)
        {
            const reader = new BlackReader();
            const result = reader.ReadFromStream(data);
            assert.ok(result, reader.GetErrorMessage());
            assert.equal(reader.GetErrorMessage(), "");
            assert.equal(result.list, held);
            return result.list;
        }
        function rejects(data)
        {
            const reader = new BlackReader();
            assert.equal(reader.ReadFromStream(data), null);
            assert.equal(reader.GetErrorMessage(), "list: Member list has incompatible array storage");
        }
        const mapped = bytesFor("BlackListDispatchMappedOwner", () => new Storage());
        const chained = bytesFor("BlackListDispatchChainedOwner", () => new Chained());
        const plain = bytesFor("BlackListDispatchArrayOwner", () => []);
        for (const data of [mapped, chained])
        {
            const list = read(data);
            assert.deepEqual(list.calls, ["remove", "silence", "append", "append", "restore", "finished"]);
            assert.equal(list.items.length, 2);
            assert.ok(list.items[0] instanceof Item);
            assert.equal(list.items[0], list.items[1]);
        }
        const array = read(plain);
        assert.equal(array.length, 2);
        assert.ok(array[0] instanceof Item);
        assert.equal(array[0], array[1]);
        rejects(bytesFor("BlackListDispatchOmittedOwner", () => new Omitted()));
        rejects(bytesFor("BlackListDispatchNativeOwner", () => new NativeOnly()));

        const classes = new BlueClasses();
        const registration = classes.GetClassRegistration("IList");
        assert.ok(registration);
        try
        {
            classes.UnregisterClasses([{ name: "IList" }]);
            assert.equal(classes.QueryThisInterface(new Storage(), IList, Storage, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
            rejects(mapped);
            rejects(chained);
            assert.equal(read(plain).length, 2);
        }
        finally
        {
            classes.RegisterClasses([registration]);
        }
        assert.equal(read(mapped).items.length, 2);
        assert.equal(read(chained).items.length, 2);
    `, readerURL, schemaURL, fixtureURL, listURL, classesURL ], { encoding: "utf8", timeout: 15000 });
    assert.equal(probe.status, 0, probe.error?.message ?? (probe.stderr || probe.stdout));
});
