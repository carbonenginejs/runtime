import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../npm/dist/blue/index.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { GraphUpdater } from "../../npm/dist/blue/exposure/GraphUpdater.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";

// An object's key that no selected row takes is unknown for that read: logged as a warning and skipped, as Red's
// reader treats an unrecognized attribute, or thrown with `isStrict` (YamlReader::m_isStrict, YamlReader.h:196).

class KeyNode extends IRoot
{
    value = 0;
    child = null;
    other = null;
    items = [];
    hidden = null;
    privateOnly = null;
}
meta.decorateField(KeyNode, "value", type.int32);
for (const key of [ "child", "other", "hidden", "privateOnly" ])
{
    meta.decorateField(KeyNode, key, type.object.ref("UnknownKeyNode"));
}
meta.decorateField(KeyNode, "items", type.object.ref.array("UnknownKeyNode"));
be.define({
    name: "UnknownKeyNode",
    inherit: [ IRoot ],
    chainTo: IRoot,
    members: [
        [ be.ATTR, "value", be.PERSIST ],
        [ be.ATTR, "valueAlias", be.PERSIST, "value" ],
        [ be.ATTR, "child", be.PERSIST ],
        [ be.ATTR, "other", be.PERSIST ],
        [ be.ATTR, "items", be.PERSIST ],
        [ be.ATTR, "hidden", be.READWRITE ]
    ]
})(KeyNode);

class KeyRow
{
    amount = 0;
}
meta.decorateField(KeyRow, "amount", meta.struct.FLOAT32_1(0, "wireValue"));
meta.struct.define({ size: 4 })(KeyRow);
meta.define({ name: "UnknownKeyRow" })(KeyRow);
class KeyStructure extends IRoot
{
    rows = new BlueStructureList(KeyRow);
}
meta.decorateField(KeyStructure, "rows", type.structList("UnknownKeyRow"));
be.define({ name: "UnknownKeyStructure", members: [[ be.ATTR, "rows", be.PERSIST ]] })(KeyStructure);

class PropertyOwner extends IRoot
{
    reads = 0;
    writes = 0;

    get omitted()
    {
        this.reads++;
        return null;
    }

    set omitted(value)
    {
        this.writes++;
    }
}
meta.decorateField(PropertyOwner, "omitted", type.object.ref("UnknownKeyNode"));
be.define({ name: "UnknownKeyPropertyOwner", members: [[ be.PROP, "omitted" ]] })(PropertyOwner);

class KeyBase extends IRoot
{
    baseValue = 0;
    baseOnly = 0;
}
meta.decorateField(KeyBase, "baseValue", type.int32);
meta.decorateField(KeyBase, "baseOnly", type.int32);
be.define({ name: "UnknownKeyBase", inherit: [ IRoot ], chainTo: IRoot, members: [
    [ be.ATTR, "shared", be.PERSIST, "baseValue" ],
    [ be.ATTR, "baseOnly", be.PERSIST ]
] })(KeyBase);
class KeyDerived extends KeyBase
{
    ownValue = 0;
}
meta.decorateField(KeyDerived, "ownValue", type.int32);
be.define({ name: "UnknownKeyDerived", inherit: [ KeyBase ], chainTo: KeyBase, members: [
    [ be.ATTR, "shared", be.PERSIST, "ownValue" ]
] })(KeyDerived);

class ScalarPropertyBase extends IRoot
{
    get scalarValue()
    {
        throw new Error("non-PERSIST scalar getter must not run");
    }

    set scalarValue(value)
    {
        throw new Error("non-PERSIST scalar setter must not run");
    }
}
meta.decorateField(ScalarPropertyBase, "scalarValue", type.float32);
be.define({ name: "UnknownKeyScalarPropertyBase", inherit: [ IRoot ], chainTo: IRoot,
    members: [[ be.PROP, "scalarAlias", "scalarValue" ]]
})(ScalarPropertyBase);
class ScalarPropertyDerived extends ScalarPropertyBase
{
}
be.define({ name: "UnknownKeyScalarPropertyDerived", inherit: [ ScalarPropertyBase ], chainTo: ScalarPropertyBase })(ScalarPropertyDerived);

