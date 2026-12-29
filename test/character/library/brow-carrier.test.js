// The brow carrier's data: the generic names its part type and the channels it takes, the eyebrows dress it, its part
// type routes to the brow carrier's consumer group, and its maps are the support maps a fitted part takes plus the
// dressing part's maps of those channels (`CjsAvatarLibFactory.getBrowMaps`).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr, CjsAvatarLibFactory } from "../../../npm/dist/character/avatar/library/index.js";
import { genericDefaults } from "../../../src/character/avatar/data/defaults/generic.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));
const avatarData = JSON.parse(readFileSync(new URL("../../../src/character/avatar/data/avatarData.json", import.meta.url), "utf8"));

test("the generic names the brow carrier's part type and channels; the eyebrows dress it; its part type is a brow carrier", () =>
{
    const generic = documentJson.generic, brow = genericDefaults.browSupportPrefix.replace(/\/$/u, "");
    assert.equal(generic.browCarrier, brow);
    assert.deepEqual(generic.browMaps, avatarData.generic.browMaps);
    for (const sex of [ "female", "male" ])
    {
        const types = documentJson[sex].partTypes;
        assert.deepEqual(types.filter(type => type.carrier).map(type => type.name), avatarData.partType.filter(type => type.carrier).map(type => type.name), sex);
        const row = types.find(type => type.name === brow);
        assert.deepEqual([ row.partCategory, row.buildKind, row.consumer, row.bake ], [ brow, "skinnedMesh", "browCarrier", "" ], sex);
    }
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" })), true);
    assert.equal(mgr.GetPartTypeData("male", "eyebrows").carrier, true);
});

test("the brow carrier takes the support maps, then the dressing part's maps of the brow channels at the quality's size", () =>
{
    const generic = documentJson.generic;
    const archetype = { maps: new Map([ [ "support_head_m", "res:/f/head_generic/head_m.png" ] ]), mapTiers: new Map([ [ "support_head_m", [] ] ]) };
    const role = (property, path, tiers = []) => ({ property, path, tiers });
    const dresser = { roles: [ role("DiffuseMap", "res:/f/eyebrows_01/colorize_head_l.png"), role("NormalMap", "res:/f/eyebrows_01/comp_head_n.png", [ "_512" ]),
        role("SpecularMap", "res:/f/eyebrows_01/comp_head_s.png") ] };

    assert.deepEqual(CjsAvatarLibFactory.getBrowMaps(generic, archetype, dresser, "512"), {
        CutMaskMap: "res:/f/head_generic/head_m.png",
        NormalMap: "res:/f/eyebrows_01/comp_head_n_512.png",
        SpecularMap: "res:/f/eyebrows_01/comp_head_s.png"
    });
    assert.deepEqual(CjsAvatarLibFactory.getBrowMaps(generic, archetype, null, "512"), { CutMaskMap: "res:/f/head_generic/head_m.png" });
});
