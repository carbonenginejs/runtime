import { CjsGraph } from "../../../src/global/graph/CjsGraph.js";
import { DictWriter } from "../../../src/blue/formats/graph/DictWriter.js";
import { Copier } from "../../../src/blue/exposure/Copier.js";
import { blue } from "../../../src/blue/index.js";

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
import { GetResources } from "../../../src/blue/getResources.js";
import { ResourceHandlerMode } from "../../../src/global/consts/resourceHandlerMode.js";
import { ensureRuntimeState, getRuntimeState } from "../../../src/blue/compose/runtimeState.js";
import assert from "node:assert/strict";
import test from "node:test";
import * as schema from "../../../src/blue/schema/index.js";
import { classRows } from "../../support/classRows.js";
import { getRegisteredClassName } from "../../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../../src/global/blueexposure/registry.js";
import * as types from "../../../src/blue/schema/types/index.js";
import { exposure as be } from "#be";
import { ClassInfoUI } from "../../../src/global/blueexposure/ClassInfoUI.js";
import { VarEntryUI } from "../../../src/global/blueexposure/VarEntryUI.js";
import { ClassInfo } from "../../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../../src/blue/schema/types/index.js";
const { fieldRow, fieldType, methodRow, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);

const coreTypes = { ...schema, ...types };
const {
    CARBON_TYPE,
    CjsSchema,
    defaultCarbonValue,
    exportCarbonValue,
    meta,
    normalizeCarbonValue,
    normalizeCarbonTypeDescriptor
} = coreTypes;


