// The mesh dependants' data: the generic's rows (folder, owner, diffuse owner, state member, diffuse size), a part type
// per dependant folder's category whose areas join the group named by the dependant's path, and a version part's
// version and a part's mesh occludes carried into its record.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr } from "../../../npm/dist/character/avatar/library/index.js";
import { genericDefaults } from "../../../src/character/avatar/data/defaults/generic.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

test("the generic's mesh dependant rows are the old generic's", () =>
{
    assert.deepEqual(documentJson.generic.meshDependants.map(row => ({ path: row.path, owner: row.owner, diffuseOwner: row.diffuseOwner, state: row.state, diffuseSize: row.diffuseSize })),
        genericDefaults.meshDependants.map(row => ({ path: row.path, owner: row.owner, diffuseOwner: row.diffuseOwner ?? "", state: row.state ?? "", diffuseSize: row.diffuseSize })));
});

test("each mesh dependant's folder category is a part type whose areas join the dependant's group", () =>
{
    for (const sex of [ "female", "male" ])
    {
        for (const row of genericDefaults.meshDependants)
        {
            const category = row.path.slice(0, row.path.lastIndexOf("/"));
            const type = documentJson[sex].partTypes.find(entry => entry.name === category);
            assert.deepEqual([ type.partCategory, type.buildKind, type.consumer, type.bake ], [ category, "skinnedMesh", row.path, "" ], sex + " " + category);
        }
    }
});

test("a version part's version and a part's mesh occludes reach its record", () =>
{
    const json = structuredClone(documentJson);
    json.female.parts = [
        { name: "drape_standard_v1", category: "dependants/drape", partPath: "dependants/drape/standard", version: 1 },
        { name: "trousers01", category: "bottomOuter", partPath: "bottomouter/trousers01", meshOccludes: [ "dependants/tuck/basic" ] }
    ];
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    assert.equal(mgr.GetPartData("female", "drape_standard_v1").version, 1);
    assert.deepEqual(mgr.GetPartData("female", "trousers01").meshOccludes, [ "dependants/tuck/basic" ]);
    assert.equal(mgr.GetPartData("female", "trousers01").version, 0);
});
