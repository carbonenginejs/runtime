import { Copier } from "../../../npm/dist/blue/exposure/Copier.js";
import { blue } from "../../../npm/dist/blue/index.js";

// Preorder over blue.EnumerateChildren, once per object.
function preorder(root)
{
    const visited = [], seen = new Set();
    const visit = value =>
    {
        if (seen.has(value)) return;
        seen.add(value);
        visited.push(value);
        const children = [];
        blue.EnumerateChildren(value, child => children.push(child));
        for (const child of children) visit(child);
    };
    if (root) visit(root);
    return visited;
}
import { BlueAsyncRes } from "../../../npm/dist/blue/resman/BlueAsyncRes.js";

import assert from "node:assert/strict";
import test from "node:test";
import * as schema from "../../../npm/dist/blue/exposure/index.js";
import { classRows } from "../../support/classRows.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";
import { exposure as be } from "../../../npm/dist/blue/exposure/be.js";
import { ClassInfoUI } from "../../../npm/dist/blue/exposure/ClassInfoUI.js";
import { VarEntryUI } from "../../../npm/dist/blue/exposure/VarEntryUI.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { blueEnums } from "../../../npm/dist/blue/exposure/enums/CjsBlueEnumRegistry.js";
import { getEnumName } from "../../../npm/dist/blue/exposure/type.js";
import { VarEntry } from "../../../npm/dist/blue/exposure/VarEntry.js";
const { fieldRow, methodRow, rowsOf } = classRows(ClassInfo);

const { meta } = schema;


test("objects nested in declared records keep their identity through a values round trip", () => {
    // Tr2EffectPassParameters.stageInput: records holding the effect's texture
    // parameters. The writer anchors the first sight inside a record; the
    // reader must build and register it there, or later aliases dangle.
    class NestedParam {}
    schema.meta.decorateField(NestedParam, "name", schema.type.string);
    meta.define(NestedParam, { name: "NestedParam", members: [
    [ be.ATTR, "name", 19 ]
  ] });

    class NestedTextureSlot { sourceValue = null; }
    schema.meta.decorateField(NestedTextureSlot, "sourceValue", schema.type.rootRef("NestedParam"));
    meta.define(NestedTextureSlot, { name: "NestedTextureSlot", members: [
    [ be.ATTR, "sourceValue", 19 ]
  ] });
    class NestedRecord { textures = []; }
    schema.meta.decorateField(NestedRecord, "textures", schema.type.list("NestedTextureSlot"));
    meta.define(NestedRecord, { name: "NestedRecord", members: [
    [ be.ATTR, "textures", 19 ]
  ] });
    class NestedHolder { records = []; params = []; }
    schema.meta.decorateField(NestedHolder, "records", schema.type.list("NestedRecord"));
    schema.meta.decorateField(NestedHolder, "params", schema.type.list("NestedParam"));
    meta.define(NestedHolder, { name: "NestedHolder", members: [
    [ be.ATTR, "records", 19 ],
    [ be.ATTR, "params", 19 ]
  ] });

    const holder = new NestedHolder();
    const a = blue.classes.graph.ClassFrom(NestedParam, { name: "a" });
    const b = blue.classes.graph.ClassFrom(NestedParam, { name: "b" });
    const record = param =>
    {
        const slot = new NestedTextureSlot(), owner = new NestedRecord();
        slot.sourceValue = param;
        owner.textures = [ slot ];
        return owner;
    };
    holder.records = [ record(a), record(b) ];
    holder.params = [ b, a ];

    const clone = blue.classes.graph.ClassFrom(NestedHolder, blue.classes.graph.GetValues(holder, { skipGUIDs: true }));
    const [ ca, cb ] = [ clone.records[0].textures[0].sourceValue, clone.records[1].textures[0].sourceValue ];
    assert.equal(ca instanceof NestedParam, true);
    assert.equal(ca.name, "a");
    assert.notEqual(ca, a);
    assert.equal(clone.params[0], cb, "the list shares the record's object");
    assert.equal(clone.params[1], ca);

    // A forward alias inside a record fills in at the end of the read.
    const forward = blue.classes.graph.ClassFrom(NestedHolder, {
        records: [ { textures: [ { sourceValue: { _ref: 7 } } ] } ],
        params: [ { _type: "NestedParam", _id: 7, name: "late" } ]
    });
    assert.equal(forward.records[0].textures[0].sourceValue, forward.params[0]);
});

