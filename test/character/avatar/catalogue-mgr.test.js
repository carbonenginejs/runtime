// The avatar catalogue's manager builds its lookups as EveSOFDataMgr::SetData does (EveSOFDataMgr.cpp:514-660): one
// map by name per record class, a repeated name fails, no data fails; and its lookups answer the caller's own copy.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr } from "../../../npm/dist/character/avatar/data/CjsAvatarDataMgr.js";
import { CjsAvatarData } from "../../../npm/dist/character/avatar/data/CjsAvatarData.js";
import { CjsAvatarDataGeneric } from "../../../npm/dist/character/avatar/data/CjsAvatarDataGeneric.js";
import { CjsAvatarDataPartType } from "../../../npm/dist/character/avatar/data/CjsAvatarDataPartType.js";
import { CjsCharacterPart } from "../../../npm/dist/character/model/catalog/CjsCharacterPart.js";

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

test("a lookup answers the caller's copy", () =>
{
    const mgr = new CjsAvatarDataMgr();
    mgr.SetData(data());
    const part = mgr.GetPartData("hair/hair_long_01");
    assert.equal(part._pdpID, "hair/hair_long_01");
    part.name = "changed";
    assert.equal(mgr.GetPartData("hair/hair_long_01").name, "hair/hair_long_01");
    assert.notEqual(mgr.GetPartData("hair/hair_long_01"), mgr.GetPartData("hair/hair_long_01"));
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
