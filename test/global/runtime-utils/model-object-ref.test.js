import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta } from "../../../src/blue/schema/index.js";
import { getRegisteredClassName } from "../../../src/global/blueexposure/className.js";
import { CjsGraph } from "../../../src/global/graph/CjsGraph.js";

/*
 * An `rootRef` field holds a REFERENCE. Assigning one must alias the value,
 * never copy it, and the distinguishing case is a reference whose declared type
 * is an interface name that no class registry can resolve — Carbon declares
 * plenty of those, and a name that does not resolve used to send the value down
 * the ordinary value path, where it was cloned into a plain object.
 *
 * That failure is silent. Nothing throws; the field simply stops holding the
 * object that was put in it.
 */

class Observed
{
    name = "";
}

CjsSchema.defineField(Observed, "name", "type", { kind: "string" });
CjsSchema.defineField(Observed, "name", "exposure", { macro: "MAP_ATTRIBUTE", flags: 16 });
CjsSchema.defineField(Observed, "name", "edit", { persist: true });
meta.define(Observed, { name: "ObjectRefTestObserved" });

class Observer
{
    name = "";

    observer = null;
}

CjsSchema.defineField(Observer, "name", "type", { kind: "string" });
CjsSchema.defineField(Observer, "name", "exposure", { macro: "MAP_ATTRIBUTE", flags: 16 });
CjsSchema.defineField(Observer, "name", "edit", { persist: true });
// The declared type names an interface on purpose: no registry resolves it.
CjsSchema.defineField(Observer, "observer", "type", {
    kind: "rootRef",
    className: "IObjectRefTestInterface"
});
CjsSchema.defineField(Observer, "observer", "exposure", { macro: "MAP_ATTRIBUTE", flags: 16 });
CjsSchema.defineField(Observer, "observer", "edit", { persist: true });
meta.define(Observer, { name: "ObjectRefTestObserver" });

test("SetValues aliases a live model in a rootRef field rather than copying it", () =>
{
    const observed = new Observed();
    observed.name = "engine";

    const observer = new Observer();
    CjsGraph.set(observer, { name: "placement", observer: observed });

    assert.equal(
        observer.observer,
        observed,
        "a rootRef must hold the instance it was given, not a copy of it"
    );
    assert.equal(observer.observer.constructor.name, "Observed");
});

test("a model from another copy of this package is still recognised as a model", () =>
{
    // What a sibling package's model looks like from here: same shape, same
    // brand, different class identity. `instanceof` says no; the brand says
    // yes, and the brand is the one that matches reality.
    const foreign = Object.create({
        SetValues() {},
        GetValues() { return {}; }
    });
    foreign.name = "foreign";


    const observer = new Observer();
    CjsGraph.set(observer, { observer: foreign });
    assert.equal(
        observer.observer,
        foreign,
        "a cross-copy model must alias too, or the copy boundary silently degrades it"
    );
});


test("isType answers for a named class and its bases, and refuses an unknown name", () =>
{
    class Derived extends Observed {}
    meta.define(Derived, { name: "ObjectRefTestDerived" });
    const derived = new Derived();

    assert.equal(CjsGraph.isType(derived, "ObjectRefTestDerived"), true);
    assert.equal(CjsGraph.isType(derived, "ObjectRefTestObserved"), true, "a base class must match too");
    assert.equal(CjsGraph.isType(derived, "ObjectRefTestObserver"), false);
    assert.equal(CjsGraph.isType({ name: "bag" }, "ObjectRefTestDerived"), false);
    assert.throws(() => CjsGraph.isType(derived, ""), /Unknown graph class/u);
});

test("a rootRef to an interface throws on a plain bag with no class", () =>
{
    // A plain object is data, not a reference - but a member typed as an
    // interface nothing registers has no class to build from it, and a typed
    // member does not keep a plain object.
    const observer = new Observer();
    assert.throws(() => CjsGraph.set(observer, { observer: { name: "from-values" } }), /Unknown graph class: IObjectRefTestInterface/u);
    assert.equal(observer.observer, null);
});

test("a class name survives the package-copy boundary", () =>
{
    // Import and export fail across copies for the same reason and with the
    // same silence: the import path copies instead of aliasing, and the export
    // path omits `_type`, which is what makes the values graph stop being a
    // rebuild source. Both identities are carried on global-registry symbols.
    const foreignClass = class {};
    Object.defineProperty(foreignClass, Symbol.for("carbonenginejs.className"), {
        value: "ForeignDeclaredClass",
        configurable: true
    });

    assert.equal(getRegisteredClassName(foreignClass), "ForeignDeclaredClass");
    assert.equal(getRegisteredClassName(class {}), null);
});

test("the model brand is not exported as a field value", () =>
{
    const observed = new Observed();
    observed.name = "engine";

    const values = CjsGraph.get(observed, { full: true, persistOnly: false });
    assert.deepEqual(Object.keys(values), [ "name" ]);
    assert.equal(Object.getOwnPropertySymbols(values).length, 0);
});

// The Black reader supplies registered resource instances directly. A declared
// object-reference field preserves their identity instead of rebuilding them
// as the field's interface type.
class RegisteredResource
{
    path = "";
}

meta.define(RegisteredResource, { name: "ObjectRefTestResource" });

class ResourceInterface {}

meta.define(ResourceInterface, { name: "IObjectRefTestResource" });

class ResourceHolder
{
    resource = null;

    resources = [];
}

CjsSchema.defineField(ResourceHolder, "resource", "type", { kind: "rootRef", className: "IObjectRefTestResource" });
CjsSchema.defineField(ResourceHolder, "resource", "exposure", { macro: "MAP_ATTRIBUTE", flags: 16 });
CjsSchema.defineField(ResourceHolder, "resource", "edit", { persist: true });
CjsSchema.defineField(ResourceHolder, "resources", "type", { kind: "list", itemType: "IObjectRefTestResource" });
CjsSchema.defineField(ResourceHolder, "resources", "exposure", { macro: "MAP_ATTRIBUTE", flags: 16 });
CjsSchema.defineField(ResourceHolder, "resources", "edit", { persist: true });
meta.define(ResourceHolder, { name: "ObjectRefTestResourceHolder" });

test("a live registered instance preserves identity when assigned to an object reference", () =>
{
    const resource = new RegisteredResource();
    const other = new RegisteredResource();
    const holder = new ResourceHolder();

    CjsGraph.set(holder, { resource, resources: [ other ] });

    assert.equal(holder.resource, resource);
    assert.equal(holder.resources[0], other);
});
