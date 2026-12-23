import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { TnyScene } from "../../npm/dist/wrap/TnyScene.js";
import { TnySpaceObject } from "../../npm/dist/wrap/objects/TnySpaceObject.js";
import { TnyShip } from "../../npm/dist/wrap/objects/TnyShip.js";
import { TnyMobile } from "../../npm/dist/wrap/objects/TnyMobile.js";
import { TnySlot } from "../../npm/dist/wrap/objects/TnySlot.js";
import { TnySpaceObjectIdentity } from "../../npm/dist/wrap/objects/TnySpaceObjectIdentity.js";
import { TnyShipIdentity } from "../../npm/dist/wrap/objects/TnyShipIdentity.js";
import { TnySkinIdentity } from "../../npm/dist/wrap/objects/TnySkinIdentity.js";
import { TnySkinrIdentity } from "../../npm/dist/wrap/objects/TnySkinrIdentity.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { EveSpaceScene } from "../../npm/dist/trinity/eve/scene/EveSpaceScene.js";

test("Tny saved value rows all carry PERSIST", () =>
{
    for (const Constructor of [ TnySpaceObject, TnyShip, TnyMobile, TnySlot,
        TnySpaceObjectIdentity, TnyShipIdentity, TnySkinIdentity, TnySkinrIdentity ])
    {
        const rows = ClassInfo.exposeToBlue(Constructor).GetEntries(ClassInfo.allEditFlags, 7);
        assert.ok(rows.length > 0, Constructor.name);
        for (const row of rows)
        {
            assert.ok((row.editFlags & EDITFLAGS.PERSIST) !== 0, `${Constructor.name}.${row.key}`);
        }
    }
});

test("Tny name starts as an empty string", () =>
{
    assert.equal(new TnySpaceObject().name, "");
    assert.equal(TnyShip.fromWrapped(new EveShip2()).name, "");
});

for (const [ key, expected ] of Object.entries({
    speed: 0,
    maxSpeed: 1,
    age: 0,
    alwaysOn: true,
    alwaysOnIntensity: 1,
    warpIntensity: 0,
    staticTrailLength: 0
}))
{
    test(`Tny selected scalar default ${key}`, () =>
    {
        assert.equal(new TnyShip()[key], expected);
    });
}

test("Tny selected identity and ship rows replace scalar null defaults", () =>
{
    const ship = new TnyShip();
    assert.equal(ship.killCount, 0);
    for (const key of [ "displayKillCounterValue", "warp", "dock", "siege", "attack", "stance" ])
    {
        assert.equal(Object.hasOwn(ship, key), false, key);
    }
    assert.equal(new TnySkinIdentity().name, "");
    assert.equal(new TnySkinrIdentity().name, "");
});

test("Tny forwarding getters expose defaults before a native object is attached", () =>
{
    assert.equal(new TnySpaceObject().dna, "");
    assert.equal(new TnyScene().ballpark, null);
    const native = new EveShip2();
    native.dna = "hull:faction:race";
    const wrapper = TnyShip.fromWrapped(native);
    assert.equal(blue.classes.graph.GetValues(wrapper, { skipDefaults: true }).dna, native.dna);
});

test("Tny DNA forwards the native value and has no setter", () =>
{
    const native = new EveShip2();
    native.dna = "hull:faction:race";
    const wrapper = TnyShip.fromWrapped(native);
    const descriptor = Object.getOwnPropertyDescriptor(TnySpaceObject.prototype, "dna");
    assert.notEqual(descriptor, undefined);
    assert.equal(typeof descriptor.get, "function");
    assert.equal(descriptor.set, undefined);
    assert.equal(wrapper.dna, native.dna);
    native.dna = "other:faction:race";
    assert.equal(wrapper.dna, native.dna);
    assert.throws(() =>
    {
        wrapper.dna = "forbidden:faction:race";
    }, TypeError);
    assert.equal(native.dna, "other:faction:race");
    const row = ClassInfo.exposeToBlue(TnySpaceObject).GetEntries(ClassInfo.allEditFlags, 7).find(entry => entry.key === "dna");
    assert.equal(row.editFlags, EDITFLAGS.READ | EDITFLAGS.PERSIST);
    assert.equal(wrapper.GetTypeInfo()[2].dna.editflags, EDITFLAGS.READ | EDITFLAGS.PERSIST);
});

