// The default document's part types: each old part type row's compose rules and area routing, value for value; the
// build kind each old build class maps to; the one bake the composed part types and the archetype name; and the data
// manager's record of a part type, in the plain shapes compose reads.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataMgr } from "../../../npm/dist/character/avatar/library/index.js";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const documentJson = read("../../../src/character/avatar/library/defaults/defaultLibrary.json");
const avatarData = read("../../../src/character/avatar/data/avatarData.json");
const library = () => CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" });

const COMPOSE = [ "areaBatches", "consumer", "areaConsumers", "targets", "regions", "channelOperations", "blend", "archetype",
    "weighted", "uncovered", "coverageClear", "defaultColors", "paletteSpecular", "projectionMode", "bakeEffect", "bakeSize",
    "bakeClearColor", "bakeTextures", "bakeVectors", "bakeFloats", "bakeDecalTextures", "bakeDecalValues", "bakeDecalFloats" ];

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

test("each part type holds its old row's compose rules and area routing, for both sexes", () =>
{
    const values = library().GetValues({ skipGUIDs: true });
    for (const sex of [ "female", "male" ])
    {
        // The old rows, a body carrier part type per garment body piece the generic names, the brow carrier's, and one
        // per mesh dependant, plus three nude carrier types.
        assert.equal(values[sex].partTypes.length, avatarData.partType.length + values.generic.bodyCarrierGarmentDependants.length + 1
            + values.generic.meshDependants.length + 3);
        for (const name of [ "topinner", "bottominner", "hands" ])
        {
            const type = values[sex].partTypes.find(row => row.name === name);
            assert.equal(type.partCategory, name);
            assert.equal(type.buildKind, "skinnedMesh");
            assert.equal(type.consumer, "bodyCarriers");
            assert.equal(type.bake, "composition");
        }
        for (const old of avatarData.partType)
        {
            const partType = values[sex].partTypes.find(row => row.name === old.name);
            assert.ok(partType, sex + " has " + old.name);
            for (const key of COMPOSE) if (old[key] !== undefined) contains(partType[key], old[key], sex + "." + old.name + "." + key);
        }
    }
});

test("build kinds follow the old build classes, and the composed part types and the archetype name one bake", () =>
{
    const female = library().female;
    const kind = name => female.partTypes.find(row => row.name === name);
    assert.deepEqual([ "archetype", "topOuter", "glasses", "hair", "skin", "tattoo", "beard" ].map(name => kind(name).buildKind),
        [ "skinnedMesh", "skinnedMesh", "skinnedMesh", "hair", "", "", "" ]);
    for (const old of avatarData.partType)
    {
        const composed = (old.targets !== undefined && old.targets.length > 0) || old.archetype === true;
        assert.equal(kind(old.name).bake, composed ? "composition" : "", old.name);
    }
    assert.equal(female.partTypes.some(row => row.name === "composition"), false, "the bake is not a part type's name");
});

test("the data manager's part-type record holds the compose rules as plain rows", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(library()), true);
    const tattoo = mgr.GetPartTypeData("female", "tattoo"), old = avatarData.partType.find(row => row.name === "tattoo");
    contains(tattoo, Object.fromEntries(COMPOSE.filter(key => old[key] !== undefined).map(key => [ key, old[key] ])), "tattoo");
    assert.deepEqual(tattoo.regions, [ { name: "head", value: "head" } ]);
    assert.equal(Array.isArray(tattoo.bakeVectors[0].value), true, "a vector row's value is a plain array");
    const hair = mgr.GetPartTypeData("male", "hair");
    assert.deepEqual(hair.areaConsumers.slice(0, 2), [ { region: "hair", batchType: "", consumer: "hair" }, { region: "body", batchType: "", consumer: "hair" } ]);
    assert.equal(mgr.GetPartTypeData("female", "topOuter").consumer, "garment");
});
