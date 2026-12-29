// The data manager decodes each part's maps against the generic's texture roles once at install, by its part type's
// map rule, into the roles compose reads. The generic and the part types are the default document's; the parts are
// made here, named as the library builder writes them (a map's name its role key, its path the base file, its tiers
// the other sizes it ships at).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr } from "../../../npm/dist/character/avatar/library/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

/** The default document with three female parts: skin (composed), a jacket (garment) and glasses (accessory). */
function libraryJson()
{
    const json = structuredClone(documentJson);
    json.female.parts = [
        { name: "skin_basic", category: "skin", partPath: "skintone/basic", maps: [
            { name: "head_d", resFilePath: "res:/f/skintone/basic/comp_head_d.png", tiers: [ "_4k", "_512" ] },
            { name: "body_l", resFilePath: "res:/f/skintone/basic/colorize_body_l.png" },
            { name: "aa_female_head_s", resFilePath: "res:/f/skintone/basic/aa_female_head_s.png" }
        ] },
        { name: "jacket01", category: "topOuter", partPath: "topouter/jacket01", maps: [
            { name: "_d", resFilePath: "res:/f/topouter/jacket01/jacket01_d.png" },
            { name: "_n", resFilePath: "res:/f/topouter/jacket01/jacket01_n.png" }
        ] },
        { name: "glasses01", category: "glasses", partPath: "accessories/glasses/glasses01", maps: [
            { name: "acc_l", resFilePath: "res:/f/accessories/glasses/glasses01/colorize_acc_l.png" },
            { name: "head_n", resFilePath: "res:/f/accessories/glasses/glasses01/comp_head_n.png" }
        ] }
    ];
    return json;
}

/** The generic's texture role of a key, as the decode must have copied it. */
const roleOf = key => documentJson.generic.textureRoles.find(row => row.name === key);
const expect = (path, family, region, suffix, key, tiers = []) =>
{
    const row = roleOf(key);
    return { path, tiers, family, region, suffix, property: row.property, operation: row.operation, inputOf: row.inputOf, plan: row.plan, covered: row.covered };
};

test("a composed part's comp_ and colorize_ maps decode from their file names; another map gives no role", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(libraryJson(), { source: "json" })), true);
    assert.deepEqual(mgr.GetPartData("female", "skin_basic").roles, [
        expect("res:/f/skintone/basic/comp_head_d.png", "comp", "head", "d", "d", [ "_4k", "_512" ]),
        expect("res:/f/skintone/basic/colorize_body_l.png", "colorize", "body", "l", "l")
    ]);
});

test("a garment's maps take their kind from the garment map names and their region from the part type", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(libraryJson(), { source: "json" })), true);
    const region = mgr.GetPartTypeData("female", "topOuter").regions[0].value;
    const detail = documentJson.generic.textureGarmentRoles.find(row => row.name === "detail").value;
    assert.deepEqual(mgr.GetPartData("female", "jacket01").roles, [
        expect("res:/f/topouter/jacket01/jacket01_d.png", "", region, detail, detail),
        expect("res:/f/topouter/jacket01/jacket01_n.png", "", region, "n", "n")
    ]);
});

test("an accessory's maps take the region and suffix their names give", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(libraryJson(), { source: "json" })), true);
    assert.deepEqual(mgr.GetPartData("female", "glasses01").roles, [
        expect("res:/f/accessories/glasses/glasses01/colorize_acc_l.png", "", "acc", "l", "l"),
        expect("res:/f/accessories/glasses/glasses01/comp_head_n.png", "", "head", "n", "n")
    ]);
});

test("a map the tables do not source is logged and skipped; the install goes on and the part keeps its other roles", t =>
{
    const errors = [];
    const sink = (channel, type, userData, message) => { errors.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));

    const json = libraryJson();
    json.female.parts[0].maps.push({ name: "head_q", resFilePath: "res:/f/skintone/basic/comp_head_q.png" });
    json.female.parts[1].maps.push({ name: "_x", resFilePath: "res:/f/topouter/jacket01/jacket01_x.png" });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    assert.deepEqual(mgr.GetPartData("female", "skin_basic").roles.map(role => role.suffix), [ "d", "l" ]);
    assert.equal(mgr.GetPartData("female", "jacket01").roles.length, 2);
    assert.ok(errors.some(message => message.includes("comp_head_q.png") && message.includes("unknown texture role comp_q")), errors.join("\n"));
    assert.ok(errors.some(message => message.includes("jacket01_x.png") && message.includes("no garment map name")), errors.join("\n"));
});

test("a decode replaces a part's record rather than changing the installed one", () =>
{
    const data = CjsAvatarLibData.from(libraryJson(), { source: "json" });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    const before = mgr.GetPartData("female", "skin_basic"), roles = before.roles;
    assert.equal(mgr.UpdateGeneric(data.generic), true);
    assert.notEqual(mgr.GetPartData("female", "skin_basic"), before);
    assert.equal(before.roles, roles, "the earlier record is unchanged");
});

test("UpdatePart decodes the part it installs; UpdateGeneric decodes every part again", () =>
{
    const data = CjsAvatarLibData.from(libraryJson(), { source: "json" });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);

    const skin = data.female.parts.find(part => part.name === "skin_basic");
    skin.maps.splice(1);
    assert.equal(mgr.UpdatePart("female", "skin_basic", skin), true);
    assert.deepEqual(mgr.GetPartData("female", "skin_basic").roles.map(role => role.suffix), [ "d" ]);

    data.generic.textureRoles.find(row => row.name === "d").operation = "Copy";
    assert.equal(mgr.UpdateGeneric(data.generic), true);
    assert.equal(mgr.GetPartData("female", "skin_basic").roles[0].operation, "Copy");
});