test("clone keeps a member's concrete class and ignores read-only members", () => {
    // A member declared as a base holds a subclass: without its _type the clone
    // rebuilt the base. A READ-only member is not persisted: an object first
    // reached through it anchored there, and the reader, skipping the member,
    // left the later { _ref } dangling (EveImpactOverlay.damageOverlay).
    class BaseItem {}
    schema.meta.decorateField(BaseItem, "name", schema.type.string);
    meta.define(BaseItem, { name: "CloneBaseItem", members: [
    [ be.ATTR, "name", 19 ]
  ] });
    class DerivedItem extends BaseItem {}
    schema.meta.decorateField(DerivedItem, "extra", schema.type.string);
    meta.define(DerivedItem, { name: "CloneDerivedItem", chainTo: BaseItem, members: [
    [ be.ATTR, "extra", 19 ]
  ] });

    class Owner {}
    schema.meta.decorateField(Owner, "view", schema.type.rootRef("CloneBaseItem"));
    schema.meta.decorateField(Owner, "item", schema.type.rootRef("CloneBaseItem"));
    meta.define(Owner, { name: "CloneOwner", members: [
    [ be.ATTR, "view", 1 ],
    [ be.ATTR, "item", 19 ]
  ] });

    const owner = new Owner();
    owner.item = blue.classes.graph.ClassFrom(DerivedItem, { name: "a", extra: "b" });
    owner.view = owner.item;

    const clone = new Copier().CloneTo(owner);
    assert.equal(clone.item instanceof DerivedItem, true);
    assert.equal(clone.item.extra, "b");
    assert.notEqual(clone.item, owner.item);
});

test("a field-less model exports and clones inside a graph", () => {
    // Its GetValues is the writer itself; asking it for its own values must
    // not recurse (EveChildModifierHalo overflowed the stack on clone).
    // A list item is accepted by QueryInterface (IRootReader.cpp:190-238), so the item class needs a table: with no
    // rows, it maps itself, as Carbon's MAP_INTERFACE of the class does (BlueExposureMacros.h:171-175).
    class EmptyModel {}
    meta.define(EmptyModel, { name: "EmptyModel", interfaces: [ EmptyModel ] });
    class HolderModel { items = []; }
    schema.meta.decorateField(HolderModel, "items", schema.type.list("EmptyModel"));
    meta.define(HolderModel, { name: "HolderModel", members: [
    [ be.ATTR, "items", 19 ]
  ] });

    const holder = new HolderModel();
    holder.items = [ new EmptyModel(), new EmptyModel() ];
    assert.deepEqual(blue.classes.graph.GetValues(new EmptyModel()), { _type: "EmptyModel" });
    assert.deepEqual(blue.classes.graph.GetValues(holder), { _type: "HolderModel", items: [ { _type: "EmptyModel" }, { _type: "EmptyModel" } ] });

    const clone = new Copier().CloneTo(holder);
    assert.equal(clone.items.length, 2);
    assert.equal(clone.items[0] instanceof EmptyModel, true);
    assert.notEqual(clone.items[0], holder.items[0]);
});

test("EnumerateChildren walks are cycle-safe and GetResources visits every model", () => {
    class GraphResource extends BlueAsyncRes {}
    meta.define(GraphResource, { name: "CoreTypesGraphResource" });
    // Every declared member has its default: the graph's walk reads each one.
    class GraphModel { _geometryRes = null; _textureRes = null; _sharedRes = null; children = []; peer = null; }
    for (const field of ["_geometryRes", "_textureRes", "_sharedRes"])
    {
        meta.decorateField(GraphModel, field, schema.type.resource(GraphResource));
    }
    schema.meta.decorateField(GraphModel, "children", schema.type.array("GraphModel"));
    schema.meta.decorateField(GraphModel, "peer", schema.type.rootRef("GraphModel"));
    meta.define(GraphModel, { name: "GraphModel", members: [
    [ be.ATTR, "children", 19 ],
    [ be.ATTR, "peer", 19 ]
  ] });

    const root = new GraphModel();
    const branch = new GraphModel();
    const leaf = new GraphModel();
    root.children = [branch];
    branch.children = [leaf];
    leaf.peer = root;

    assert.deepEqual(preorder(root), [root, branch, leaf]);

    // Runtime resource declarations must not suppress descendants; shared
    // dependencies are collected once.
    const resourceA = new GraphResource();
    const resourceB = new GraphResource();
    const resourceC = new GraphResource();
    branch._geometryRes = resourceA;
    branch._textureRes = resourceB;
    branch._sharedRes = resourceA;
    leaf._geometryRes = resourceC;

    // Prior contents are replaced, not accumulated into.
    assert.deepEqual(new Set(blue.traversal.GetResources(root, [resourceC])), new Set([resourceA, resourceB, resourceC]));
    assert.equal(blue.traversal.GetResources(root, []).length, 3);
});