class PhysicalAlias extends IRoot
{
    value = 0;
    alias = 0;
}
meta.decorateField(PhysicalAlias, "value", type.int32);
meta.decorateField(PhysicalAlias, "alias", type.int32);
be.define({ name: "UnknownKeyPhysicalAlias", inherit: [ IRoot ], chainTo: IRoot,
    members: [[ be.ATTR, "alias", be.PERSIST, "value" ]]
})(PhysicalAlias);

function assertUnknown(operation, key = "unknownField")
{
    assert.throws(operation, error => error instanceof TypeError && error.message.includes(key));
}

/**
 * The unknown-key warnings an operation logs.
 * @param {Function} operation The operation.
 * @returns {string[]} The warnings' messages.
 */
function unknownWarnings(operation)
{
    const messages = [];
    const sink = (...args) => messages.push(String(args.at(-1)));
    CcpLog.RegisterLogEcho(sink);
    try
    {
        operation();
    }
    finally
    {
        CcpLog.UnregisterLogEcho(sink);
    }
    return messages.filter(message => message.startsWith("GraphUpdater: unknown "));
}

const graph = blue.classes.graph;
const persisted = Class => ClassInfo.exposeToBlue(Class).GetEntries(EDITFLAGS.PERSIST, ClassInfo.RowMask.BLUE);
const nodeValues = (extra = {}) => ({ _type: "UnknownKeyNode", ...extra });