test("Tny graph values save names DNA identities and slot records", () =>
{
    const native = new EveShip2();
    native.dna = "hull:faction:race";
    const wrapper = TnyShip.fromWrapped(native, { name: "Probe" });
    wrapper.identity.typeID = 123;
    const slot = new TnySlot();
    slot.family = "turrets";
    slot.number = 2;
    slot.mounts = 1;
    slot.locatorName = "locator_turret_2";
    slot.resPath = "res:/weapon.black";
    slot.faction = "amarr";
    wrapper.slots.Append(slot);
    const values = blue.classes.graph.GetValues(wrapper);
    assert.equal(values.name, "Probe");
    assert.equal(values.dna, native.dna);
    assert.equal(values.identity.typeID, 123);
    assert.equal(values.slots.length, 1);
    for (const key of [ "family", "number", "mounts", "locatorName", "resPath", "faction" ])
    {
        assert.equal(values.slots[0][key], slot[key], key);
    }
    assert.equal(blue.classes.graph.SetValues(wrapper, { name: "Changed", age: 10 }), true);
    assert.equal(wrapper.name, "Changed");
    assert.equal(native.name, "Changed");
    assert.equal(wrapper.age, 10);
    assert.ok(native.dirtLevel > 0);
});

test("Tny scene ballpark is live but absent from saved values", () =>
{
    const native = new EveSpaceScene();
    const scene = TnyScene.fromWrapped(native);
    const park = {};
    scene.ballpark = park;
    assert.equal(native.ballpark, park);
    native.ballpark = null;
    assert.equal(scene.ballpark, null);
    const row = ClassInfo.exposeToBlue(TnyScene).memberTable.find(entry => entry.key === "ballpark");
    assert.equal(row.editFlags & EDITFLAGS.PERSIST, 0);
    assert.equal(row.editFlags & EDITFLAGS.READWRITE, EDITFLAGS.READWRITE);
    assert.ok(Object.hasOwn(scene.GetTypeInfo()[2], "ballpark"));
    assert.equal(Object.hasOwn(blue.classes.graph.GetValues(scene), "ballpark"), false);
});

test("Tny uses inherited values doors and no longer exposes sharpening", () =>
{
    assert.equal(Object.hasOwn(TnyScene.prototype, "GetValues"), false);
    assert.equal(Object.hasOwn(TnySpaceObject.prototype, "GetValues"), false);
    const scene = TnyScene.fromWrapped(new EveSpaceScene());
    assert.equal("sharpeningStrength" in scene, false);
    assert.equal(Object.hasOwn(scene.GetTypeInfo()[2], "sharpeningStrength"), false);
});

function info(Type)
{
    const object = new Type();
    object.wrapped = new EveShip2();
    return object.GetTypeInfo()[2];
}

