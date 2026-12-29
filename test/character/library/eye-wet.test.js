// The eye-wet borrow's data: each sex names the generic head's eye-wet mesh, the generic the batch of its area, and an
// inert effect taken for that area reaches the sex's record as it is (none in the default document).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr } from "../../../npm/dist/character/avatar/library/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/index.js";
import { genericDefaults } from "../../../src/character/avatar/data/defaults/generic.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));
const avatarData = JSON.parse(readFileSync(new URL("../../../src/character/avatar/data/avatarData.json", import.meta.url), "utf8"));

test("each sex names the eye-wet mesh and the generic its area's batch, as the old data does", () =>
{
    assert.equal(documentJson.generic.eyeWetBatch, avatarData.generic.eyeWetBatch);
    for (const sex of [ "female", "male" ])
    {
        assert.equal(documentJson[sex].eyeWetMesh, genericDefaults.sexes.find(row => row.name === sex).eyeWetMesh);
        assert.equal(documentJson[sex].eyeWetEffect, null);
    }
});

test("an eye-wet effect the builder took reaches the sex's record, inert and the same object", () =>
{
    const data = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" });
    const effect = new Tr2Effect();
    effect.effectFilePath = "res:/graphics/effect/managed/interior/avatar/eyewetnessshader.fx";
    data.male.eyeWetEffect = effect;
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    assert.equal(mgr.GetSexData("male").eyeWetEffect, effect);
    assert.equal(mgr.GetSexData("male").eyeWetMesh, "EyeWet_GeoShape");
    assert.equal(mgr.GetSexData("female").eyeWetEffect, null);
});