test("registers classes, structs, schema metadata, and enums", () => {
    class DemoNode {}
    const DemoEnum = Object.freeze({ A: 1, B: 2 });

    schema.meta.decorateField(DemoNode, "name", schema.type.string);
    meta.define(DemoNode, {
        name: "DemoNode"
    });
    blueEnums.Register("DemoEnum", DemoEnum, {
        members: [{ name: "A", value: 1 }]
    });

    assert.equal(getRegisteredConstructor("DemoNode"), DemoNode);
    assert.equal(VarEntry.typeNameOf(fieldRow(DemoNode, "name")), "string");
    assert.equal(blueEnums.GetEnumInfo(getEnumName(DemoEnum)).name, "DemoEnum");

    class InvalidPurpose {}
    assert.throws(
        () => meta.define(InvalidPurpose, { name: "InvalidPurpose", purpose: "Retired option." }),
        /purpose is retired/
    );
});

test("enum registration rejects a conflicting name without changing its object identity", () => {
    const first = Object.freeze({ FIRST: 1 });
    const second = Object.freeze({ SECOND: 2 });
    blueEnums.Register("EnumIdentityCollision", first, { members: [{ name: "FIRST", value: 1 }] });
    const firstMetadata = blueEnums.GetEnumInfo(getEnumName(first));
    assert.throws(() => blueEnums.Register("EnumIdentityCollision", second, { members: [{ name: "SECOND", value: 2 }] }), /conflicts/);

    assert.equal(blueEnums.GetEnumInfo(getEnumName(first)), firstMetadata);
    assert.equal(getEnumName(second), null);
    assert.equal(blueEnums.GetEnumInfo("EnumIdentityCollision"), firstMetadata);
});

test("schema constructor registration keeps the first name", () => {
    class FirstConstructor {}
    class ReplacementConstructor {}

    assert.equal(getRegisteredConstructor("DirectConstructorMapTest"), null);
    assert.equal(ClassInfo.registerClassInfo({ name: " DirectConstructorMapTest ", type: FirstConstructor }), true);
    assert.equal(getRegisteredConstructor("DirectConstructorMapTest"), FirstConstructor);

    ClassInfo.registerClassInfo({ name: "DirectConstructorMapTest", type: ReplacementConstructor });
    assert.equal(getRegisteredConstructor("DirectConstructorMapTest"), FirstConstructor);
    assert.throws(() => ClassInfo.registerClassInfo({ name: "", type: FirstConstructor }), /non-empty name/);
    assert.throws(() => ClassInfo.registerClassInfo({ name: "InvalidConstructorMapTest", type: {} }), /must be a function/);
});

test("method provenance and implementation notes are JSDoc tags or bag rows, not decorators", () => {
    assert.equal(Object.hasOwn(meta, "reason"), false, "reason decorators are retired");
    // Status-only markers are JSDoc tags.
    for (const name of [ "implemented", "adapted", "notImplemented", "notSupported", "renamed", "cjs", "note", "invalidates", "hideInherited" ])
        assert.equal(Object.hasOwn(meta, name), false, `meta.${name} is not a decorator`);
    // A Blue-exposed method is a bag row (be.METHOD); an unexposed Carbon method carries a @carbon tag.
    assert.equal(Object.hasOwn(be, "method"), false);
});

test("renamed Carbon method provenance is a JSDoc tag, not a decorator", () => {
    // `@renamed Original reason`; lint-native-method-parity reads it from source.
    assert.equal(Object.hasOwn(meta, "renamed"), false);
});

test("registers component metadata and reads vector swizzles", () => {
    class PackedNode {}

    meta.decorateField(
        PackedNode,
        "shipData",
        schema.type.vec4,
        meta.ui({
            components: {
                x: { name: "boosterGlowIntensity" },
                y: { name: "activationStrength" },
                z: { name: "dirtLevel" },
                w: { name: "boundingSphereRadius" },
                xyz: { name: "shipVisibleState" }
            }
        })
    );
    meta.define(PackedNode, { name: "PackedNode", members: [ [ be.ATTR, "shipData", be.READWRITE ] ] });

    const { ui } = ClassInfoUI.getData(PackedNode).members.find(member => member.name === "shipData");
    assert.equal(ui.components.x.name, "boosterGlowIntensity");
    assert.equal(ui.components.xyz.name, "shipVisibleState");

    const values = new Float32Array([2, 3, 5, 7]);
    assert.equal(VarEntryUI.getComponentValue(values, "x"), 2);
    assert.deepEqual(VarEntryUI.getComponentValue(values, "rgb"), [2, 3, 5]);

    VarEntryUI.setComponentValue(values, "yw", [11, 13]);
    assert.deepEqual(Array.from(values), [2, 11, 5, 13]);
});

