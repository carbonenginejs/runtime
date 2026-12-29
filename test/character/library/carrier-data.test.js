// The data the plan's carrier rules read: the generic's mesh copy shares and garment body piece part types, each part
// type's category folder, and a part's covered folders, garment body pieces and measured mesh copies, carried into its
// record. The generic and the part types are the default document's; the part is made here, as the builder writes one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr } from "../../../npm/dist/character/avatar/library/index.js";
import { genericDefaults } from "../../../src/character/avatar/data/defaults/generic.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));
const partCategories = JSON.parse(readFileSync(new URL("../../../src/character/avatar/data/defaults/partCategories.json", import.meta.url), "utf8"));
const avatarData = JSON.parse(readFileSync(new URL("../../../src/character/avatar/data/avatarData.json", import.meta.url), "utf8"));
const pieces = genericDefaults.bodyCarrierGarmentDependants.map(entry => entry.str);

test("the generic's mesh copy shares and garment body pieces are the old generic's", () =>
{
    const generic = documentJson.generic;
    assert.equal(generic.meshCopyShare, genericDefaults.meshCopyShare);
    assert.equal(generic.meshReplaceShare, genericDefaults.meshReplaceShare);
    assert.deepEqual(generic.bodyCarrierGarmentDependants, pieces);
});

test("the nude carriers' cut mask clip, backing cutout and shell rows are the old generic's", () =>
{
    const generic = documentJson.generic;
    for (const key of [ "cutMaskClipResource", "cutMaskClipInfluence", "cutMaskClipAbove", "cutMaskClipParameter", "shellsDraw",
        "backingCutoutParameter", "backingCutoutAlpha" ]) assert.equal(generic[key], genericDefaults[key], key);
    assert.deepEqual(generic.cutMaskClipValue, avatarData.generic.cutMaskClipValue);
});

test("each sex names its generic head's folder, as the old sexes row does, and its record carries it", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" })), true);
    for (const sex of [ "female", "male" ])
    {
        const row = genericDefaults.sexes.find(entry => entry.name === sex);
        assert.equal(documentJson[sex].genericHead, row.genericHead.toLowerCase());
        assert.equal(mgr.GetSexData(sex).genericHead, row.genericHead.toLowerCase());
    }
});

test("each part type names its category folder in lower case; each garment body piece is a body carrier part type", () =>
{
    for (const sex of [ "female", "male" ])
    {
        const partTypes = documentJson[sex].partTypes;
        for (const type of avatarData.partType)
        {
            const row = partTypes.find(entry => entry.name === type.name);
            assert.equal(row.partCategory, (type.partCategory ?? partCategories.parts[type.name]).toLowerCase(), sex + " " + type.name);
        }
        for (const path of pieces)
        {
            const row = partTypes.find(entry => entry.name === path);
            assert.deepEqual([ row.partCategory, row.buildKind, row.consumer ], [ path, "skinnedMesh", "bodyCarriers" ], sex + " " + path);
        }
    }
});

test("a part's covered folders, garment body pieces and mesh copies reach its record", () =>
{
    const json = structuredClone(documentJson);
    json.male.parts = [ {
        name: "tshirt01", category: "topMiddle", partPath: "topmiddle/tshirt01",
        occludes: [ "topinner", "dependants/sleevesupper" ], modifierDependants: [ "dependants/sleevesupper/tshirt_01" ],
        meshCopies: [ { carrier: "topinner/torso_nude", share: 0.42 } ]
    } ];
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    const part = mgr.GetPartData("male", "tshirt01");
    assert.deepEqual(part.occludes, [ "topinner", "dependants/sleevesupper" ]);
    assert.deepEqual(part.modifierDependants, [ "dependants/sleevesupper/tshirt_01" ]);
    assert.deepEqual(part.meshCopies, [ { carrier: "topinner/torso_nude", share: 0.42 } ]);
    assert.equal(mgr.GetPartTypeData("male", "topMiddle").partCategory, "topmiddle");
});
