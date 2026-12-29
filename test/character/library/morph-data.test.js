// The morph's library data: the generic's morph patterns and corrections and each sex's default morphs in the default
// document, value for value with the old library's data, and the data manager's records of them; and a part's utility
// shapes, whose weights stay doubles, as the plan compares them with the old fitting's.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr } from "../../../npm/dist/character/avatar/library/index.js";
import { genericDefaults } from "../../../src/character/avatar/data/defaults/generic.js";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const documentJson = read("../../../src/character/avatar/library/defaults/defaultLibrary.json");
const avatarData = read("../../../src/character/avatar/data/avatarData.json");

/** Asserts that every key of `expected` is in `actual` with an equal value; a number may be its float32 rounding. */
function contains(actual, expected, path)
{
    if (Array.isArray(expected))
    {
        assert.equal(actual.length, expected.length, path + ": length");
        for (let i = 0; i < expected.length; i++) contains(actual[i], expected[i], path + "[" + i + "]");
        return;
    }
    if (expected !== null && typeof expected === "object")
    {
        for (const key of Object.keys(expected)) if (key !== "_type") contains(actual[key], expected[key], path + "." + key);
        return;
    }
    if (typeof expected === "number" && actual !== expected) assert.equal(actual, Math.fround(expected), path);
    else assert.equal(actual, expected, path);
}

test("the document holds the old morph patterns, corrections and default morphs", () =>
{
    const values = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" }).GetValues({ skipGUIDs: true });
    assert.equal(values.generic.archetypeMorphPattern, avatarData.generic.archetypeMorphPattern);
    assert.equal(values.generic.morphNameSuffix, avatarData.generic.morphNameSuffix);
    contains(values.generic.morphCorrections, genericDefaults.morphCorrections, "morphCorrections");
    contains(values.generic.weightCorrections, genericDefaults.weightCorrections, "weightCorrections");
    assert.equal(values.generic.weightCorrections[0].name, "female-body-weight-hip");
    for (const sex of [ "female", "male" ])
    {
        contains(values[sex].defaultMorphs, genericDefaults.sexes.find(row => row.name === sex).defaultMorphs, sex + ".defaultMorphs");
    }
});

test("the manager's records carry the generic's corrections and the sex's default morphs as plain rows", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" })), true);
    const generic = mgr.GetGenericData();
    assert.equal(generic.morphCorrections[0].meshes[0].mirror[0].name, genericDefaults.morphCorrections[0].meshes[0].mirror[0].name);
    assert.deepEqual(Array.from(generic.weightCorrections[0].vertices), genericDefaults.weightCorrections[0].vertices);
    assert.deepEqual(mgr.GetSexData("female").defaultMorphs, [ { name: "BothEyeMissingShape", value: Math.fround(0.2) } ]);
});

test("a part's utility shapes reach its record with their weights as doubles", () =>
{
    const json = structuredClone(documentJson);
    const shape = (modifierPath, targetName, weight) => ({ modifierPath, targetName, weight });
    json.female.parts = [ {
        name: "skirt01", category: "bottomOuter", partPath: "bottomouter/skirt01",
        utilityRequests: [ shape("utility/tuck/skirt", "SkirtTuckShape", 0.35) ],
        utilityOcclusions: [ shape("utility/tuck/top", "TopTuckShape", 0.19999999999999996) ],
        dependantUtilityRequests: [ shape("utility/drape/skirt", "SkirtDrapeShape", 0.3) ],
        dependantUtilityOcclusions: []
    } ];
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    const part = mgr.GetPartData("female", "skirt01");
    assert.deepEqual(part.utilityRequests, [ shape("utility/tuck/skirt", "SkirtTuckShape", 0.35) ]);
    assert.deepEqual(part.utilityOcclusions, [ shape("utility/tuck/top", "TopTuckShape", 0.19999999999999996) ]);
    assert.deepEqual(part.dependantUtilityRequests, [ shape("utility/drape/skirt", "SkirtDrapeShape", 0.3) ]);
    assert.deepEqual(part.dependantUtilityOcclusions, []);
});