test("exposes canonical object member rows", () => {
    class DescriptorNode {}

    meta.decorateField(DescriptorNode, "child", schema.type.rootRef("DescriptorChild"));
    meta.decorateField(DescriptorNode, "payload", schema.type.rawStruct("NativePayload"));
    meta.define(DescriptorNode, { name: "DescriptorNode" });

    assert.equal(VarEntry.typeNameOf(fieldRow(DescriptorNode, "child")), "rootRef");
    assert.deepEqual(fieldRow(DescriptorNode, "child").edgeType, [ "DescriptorChild" ]);
    assert.equal(VarEntry.typeNameOf(fieldRow(DescriptorNode, "payload")), "rawStruct");
    assert.deepEqual(fieldRow(DescriptorNode, "payload").edgeType, [ "NativePayload" ]);
});

test("defines a complete hydratable schema from a manual JSON declaration", () => {
    class ManualSchemaNode
    {
        value = 0;
    }

    schema.meta.decorateField(ManualSchemaNode, "value", schema.type.float32);
    meta.define(ManualSchemaNode, { name: "ManualSchemaNode", members: [
    [ be.ATTR, "value", 19 ]
  ] });

    const node = blue.classes.graph.ClassFrom(ManualSchemaNode, { value: 1.25 });
    const rows = rowsOf(ManualSchemaNode);

    assert.equal(getRegisteredConstructor("ManualSchemaNode"), ManualSchemaNode);
    assert.equal(getRegisteredClassName(ManualSchemaNode), "ManualSchemaNode");
    assert.deepEqual(rows.map(row => [ row.name, VarEntry.typeNameOf(row), row.editFlags ]), [ [ "value", "float32", 19 ] ]);
    assert.deepEqual(blue.classes.graph.GetValues(node), { _type: "ManualSchemaNode", value: 1.25 });
});

test("uses schema metadata as the default schema value shape", () => {
    class SchemaChild
    {
        label = "";
    }

    class SchemaNode
    {
        name = "";
        position = new Float32Array([0, 0, 0]);
        child = new SchemaChild();
        children = [];
        computed = 7;
        uiLocked = "open";
    }

    schema.meta.decorateField(SchemaChild, "label", schema.type.string);
    meta.define(SchemaChild, { name: "SchemaChild", members: [
    [ be.ATTR, "label", 19 ]
  ] });

    schema.meta.decorateField(SchemaNode, "name", schema.type.string);
    schema.meta.decorateField(SchemaNode, "position", schema.type.vec3);
    schema.meta.decorateField(SchemaNode, "child", schema.type.object.embed("SchemaChild"));
    schema.meta.decorateField(SchemaNode, "children", schema.type.array({ kind: "root", className: "SchemaChild" }));
    schema.meta.decorateField(SchemaNode, "computed", schema.type.float32);
    schema.meta.decorateField(SchemaNode, "uiLocked", schema.type.string);
    schema.meta.decorateField(SchemaNode, "uiLocked", schema.meta.ui({ hidden: true }));
    meta.define(SchemaNode, { name: "SchemaNode", members: [
    [ be.ATTR, "position", 4 ],
    [ be.ATTR, "computed", 1 ],
    [ be.ATTR, "name", 19 ],
    [ be.ATTR, "child", 19 ],
    [ be.ATTR, "children", 19 ],
    [ be.ATTR, "uiLocked", 19 ]
  ] });

    const node = new SchemaNode();
    blue.classes.graph.SetValues(node, {
        name: "root",
        child: { label: "one" },
        children: [{ label: "two" }],
        uiLocked: "changed"
    });

    assert.equal(node.child instanceof SchemaChild, true);
    assert.equal(node.children[0] instanceof SchemaChild, true);
    assert.equal(node.uiLocked, "changed");
    assert.deepEqual(blue.classes.graph.GetValues(node), {
        _type: "SchemaNode",
        name: "root",
        child: { _type: "SchemaChild", label: "one" },
        children: [{ _type: "SchemaChild", label: "two" }],
        uiLocked: "changed"
    });
});