test("objects nested in declared records keep their identity through a values round trip", () => {
    // Tr2EffectPassParameters.stageInput: records holding the effect's texture
    // parameters. The writer anchors the first sight inside a record; the
    // reader must build and register it there, or later aliases dangle.
    class NestedParam {}
    CjsSchema.defineField(NestedParam, "name", "type", { kind: "string" });
    CjsSchema.defineField(NestedParam, "name", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(NestedParam, "name", "edit", { read: true, write: true, persist: true });
    meta.define(NestedParam, { name: "NestedParam" });

    class NestedTextureSlot { sourceValue = null; }
    meta.define(NestedTextureSlot, { name: "NestedTextureSlot", fields: [
        { name: "sourceValue", exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, type: { kind: "rootRef", className: "NestedParam" } }
    ] });
    class NestedRecord { textures = []; }
    meta.define(NestedRecord, { name: "NestedRecord", fields: [
        { name: "textures", exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, type: { kind: "list", itemType: "NestedTextureSlot" } }
    ] });
    class NestedHolder {}
    CjsSchema.defineField(NestedHolder, "records", "type", { kind: "list", itemType: "NestedRecord" });
    CjsSchema.defineField(NestedHolder, "params", "type", { kind: "list", itemType: "NestedParam" });
    CjsSchema.defineField(NestedHolder, "records", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(NestedHolder, "params", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(NestedHolder, { name: "NestedHolder" });

    const holder = new NestedHolder();
    const a = CjsGraph.from(getRegisteredClassName(NestedParam), { name: "a" });
    const b = CjsGraph.from(getRegisteredClassName(NestedParam), { name: "b" });
    holder.records = [ { textures: [ { sourceValue: a } ] }, { textures: [ { sourceValue: b } ] } ];
    holder.params = [ b, a ];

    const clone = CjsGraph.from(getRegisteredClassName(NestedHolder), CjsGraph.get(holder, { full: true, persistOnly: false, refs: true, typeTags: true, roundTrip: true }));
    const [ ca, cb ] = [ clone.records[0].textures[0].sourceValue, clone.records[1].textures[0].sourceValue ];
    assert.equal(ca instanceof NestedParam, true);
    assert.equal(ca.name, "a");
    assert.notEqual(ca, a);
    assert.equal(clone.params[0], cb, "the list shares the record's object");
    assert.equal(clone.params[1], ca);

    // A forward alias inside a record fills in at the end of the read.
    const forward = CjsGraph.from(getRegisteredClassName(NestedHolder), {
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
    CjsSchema.defineField(BaseItem, "name", "type", { kind: "string" });
    CjsSchema.defineField(BaseItem, "name", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(BaseItem, "name", "edit", { read: true, write: true, persist: true });
    meta.define(BaseItem, { name: "CloneBaseItem" });
    class DerivedItem extends BaseItem {}
    CjsSchema.defineField(DerivedItem, "extra", "type", { kind: "string" });
    CjsSchema.defineField(DerivedItem, "extra", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.exposureChainTo(BaseItem)(DerivedItem);
    CjsSchema.defineField(DerivedItem, "extra", "edit", { read: true, write: true, persist: true });
    meta.define(DerivedItem, { name: "CloneDerivedItem" });

    class Owner {}
    CjsSchema.defineField(Owner, "view", "type", { kind: "rootRef", className: "CloneBaseItem" });
    CjsSchema.defineField(Owner, "view", "exposure", { macro: "MAP_ATTRIBUTE", flags: 1 });
    CjsSchema.defineField(Owner, "view", "edit", { read: true });
    CjsSchema.defineField(Owner, "item", "type", { kind: "rootRef", className: "CloneBaseItem" });
    CjsSchema.defineField(Owner, "item", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(Owner, "item", "edit", { read: true, write: true, persist: true });
    meta.define(Owner, { name: "CloneOwner" });

    const owner = new Owner();
    owner.item = CjsGraph.from(getRegisteredClassName(DerivedItem), { name: "a", extra: "b" });
    owner.view = owner.item;

    const clone = new Copier().CloneTo(owner);
    assert.equal(clone.item instanceof DerivedItem, true);
    assert.equal(clone.item.extra, "b");
    assert.notEqual(clone.item, owner.item);
});

test("a field-less model exports and clones inside a graph", () => {
    // Its GetValues is the writer itself; asking it for its own values must
    // not recurse (EveChildModifierHalo overflowed the stack on clone).
    class EmptyModel {}
    meta.define(EmptyModel, { name: "EmptyModel" });
    class HolderModel {}
    CjsSchema.defineField(HolderModel, "items", "type", { kind: "list", itemType: "EmptyModel" });
    CjsSchema.defineField(HolderModel, "items", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(HolderModel, "items", "edit", { read: true, write: true, persist: true });
    meta.define(HolderModel, { name: "HolderModel" });

    const holder = new HolderModel();
    holder.items = [ new EmptyModel(), new EmptyModel() ];
    assert.deepEqual(CjsGraph.get(new EmptyModel(), { full: true, persistOnly: false }), {});
    assert.deepEqual(CjsGraph.get(holder, { full: true, persistOnly: false }), { items: [ {}, {} ] });

    const clone = new Copier().CloneTo(holder);
    assert.equal(clone.items.length, 2);
    assert.equal(clone.items[0] instanceof EmptyModel, true);
    assert.notEqual(clone.items[0], holder.items[0]);
});

test("traversal children skip collections of values but keep interface-typed lists", () => {
    // A list of matrices or strings holds no model; walking it costs a visit
    // per item for nothing. A list typed by an interface nothing registers
    // (ITr2ValueBinding) holds objects, so it stays a child.
    class BucketModel {}
    CjsSchema.defineField(BucketModel, "instanceTransforms", "type", { kind: "array", itemType: "mat4" });
    CjsSchema.defineField(BucketModel, "names", "type", { kind: "list", itemType: "std::string" });
    CjsSchema.defineField(BucketModel, "indices", "type", { kind: "list", itemType: "uint32_t" });
    CjsSchema.defineField(BucketModel, "bindings", "type", { kind: "list", itemType: "ITr2ValueBinding" });
    CjsSchema.defineField(BucketModel, "items", "type", { kind: "list", itemType: "BucketModel" });
    CjsSchema.defineField(BucketModel, "loose", "type", { kind: "list" });
    meta.define(BucketModel, { name: "BucketModel" });

    const children = CjsSchema.getSchema(BucketModel).children.map(child => child.name);
    assert.deepEqual(children.sort(), ["bindings", "items", "loose"]);
});

test("EnumerateChildren walks are cycle-safe and GetResources visits every model", () => {
    class GraphResource { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; }
    meta.define(GraphResource, { name: "CoreTypesGraphResource" });
    // Every declared member has its default: the graph's walk reads each one.
    class GraphModel { _geometryRes = null; _textureRes = null; _sharedRes = null; children = []; peer = null; }
    for (const field of ["_geometryRes", "_textureRes", "_sharedRes"])
    {
        meta.decorateField(GraphModel, field, schema.type.resource(GraphResource));
    }
    CjsSchema.defineField(GraphModel, "children", "type", { kind: "array", itemType: "GraphModel" });
    CjsSchema.defineField(GraphModel, "children", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(GraphModel, "children", "edit", { read: true, write: true, persist: true });
    CjsSchema.defineField(GraphModel, "peer", "type", { kind: "rootRef", className: "GraphModel" });
    CjsSchema.defineField(GraphModel, "peer", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(GraphModel, "peer", "edit", { read: true, write: true, persist: true });
    meta.define(GraphModel, { name: "GraphModel" });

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
    assert.deepEqual(new Set(GetResources(root, [resourceC])), new Set([resourceA, resourceB, resourceC]));
    assert.equal(GetResources(root, []).length, 3);
});

test("normalizes carbon values and exports plain JSON values", () => {
    const vector = normalizeCarbonValue([1, 2, 3], { jsType: { kind: CARBON_TYPE.VECTOR3 } });
    assert.equal(vector.constructor.name, "Float32Array");
    assert.deepEqual(Array.from(vector), [1, 2, 3]);

    const matrix = defaultCarbonValue({ jsType: { kind: CARBON_TYPE.MATRIX4 } });
    assert.equal(matrix.length, 16);
    assert.deepEqual(Array.from(matrix).slice(0, 4), [1, 0, 0, 0]);

    assert.equal(normalizeCarbonValue("257", { jsType: { kind: CARBON_TYPE.UINT8 } }), 1);
    // Unsigned clamp falls through to the safe-range Number path (an early
    // 0n return leaked BigInt into values interchange - fixed 2026-07-23).
    assert.equal(normalizeCarbonValue(-1, { jsType: { kind: CARBON_TYPE.UINT64 } }), 0);
    assert.deepEqual(exportCarbonValue(new BigUint64Array([1n, 2n])), ["1", "2"]);
});

test("infers source descriptors from C++ and Python type names", () => {
    assert.equal(normalizeCarbonTypeDescriptor({ cppType: "std::vector<Vector3>" }).kind, CARBON_TYPE.ARRAY);
    assert.equal(normalizeCarbonTypeDescriptor({ cppType: "TriMatrix" }).kind, CARBON_TYPE.MATRIX4);
    assert.equal(normalizeCarbonTypeDescriptor({ cppType: "Tr2Effect*" }).kind, CARBON_TYPE.ROOT_REF);
    assert.equal(normalizeCarbonTypeDescriptor({ pythonType: "dict" }).kind, CARBON_TYPE.MAP);
});

test("registers classes, structs, schema metadata, and enums", () => {
    class DemoNode {}
    const DemoEnum = Object.freeze({ A: 1, B: 2 });

    CjsSchema.defineField(DemoNode, "name", "type", { kind: "string" });
    meta.define(DemoNode, {
        name: "DemoNode"
    });
    CjsSchema.defineEnum(DemoEnum, {
        name: "DemoEnum",
        members: [{ name: "A", value: 1 }]
    });

    assert.equal(getRegisteredConstructor("DemoNode"), DemoNode);
    assert.equal(carbonTypeOfEntry(fieldRow(DemoNode, "name")).kind, "string");
    assert.equal(CjsSchema.getEnum(DemoEnum).name, "DemoEnum");

    class InvalidPurpose {}
    assert.throws(
        () => meta.define(InvalidPurpose, { name: "InvalidPurpose", purpose: "Retired option." }),
        /purpose is retired/
    );
});

test("enum registration rejects a conflicting name without changing its object identity", () => {
    const first = Object.freeze({ FIRST: 1 });
    const second = Object.freeze({ SECOND: 2 });
    CjsSchema.defineEnum(first, { name: "EnumIdentityCollision", members: [{ name: "FIRST", value: 1 }] });
    const firstMetadata = CjsSchema.getEnum(first);
    assert.throws(() => CjsSchema.defineEnum(second, { name: "EnumIdentityCollision", members: [{ name: "SECOND", value: 2 }] }), /conflicts/);

    assert.equal(CjsSchema.getEnum(first), firstMetadata);
    assert.equal(CjsSchema.getEnum(second), null);
    assert.equal(CjsSchema.getEnum("EnumIdentityCollision"), firstMetadata);
});

test("schema constructor registration keeps the first name", () => {
    class FirstConstructor {}
    class ReplacementConstructor {}

    assert.equal(getRegisteredConstructor("DirectConstructorMapTest"), null);
    assert.equal(CjsSchema.setConstructor(" DirectConstructorMapTest ", FirstConstructor), CjsSchema);
    assert.equal(getRegisteredConstructor("DirectConstructorMapTest"), FirstConstructor);

    CjsSchema.setConstructor("DirectConstructorMapTest", ReplacementConstructor);
    assert.equal(getRegisteredConstructor("DirectConstructorMapTest"), FirstConstructor);
    assert.equal(Object.hasOwn(CjsSchema, "deleteConstructor"), false, "deleting a name is the registry's unregisterClass");
    assert.throws(() => CjsSchema.setConstructor("", FirstConstructor), /non-empty name/);
    assert.throws(() => CjsSchema.setConstructor("InvalidConstructorMapTest", {}), /must be a function/);
});

test("method provenance and implementation notes are JSDoc tags or bag rows, not decorators", () => {
    assert.equal(Object.hasOwn(meta, "reason"), false, "reason decorators are retired");
    // Status-only markers are JSDoc tags (decorator-upgrade.md § 00, 2026-10-30).
    for (const name of [ "implemented", "adapted", "notImplemented", "notSupported", "renamed", "cjs", "note", "invalidates", "hideInherited" ])
        assert.equal(Object.hasOwn(meta, name), false, `meta.${name} is not a decorator`);
    // A Blue-exposed method is a bag row (be.METHOD); an unexposed Carbon method carries a @carbon tag.
    assert.equal(Object.hasOwn(CjsSchema, "be"), false, "the legacy CjsSchema.be is gone");
    assert.equal(Object.hasOwn(be, "method"), false);
});

test("renamed Carbon method provenance is a JSDoc tag, not a decorator", () => {
    // `@renamed Original reason` (decorator-upgrade.md § 00); lint-native-method-parity reads it from source.
    assert.equal(Object.hasOwn(meta, "renamed"), false);
});

test("registers component metadata and reads vector swizzles", () => {
    class PackedNode {}

    meta.decorateField(
        PackedNode,
        "shipData",
        schema.type.vec4,
        be.mapAttribute(be.READWRITE),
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
    meta.define(PackedNode, { name: "PackedNode" });

    const { ui } = ClassInfoUI.getData(PackedNode).members.find(member => member.name === "shipData");
    assert.equal(ui.components.x.name, "boosterGlowIntensity");
    assert.equal(ui.components.xyz.name, "shipVisibleState");

    const values = new Float32Array([2, 3, 5, 7]);
    assert.equal(VarEntryUI.getComponentValue(values, "x"), 2);
    assert.deepEqual(VarEntryUI.getComponentValue(values, "rgb"), [2, 3, 5]);

    VarEntryUI.setComponentValue(values, "yw", [11, 13]);
    assert.deepEqual(Array.from(values), [2, 11, 5, 13]);
});

test("exposes canonical model descriptors", () => {
    class DescriptorNode {}

    meta.decorateField(DescriptorNode, "child", schema.type.rootRef("DescriptorChild"));
    meta.decorateField(DescriptorNode, "payload", schema.type.rawStruct("NativePayload"));
    meta.define(DescriptorNode, { name: "DescriptorNode" });

    assert.equal(CARBON_TYPE.ROOT_REF, "rootRef");
    assert.equal(CARBON_TYPE.MODEL, undefined);
    assert.equal(CARBON_TYPE.OBJECT_REF, undefined);
    assert.deepEqual(fieldType(DescriptorNode, "child"), {
        kind: "rootRef",
        className: "DescriptorChild"
    });
    assert.deepEqual(fieldType(DescriptorNode, "payload"), {
        kind: "rawStruct",
        className: "NativePayload"
    });
    assert.equal(normalizeCarbonTypeDescriptor({ kind: "rootRef", className: "DescriptorChild" }).js, "object|null");
    assert.equal(defaultCarbonValue({ kind: "rootRef", className: "DescriptorChild" }), null);
});

test("stage-3 static method decorators register on the class constructor", () => {
    class StaticMethodNode
    {
        static Rasterize()
        {}
    }

    const initializers = [];
    const metadata = Object.create(null);
    const context = {
        kind: "method",
        name: "Rasterize",
        static: true,
        metadata,
        addInitializer(initializer)
        {
            initializers.push(initializer);
        }
    };

    // Recorded when applied, replayed when the class registers; nothing per instance.
    meta.noop(StaticMethodNode.Rasterize, context);
    assert.deepEqual(initializers, []);

    meta.define({
        name: "StaticMethodNode"
    })(StaticMethodNode, { kind: "class", metadata });

    const rasterize = CjsSchema.getMethod(StaticMethodNode, "Rasterize");
    assert.equal(rasterize.impl.noop, true);
    assert.equal(CjsSchema.getMethod(Function, "Rasterize"), null);
});

test("defines a complete hydratable schema from a manual JSON declaration", () => {
    class ManualSchemaNode
    {
        value = 0;
    }

    meta.define(ManualSchemaNode, {
        name: "ManualSchemaNode",
        fields: [{
            name: "value",
            type: { kind: "float32" },
            exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { read: true, write: true, persist: true }
        }]
    });

    const node = CjsGraph.from(getRegisteredClassName(ManualSchemaNode), { value: 1.25 });
    const schema = CjsSchema.getSchema(ManualSchemaNode);

    assert.equal(getRegisteredConstructor("ManualSchemaNode"), ManualSchemaNode);
    assert.equal(schema.className, "ManualSchemaNode");
    assert.deepEqual(schema.fields, [{
        name: "value",
        type: { kind: "float32" },
        exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { read: true, write: true, persist: true }
    }]);
    assert.deepEqual(CjsGraph.get(node, { full: true, persistOnly: false }), { value: 1.25 });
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
        child = null;
        children = [];
        computed = 7;
        uiLocked = "open";
    }

    CjsSchema.defineField(SchemaChild, "label", "type", { kind: "string" });
    CjsSchema.defineField(SchemaChild, "label", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(SchemaChild, { name: "SchemaChild" });

    CjsSchema.defineField(SchemaNode, "name", "type", { kind: "string" });
    CjsSchema.defineField(SchemaNode, "position", "type", { kind: "vec3" });
    CjsSchema.defineField(SchemaNode, "position", "exposure", { macro: "MAP_ATTRIBUTE", flags: 4 });
    CjsSchema.defineField(SchemaNode, "position", "edit", { notify: true });
    CjsSchema.defineField(SchemaNode, "child", "type", { kind: "root", className: "SchemaChild" });
    CjsSchema.defineField(SchemaNode, "children", "type", {
        kind: "array",
        itemType: { kind: "root", className: "SchemaChild" }
    });
    CjsSchema.defineField(SchemaNode, "computed", "type", { kind: "float32" });
    CjsSchema.defineField(SchemaNode, "computed", "exposure", { macro: "MAP_ATTRIBUTE", flags: 1 });
    CjsSchema.defineField(SchemaNode, "computed", "edit", { read: true });
    CjsSchema.defineField(SchemaNode, "uiLocked", "type", { kind: "string" });
    CjsSchema.defineField(SchemaNode, "uiLocked", "ui", { hidden: true });
    CjsSchema.defineField(SchemaNode, "name", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(SchemaNode, "child", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(SchemaNode, "children", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(SchemaNode, "uiLocked", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(SchemaNode, { name: "SchemaNode" });

    const node = new SchemaNode();
    CjsGraph.set(node, {
        name: "root",
        position: [1, 2, 3],
        child: { label: "one" },
        children: [{ label: "two" }],
        computed: 42,
        uiLocked: "changed"
    });

    assert.deepEqual(Array.from(node.position), [1, 2, 3]);
    assert.equal(node.child instanceof SchemaChild, true);
    assert.equal(node.children[0] instanceof SchemaChild, true);
    assert.equal(node.computed, 7);
    assert.equal(node.uiLocked, "changed");
    assert.deepEqual(CjsGraph.get(node, { full: true, persistOnly: false }), {
        name: "root",
        position: [1, 2, 3],
        child: { label: "one" },
        children: [{ label: "two" }],
        computed: 7,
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
        payload = null;
        reference = null;
    }

    CjsSchema.defineField(CanonicalChild, "label", "type", { kind: "string" });
    CjsSchema.defineField(CanonicalChild, "label", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(CanonicalChild, { name: "CanonicalChild" });
    CjsSchema.defineField(CanonicalParent, "child", "type", { kind: "rootRef", className: "CanonicalChild" });
    CjsSchema.defineField(CanonicalParent, "children", "type", {
        kind: "list",
        itemType: { kind: "rootRef", className: "CanonicalChild" }
    });
    class NativePayload { native = 0; }
    meta.define(NativePayload, { name: "NativePayload", fields: [
        { name: "native", exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, type: { kind: "int32" } }
    ] });
    CjsSchema.defineField(CanonicalParent, "payload", "type", {
        kind: "rawStruct",
        className: "NativePayload"
    });
    CjsSchema.defineField(CanonicalParent, "reference", "type", {
        kind: "rootRef",
        className: "IRoot"
    });
    CjsSchema.defineField(CanonicalParent, "child", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(CanonicalParent, "children", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(CanonicalParent, "payload", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(CanonicalParent, "reference", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(CanonicalParent, { name: "CanonicalParent" });

    const parent = CjsGraph.from(getRegisteredClassName(CanonicalParent), {
        child: { label: "one" },
        children: [{ label: "two" }],
        payload: { native: 7 }
    });
    // A typed member does not keep a plain object: it builds its class, and a
    // key that class does not declare is rejected.
    assert.throws(() => CjsGraph.from(getRegisteredClassName(CanonicalParent), { reference: { name: "root" } }), /Unknown graph member: IRoot.name/);
    const unknownReference = CjsGraph.from(getRegisteredClassName(CanonicalParent), { reference: {} }).reference;
    assert.notEqual(Object.getPrototypeOf(unknownReference), Object.prototype, "the reference is built, not kept plain");
    assert.equal(Object.hasOwn(unknownReference, "name"), false);
    const existingChild = CjsGraph.from(getRegisteredClassName(CanonicalChild), { label: "existing" });
    const referencingParent = CjsGraph.from(getRegisteredClassName(CanonicalParent), {
        child: existingChild,
        children: [existingChild]
    });

    assert.equal(parent.child instanceof CanonicalChild, true);
    assert.equal(parent.children[0] instanceof CanonicalChild, true);
    assert.equal(referencingParent.child, existingChild);
    assert.equal(referencingParent.children[0], existingChild);
    assert.equal(parent.payload instanceof NativePayload, true);
    assert.equal(parent.payload.native, 7);
    assert.equal(parent.reference, null);
    assert.equal(getRegisteredClassName(parent.payload.constructor), "NativePayload");
    assert.deepEqual(CjsGraph.get(parent, { full: true, persistOnly: false }), {
        child: { label: "one" },
        children: [{ label: "two" }],
        payload: { native: 7 },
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

    CjsSchema.defineField(ValueStruct, "position", "type", { kind: "vec3" });
    CjsSchema.defineField(ValueStruct, "radius", "type", { kind: "float32" });
    CjsSchema.defineField(ValueStruct, "position", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(ValueStruct, "radius", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(ValueStruct, { name: "ValueStruct" });
    CjsSchema.defineField(StructOwner, "data", "type", { kind: "root", className: "ValueStruct" });
    CjsSchema.defineField(StructOwner, "data", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(StructOwner, { name: "StructOwner" });

    const owner = new StructOwner();
    const data = owner.data;
    const position = data.position;
    const incoming = CjsGraph.from(getRegisteredClassName(ValueStruct), { position: [1, 2, 3], radius: 4 });

    CjsGraph.set(owner, { data: incoming });

    assert.equal(owner.data, data);
    assert.notEqual(owner.data, incoming);
    assert.equal(owner.data.position, position);
    assert.deepEqual(Array.from(owner.data.position), [1, 2, 3]);
    assert.equal(owner.data.radius, 4);

    incoming.position[0] = 99;
    incoming.radius = 100;
    assert.deepEqual(Array.from(owner.data.position), [1, 2, 3]);
    assert.equal(owner.data.radius, 4);

    CjsGraph.set(owner, { data: { position: [5, 6, 7], radius: 8 } });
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

    CjsSchema.defineField(ListedChild, "label", "type", { kind: "string" });
    CjsSchema.defineField(ListedChild, "label", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(ListedChild, { name: "ListedChild" });
    CjsSchema.defineField(ListedParent, "children", "type", { kind: "list", itemType: "ListedChild" });
    CjsSchema.defineField(ListedParent, "children", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    meta.define(ListedParent, { name: "ListedParent" });

    const parent = CjsGraph.from(getRegisteredClassName(ListedParent), { children: [{ label: "nested" }] });
    assert.equal(parent.children[0] instanceof ListedChild, true);
    assert.deepEqual(CjsGraph.get(parent, { full: true, persistOnly: false }), { children: [{ label: "nested" }] });
});

test("construction ignores typed-only lists without exposure", () => {
    class UnknownListNode
    {
        items = [];
    }

    CjsSchema.defineField(UnknownListNode, "items", "type", { kind: "list", itemType: "unknown" });
    meta.define(UnknownListNode, { name: "UnknownListNode" });

    const node = CjsGraph.from(getRegisteredClassName(UnknownListNode), { items: [{ value: 7 }] });
    assert.deepEqual(node.items, []);
});

test("GetValues export options control persistence, type tags and refs", () => {
    class ExportChild
    {
        name = "";
        value = 0;
    }
    CjsSchema.exposure.define({
        name: "ExportChild",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    })(ExportChild);

    class ExportChildSpecial extends ExportChild
    {
    }
    meta.exposureChainTo(ExportChild)(ExportChildSpecial);
    CjsSchema.exposure.define({
        name: "ExportChildSpecial",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    })(ExportChildSpecial);

    class ExportRoot
    {
        name = "";
        runtimeFlag = false;
        child = null;
        children = [];
    }
    CjsSchema.exposure.define({
        name: "ExportRoot",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 3 }, name: "runtimeFlag", type: { kind: "boolean" }, edit: { read: true, write: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 17 }, name: "child", type: { kind: "rootRef", className: "ExportChild" }, edit: { read: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 17 }, name: "children", type: { kind: "list", itemType: "ExportChild" }, edit: { read: true, persist: true } }
        ]
    })(ExportRoot);

    const shared = CjsGraph.from(getRegisteredClassName(ExportChild), { name: "shared", value: 1 });
    const special = CjsGraph.from(getRegisteredClassName(ExportChildSpecial), { name: "special", value: 2 });
    const root = new ExportRoot();
    root.name = "root";
    root.runtimeFlag = true;
    root.child = shared;
    root.children = [shared, special];

    // refs: false is the explicit flat copy: a shared object is written at
    // every reference.
    assert.deepEqual(CjsGraph.get(root, { full: true, persistOnly: false, refs: false }), {
        name: "root",
        runtimeFlag: true,
        child: { name: "shared", value: 1 },
        children: [{ name: "shared", value: 1 }, { name: "special", value: 2 }]
    });

    const persisted = CjsGraph.get(root, { full: true, persistOnly: true });
    assert.equal("runtimeFlag" in persisted, false);
    assert.equal(persisted.name, "root");

    const tagged = CjsGraph.get(root, { full: true, persistOnly: false, typeTags: true });
    assert.equal(tagged._type, "ExportRoot");
    assert.equal(tagged.child._type, undefined);
    assert.equal(tagged.children[0]._type, undefined);
    assert.equal(tagged.children[1]._type, "ExportChildSpecial");

    const forced = CjsGraph.get(root, { full: true, persistOnly: false, forceTypeTags: true });
    assert.equal(forced.child._type, "ExportChild");
    assert.equal(forced.children[1]._type, "ExportChildSpecial");

    const withRefs = CjsGraph.get(root, { full: true, persistOnly: false, refs: true });
    assert.equal(withRefs.child._id, 1);
    assert.deepEqual(withRefs.children[0], { _ref: 1 });
    assert.equal(withRefs.children[1]._id, undefined);

    // Anchoring is the default, as YamlWriter's is: shared identity survives a
    // round trip unless the caller asks for a flat copy.
    assert.deepEqual(CjsGraph.get(root, { full: true, persistOnly: false }), withRefs);
    const reloaded = CjsGraph.from("ExportRoot", CjsGraph.get(root, { full: true, persistOnly: false }));
    assert.equal(reloaded.child, reloaded.children[0], "the shared child is one object after reload");
    const copied = new ExportRoot();
    CjsGraph.set(copied, CjsGraph.get(root, { full: true, persistOnly: false }));
    assert.equal(copied.child, copied.children[0], "copy keeps the sharing too");

    // forceIDs and keyedLists are dropped: Blue's writers have neither, and
    // nothing in production asked for them.

    const cyclic = new ExportRoot();
    cyclic.name = "cycle";
    cyclic.child = cyclic;
    assert.throws(() => CjsGraph.get(cyclic, { full: true, persistOnly: false, refs: true }), /not assignable to ExportChild/, "a cycle cannot violate its declared child type");

});

test("imports _ref identity: shared children, cycles, self and forward references", () => {
    class RefNode
    {
        name = "";
        next = null;
        items = [];
    }
    CjsSchema.exposure.define({
        name: "RefNode",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "next", type: { kind: "rootRef", className: "RefNode" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "items", type: { kind: "list", itemType: "RefNode" }, edit: { read: true, write: true, persist: true } }
        ]
    })(RefNode);

    // Shared child identity survives a JSON round trip without duplication.
    const shared = CjsGraph.from(getRegisteredClassName(RefNode), { name: "shared" });
    const root = new RefNode();
    root.name = "root";
    root.next = shared;
    root.items = [shared, CjsGraph.from(getRegisteredClassName(RefNode), { name: "solo" })];

    const values = JSON.parse(JSON.stringify(CjsGraph.get(root, { full: true, persistOnly: false, refs: true, typeTags: true })));
    const hydrated = CjsGraph.from(getRegisteredClassName(RefNode), values);
    assert.equal(hydrated.next instanceof RefNode, true);
    assert.equal(hydrated.next.name, "shared");
    assert.equal(hydrated.items[0], hydrated.next);
    assert.equal(hydrated.items[1].name, "solo");
    assert.deepEqual(CjsGraph.get(hydrated, { full: true, persistOnly: false }), CjsGraph.get(root, { full: true, persistOnly: false }));

    // A cycle round-trips to the same instance without recursion failure.
    const cyclic = new RefNode();
    cyclic.name = "cycle";
    cyclic.next = cyclic;
    const cycled = CjsGraph.from(getRegisteredClassName(RefNode), JSON.parse(JSON.stringify(CjsGraph.get(cyclic, { full: true, persistOnly: false, refs: true }))));
    assert.equal(cycled.next, cycled);

    // Forward references resolve during the owning operation's finalize pass.
    const forward = CjsGraph.from(getRegisteredClassName(RefNode), {
        name: "root",
        items: [{ _ref: 7 }, { _id: 7, name: "late" }]
    });
    assert.equal(forward.items[0], forward.items[1]);
    assert.equal(forward.items[0].name, "late");

    // SetValues shares the same identity table, including self-references.
    const target = new RefNode();
    CjsGraph.set(target, { _id: 3, name: "self", next: { _ref: 3 } });
    assert.equal(target.next, target);
});

test("from and singular imports honor polymorphic _type", () => {
    class PolyBase
    {
        name = "";
    }
    CjsSchema.exposure.define({
        name: "PolyBase",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    })(PolyBase);

    class PolySpecial extends PolyBase
    {
        extra = 0;
    }
    meta.exposureChainTo(PolyBase)(PolySpecial);
    CjsSchema.exposure.define({
        name: "PolySpecial",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "extra", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    })(PolySpecial);

    class PolyHost
    {
        child = null;
    }
    CjsSchema.exposure.define({
        name: "PolyHost",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "child", type: { kind: "rootRef", className: "PolyBase" }, edit: { read: true, write: true, persist: true } }
        ]
    })(PolyHost);

    // A singular field constructs the concrete subtype named by _type.
    const host = CjsGraph.from(getRegisteredClassName(PolyHost), { child: { _type: "PolySpecial", name: "s", extra: 2 } });
    assert.equal(host.child instanceof PolySpecial, true);
    assert.equal(host.child.extra, 2);

    // Root dispatch constructs the concrete subclass.
    const dispatched = CjsGraph.from(getRegisteredClassName(PolyBase), { _type: "PolySpecial", name: "d" });
    assert.equal(dispatched instanceof PolySpecial, true);

    // A typeTags export reimports concretely (no base-type downgrade).
    const round = CjsGraph.from(getRegisteredClassName(PolyHost), JSON.parse(JSON.stringify(CjsGraph.get(host, { full: true, persistOnly: false, typeTags: true }))));
    assert.equal(round.child instanceof PolySpecial, true);
    assert.equal(round.child.extra, 2);

    // Base-class values may apply to a derived target.
    assert.notEqual(CjsGraph.set(new PolySpecial(), { _type: "PolyBase", name: "x" }), false);

    // The shared factory dispatches the authored root type, including an unrelated class.
    assert.equal(CjsGraph.from(null, { _type: "PolyHost" }) instanceof PolyHost, true);
    assert.throws(() => CjsGraph.from(getRegisteredClassName(PolyBase), { _type: "NoSuchRegisteredClass" }), TypeError);
    assert.throws(() => CjsGraph.set(new PolySpecial(), { _type: "PolyHost" }), TypeError);
});

test("reference import errors are loud and specific", () => {
    class StrictRefNode
    {
        name = "";
    }
    CjsSchema.exposure.define({
        name: "StrictRefNode",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    })(StrictRefNode);

    class StrictOther
    {
        name = "";
    }
    CjsSchema.exposure.define({
        name: "StrictOther",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    })(StrictOther);

    class StrictRefHost
    {
        node = null;
        nodes = [];
        others = [];
    }
    CjsSchema.exposure.define({
        name: "StrictRefHost",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "node", type: { kind: "rootRef", className: "StrictRefNode" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "nodes", type: { kind: "list", itemType: "StrictRefNode" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "others", type: { kind: "list", itemType: "StrictOther" }, edit: { read: true, write: true, persist: true } }
        ]
    })(StrictRefHost);

    // An unresolved reference names the missing id.
    assert.throws(() => CjsGraph.from(getRegisteredClassName(StrictRefHost), { nodes: [{ _ref: 99 }] }), /Unresolved _ref: 99/);

    // Duplicate ids never silently rebind identity.
    assert.throws(
        () => CjsGraph.from(getRegisteredClassName(StrictRefHost), { nodes: [{ _id: 1, name: "a" }, { _id: 1, name: "b" }] }),
        /Duplicate _id.*1/
    );

    // A root cannot be constructed from a bare reference.
    assert.throws(() => CjsGraph.from(getRegisteredClassName(StrictRefHost), { _ref: 1 }), TypeError);

    // A reference assigns like a direct instance, so it must answer the member's class.
    assert.throws(() => CjsGraph.from(getRegisteredClassName(StrictRefHost), {
        others: [{ _id: 4, name: "o" }],
        node: { _ref: 4 }
    }), /not assignable to StrictRefNode: holds StrictOther/);

});

// Removed: "keyed list maps accept _ref entries..." - keyed lists: the feature has no Blue counterpart and no production caller, and was dropped with the move to Blue's values engine.

test("list items honor an explicit _type on input", () => {
    class MapChild
    {
        name = "";
        value = 0;
    }
    CjsSchema.exposure.define({
        name: "MapChild",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    })(MapChild);

    class MapChildAlt extends MapChild
    {
    }
    meta.exposureChainTo(MapChild)(MapChildAlt);
    CjsSchema.exposure.define({
        name: "MapChildAlt",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    })(MapChildAlt);

    class MapHost
    {
        children = [];
    }
    CjsSchema.exposure.define({
        name: "MapHost",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "children", type: { kind: "list", itemType: "MapChild" }, edit: { read: true, write: true, persist: true } }
        ]
    })(MapHost);

    const host = new MapHost();
    // A list is read from a list (DictReader ReadList: "Expected a list"); the
    // name-keyed map form was dropped with keyed lists.
    assert.throws(() => CjsGraph.set(host, { children: { a: { value: 1 } } }), TypeError);

    CjsGraph.set(host, { children: [{ _type: "MapChildAlt", name: "c", value: 3 }] });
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
        CjsSchema.exposure.contextual(["camera"])
    );

    const method = CjsSchema.getMethod(ContextualNode, "ApplyTransform");
    assert.equal(method.carbon.method, true);
    assert.equal(method.carbon.contextual, true);
    assert.deepEqual(Array.from(method.carbon.contextTiers), ["camera"]);

    // Rejects an empty tier list.
    assert.throws(() => CjsSchema.exposure.contextual([]), TypeError);
    assert.throws(() => CjsSchema.exposure.contextual(["  "]), TypeError);

    // Runtime validation must accept mangled parameters even when a default
    // expression retains a readable property name. Source lint owns spelling.
    class MinifiedContextual
    {
        ApplyTransform(abc, out = { readableProperty: true }) { return abc; }
    }
    meta.define(MinifiedContextual, { name: "MinifiedContextual" });
    assert.doesNotThrow(() => meta.decorateMethod(MinifiedContextual,
        "ApplyTransform", CjsSchema.exposure.contextual(["camera"])));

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
        () => meta.decorateMethod(ZeroArgContextual, "Tick", CjsSchema.exposure.contextual(["camera"])),
        /must take a context as its first parameter/
    );
});

test("marks CarbonEngineJS-original methods with implementation status", () => {
    class CustomMethodNode
    {
        FoldModifiers()
        {}
    }

    meta.define(CustomMethodNode, { name: "CustomMethodNode", methods: { FoldModifiers: [] } });

    const method = CjsSchema.getMethod(CustomMethodNode, "FoldModifiers");
    // No blue stamp: this method has no Carbon counterpart, which is what makes it ours.
    assert.equal(method?.carbon, undefined);
    assert.equal(method?.impl, undefined);
});





test("type.enum is the same decorator as its schema.* spelling", () => {
    const { CjsSchema } = schema;

    // The migration to @type.* is only safe if both spellings produce the same
    // field metadata, so this compares what each actually attaches rather than
    // asserting they are the same function object.
    class EnumViaSchema
    {
        mode = 0;
    }
    class EnumViaType
    {
        mode = 0;
    }

    const members = Object.freeze({ OFF: 0, ON: 1 });

    EnumViaSchema.EnumMode = members;
    EnumViaType.EnumMode = members;

    meta.decorateField(EnumViaSchema, "mode", schema.type.int32, CjsSchema.enum("EnumMode"));
    meta.decorateField(EnumViaType, "mode", schema.type.int32, schema.type.enum("EnumMode"));
    meta.define(EnumViaSchema, { name: "EnumViaSchema" });
    meta.define(EnumViaType, { name: "EnumViaType" });

    const viaSchema = rowsOf(EnumViaSchema).find(field => field.name === "mode");
    const viaType = rowsOf(EnumViaType).find(field => field.name === "mode");

    assert.equal(viaType.enumType, "EnumMode");
    assert.equal(viaType.enumType, viaSchema.enumType);
});

test("the legacy dictionary writer retains its size warning until it is retired", async () => {
    const CcpLog = await import("../../../src/global/logging/ccpLog.js");
    class SizedNode
    {
        name = "";
    }
    CjsSchema.exposure.define({
        name: "SizedNode",
        fields: [ { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } } ]
    })(SizedNode);
    const node = new SizedNode();
    node.name = "x".repeat(1000);

    const records = [];
    const sink = (channel, type, userData, message) => records.push({ channel, type, message });
    CcpLog.UnregisterLogEcho(CcpLog.LogToDebugger);
    CcpLog.RegisterLogEcho(sink);
    try
    {
        new DictWriter().WriteObject(node, {}, { sizeWarningBytes: 100 });
        assert.equal(records.length, 1);
        assert.equal(records[0].type, CcpLog.LogType.LOGTYPE_WARN);
        assert.match(records[0].message, /GetValues of SizedNode wrote about 0 MB/);

        new DictWriter().WriteObject(node, {}, { sizeWarningBytes: 0 });
        new DictWriter().WriteObject(node, {});
        assert.equal(records.length, 1, "0 turns it off, and a small export stays under the default");
    }
    finally
    {
        CcpLog.UnregisterLogEcho(sink);
        CcpLog.RegisterLogEcho(CcpLog.LogToDebugger);
    }
});

test("nested numeric arrays retain their item type through graph values", () => {
    class NestedIndices { indices = []; }
    meta.define(NestedIndices, { name: "NestedIndices", fields: [
        { name: "indices", exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { read: true, write: true, persist: true },
            type: { kind: "array", itemType: { kind: "array", itemType: "uint32" } } }
    ] });
    const values = { indices: [[1, 2, 3], [], [4, 5, 6]] };
    const object = CjsGraph.from(NestedIndices, values);
    assert.deepEqual(CjsGraph.get(object), values);
    assert.equal(CjsGraph.set(object, values), false);
    assert.deepEqual(CjsGraph.set(object, { indices: [[7, 8, 9]] }), { indices: [[7, 8, 9]] });
    assert.deepEqual(object.indices, [[7, 8, 9]]);
});