for (const Base of [ TnySpaceObject, TnyScene ])
{
    test(`Tny metadata ${Base.name}: same-record duplicate name retains later row`, () =>
    {
        class Duplicate extends Base
        {
            earlier = "first";
            later = 3;
            control = 1;
        }
        meta.decorateField(Duplicate, "earlier", type.string);
        meta.decorateField(Duplicate, "later", type.float32);
        meta.decorateField(Duplicate, "control", type.float32);
        meta.define({ name: `ReviewDuplicate${Base.name}`, chainTo: Base, members: [
            [ meta.ATTR, "duplicate", meta.READ | meta.PERSIST, "earlier"],
            [ meta.ATTR, "duplicate", meta.READ | meta.PERSIST, "later"],
            [ meta.ATTR, "control", meta.READ | meta.PERSIST ]
        ] })(Duplicate);
        const members = info(Duplicate);
        // The later row is the float, as the control row is; the earlier one is a string.
        assert.equal(members.duplicate.type, members.control.type);
    });
    test(`Tny metadata ${Base.name}: unrelated persisted accessor stays excluded`, () =>
    {
        class Accessor extends Base
        {
            get unrelatedAccessor()
            {
                return 5;
            }
        }
        meta.decorateField(Accessor, "unrelatedAccessor", type.float32);
        meta.define({ name: `TnyUnrelatedAccessor${Base.name}`, chainTo: Base, members: [
            [ meta.ATTR, "unrelatedAccessor", meta.READ | meta.PERSIST ]
        ] })(Accessor);
        assert.equal(Object.hasOwn(info(Accessor), "unrelatedAccessor"), false);
    });
    test(`Tny metadata ${Base.name}: typed-only row stays discoverable`, () =>
    {
        class Typed extends Base
        {
            reviewTypedOnly = 5;
        }
        meta.decorateField(Typed, "reviewTypedOnly", type.float32);
        meta.define({ name: `ReviewTyped${Base.name}`, chainTo: Base })(Typed);
        assert.ok(Object.hasOwn(info(Typed), "reviewTypedOnly"));
    });
}
test("Tny metadata space object: an unavailable nearest row does not hide an ancestor's row of its name", () =>
{
    class Parent extends TnySpaceObject
    {
        ancestorValue = 5;
    }
    meta.decorateField(Parent, "ancestorValue", type.float32);
    meta.define({ name: "ReviewParentTny", chainTo: TnySpaceObject, members: [
        [ meta.ATTR, "sameName", meta.READ | meta.PERSIST, "ancestorValue"]
    ] })(Parent);
    class Child extends Parent
    {
        childValue = null;
    }
    meta.decorateField(Child, "childValue", type.float32);
    meta.define({ name: "ReviewChildTny", chainTo: Parent, members: [
        [ meta.ATTR, "sameName", meta.READ | meta.PERSIST, "childValue"]
    ] })(Child);
    assert.equal(Object.hasOwn(info(Child), "sameName"), true, "every row is walked; the nearest is left out, its ancestor's is listed");
});

test("Tny metadata the scene's ballpark row, later in walk order, replaces a derived stored ballpark row", () =>
{
    class StoredBallpark extends TnyScene
    {
        chosen = 4;
    }
    meta.decorateField(StoredBallpark, "chosen", type.float32, meta.ui({
        min: 3,
        max: 5
    }));
    meta.define({ name: "TnyStoredBallpark", chainTo: TnyScene, members: [
        [ meta.ATTR, "ballpark", meta.READ | meta.PERSIST, "chosen" ]
    ] })(StoredBallpark);
    const row = info(StoredBallpark).ballpark;
    assert.equal(row.min, null, "the scene's live accessor, not the derived row's ui");
    assert.equal(row.max, null);
    const scene = StoredBallpark.fromWrapped(new EveSpaceScene());
    scene.chosen = 10;
    scene.OnModified("chosen");
    assert.equal(scene.chosen, 5, "a write is clamped by its key's row");
});

test("Tny metadata an excluded nearest property does not hide the scene's ballpark row", () =>
{
    class PropertyScene extends TnyScene
    {
        get ballpark()
        {
            return null;
        }
    }
    meta.decorateField(PropertyScene, "ballpark", type.object.ref("IEveBallpark"));
    meta.define({ name: "TnyBallparkPropertyScene", chainTo: TnyScene, members: [
        [ meta.ATTR, "ballpark", meta.READ | meta.PERSIST ]
    ] })(PropertyScene);
    const info = ClassInfo.exposeToBlue(PropertyScene);
    assert.equal(info.GetEntries(ClassInfo.allEditFlags, 7).find(row => row.name === "ballpark").role, "property");
    assert.equal(Object.hasOwn(new PropertyScene().GetTypeInfo()[2], "ballpark"), true);
});