test("hydrates canonical model fields, lists and declared payloads", () => {
    class CanonicalChild
    {
        label = "";
    }

    class CanonicalParent
    {
        child = null;
        children = [];
        payload = new NativePayload();
        reference = null;
    }

    schema.meta.decorateField(CanonicalChild, "label", schema.type.string);
    meta.define(CanonicalChild, { name: "CanonicalChild", members: [
    [ be.ATTR, "label", 19 ]
  ] });
    schema.meta.decorateField(CanonicalParent, "child", schema.type.rootRef("CanonicalChild"));
    schema.meta.decorateField(CanonicalParent, "children", schema.type.list({ kind: "rootRef", className: "CanonicalChild" }));
    class NativePayload { native = 0; }
    schema.meta.decorateField(NativePayload, "native", schema.type.int32);
    meta.define(NativePayload, { name: "NativePayload", members: [
    [ be.ATTR, "native", 19 ]
  ] });
    schema.meta.decorateField(CanonicalParent, "payload", schema.type.rawStruct("NativePayload"));
    schema.meta.decorateField(CanonicalParent, "reference", schema.type.rootRef("IRoot"));
    meta.define(CanonicalParent, { name: "CanonicalParent", members: [
    [ be.ATTR, "child", 19 ],
    [ be.ATTR, "children", 19 ],
    [ be.ATTR, "payload", 19 ],
    [ be.ATTR, "reference", 19 ]
  ] });

    const parent = blue.classes.graph.ClassFrom(CanonicalParent, {
        child: { label: "one" },
        children: [{ label: "two" }],
        payload: { native: 7 }
    });
    // A typed member does not keep a plain object: it builds its class, which values must name when the member's
    // declared class is an interface.
    assert.throws(() => blue.classes.graph.ClassFrom(CanonicalParent, { reference: { name: "root" } }), /reference requires _type/);
    assert.throws(() => blue.classes.graph.ClassFrom(CanonicalParent, { reference: {} }), /reference requires _type/);
    // A live object in values is stored as given, as Carbon's pointer set stores it (BlueVariable.cpp:385-396).
    const existingChild = blue.classes.graph.ClassFrom(CanonicalChild, { label: "existing" });
    const holdingParent = blue.classes.graph.ClassFrom(CanonicalParent, {
        child: existingChild,
        children: [existingChild]
    });

    assert.equal(parent.child instanceof CanonicalChild, true);
    assert.equal(parent.children[0] instanceof CanonicalChild, true);
    assert.equal(holdingParent.child, existingChild);
    assert.equal(holdingParent.children[0], existingChild);
    assert.equal(holdingParent.children[0].label, "existing");
    assert.equal(parent.payload instanceof NativePayload, true);
    assert.equal(parent.payload.native, 7);
    assert.equal(parent.reference, null);
    assert.equal(getRegisteredClassName(parent.payload.constructor), "NativePayload");
    assert.deepEqual(blue.classes.graph.GetValues(parent), {
        _type: "CanonicalParent",
        child: { _type: "CanonicalChild", label: "one" },
        children: [{ _type: "CanonicalChild", label: "two" }],
        payload: { _type: "NativePayload", native: 7 },
        reference: null
    });
});

test("registered struct fields copy values into their constructor-owned instance", () => {
    class ValueStruct
    {
        position = new Float32Array(3);
        radius = 0;
    }

    class StructOwner
    {
        data = new ValueStruct();
    }

    schema.meta.decorateField(ValueStruct, "position", schema.type.vec3);
    schema.meta.decorateField(ValueStruct, "radius", schema.type.float32);
    meta.define(ValueStruct, { name: "ValueStruct", members: [
    [ be.ATTR, "position", 19 ],
    [ be.ATTR, "radius", 19 ]
  ] });
    schema.meta.decorateField(StructOwner, "data", schema.type.object.embed("ValueStruct"));
    meta.define(StructOwner, { name: "StructOwner", members: [
    [ be.ATTR, "data", 19 ]
  ] });

    const owner = new StructOwner();
    const data = owner.data;
    const position = data.position;
    const incoming = blue.classes.graph.ClassFrom(ValueStruct, { position: [1, 2, 3], radius: 4 });

    blue.classes.graph.SetValues(owner, { data: blue.classes.graph.GetValues(incoming) });

    assert.equal(owner.data, data);
    assert.notEqual(owner.data, incoming);
    assert.equal(owner.data.position, position);
    assert.deepEqual(Array.from(owner.data.position), [1, 2, 3]);
    assert.equal(owner.data.radius, 4);

    incoming.position[0] = 99;
    incoming.radius = 100;
    assert.deepEqual(Array.from(owner.data.position), [1, 2, 3]);
    assert.equal(owner.data.radius, 4);

    blue.classes.graph.SetValues(owner, { data: { position: [5, 6, 7], radius: 8 } });
    assert.equal(owner.data, data);
    assert.equal(owner.data.position, position);
    assert.deepEqual(Array.from(owner.data.position), [5, 6, 7]);
    assert.equal(owner.data.radius, 8);
});

