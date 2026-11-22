import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { meta } from "../../src/blue/schema/index.js";
import { type } from "../../src/blue/schema/index.js";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { exposure as be } from "../../src/blue/exposure/be.js";



class ResourceLeaf
{
    value = 1;
}
meta.decorateField(ResourceLeaf, "value", type.int32);
CjsSchema.exposure.define({ name: "ResourceBlackCopyLeaf", members: [
    [ be.ATTR, "value", be.PERSIST ]
] })(ResourceLeaf);

class ResourceHolder
{
    count = 0;
    _cache = new ResourceLeaf();
    ordinary = null;
}
meta.decorateField(ResourceHolder, "count", type.uint32);
meta.decorateField(ResourceHolder, "_cache", type.resource(ResourceLeaf));
meta.decorateField(ResourceHolder, "ordinary", type.rootRef(ResourceLeaf));
CjsSchema.exposure.define({ name: "ResourceBlackCopyHolder", members: [
    [ be.ATTR, "count", be.PERSIST ],
    // Contradictory persistence flags must never override the runtime-only fact.
    [ be.ATTR, "_cache", be.PERSIST ],
    [ be.ATTR, "ordinary", be.PERSIST ]
] })(ResourceHolder);

class ResourceBase
{
    _baseCache = new ResourceLeaf();
}
meta.decorateField(ResourceBase, "_baseCache", type.rootRef("ResourceBlackCopyLeaf"));
meta.define(ResourceBase, { name: "ResourceBlackCopyBase", members: [
    [ be.ATTR, "cache", be.PERSIST, "_baseCache" ]
] });

class ResourceDerived extends ResourceBase
{
    _cache = new ResourceLeaf();
}
meta.decorateField(ResourceDerived, "_cache", type.resource("ResourceBlackCopyLeaf"));
meta.define(ResourceDerived, { name: "ResourceBlackCopyDerived", chainTo: ResourceBase, members: [
    [ be.ATTR, "cache", be.NONE, "_cache" ]
] });

class ResourceProperty extends ResourceBase
{
    get cache() { throw new Error("resource property getter must not run"); }
}
meta.decorateField(ResourceProperty, "cache", type.resource());
CjsSchema.exposure.define({ name: "ResourceBlackCopyProperty", chainTo: ResourceBase, members: [
    [ be.PROP_RO, "cache" ]
] })(ResourceProperty);

test("Copier preserves a destination resource and clone keeps its constructor resource", () =>
{
    const source = new ResourceHolder();
    source.count = 7;
    source._cache.value = 91;
    source.ordinary = new ResourceLeaf();
    source.ordinary.value = 13;
    const destination = new ResourceHolder();
    const cache = destination._cache;
    cache.value = 42;

    assert.equal(new Copier().CopyTo(source, destination), destination);
    assert.equal(destination.count, 7);
    assert.equal(destination._cache, cache);
    assert.equal(destination._cache.value, 42);
    assert.notEqual(destination.ordinary, source.ordinary);
    assert.equal(destination.ordinary.value, 13, "ordinary rootRef is the negative control");

    const clone = new Copier().CloneTo(source);
    assert.notEqual(clone._cache, source._cache);
    assert.equal(clone._cache.value, 1, "clone retains the constructor default");
    assert.equal(clone.ordinary.value, 13);
});

test("a runtime-only stored name blocks inherited copy, and Black finds the base's persisted row as Carbon's FindEntry does", () =>
{
    const source = new ResourceDerived();
    source._baseCache.value = 23;
    source._cache.value = 99;
    const destination = new ResourceDerived();
    const baseCache = destination._baseCache;
    const cache = destination._cache;
    assert.equal(new Copier().CopyTo(source, destination), destination);
    assert.equal(destination._baseCache, baseCache);
    assert.equal(destination._baseCache.value, 1);
    assert.equal(destination._cache, cache);
    // The derived row has no PERSIST, so FindEntry walks on to the base's (IRootReader.cpp:303-319).
    assert.equal(ClassInfo.exposeToBlue(ResourceDerived).entries.get("cache").key, "_baseCache");
});

