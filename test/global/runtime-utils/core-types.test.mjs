import { CjsGraph } from "../../../src/global/graph/CjsGraph.js";
import { DictWriter } from "../../../src/blue/formats/graph/DictWriter.js";
import "../../../src/blue/values.js";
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
import * as types from "../../../src/blue/schema/types/index.js";
import { exposure as be } from "#be";

const coreTypes = { ...schema, ...types };
const {
    CARBON_TYPE,
    CjsSchema,
    defaultCarbonValue,
    exportCarbonValue,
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
    CjsSchema.define(NestedParam, { name: "NestedParam" });

    class NestedTextureSlot { sourceValue = null; }
    CjsSchema.define(NestedTextureSlot, { name: "NestedTextureSlot", fields: [
        { name: "sourceValue", exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, type: { kind: "rootRef", className: "NestedParam" } }
    ] });
    class NestedRecord { textures = []; }
    CjsSchema.define(NestedRecord, { name: "NestedRecord", fields: [
        { name: "textures", exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, type: { kind: "list", itemType: "NestedTextureSlot" } }
    ] });
    class NestedHolder {}
    CjsSchema.defineField(NestedHolder, "records", "type", { kind: "list", itemType: "NestedRecord" });
    CjsSchema.defineField(NestedHolder, "params", "type", { kind: "list", itemType: "NestedParam" });
    CjsSchema.defineField(NestedHolder, "records", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(NestedHolder, "params", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.define(NestedHolder, { name: "NestedHolder" });

    const holder = new NestedHolder();
    const a = CjsSchema.from(CjsSchema.getClassName(NestedParam), { name: "a" });
    const b = CjsSchema.from(CjsSchema.getClassName(NestedParam), { name: "b" });
    holder.records = [ { textures: [ { sourceValue: a } ] }, { textures: [ { sourceValue: b } ] } ];
    holder.params = [ b, a ];

    const clone = CjsSchema.from(CjsSchema.getClassName(NestedHolder), CjsSchema.getValues(holder, {}, { refs: true, typeTags: true, roundTrip: true }));
    const [ ca, cb ] = [ clone.records[0].textures[0].sourceValue, clone.records[1].textures[0].sourceValue ];
    assert.equal(ca instanceof NestedParam, true);
    assert.equal(ca.name, "a");
    assert.notEqual(ca, a);
    assert.equal(clone.params[0], cb, "the list shares the record's object");
    assert.equal(clone.params[1], ca);

    // A forward alias inside a record fills in at the end of the read.
    const forward = CjsSchema.from(CjsSchema.getClassName(NestedHolder), {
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
    CjsSchema.define(BaseItem, { name: "CloneBaseItem" });
    class DerivedItem extends BaseItem {}
    CjsSchema.defineField(DerivedItem, "extra", "type", { kind: "string" });
    CjsSchema.defineField(DerivedItem, "extra", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(DerivedItem, "extra", "edit", { read: true, write: true, persist: true });
    CjsSchema.define(DerivedItem, { name: "CloneDerivedItem" });
    CjsSchema.meta.exposureChainTo(BaseItem)(DerivedItem);

    class Owner {}
    CjsSchema.defineField(Owner, "view", "type", { kind: "rootRef", className: "CloneBaseItem" });
    CjsSchema.defineField(Owner, "view", "exposure", { macro: "MAP_ATTRIBUTE", flags: 1 });
    CjsSchema.defineField(Owner, "view", "edit", { read: true });
    CjsSchema.defineField(Owner, "item", "type", { kind: "rootRef", className: "CloneBaseItem" });
    CjsSchema.defineField(Owner, "item", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(Owner, "item", "edit", { read: true, write: true, persist: true });
    CjsSchema.define(Owner, { name: "CloneOwner" });

    const owner = new Owner();
    owner.item = CjsSchema.from(CjsSchema.getClassName(DerivedItem), { name: "a", extra: "b" });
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
    CjsSchema.define(EmptyModel, { name: "EmptyModel" });
    class HolderModel {}
    CjsSchema.defineField(HolderModel, "items", "type", { kind: "list", itemType: "EmptyModel" });
    CjsSchema.defineField(HolderModel, "items", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(HolderModel, "items", "edit", { read: true, write: true, persist: true });
    CjsSchema.define(HolderModel, { name: "HolderModel" });

    const holder = new HolderModel();
    holder.items = [ new EmptyModel(), new EmptyModel() ];
    assert.deepEqual(CjsSchema.getValues(new EmptyModel()), {});
    assert.deepEqual(CjsSchema.getValues(holder), { items: [ {}, {} ] });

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
    CjsSchema.define(BucketModel, { name: "BucketModel" });

    const children = CjsSchema.getSchema(BucketModel).children.map(child => child.name);
    assert.deepEqual(children.sort(), ["bindings", "items", "loose"]);
});

test("EnumerateChildren walks are cycle-safe and GetResources visits every model", () => {
    class GraphResource { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; }
    CjsSchema.define(GraphResource, { name: "CoreTypesGraphResource" });
    class GraphModel {}
    for (const field of ["_geometryRes", "_textureRes", "_sharedRes"])
    {
        CjsSchema.decorateField(GraphModel, field, schema.type.resource(GraphResource));
    }
    CjsSchema.defineField(GraphModel, "children", "type", { kind: "array", itemType: "GraphModel" });
    CjsSchema.defineField(GraphModel, "children", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(GraphModel, "children", "edit", { read: true, write: true, persist: true });
    CjsSchema.defineField(GraphModel, "peer", "type", { kind: "rootRef", className: "GraphModel" });
    CjsSchema.defineField(GraphModel, "peer", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(GraphModel, "peer", "edit", { read: true, write: true, persist: true });
    CjsSchema.define(GraphModel, { name: "GraphModel" });

    const root = new GraphModel();
    const branch = new GraphModel();
    const leaf = new GraphModel();
    root.children = [branch];
    branch.children = [leaf];
    leaf.peer = root;

    assert.deepEqual(preorder(root), [root, branch, leaf]);

    // Runtime resource declarations must not suppress descendants; shared
    // dependencies are collected once, in Carbon's stack-walk order.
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
    CjsSchema.define(DemoNode, {
        name: "DemoNode",
        alias: "LegacyDemoNode"
    });
    CjsSchema.defineEnum(DemoEnum, {
        name: "DemoEnum",
        members: [{ name: "A", value: 1 }]
    });

    assert.equal(CjsSchema.getConstructor("LegacyDemoNode"), DemoNode);
    assert.equal(CjsSchema.getField(DemoNode, "name").type.kind, "string");
    assert.equal(CjsSchema.getEnum(DemoEnum).name, "DemoEnum");

    class InvalidPurpose {}
    assert.throws(
        () => CjsSchema.define(InvalidPurpose, { name: "InvalidPurpose", purpose: "Retired option." }),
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

test("schema.hideInherited removes inherited fields only from the schema surface", () => {
    class HideBase
    {
        visible = "visible-default";
        hidden = "hidden-default";
        secondHidden = "second-default";

        get hiddenValue()
        {
            return this.hidden;
        }
    }

    class HideChild extends HideBase
    {
        own = "own-default";
    }

    CjsSchema.be.define(HideBase, {
        name: "HideBase",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "visible", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "hidden", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "secondHidden", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    });
    CjsSchema.hideInherited(["hidden"])(HideChild, {
        kind: "class",
        metadata: Object.create(null)
    });
    CjsSchema.be.define(HideChild, {
        name: "HideChild",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "own", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    });
    CjsSchema.meta.exposureChainTo(HideBase)(HideChild);

    // Hidden declared keys are skipped; unknown keys fail the graph values contract.
    assert.equal(CjsSchema.from(CjsSchema.getClassName(HideChild), { hidden: "hidden-loaded" }).hidden, "hidden-default");
    assert.throws(() => CjsSchema.from(CjsSchema.getClassName(HideChild), { unknown: "rejected" }), /Unknown graph member: HideChild.unknown/);

    const child = CjsSchema.from(CjsSchema.getClassName(HideChild), {
        visible: "visible-loaded",
        secondHidden: "second-loaded",
        own: "own-loaded"
    });

    assert.equal(child.hidden, "hidden-default");
    assert.equal(child.hiddenValue, "hidden-default");
    assert.equal(Object.hasOwn(child, "hidden"), true);
    assert.equal(Object.hasOwn(child, "unknown"), false);
    assert.equal(child instanceof HideChild, true);
    assert.equal(child instanceof HideBase, true);
    assert.equal(Object.getPrototypeOf(HideChild.prototype), HideBase.prototype);
    const hiddenBefore = child.hidden;
    assert.equal(CjsGraph.set(child, { hidden: "graph-skipped" }), false);
    assert.equal(child.hidden, hiddenBefore);
    CjsSchema.setValues(child, { hidden: "still-skipped" });
    assert.equal(child.hidden, hiddenBefore, "a hidden key is skipped");

    for (const options of [
        {},
        { persistOnly: true },
        { typeTags: true },
        { refs: true },
        { refs: true, typeTags: true }
    ])
    {
        assert.equal(Object.hasOwn(CjsSchema.getValues(child, {}, options), "hidden"), false);
    }

    assert.deepEqual(
        CjsSchema.getSchema(HideChild).fields.map(field => field.name),
        ["visible", "secondHidden", "own"]
    );
    assert.equal(CjsSchema.getField(HideBase, "hidden").type.kind, "string");
    assert.equal(CjsSchema.getField(HideChild, "hidden"), null);
    assert.equal(CjsSchema.isFieldHidden(HideChild, "hidden"), true);

    class HideGrandchild extends HideChild
    {
        hidden = "grandchild-hidden";
        extra = "extra-default";
    }

    CjsSchema.hideInherited(["secondHidden"])(HideGrandchild, {
        kind: "class",
        metadata: Object.create(null)
    });
    CjsSchema.be.define(HideGrandchild, {
        name: "HideGrandchild",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "hidden", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "extra", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    });
    CjsSchema.meta.exposureChainTo(HideChild)(HideGrandchild);

    // There is no unhide: re-declaring "hidden" does not expose it again, so
    // both hidden names are skipped on the grandchild.
    const fresh = new HideGrandchild();
    assert.equal(CjsSchema.from(CjsSchema.getClassName(HideGrandchild), { hidden: "cannot-unhide" }).hidden, fresh.hidden);
    assert.equal(CjsSchema.from(CjsSchema.getClassName(HideGrandchild), { secondHidden: "also-hidden" }).secondHidden, fresh.secondHidden);
    const grandchild = CjsSchema.from(CjsSchema.getClassName(HideGrandchild), { extra: "extra-loaded" });

    assert.equal(grandchild.hidden, "grandchild-hidden");
    assert.equal(grandchild.secondHidden, "second-default");
    assert.equal(grandchild.extra, "extra-loaded");
    assert.deepEqual(
        CjsSchema.getSchema(HideGrandchild).fields.map(field => field.name),
        ["visible", "own", "extra"]
    );
});

test("schema.hideInherited registers through Stage-3 metadata and rejects typos", () => {
    class Stage3HideBase
    {
        visible = "visible";
        hidden = "hidden";
    }

    const baseMetadata = Object.create(null);
    const decorateField = (name, decorator) =>
    {
        decorator(undefined, {
            kind: "field",
            name,
            metadata: baseMetadata,
            addInitializer()
            {}
        });
    };

    decorateField("visible", schema.type.string);
    decorateField("visible", be.mapAttribute(be.PERSIST));
    decorateField("hidden", schema.type.string);
    decorateField("hidden", be.mapAttribute(be.PERSIST));
    CjsSchema.meta.define({ name: "Stage3HideBase" })(Stage3HideBase, {
        kind: "class",
        metadata: baseMetadata
    });

    class Stage3HideChild extends Stage3HideBase {}
    const childMetadata = Object.create(baseMetadata);
    CjsSchema.hideInherited(["hidden"])(Stage3HideChild, {
        kind: "class",
        metadata: childMetadata
    });
    CjsSchema.meta.define({ name: "Stage3HideChild" })(Stage3HideChild, {
        kind: "class",
        metadata: childMetadata
    });
    CjsSchema.meta.exposureChainTo(Stage3HideBase)(Stage3HideChild);

    assert.deepEqual(
        CjsSchema.getSchema(Stage3HideChild).fields.map(field => field.name),
        ["visible"]
    );
    assert.deepEqual(CjsSchema.getValues(new Stage3HideChild()), { visible: "visible" });

    class Stage3TypoChild extends Stage3HideBase {}
    assert.throws(
        () => CjsSchema.hideInherited(["missingField"])(Stage3TypoChild, {
            kind: "class",
            metadata: Object.create(baseMetadata)
        }),
        /parent schema does not expose that field/
    );
    assert.throws(() => CjsSchema.hideInherited([]), /non-empty array/);
});

test("schema constructor registration keeps the first name until explicit deletion", () => {
    class FirstConstructor {}
    class ReplacementConstructor {}

    assert.equal(CjsSchema.getConstructor("DirectConstructorMapTest"), null);
    assert.equal(CjsSchema.setConstructor(" DirectConstructorMapTest ", FirstConstructor), CjsSchema);
    assert.equal(CjsSchema.getConstructor("DirectConstructorMapTest"), FirstConstructor);

    CjsSchema.setConstructor("DirectConstructorMapTest", ReplacementConstructor);
    assert.equal(CjsSchema.getConstructor("DirectConstructorMapTest"), FirstConstructor);
    assert.equal(CjsSchema.deleteConstructor("DirectConstructorMapTest"), true);
    CjsSchema.setConstructor("DirectConstructorMapTest", ReplacementConstructor);
    assert.equal(CjsSchema.getConstructor("DirectConstructorMapTest"), ReplacementConstructor);
    assert.throws(() => CjsSchema.setConstructor("", FirstConstructor), /non-empty name/);
    assert.throws(() => CjsSchema.setConstructor("InvalidConstructorMapTest", {}), /must be a function/);
});

test("registers Carbon method provenance and implementation metadata", () => {
    class MethodNode
    {
        Reset()
        {}

        GpuOnly()
        {}
    }

    CjsSchema.define(MethodNode, { name: "MethodNode" });
    CjsSchema.decorateMethod(
        MethodNode,
        "Reset",
        CjsSchema.be.method
    );
    CjsSchema.decorateMethod(
        MethodNode,
        "GpuOnly",
        CjsSchema.be.method,
        CjsSchema.meta.note("requires a native graphics boundary")
    );

    const reset = CjsSchema.getMethod(MethodNode, "Reset");
    assert.equal(reset.carbon.method, true);
    assert.equal(reset.impl, undefined);
    assert.equal(Object.hasOwn(CjsSchema.meta, "reason"), false, "reason decorators are retired");
    // Status-only markers are JSDoc tags (decorator-upgrade.md § 00, 2026-10-30).
    for (const name of [ "implemented", "adapted", "notImplemented", "notSupported", "renamed", "cjs" ])
        assert.equal(Object.hasOwn(CjsSchema.meta, name), false, `meta.${name} is a JSDoc tag`);

    const gpuOnly = CjsSchema.getMethod(MethodNode, "GpuOnly");
    assert.equal(gpuOnly.carbon.method, true);
    assert.equal(gpuOnly.impl.status, undefined);
    assert.equal(gpuOnly.impl.note, "requires a native graphics boundary");

    const exported = CjsSchema.getSchema(MethodNode);
    assert.deepEqual(exported.methods.map(method => method.name), ["Reset", "GpuOnly"]);
});

test("renamed Carbon method provenance is a JSDoc tag, not a decorator", () => {
    // `@renamed Original reason` (decorator-upgrade.md § 00); lint-native-method-parity reads it from source.
    assert.equal(Object.hasOwn(CjsSchema.meta, "renamed"), false);
});

test("registers component metadata and reads vector swizzles", () => {
    class PackedNode {}

    CjsSchema.decorateField(
        PackedNode,
        "shipData",
        schema.type.vec4,
        CjsSchema.meta.ui.components({
            x: { name: "boosterGlowIntensity" },
            y: { name: "activationStrength" },
            z: { name: "dirtLevel" },
            w: { name: "boundingSphereRadius" },
            xyz: { name: "shipVisibleState" }
        })
    );
    CjsSchema.define(PackedNode, { name: "PackedNode" });

    const field = CjsSchema.getField(PackedNode, "shipData");
    assert.equal(field.components.x.name, "boosterGlowIntensity");
    assert.equal(field.components.xyz.name, "shipVisibleState");

    const values = new Float32Array([2, 3, 5, 7]);
    assert.equal(CjsSchema.meta.ui.components.get(values, "x"), 2);
    assert.deepEqual(CjsSchema.meta.ui.components.get(values, "rgb"), [2, 3, 5]);

    CjsSchema.meta.ui.components.set(values, "yw", [11, 13]);
    assert.deepEqual(Array.from(values), [2, 11, 5, 13]);
});

test("exposes canonical model descriptors", () => {
    class DescriptorNode {}

    CjsSchema.decorateField(DescriptorNode, "child", schema.type.rootRef("DescriptorChild"));
    CjsSchema.decorateField(DescriptorNode, "payload", schema.type.rawStruct("NativePayload"));
    CjsSchema.define(DescriptorNode, { name: "DescriptorNode" });

    assert.equal(CARBON_TYPE.ROOT_REF, "rootRef");
    assert.equal(CARBON_TYPE.MODEL, undefined);
    assert.equal(CARBON_TYPE.OBJECT_REF, undefined);
    assert.deepEqual(CjsSchema.getField(DescriptorNode, "child").type, {
        kind: "rootRef",
        className: "DescriptorChild"
    });
    assert.deepEqual(CjsSchema.getField(DescriptorNode, "payload").type, {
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
    CjsSchema.be.method(StaticMethodNode.Rasterize, context);
    assert.deepEqual(initializers, []);

    CjsSchema.meta.define({
        name: "StaticMethodNode"
    })(StaticMethodNode, { kind: "class", metadata });

    const rasterize = CjsSchema.getMethod(StaticMethodNode, "Rasterize");
    assert.equal(rasterize.carbon.method, true);
    assert.equal(CjsSchema.getMethod(Function, "Rasterize"), null);
});

test("defines a complete hydratable schema from a manual JSON declaration", () => {
    class ManualSchemaNode
    {
        value = 0;
    }

    CjsSchema.define(ManualSchemaNode, {
        name: "ManualSchemaNode",
        alias: "LegacyManualSchemaNode",
        fields: [{
            name: "value",
            type: { kind: "float32" },
            exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { read: true, write: true, persist: true }
        }]
    });

    const node = CjsSchema.from(CjsSchema.getClassName(ManualSchemaNode), { value: 1.25 });
    const schema = CjsSchema.getSchema(ManualSchemaNode);

    assert.equal(CjsSchema.getConstructor("LegacyManualSchemaNode"), ManualSchemaNode);
    assert.equal(schema.className, "ManualSchemaNode");
    assert.deepEqual(schema.aliases, ["LegacyManualSchemaNode"]);
    assert.deepEqual(schema.fields, [{
        name: "value",
        type: { kind: "float32" },
        exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { read: true, write: true, persist: true }
    }]);
    assert.deepEqual(CjsSchema.getValues(node), { value: 1.25 });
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
    CjsSchema.define(SchemaChild, { name: "SchemaChild" });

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
    CjsSchema.defineField(SchemaNode, "uiLocked", "jessica", { readOnly: true });
    CjsSchema.defineField(SchemaNode, "name", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(SchemaNode, "child", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(SchemaNode, "children", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(SchemaNode, "uiLocked", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.define(SchemaNode, { name: "SchemaNode" });

    const node = new SchemaNode();
    CjsSchema.setValues(node, {
        name: "root",
        position: [1, 2, 3],
        child: { label: "one" },
        children: [{ label: "two" }],
        computed: 42,
        uiLocked: "changed"
    }, { markDirty: false });

    assert.deepEqual(Array.from(node.position), [1, 2, 3]);
    assert.equal(node.child instanceof SchemaChild, true);
    assert.equal(node.children[0] instanceof SchemaChild, true);
    assert.equal(node.computed, 7);
    assert.equal(node.uiLocked, "changed");
    assert.deepEqual(CjsSchema.getValues(node), {
        name: "root",
        position: [1, 2, 3],
        child: { label: "one" },
        children: [{ label: "two" }],
        computed: 7,
        uiLocked: "changed"
    });

    const source = {};
    (ensureRuntimeState(node).dirty = false);
    CjsSchema.setValues(node, { position: [4, 5, 6] }, { source, skipUpdate: true });
    assert.equal(node.__state.dirty, true);

    (ensureRuntimeState(node).dirty = false);
    CjsSchema.setValues(node, { position: [4, 5, 6] }, { source, skipUpdate: true });
    assert.equal((getRuntimeState(node)?.dirty === true), false, "an equal write does not mark dirty or notify");

    CjsSchema.setValues(node, { position: [7, 8, 9] }, { notify: false, source, skipUpdate: true });
    assert.equal(node.__state.dirty, true);

    (ensureRuntimeState(node).dirty = false);
    CjsSchema.setValues(node, { name: "renamed" }, { source, skipUpdate: true });
    assert.equal(node.__state.dirty, true);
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
    CjsSchema.define(CanonicalChild, { name: "CanonicalChild" });
    CjsSchema.defineField(CanonicalParent, "child", "type", { kind: "rootRef", className: "CanonicalChild" });
    CjsSchema.defineField(CanonicalParent, "children", "type", {
        kind: "list",
        itemType: { kind: "rootRef", className: "CanonicalChild" }
    });
    class NativePayload { native = 0; }
    CjsSchema.define(NativePayload, { name: "NativePayload", fields: [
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
    CjsSchema.define(CanonicalParent, { name: "CanonicalParent" });

    const parent = CjsSchema.from(CjsSchema.getClassName(CanonicalParent), {
        child: { label: "one" },
        children: [{ label: "two" }],
        payload: { native: 7 }
    });
    // A typed member does not keep a plain object: it builds its class, and a
    // key that class does not declare is rejected.
    assert.throws(() => CjsSchema.from(CjsSchema.getClassName(CanonicalParent), { reference: { name: "root" } }), /Unknown graph member: IRoot.name/);
    const unknownReference = CjsSchema.from(CjsSchema.getClassName(CanonicalParent), { reference: {} }).reference;
    assert.notEqual(Object.getPrototypeOf(unknownReference), Object.prototype, "the reference is built, not kept plain");
    assert.equal(Object.hasOwn(unknownReference, "name"), false);
    const existingChild = CjsSchema.from(CjsSchema.getClassName(CanonicalChild), { label: "existing" });
    const referencingParent = CjsSchema.from(CjsSchema.getClassName(CanonicalParent), {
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
    assert.equal(CjsSchema.getClassName(parent.payload.constructor), "NativePayload");
    assert.deepEqual(CjsSchema.getValues(parent), {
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
    CjsSchema.define(ValueStruct, { name: "ValueStruct" });
    CjsSchema.defineField(StructOwner, "data", "type", { kind: "root", className: "ValueStruct" });
    CjsSchema.defineField(StructOwner, "data", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.define(StructOwner, { name: "StructOwner" });

    const owner = new StructOwner();
    const data = owner.data;
    const position = data.position;
    const incoming = CjsSchema.from(CjsSchema.getClassName(ValueStruct), { position: [1, 2, 3], radius: 4 });

    CjsSchema.setValues(owner, { data: incoming }, { skipUpdate: true });

    assert.equal(owner.data, data);
    assert.notEqual(owner.data, incoming);
    assert.equal(owner.data.position, position);
    assert.deepEqual(Array.from(owner.data.position), [1, 2, 3]);
    assert.equal(owner.data.radius, 4);

    incoming.position[0] = 99;
    incoming.radius = 100;
    assert.deepEqual(Array.from(owner.data.position), [1, 2, 3]);
    assert.equal(owner.data.radius, 4);

    CjsSchema.setValues(owner, { data: { position: [5, 6, 7], radius: 8 } }, { skipUpdate: true });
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
    CjsSchema.define(ListedChild, { name: "ListedChild" });
    CjsSchema.defineField(ListedParent, "children", "type", { kind: "list", itemType: "ListedChild" });
    CjsSchema.defineField(ListedParent, "children", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.define(ListedParent, { name: "ListedParent" });

    const parent = CjsSchema.from(CjsSchema.getClassName(ListedParent), { children: [{ label: "nested" }] });
    assert.equal(parent.children[0] instanceof ListedChild, true);
    assert.deepEqual(CjsSchema.getValues(parent), { children: [{ label: "nested" }] });
});

test("construction ignores typed-only lists without exposure", () => {
    class UnknownListNode
    {
        items = [];
    }

    CjsSchema.defineField(UnknownListNode, "items", "type", { kind: "list", itemType: "unknown" });
    CjsSchema.define(UnknownListNode, { name: "UnknownListNode" });

    const node = CjsSchema.from(CjsSchema.getClassName(UnknownListNode), { items: [{ value: 7 }] });
    assert.deepEqual(node.items, []);
});

test("GetValues export options control persistence, type tags and refs", () => {
    class ExportChild
    {
        name = "";
        value = 0;
    }
    CjsSchema.be.define(ExportChild, {
        name: "ExportChild",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    class ExportChildSpecial extends ExportChild
    {
    }
    CjsSchema.be.define(ExportChildSpecial, {
        name: "ExportChildSpecial",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    });
    CjsSchema.meta.exposureChainTo(ExportChild)(ExportChildSpecial);

    class ExportRoot
    {
        name = "";
        runtimeFlag = false;
        child = null;
        children = [];
    }
    CjsSchema.be.define(ExportRoot, {
        name: "ExportRoot",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 3 }, name: "runtimeFlag", type: { kind: "boolean" }, edit: { read: true, write: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 17 }, name: "child", type: { kind: "rootRef", className: "ExportChild" }, edit: { read: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 17 }, name: "children", type: { kind: "list", itemType: "ExportChild" }, edit: { read: true, persist: true } }
        ]
    });

    const shared = CjsSchema.from(CjsSchema.getClassName(ExportChild), { name: "shared", value: 1 });
    const special = CjsSchema.from(CjsSchema.getClassName(ExportChildSpecial), { name: "special", value: 2 });
    const root = new ExportRoot();
    root.name = "root";
    root.runtimeFlag = true;
    root.child = shared;
    root.children = [shared, special];

    // refs: false is the explicit flat copy: a shared object is written at
    // every reference.
    assert.deepEqual(CjsSchema.getValues(root, {}, { refs: false }), {
        name: "root",
        runtimeFlag: true,
        child: { name: "shared", value: 1 },
        children: [{ name: "shared", value: 1 }, { name: "special", value: 2 }]
    });

    const persisted = CjsSchema.getValues(root, {}, { persistOnly: true });
    assert.equal("runtimeFlag" in persisted, false);
    assert.equal(persisted.name, "root");

    const tagged = CjsSchema.getValues(root, {}, { typeTags: true });
    assert.equal(tagged._type, "ExportRoot");
    assert.equal(tagged.child._type, undefined);
    assert.equal(tagged.children[0]._type, undefined);
    assert.equal(tagged.children[1]._type, "ExportChildSpecial");

    const forced = CjsSchema.getValues(root, {}, { forceTypeTags: true });
    assert.equal(forced.child._type, "ExportChild");
    assert.equal(forced.children[1]._type, "ExportChildSpecial");

    const withRefs = CjsSchema.getValues(root, {}, { refs: true });
    assert.equal(withRefs.child._id, 1);
    assert.deepEqual(withRefs.children[0], { _ref: 1 });
    assert.equal(withRefs.children[1]._id, undefined);

    // Anchoring is the default, as YamlWriter's is: shared identity survives a
    // round trip unless the caller asks for a flat copy.
    assert.deepEqual(CjsSchema.getValues(root), withRefs);
    const reloaded = CjsSchema.from("ExportRoot", CjsSchema.getValues(root));
    assert.equal(reloaded.child, reloaded.children[0], "the shared child is one object after reload");
    const copied = new ExportRoot();
    CjsSchema.copy(copied, root);
    assert.equal(copied.child, copied.children[0], "copy keeps the sharing too");

    // forceIDs and keyedLists are dropped: Blue's writers have neither, and
    // nothing in production asked for them.

    const cyclic = new ExportRoot();
    cyclic.name = "cycle";
    cyclic.child = cyclic;
    assert.throws(() => CjsSchema.getValues(cyclic, {}, { refs: true }), /not assignable to ExportChild/, "a cycle cannot violate its declared child type");

});

test("imports _ref identity: shared children, cycles, self and forward references", () => {
    class RefNode
    {
        name = "";
        next = null;
        items = [];
    }
    CjsSchema.be.define(RefNode, {
        name: "RefNode",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "next", type: { kind: "rootRef", className: "RefNode" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "items", type: { kind: "list", itemType: "RefNode" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    // Shared child identity survives a JSON round trip without duplication.
    const shared = CjsSchema.from(CjsSchema.getClassName(RefNode), { name: "shared" });
    const root = new RefNode();
    root.name = "root";
    root.next = shared;
    root.items = [shared, CjsSchema.from(CjsSchema.getClassName(RefNode), { name: "solo" })];

    const values = JSON.parse(JSON.stringify(CjsSchema.getValues(root, {}, { refs: true, typeTags: true })));
    const hydrated = CjsSchema.from(CjsSchema.getClassName(RefNode), values);
    assert.equal(hydrated.next instanceof RefNode, true);
    assert.equal(hydrated.next.name, "shared");
    assert.equal(hydrated.items[0], hydrated.next);
    assert.equal(hydrated.items[1].name, "solo");
    assert.deepEqual(CjsSchema.getValues(hydrated), CjsSchema.getValues(root));

    // A cycle round-trips to the same instance without recursion failure.
    const cyclic = new RefNode();
    cyclic.name = "cycle";
    cyclic.next = cyclic;
    const cycled = CjsSchema.from(CjsSchema.getClassName(RefNode), JSON.parse(JSON.stringify(CjsSchema.getValues(cyclic, {}, { refs: true }))));
    assert.equal(cycled.next, cycled);

    // Forward references resolve during the owning operation's finalize pass.
    const forward = CjsSchema.from(CjsSchema.getClassName(RefNode), {
        name: "root",
        items: [{ _ref: 7 }, { _id: 7, name: "late" }]
    });
    assert.equal(forward.items[0], forward.items[1]);
    assert.equal(forward.items[0].name, "late");

    // SetValues shares the same identity table, including self-references.
    const target = new RefNode();
    CjsSchema.setValues(target, { _id: 3, name: "self", next: { _ref: 3 } });
    assert.equal(target.next, target);
});

test("from and singular imports honor polymorphic _type", () => {
    class PolyBase
    {
        name = "";
    }
    CjsSchema.be.define(PolyBase, {
        name: "PolyBase",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    class PolySpecial extends PolyBase
    {
        extra = 0;
    }
    CjsSchema.be.define(PolySpecial, {
        name: "PolySpecial",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "extra", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    });
    CjsSchema.meta.exposureChainTo(PolyBase)(PolySpecial);

    class PolyHost
    {
        child = null;
    }
    CjsSchema.be.define(PolyHost, {
        name: "PolyHost",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "child", type: { kind: "rootRef", className: "PolyBase" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    // A singular field constructs the concrete subtype named by _type.
    const host = CjsSchema.from(CjsSchema.getClassName(PolyHost), { child: { _type: "PolySpecial", name: "s", extra: 2 } });
    assert.equal(host.child instanceof PolySpecial, true);
    assert.equal(host.child.extra, 2);

    // Root dispatch constructs the concrete subclass.
    const dispatched = CjsSchema.from(CjsSchema.getClassName(PolyBase), { _type: "PolySpecial", name: "d" });
    assert.equal(dispatched instanceof PolySpecial, true);

    // A typeTags export reimports concretely (no base-type downgrade).
    const round = CjsSchema.from(CjsSchema.getClassName(PolyHost), JSON.parse(JSON.stringify(CjsSchema.getValues(host, {}, { typeTags: true }))));
    assert.equal(round.child instanceof PolySpecial, true);
    assert.equal(round.child.extra, 2);

    // Base-class values may apply to a derived target.
    assert.equal(CjsSchema.setValues(new PolySpecial(), { _type: "PolyBase", name: "x" }) instanceof Set, true);

    // The shared factory dispatches the authored root type, including an unrelated class.
    assert.equal(CjsSchema.from(CjsSchema.getClassName(PolySpecial), { _type: "PolyHost" }) instanceof PolyHost, true);
    assert.throws(() => CjsSchema.from(CjsSchema.getClassName(PolyBase), { _type: "NoSuchRegisteredClass" }), TypeError);
    assert.throws(() => CjsSchema.setValues(new PolySpecial(), { _type: "PolyHost" }), TypeError);
});

test("reference import errors are loud and specific", () => {
    class StrictRefNode
    {
        name = "";
    }
    CjsSchema.be.define(StrictRefNode, {
        name: "StrictRefNode",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    class StrictOther
    {
        name = "";
    }
    CjsSchema.be.define(StrictOther, {
        name: "StrictOther",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    class StrictRefHost
    {
        node = null;
        nodes = [];
        others = [];
    }
    CjsSchema.be.define(StrictRefHost, {
        name: "StrictRefHost",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "node", type: { kind: "rootRef", className: "StrictRefNode" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "nodes", type: { kind: "list", itemType: "StrictRefNode" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "others", type: { kind: "list", itemType: "StrictOther" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    // An unresolved reference names the missing id.
    assert.throws(() => CjsSchema.from(CjsSchema.getClassName(StrictRefHost), { nodes: [{ _ref: 99 }] }), /Unresolved _ref: 99/);

    // Duplicate ids never silently rebind identity.
    assert.throws(
        () => CjsSchema.from(CjsSchema.getClassName(StrictRefHost), { nodes: [{ _id: 1, name: "a" }, { _id: 1, name: "b" }] }),
        /Duplicate _id.*1/
    );

    // A root cannot be constructed from a bare reference.
    assert.throws(() => CjsSchema.from(CjsSchema.getClassName(StrictRefHost), { _ref: 1 }), TypeError);

    // A reference assigns like a direct instance: Carbon contracts may be
    // declared through interface names with no runtime inheritance, so a
    // resolved reference is not constrained by the declared field class.
    const crossTyped = CjsSchema.from(CjsSchema.getClassName(StrictRefHost), {
        others: [{ _id: 4, name: "o" }],
        node: { _ref: 4 }
    });
    assert.equal(crossTyped.node, crossTyped.others[0]);

});

// Removed: "keyed list maps accept _ref entries..." - keyed lists: the feature has no Blue counterpart and no production caller, and was dropped with the move to Blue's values engine (docs research/blue-values-engine.md).

test("list items honor an explicit _type on input", () => {
    class MapChild
    {
        name = "";
        value = 0;
    }
    CjsSchema.be.define(MapChild, {
        name: "MapChild",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    class MapChildAlt extends MapChild
    {
    }
    CjsSchema.be.define(MapChildAlt, {
        name: "MapChildAlt",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } },
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "value", type: { kind: "float32" }, edit: { read: true, write: true, persist: true } }
        ]
    });
    CjsSchema.meta.exposureChainTo(MapChild)(MapChildAlt);

    class MapHost
    {
        children = [];
    }
    CjsSchema.be.define(MapHost, {
        name: "MapHost",
        fields: [
            { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "children", type: { kind: "list", itemType: "MapChild" }, edit: { read: true, write: true, persist: true } }
        ]
    });

    const host = new MapHost();
    // A list is read from a list (DictReader ReadList: "Expected a list"); the
    // name-keyed map form was dropped with keyed lists.
    assert.throws(() => CjsSchema.setValues(host, { children: { a: { value: 1 } } }), TypeError);

    CjsSchema.setValues(host, { children: [{ _type: "MapChildAlt", name: "c", value: 3 }] });
    assert.equal(host.children.length, 1);
    assert.equal(host.children[0] instanceof MapChildAlt, true);
    assert.equal(host.children[0].name, "c");
    assert.equal(Array.isArray(host.children), true);
});

// Removed: "enum-backed fields validate on set and translate on export..." - enum member names on import, enumFormat on export and membership validation: Carbon's readers read enum members as integers (DictReader ReadValue). the feature has no Blue counterpart and no production caller, and was dropped with the move to Blue's values engine (docs research/blue-values-engine.md).

test("records carbon.contextual tier provenance", () => {
    class ContextualNode
    {
        ApplyTransform(context, transform)
        {}
    }

    CjsSchema.define(ContextualNode, { name: "ContextualNode" });
    CjsSchema.decorateMethod(
        ContextualNode,
        "ApplyTransform",
        CjsSchema.be.contextual(["camera"])
    );

    const method = CjsSchema.getMethod(ContextualNode, "ApplyTransform");
    assert.equal(method.carbon.method, true);
    assert.equal(method.carbon.contextual, true);
    assert.deepEqual(Array.from(method.carbon.contextTiers), ["camera"]);

    // Rejects an empty tier list.
    assert.throws(() => CjsSchema.be.contextual([]), TypeError);
    assert.throws(() => CjsSchema.be.contextual(["  "]), TypeError);

    // Runtime validation must accept mangled parameters even when a default
    // expression retains a readable property name. Source lint owns spelling.
    class MinifiedContextual
    {
        ApplyTransform(abc, out = { readableProperty: true }) { return abc; }
    }
    CjsSchema.define(MinifiedContextual, { name: "MinifiedContextual" });
    assert.doesNotThrow(() => CjsSchema.decorateMethod(MinifiedContextual,
        "ApplyTransform", CjsSchema.be.contextual(["camera"])));

    class ZeroArgContextual
    {
        Tick()
        {}
    }
    CjsSchema.define(ZeroArgContextual, { name: "ZeroArgContextual" });
    // ARITY, not naming: a method taking nothing cannot have been given a
    // context, and `fn.length` survives minification where parameter NAMES do
    // not. Source lint, rather than runtime reflection, checks parameter names.
    assert.throws(
        () => CjsSchema.decorateMethod(ZeroArgContextual, "Tick", CjsSchema.be.contextual(["camera"])),
        /must take a context as its first parameter/
    );
});

test("marks CarbonEngineJS-original methods with implementation status", () => {
    class CustomMethodNode
    {
        FoldModifiers()
        {}
    }

    CjsSchema.define(CustomMethodNode, { name: "CustomMethodNode", methods: { FoldModifiers: [] } });

    const method = CjsSchema.getMethod(CustomMethodNode, "FoldModifiers");
    // No blue stamp: this method has no Carbon counterpart, which is what makes it ours.
    assert.equal(method?.carbon, undefined);
    assert.equal(method?.impl, undefined);
});





test("type.enum and type.hideInherited are the same decorators as their schema.* spellings", () => {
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

    CjsSchema.decorateField(EnumViaSchema, "mode", schema.type.int32, CjsSchema.enum("EnumMode"));
    CjsSchema.decorateField(EnumViaType, "mode", schema.type.int32, schema.type.enum("EnumMode"));
    CjsSchema.define(EnumViaSchema, { name: "EnumViaSchema" });
    CjsSchema.define(EnumViaType, { name: "EnumViaType" });

    const viaSchema = CjsSchema.getSchema(EnumViaSchema).fields.find(field => field.name === "mode");
    const viaType = CjsSchema.getSchema(EnumViaType).fields.find(field => field.name === "mode");

    assert.equal(viaType.enum.enumType, "EnumMode");
    assert.deepEqual(viaType.enum.members, viaSchema.enum.members);
    assert.equal(viaType.enum.enumType, viaSchema.enum.enumType);

    // hideInherited is a class decorator; both spellings must hide the same field.
    class HideParent
    {
        kept = "kept";
        dropped = "dropped";
    }
    class HideViaType extends HideParent {}

    CjsSchema.define(HideParent, {
        name: "HideParent",
        fields: [
            { name: "kept", type: { kind: "string" } },
            { name: "dropped", type: { kind: "string" } }
        ]
    });
    CjsSchema.meta.hideInherited(["dropped"])(HideViaType, { kind: "class", metadata: Object.create(null) });
    CjsSchema.define(HideViaType, { name: "HideViaType" });
    CjsSchema.meta.exposureChainTo(HideParent)(HideViaType);

    const names = CjsSchema.getSchema(HideViaType).fields.map(field => field.name);
    assert.equal(names.includes("kept"), true);
    assert.equal(names.includes("dropped"), false, "type.hideInherited hid the inherited field");
});

test("the legacy dictionary writer retains its size warning until it is retired", async () => {
    const CcpLog = await import("../../../src/global/logging/ccpLog.js");
    class SizedNode
    {
        name = "";
    }
    CjsSchema.be.define(SizedNode, {
        name: "SizedNode",
        fields: [ { exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, name: "name", type: { kind: "string" }, edit: { read: true, write: true, persist: true } } ]
    });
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
    CjsSchema.define(NestedIndices, { name: "NestedIndices", fields: [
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