test("hydrates list schema items as registered model classes", () => {
    class ListedChild
    {
        label = "";
    }

    class ListedParent
    {
        children = [];
    }

    schema.meta.decorateField(ListedChild, "label", schema.type.string);
    meta.define(ListedChild, { name: "ListedChild", members: [
    [ be.ATTR, "label", 19 ]
  ] });
    schema.meta.decorateField(ListedParent, "children", schema.type.list("ListedChild"));
    meta.define(ListedParent, { name: "ListedParent", members: [
    [ be.ATTR, "children", 19 ]
  ] });

    const parent = blue.classes.graph.ClassFrom(ListedParent, { children: [{ label: "nested" }] });
    assert.equal(parent.children[0] instanceof ListedChild, true);
    assert.deepEqual(blue.classes.graph.GetValues(parent), { _type: "ListedParent", children: [{ _type: "ListedChild", label: "nested" }] });
});

test("construction ignores typed-only lists without exposure", () => {
    class UnknownListNode
    {
        items = [];
    }

    schema.meta.decorateField(UnknownListNode, "items", schema.type.list("unknown"));
    meta.define(UnknownListNode, { name: "UnknownListNode" });

    const node = blue.classes.graph.ClassFrom(UnknownListNode, { items: [{ value: 7 }] });
    assert.deepEqual(node.items, []);
});

test("imports _ref identity: shared children, cycles, self and forward references", () => {
    class RefNode
    {
        name = "";
        next = null;
        items = [];
    }
    schema.meta.decorateField(RefNode, "name", schema.type.string);
    schema.meta.decorateField(RefNode, "next", schema.type.rootRef("RefNode"));
    schema.meta.decorateField(RefNode, "items", schema.type.list("RefNode"));
    be.define({ name: "RefNode", members: [
    [ be.ATTR, "name", 19 ],
    [ be.ATTR, "next", 19 ],
    [ be.ATTR, "items", 19 ]
  ] })(RefNode);

    // Shared child identity survives a JSON round trip without duplication.
    const shared = blue.classes.graph.ClassFrom(RefNode, { name: "shared" });
    const root = new RefNode();
    root.name = "root";
    root.next = shared;
    root.items = [shared, blue.classes.graph.ClassFrom(RefNode, { name: "solo" })];

    const values = JSON.parse(JSON.stringify(blue.classes.graph.GetValues(root, { skipGUIDs: true })));
    const hydrated = blue.classes.graph.ClassFrom(RefNode, values);
    assert.equal(hydrated.next instanceof RefNode, true);
    assert.equal(hydrated.next.name, "shared");
    assert.equal(hydrated.items[0], hydrated.next);
    assert.equal(hydrated.items[1].name, "solo");
    assert.deepEqual(blue.classes.graph.GetValues(hydrated), blue.classes.graph.GetValues(root));

    // A cycle round-trips to the same instance without recursion failure.
    const cyclic = new RefNode();
    cyclic.name = "cycle";
    cyclic.next = cyclic;
    const cycled = blue.classes.graph.ClassFrom(RefNode, JSON.parse(JSON.stringify(blue.classes.graph.GetValues(cyclic, { skipGUIDs: true }))));
    assert.equal(cycled.next, cycled);

    // A reference before its definition resolves to the object the definition makes.
    const forward = blue.classes.graph.ClassFrom(RefNode, {
        name: "root",
        items: [{ _ref: 7 }, { _type: "RefNode", _id: 7, name: "late" }]
    });
    assert.equal(forward.items[0], forward.items[1]);
    assert.equal(forward.items[0].name, "late");

    // SetValues shares the same identity table, including self-references.
    const target = new RefNode();
    blue.classes.graph.SetValues(target, { _id: 3, name: "self", next: { _ref: 3 } });
    assert.equal(target.next, target);
});

