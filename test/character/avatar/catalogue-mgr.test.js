// The avatar catalogue's manager builds its lookups as EveSOFDataMgr::SetData does (EveSOFDataMgr.cpp:514-660): one
// map by name per record class, a repeated name fails, no data fails; its lookups answer the catalogue's own record, as
// Carbon answers a const pointer, and its decoded answers are each caller's copy; every rule's vocabulary is one its row
// class lists; and an output another names as its base is not neutral.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr } from "../../../npm/dist/character/avatar/data/CjsAvatarDataMgr.js";
import { CjsAvatarData } from "../../../npm/dist/character/avatar/data/CjsAvatarData.js";
import { CjsAvatarDataGeneric } from "../../../npm/dist/character/avatar/data/CjsAvatarDataGeneric.js";
import { CjsAvatarDataPartType } from "../../../npm/dist/character/avatar/data/CjsAvatarDataPartType.js";
import { CjsCharacterPart } from "../../../npm/dist/character/model/catalog/CjsCharacterPart.js";
import "../../../npm/dist/character/index.js";

function data({ parts = [ "hair/hair_long_01" ], partTypes = [ "hair" ], generic = true } = {})
{
    const result = new CjsAvatarData();
    result.generic = generic ? new CjsAvatarDataGeneric() : null;
    result.partType = partTypes.map(name => Object.assign(new CjsAvatarDataPartType(), { name, buildClass: "CjsAvatarBuildHair" }));
    result.part = parts.map(name => Object.assign(new CjsCharacterPart(), { name, _pdpID: name }));
    return result;
}

test("SetData indexes parts and part types by name", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data()), true);
    assert.equal(mgr.GetPartData("hair/hair_long_01").name, "hair/hair_long_01");
    assert.equal(mgr.GetPartTypeData("hair").buildClass, "CjsAvatarBuildHair");
    assert.equal(mgr.GetPartData("hair/none"), null);
    assert.equal(mgr.GetPartTypeData("beard"), null);
    assert.notEqual(mgr.GetGenericData(), null);
});

test("a lookup answers the catalogue's own record, the same on each call", () =>
{
    const mgr = new CjsAvatarDataMgr();
    const set = data();
    mgr.SetData(set);
    const part = mgr.GetPartData("hair/hair_long_01");
    assert.equal(part._pdpID, "hair/hair_long_01");
    assert.equal(mgr.GetPartData("hair/hair_long_01"), part);
    assert.equal(mgr.GetPartTypeData("hair"), set.partType[0]);
    assert.equal(mgr.GetGenericData(), set.generic);
});

test("SetData rejects a rule value its row class does not list, and finds the archetype once", () =>
{
    const mgr = new CjsAvatarDataMgr();
    for (const [ field, value ] of [ [ "options", "types" ], [ "maps", "garmet" ], [ "palettes", "shard" ], [ "areas", "zones" ], [ "paletteFallback", "firstArea" ], [ "blend", "Decal" ] ])
    {
        const set = data();
        set.partType[0][field] = value;
        assert.throws(() => mgr.SetData(set), new RegExp("Part type hair has an unknown " + field + " \"" + value + "\"", "u"), field);
    }

    // Every value the class lists, and empty (no rule), is taken.
    for (const [ field, values ] of [ [ "options", CjsAvatarDataPartType.Options ], [ "maps", CjsAvatarDataPartType.Maps ], [ "palettes", CjsAvatarDataPartType.Palettes ],
        [ "areas", CjsAvatarDataPartType.Areas ], [ "paletteFallback", CjsAvatarDataPartType.PaletteFallback ], [ "blend", CjsAvatarDataPartType.Blend ] ])
    {
        for (const value of [ "", ...Object.values(values) ])
        {
            const set = data();
            set.partType[0][field] = value;
            assert.equal(mgr.SetData(set), true, field + " " + value);
        }
    }

    // An output's base type and an operation texture's value type.
    const shipped = CjsAvatarDataMgr.shippedData();
    shipped.generic.targetOrder[0].outputs[0].baseType = "foundations";
    assert.throws(() => mgr.SetData(shipped), /has an unknown baseType "foundations"/u);
    const operations = CjsAvatarDataMgr.shippedData();
    operations.generic.operations[0].textures[0].valueType = "roles";
    assert.throws(() => mgr.SetData(operations), /has an unknown valueType "roles"/u);
    const roles = CjsAvatarDataMgr.shippedData(), row = roles.generic.operations[0].textures.find(texture => texture.valueType === "role");
    row.value = "textures";
    assert.throws(() => mgr.SetData(roles), /has an unknown role "textures"/u);

    // An output another output names as its base may not be neutral: it is composed only for the output over it.
    const neutral = CjsAvatarDataMgr.shippedData(), outputs = neutral.generic.targetOrder.flatMap(target => target.outputs);
    const base = outputs.find(output => output.name === outputs.find(value => value.baseType === "output").base);
    base.neutral = true;
    assert.throws(() => mgr.SetData(neutral), new RegExp("Output " + base.name + " is neutral and another output's base", "u"));

    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    assert.equal(mgr.GetArchetypeName(), "archetype");
    assert.equal(mgr.SetData(data()), true);
    assert.equal(mgr.GetArchetypeName(), "", "data with no archetype part type names none");
});

test("SetData fails on no data, a repeated name, or no generic", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(null), false);
    assert.equal(mgr.SetData(data({ parts: [ "hair/a", "hair/a" ] })), false);
    assert.equal(mgr.SetData(data({ partTypes: [ "hair", "hair" ] })), false);
    assert.equal(mgr.SetData(data({ generic: false })), false);
});

test("SetData clears what an earlier call set", () =>
{
    const mgr = new CjsAvatarDataMgr();
    mgr.SetData(data({ parts: [ "hair/a" ] }));
    mgr.SetData(data({ parts: [ "hair/b" ] }));
    assert.equal(mgr.GetPartData("hair/a"), null);
    assert.equal(mgr.GetPartData("hair/b").name, "hair/b");
});

test("a decoded answer is the caller's copy: a write to it does not reach the next answer", () =>
{
    const mgr = new CjsAvatarDataMgr();
    mgr.SetData(CjsAvatarDataMgr.shippedData());
    const sex = mgr.ListSexNames()[0], answer = mgr.GetDefaultMorphData(sex), before = structuredClone(answer);
    assert.ok(answer.length > 0);

    answer[0].name = "written";
    answer[0].value += 1;
    answer.push({ name: "added", value: 1 });
    assert.deepEqual(mgr.GetDefaultMorphData(sex), before);
    assert.notEqual(mgr.GetDefaultMorphData(sex), mgr.GetDefaultMorphData(sex));
});