for (const target of [ "values", "json" ])
{
    const options = { target, source: target, skipInitialize: true };
    const strict = { ...options, isStrict: true };
    test(`${target}: a row's exposed name reads into its storage, and the storage key is not a name`, () =>
    {
        const owner = new PhysicalAlias();
        const info = ClassInfo.exposeToBlue(PhysicalAlias);
        assert.ok(info.storageMembers.some(row => row.key === "alias"));
        assert.equal(info.GetEntries().find(row => row.name === "alias").key, "value");
        assert.equal(graph.SetValues(owner, { alias: 17 }, options), true);
        assert.equal(owner.value, 17);
        assert.equal(owner.alias, 0);
        assertUnknown(() => graph.SetValues(owner, { value: 9 }, strict), "value");
        assert.equal(owner.value, 17);
        assert.deepEqual(unknownWarnings(() => assert.equal(graph.SetValues(owner, { value: 9 }, options), false)),
            [ "GraphUpdater: unknown key value for UnknownKeyPhysicalAlias" ]);
        assert.equal(owner.value, 17);
    });

    test(`${target}: a non-PERSIST property's name is unknown for values: warned, never read, written or traversed`, () =>
    {
        const owner = new PropertyOwner();
        assert.equal(persisted(PropertyOwner).some(row => row.key === "omitted"), false);
        assert.deepEqual(unknownWarnings(() =>
            assert.equal(graph.SetValues(owner, { omitted: nodeValues({ unknownField: 1 }) }, options), false)),
        [ "GraphUpdater: unknown key omitted for UnknownKeyPropertyOwner" ], "its payload is not walked");
        assert.equal(owner.reads, 0);
        assert.equal(owner.writes, 0);
    });

    test(`${target}: control inherited names, and the nearest row of a name is the one read`, () =>
    {
        const owner = new KeyDerived();
        const entries = persisted(KeyDerived);
        assert.deepEqual(entries.filter(row => row.name === "shared").map(row => row.key), [ "ownValue", "baseValue" ],
            "the walk keeps every level's row of a name, nearest first");
        assert.ok(entries.some(row => row.key === "baseOnly"));
        graph.SetValues(owner, { shared: 7, baseOnly: 8 }, options);
        assert.equal(owner.ownValue, 7);
        assert.equal(owner.baseOnly, 8);
        assert.equal(owner.baseValue, 0, "the base's row of the same name is hidden by the nearer one");
        for (const key of [ "ownValue", "baseValue" ]) assertUnknown(() => graph.SetValues(owner, { [key]: 1 }, strict), key);
    });

    test(`${target}: an inherited non-PERSIST scalar property's exposed name is warned and skipped without reading it`, () =>
    {
        const owner = new ScalarPropertyDerived();
        assert.equal(persisted(ScalarPropertyDerived).some(row => row.key === "scalarValue"), false);
        assert.deepEqual(unknownWarnings(() => assert.equal(graph.SetValues(owner, { scalarAlias: 7 }, options), false)),
            [ "GraphUpdater: unknown key scalarAlias for UnknownKeyScalarPropertyDerived" ]);
        assertUnknown(() => graph.SetValues(owner, { scalarAlias: 7 }, strict), "scalarAlias");
        assertUnknown(() => graph.SetValues(owner, { scalarValue: 7 }, strict), "scalarValue");
    });

    test(`${target}: strict, an unknown ordinary root key refuses before local writes`, () =>
    {
        const owner = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, { value: 9, unknownField: 1 }, strict));
        assert.equal(owner.value, 0);
    });

    test(`${target}: an unknown ordinary root key is warned and skipped, and the known keys are read`, () =>
    {
        const owner = new KeyNode();
        assert.deepEqual(unknownWarnings(() => assert.equal(graph.SetValues(owner, { value: 9, unknownField: 1 }, options), true)),
            [ "GraphUpdater: unknown key unknownField for UnknownKeyNode" ]);
        assert.equal(owner.value, 9);
    });

    test(`${target}: ClassFrom warns of an unknown object key, and rejects it when strict`, () =>
    {
        let made = null;
        assert.deepEqual(unknownWarnings(() => made = graph.ClassFrom(KeyNode, { value: 4, unknownField: 1 }, options)),
            [ "GraphUpdater: unknown key unknownField for UnknownKeyNode" ]);
        assert.equal(made.value, 4);
        assertUnknown(() => graph.ClassFrom(KeyNode, { unknownField: 1 }, strict));
    });

    for (const key of [ "GetGuid", "_delete" ])
    {
        test(`${target}: ${key} is not a declared name or reserved control`, () =>
        {
            assertUnknown(() => graph.SetValues(new KeyNode(), { [key]: 1 }, strict), key);
        });
    }

    test(`${target}: a member's second PERSIST name is known, and not read until the element-row step`, () =>
    {
        // Values shape pending the element-row step: values carry a member's first name.
        const owner = new KeyNode();
        assert.deepEqual(unknownWarnings(() => assert.equal(graph.SetValues(owner, { valueAlias: 3 }, options), false)), [],
            "a selected row takes it, so it is not unknown");
        assert.equal(owner.value, 0);
        assert.deepEqual(Object.keys(graph.GetValues(owner, { target })).filter(key => key.startsWith("value")), [ "value" ]);
    });

    test(`${target}: resolved scalar _ref must not discard unknown alias keys`, () =>
    {
        const owner = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, {
            child: nodeValues({ _id: 10, value: 3 }), other: { _ref: 10, unknownField: 1 }
        }, strict));
        assert.equal(owner.child.value, 3);
        assert.equal(owner.other, null);
    });

    test(`${target}: forward scalar alias keeps its original unknown key`, () =>
    {
        assertUnknown(() => graph.SetValues(new KeyNode(), {
            child: { _ref: 11, unknownField: 1 }, other: nodeValues({ _id: 11, value: 3 })
        }, strict));
    });

    test(`${target}: a definition _id hit cannot hide its unknown key`, () =>
    {
        const owner = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, {
            child: nodeValues({ _id: 12, value: 3 }),
            other: nodeValues({ _id: 12, unknownField: 1 })
        }, strict));
        assert.equal(owner.child.value, 3);
        assert.equal(owner.other, null);
    });

    for (const forward of [ false, true ])
    {
        test(`${target}: list alias validation precedes definition resolution; forward=${forward}`, () =>
        {
            const definition = nodeValues({ _id: 13, value: 5 });
            const alias = { _ref: 13, unknownField: 1 };
            assertUnknown(() => graph.SetValues(new KeyNode(), {
                items: forward ? [ alias, definition ] : [ definition, alias ]
            }, strict));
        });
    }

    test(`${target}: members outside the selected rows are unknown for values: warned, their payloads opaque`, () =>
    {
        const owner = new KeyNode();
        const untouched = new KeyNode();
        owner.hidden = untouched;
        owner.privateOnly = untouched;
        assert.deepEqual(unknownWarnings(() => graph.SetValues(owner, {
            hidden: nodeValues({ unknownField: 1 }), privateOnly: nodeValues({ unknownField: 1 })
        }, options)), [ "GraphUpdater: unknown key hidden for UnknownKeyNode", "GraphUpdater: unknown key privateOnly for UnknownKeyNode" ]);
        assert.equal(owner.hidden, untouched);
        assert.equal(owner.privateOnly, untouched);
    });

    test(`${target}: strict, structure unknown keys reject before equality, clear or append`, t =>
    {
        const owner = new KeyStructure(), row = new KeyRow();
        row.amount = 4;
        owner.rows.Append(row);
        const held = owner.rows.GetAt(0);
        const clear = t.mock.method(BlueStructureList.prototype, "clear");
        const append = t.mock.method(BlueStructureList.prototype, "Append");
        const same = t.mock.method(GraphUpdater, "_SameValues");
        assertUnknown(() => graph.SetValues(owner, { rows: [{ wireValue: 4, unknownField: 1 }] }, strict));
        assert.equal(same.mock.callCount(), 0, "record-key validation precedes equality");
        assert.equal(clear.mock.callCount(), 0);
        assert.equal(append.mock.callCount(), 0);
        assert.equal(owner.rows.GetAt(0), held);
    });

    test(`${target}: structure amount is not its layout field name`, () =>
    {
        const owner = new KeyStructure();
        assertUnknown(() => graph.SetValues(owner, { rows: [{ wireValue: 2, amount: 3 }] }, strict), "amount");
    });

    test(`${target}: a structure record's unknown key is warned and left out, so an equal record changes nothing`, () =>
    {
        const owner = new KeyStructure(), row = new KeyRow();
        row.amount = 4;
        owner.rows.Append(row);
        const held = owner.rows.GetAt(0);
        assert.deepEqual(unknownWarnings(() =>
            assert.equal(graph.SetValues(owner, { rows: [{ wireValue: 4, unknownField: 1 }] }, options), false)),
        [ "GraphUpdater: unknown structure key unknownField" ]);
        assert.equal(owner.rows.GetAt(0), held);
        assert.deepEqual(unknownWarnings(() =>
            assert.equal(graph.SetValues(owner, { rows: [{ wireValue: 6, unknownField: 1 }] }, options), true)),
        [ "GraphUpdater: unknown structure key unknownField" ]);
        assert.equal(owner.rows.GetAt(0).amount, 6);
    });

    test(`${target}: structure _type names the item class or is refused`, () =>
    {
        const owner = new KeyStructure();
        assert.equal(graph.SetValues(owner, { rows: [{ _type: "UnknownKeyRow", wireValue: 2 }] }, options), true);
        assert.equal(owner.rows.GetAt(0).amount, 2);
        assert.throws(() => graph.SetValues(owner, { rows: [{ _type: "UnknownKeyNode", wireValue: 3 }] }, options), /values of UnknownKeyNode cannot go into a UnknownKeyRow/);
        assert.equal(owner.rows.GetAt(0).amount, 2);
    });

    test(`${target}: control structure layout names and equal-value behavior remain`, () =>
    {
        const owner = new KeyStructure();
        graph.SetValues(owner, { rows: [{ wireValue: 2 }] }, options);
        const row = owner.rows.GetAt(0);
        assert.equal(row.amount, 2);
        assert.equal(graph.SetValues(owner, { rows: [{ wireValue: 2 }] }, options), false);
        assert.equal(owner.rows.GetAt(0), row);
    });
}

test("control Copy and Clone preserve shared objects", () =>
{
    const source = new KeyNode(), dest = new KeyNode(), child = new KeyNode();
    child.value = 7;
    source.child = child;
    source.other = child;
    source.items = [ child, child ];
    assert.equal(graph.Copy(dest, source), dest);
    assert.notEqual(dest.child, child);
    assert.equal(dest.child, dest.other);
    assert.equal(dest.items[0], dest.child);
    assert.equal(dest.items[1], dest.child);
    const clone = graph.Clone(source);
    assert.notEqual(clone.child, child);
    assert.equal(clone.child, clone.other);
    assert.equal(clone.items[0], clone.child);
});

