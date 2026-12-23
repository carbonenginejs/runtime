// The graph's values carry Carbon's object metadata under __bluemetadata__: read into the object metadata store
// (DictReader::ReadMetadata, DictReader.cpp:186-189, :203-226) and written back before the members
// (YamlWriter::WriteIRoot, YamlWriter.cpp:329-342). A copy carries none, as Carbon's Copier copies none.
import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, BeObjectMetadata } from "../../npm/dist/blue/index.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";

class MetadataNode extends IRoot
{
    name = "";
    child = null;
}
meta.decorateField(MetadataNode, "name", type.string);
meta.decorateField(MetadataNode, "child", type.object.ref("MetadataNode"));
be.define({ name: "MetadataNode", inherit: [ IRoot ], chainTo: IRoot,
    members: [ [ be.ATTR, "name", be.READWRITE | be.PERSIST ], [ be.ATTR, "child", be.READWRITE | be.PERSIST ] ] })(MetadataNode);

test("from() puts __bluemetadata__ in the object metadata store, nested objects too, and takes it as no member", () =>
{
    const node = MetadataNode.from({
        name: "hull",
        __bluemetadata__: { SofDna: "ab1_t1:amarrbase:amarr", SofLocatorIndex: "3" },
        child: { _type: "MetadataNode", name: "turret", __bluemetadata__: { SofLocatorSetName: "turrets" } }
    }, { isStrict: true });

    assert.equal(BeObjectMetadata.Get(node, "SofDna"), "ab1_t1:amarrbase:amarr");
    assert.equal(BeObjectMetadata.Get(node, "SofLocatorIndex"), "3");
    assert.equal(BeObjectMetadata.Get(node.child, "SofLocatorSetName"), "turrets");
    assert.equal(Object.hasOwn(node, "__bluemetadata__"), false, "the metadata is beside the object, not on it");
});

test("GetValues writes the metadata after _type and before the members, and from() reads it back", () =>
{
    const node = MetadataNode.from({ name: "hull", __bluemetadata__: { SofParentHullName: "ab1_t1" } });
    const values = blue.classes.graph.GetValues(node);
    assert.deepEqual(Object.keys(values).slice(0, 2), [ "_type", "__bluemetadata__" ]);
    assert.deepEqual(values.__bluemetadata__, { SofParentHullName: "ab1_t1" });
    values.__bluemetadata__.SofParentHullName = "changed";
    assert.equal(BeObjectMetadata.Get(node, "SofParentHullName"), "ab1_t1", "the values hold a copy, not the store's table");

    const again = MetadataNode.from(blue.classes.graph.GetValues(node));
    assert.equal(BeObjectMetadata.Get(again, "SofParentHullName"), "ab1_t1");
    assert.equal(Object.hasOwn(blue.classes.graph.GetValues(MetadataNode.from({ name: "plain" })), "__bluemetadata__"), false);
});

test("SetValues sets metadata on a live object", () =>
{
    const node = MetadataNode.from({ name: "hull" });
    blue.classes.graph.SetValues(node, { __bluemetadata__: { SofDna: "x:y:z" } });
    assert.equal(BeObjectMetadata.Get(node, "SofDna"), "x:y:z");
});

test("a copy carries no metadata, as Carbon's Copier copies none", () =>
{
    const node = MetadataNode.from({ name: "hull", __bluemetadata__: { SofDna: "x:y:z" } });
    const copy = blue.classes.graph.Clone(node);
    assert.equal(copy.name, "hull");
    assert.equal(BeObjectMetadata.GetMetadata(copy), null);
});

test("metadata that is not a dictionary of strings throws", () =>
{
    assert.throws(() => MetadataNode.from({ name: "a", __bluemetadata__: "SofDna" }), /must be a dictionary/);
    assert.throws(() => MetadataNode.from({ name: "a", __bluemetadata__: { SofLocatorIndex: 3 } }), /SofLocatorIndex must be a string/);
});

test("with no metadata store, values write none and a bag that carries metadata is refused", () =>
{
    const store = blue.classes.graph.metadata;
    blue.classes.graph.metadata = null;
    try
    {
        assert.equal(Object.hasOwn(blue.classes.graph.GetValues(MetadataNode.from({ name: "plain" })), "__bluemetadata__"), false);
        assert.throws(() => MetadataNode.from({ name: "a", __bluemetadata__: { SofDna: "x:y:z" } }), /needs Blue's object metadata store/);
    }
    finally
    {
        blue.classes.graph.metadata = store;
    }
});