test("from and singular imports honor polymorphic _type", () => {
    class PolyBase
    {
        name = "";
    }
    schema.meta.decorateField(PolyBase, "name", schema.type.string);
    be.define({ name: "PolyBase", members: [
    [ be.ATTR, "name", 19 ]
  ] })(PolyBase);

    class PolySpecial extends PolyBase
    {
        extra = 0;
    }
    schema.meta.decorateField(PolySpecial, "name", schema.type.string);
    schema.meta.decorateField(PolySpecial, "extra", schema.type.float32);
    be.define({ name: "PolySpecial", chainTo: PolyBase, members: [
    [ be.ATTR, "name", 19 ],
    [ be.ATTR, "extra", 19 ]
  ] })(PolySpecial);

    class PolyHost
    {
        child = null;
    }
    schema.meta.decorateField(PolyHost, "child", schema.type.rootRef("PolyBase"));
    be.define({ name: "PolyHost", members: [
    [ be.ATTR, "child", 19 ]
  ] })(PolyHost);

    // A singular field constructs the concrete subtype named by _type.
    const host = blue.classes.graph.ClassFrom(PolyHost, { child: { _type: "PolySpecial", name: "s", extra: 2 } });
    assert.equal(host.child instanceof PolySpecial, true);
    assert.equal(host.child.extra, 2);

    // Root values name the class made: a subclass's are refused.
    assert.throws(() => blue.classes.graph.ClassFrom(PolyBase, { _type: "PolySpecial", name: "d" }), /values of PolySpecial cannot make a PolyBase/);

    // An export reimports concretely (no base-type downgrade).
    const round = blue.classes.graph.ClassFrom(PolyHost, JSON.parse(JSON.stringify(blue.classes.graph.GetValues(host, { skipGUIDs: true }))));
    assert.equal(round.child instanceof PolySpecial, true);
    assert.equal(round.child.extra, 2);

    // Values go only into their own class: a base class's are refused by a derived target.
    assert.throws(() => blue.classes.graph.SetValues(new PolySpecial(), { _type: "PolyBase", name: "x" }), /values of PolyBase cannot go into a PolySpecial/);

    assert.throws(() => blue.classes.graph.ClassFrom(PolyBase, { _type: "NoSuchRegisteredClass" }), TypeError);
    assert.throws(() => blue.classes.graph.SetValues(new PolySpecial(), { _type: "PolyHost" }), TypeError);
});

test("reference import errors are loud and specific", () => {
    class StrictRefNode
    {
        name = "";
    }
    schema.meta.decorateField(StrictRefNode, "name", schema.type.string);
    be.define({ name: "StrictRefNode", members: [
    [ be.ATTR, "name", 19 ]
  ] })(StrictRefNode);

    class StrictOther
    {
        name = "";
    }
    schema.meta.decorateField(StrictOther, "name", schema.type.string);
    be.define({ name: "StrictOther", members: [
    [ be.ATTR, "name", 19 ]
  ] })(StrictOther);

    class StrictRefHost
    {
        node = null;
        nodes = [];
        others = [];
    }
    schema.meta.decorateField(StrictRefHost, "node", schema.type.rootRef("StrictRefNode"));
    schema.meta.decorateField(StrictRefHost, "nodes", schema.type.list("StrictRefNode"));
    schema.meta.decorateField(StrictRefHost, "others", schema.type.list("StrictOther"));
    be.define({ name: "StrictRefHost", members: [
    [ be.ATTR, "node", 19 ],
    [ be.ATTR, "nodes", 19 ],
    [ be.ATTR, "others", 19 ]
  ] })(StrictRefHost);

    // An unresolved reference names the missing id.
    assert.throws(() => blue.classes.graph.ClassFrom(StrictRefHost, { nodes: [{ _ref: 99 }] }), /no definition for reference 99/);

    // A root cannot be constructed from a bare reference.
    assert.throws(() => blue.classes.graph.ClassFrom(StrictRefHost, { _ref: 1 }), TypeError);

    // A reference assigns like a direct instance, so it must answer the member's class.
    assert.throws(() => blue.classes.graph.ClassFrom(StrictRefHost, {
        others: [{ _type: "StrictOther", _id: 4, name: "o" }],
        node: { _ref: 4 }
    }), /node refuses a StrictOther/);

});

// Removed: "keyed list maps accept _ref entries..." - keyed lists: the feature has no Blue counterpart and no production caller, and was dropped with the move to Blue's values engine.

test("list items honor an explicit _type on input", () => {
    class MapChild
    {
        name = "";
        value = 0;
    }
    schema.meta.decorateField(MapChild, "name", schema.type.string);
    schema.meta.decorateField(MapChild, "value", schema.type.float32);
    be.define({ name: "MapChild", members: [
    [ be.ATTR, "name", 19 ],
    [ be.ATTR, "value", 19 ]
  ] })(MapChild);

    class MapChildAlt extends MapChild
    {
    }
    schema.meta.decorateField(MapChildAlt, "name", schema.type.string);
    schema.meta.decorateField(MapChildAlt, "value", schema.type.float32);
    be.define({ name: "MapChildAlt", chainTo: MapChild, members: [
    [ be.ATTR, "name", 19 ],
    [ be.ATTR, "value", 19 ]
  ] })(MapChildAlt);

    class MapHost
    {
        children = [];
    }
    schema.meta.decorateField(MapHost, "children", schema.type.list("MapChild"));
    be.define({ name: "MapHost", members: [
    [ be.ATTR, "children", 19 ]
  ] })(MapHost);

    const host = new MapHost();
    // A list is read from a list (DictReader ReadList: "Expected a list"); the
    // name-keyed map form was dropped with keyed lists.
    assert.throws(() => blue.classes.graph.SetValues(host, { children: { a: { value: 1 } } }), TypeError);

    blue.classes.graph.SetValues(host, { children: [{ _type: "MapChildAlt", name: "c", value: 3 }] });
    assert.equal(host.children.length, 1);
    assert.equal(host.children[0] instanceof MapChildAlt, true);
    assert.equal(host.children[0].name, "c");
    assert.equal(Array.isArray(host.children), true);
});

// Removed: "enum-backed fields validate on set and translate on export..." - enum member names on import, enumFormat on export and membership validation: Carbon's readers read enum members as integers (DictReader ReadValue). the feature has no Blue counterpart and no production caller, and was dropped with the move to Blue's values engine.

test("records carbon.contextual tier provenance", () => {
    class ContextualNode
    {
        ApplyTransform(context, transform)
        {}
    }

    meta.define(ContextualNode, { name: "ContextualNode" });
    meta.decorateMethod(
        ContextualNode,
        "ApplyTransform",
        be.contextual(["camera"])
    );

    // Rejects an empty tier list.
    assert.throws(() => be.contextual([]), TypeError);
    assert.throws(() => be.contextual(["  "]), TypeError);

    // Runtime validation must accept mangled parameters even when a default
    // expression retains a readable property name. Source lint owns spelling.
    class MinifiedContextual
    {
        ApplyTransform(abc, out = { readableProperty: true }) { return abc; }
    }
    meta.define(MinifiedContextual, { name: "MinifiedContextual" });
    assert.doesNotThrow(() => meta.decorateMethod(MinifiedContextual,
        "ApplyTransform", be.contextual(["camera"])));

    class ZeroArgContextual
    {
        Tick()
        {}
    }
    meta.define(ZeroArgContextual, { name: "ZeroArgContextual" });
    // ARITY, not naming: a method taking nothing cannot have been given a
    // context, and `fn.length` survives minification where parameter NAMES do
    // not. Source lint, rather than runtime reflection, checks parameter names.
    assert.throws(
        () => meta.decorateMethod(ZeroArgContextual, "Tick", be.contextual(["camera"])),
        /must take a context as its first parameter/
    );
});

test("marks CarbonEngineJS-original methods with implementation status", () => {
    class CustomMethodNode
    {
        FoldModifiers()
        {}
    }

    meta.define(CustomMethodNode, { name: "CustomMethodNode" });

    // No blue stamp: this method has no Carbon counterpart, so the class's method table has no row for it.
    assert.equal(methodRow(CustomMethodNode, "FoldModifiers"), null);
});

test("full graph values preserve large strings without truncation", () => {
    class SizedNode { name = ""; }
    schema.meta.decorateField(SizedNode, "name", schema.type.string);
    be.define({ name: "SizedNode", members: [[ be.ATTR, "name", 19 ]] })(SizedNode);
    const node = new SizedNode();
    node.name = "x".repeat(1000);
    assert.deepEqual(blue.classes.graph.GetValues(node), { _type: "SizedNode", name: node.name });
});

test("nested numeric arrays retain their item type through graph values", () => {
    class NestedIndices { indices = []; }
    schema.meta.decorateField(NestedIndices, "indices", schema.type.array({ kind: "array", itemType: "uint32" }));
    meta.define(NestedIndices, { name: "NestedIndices", members: [
    [ be.ATTR, "indices", 19 ]
  ] });
    const values = { indices: [[1, 2, 3], [], [4, 5, 6]] };
    const object = blue.classes.graph.ClassFrom(NestedIndices, values);
    assert.deepEqual(blue.classes.graph.GetValues(object), { _type: "NestedIndices", ...values });
    assert.equal(blue.classes.graph.SetValues(object, values), false);
    assert.equal(blue.classes.graph.SetValues(object, { indices: [[7, 8, 9]] }), true);
    assert.deepEqual(object.indices, [[7, 8, 9]]);
});
