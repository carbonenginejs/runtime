// The library's default document: the generic's composition rows from the old library's data (avatarData.json), its
// area shader rows, atlas and the sexes' head meshes from the old shipped generic (data/defaults/generic.js), and hair's
// area batch rows. The document loads as JSON, holds every source row with equal values, and round-trips GetValues.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibDataGeneric } from "../../../npm/dist/character/avatar/library/index.js";
import { genericDefaults } from "../../../src/character/avatar/data/defaults/generic.js";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const documentJson = read("../../../src/character/avatar/library/defaults/defaultLibrary.json");
const avatarData = read("../../../src/character/avatar/data/avatarData.json");
const strs = list => list.map(entry => entry.str);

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

test("the default document loads as JSON, with the generic at the root", () =>
{
    const data = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" });
    assert.equal(data.generic.constructor, CjsAvatarLibDataGeneric);
    assert.equal(data.generic.targetOrder.length, avatarData.generic.targetOrder.length);
});

test("every composition row the kept compose classes and the doll read is the old library's, value for value", () =>
{
    const values = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" }).GetValues({ skipGUIDs: true });
    const g = avatarData.generic;
    contains(values.generic.targetOrder, g.targetOrder.map(target => ({ target: target.target, outputs: target.outputs })), "targetOrder");
    for (const key of [ "bakeOrder", "operations", "outputBindings", "coverageChannel", "coverageClears", "coverageClearOperation",
        "colorizedOperation", "colorizedPlainOperation", "patternOperation", "neutralLayers", "neutralOperation", "materialMaps", "materialOperation",
        "textureEncodings", "medianAlphaStride", "debugTextures", "debugColors", "debugColorScales", "debugColorMap", "textureAtlasParameter", "v5Effects", "bodyEffects", "garmentEffects",
        "meshDependantEffects", "swapEffectSetups", "spaceReflections" ])
    {
        contains(values.generic[key], g[key], key);
    }
});

test("the area shader rows, the atlas and the sexes' head meshes are the old shipped generic's", () =>
{
    const values = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" }).GetValues({ skipGUIDs: true });
    contains(values.generic.areaShaders, genericDefaults.areaShaders.map(shader => ({
        shader: shader.shader, defaultTextures: shader.defaultTextures, defaultParameters: shader.defaultParameters,
        rules: shader.rules.map(rule => ({ categories: strs(rule.categories), batches: strs(rule.batches), regions: strs(rule.regions), parameters: rule.parameters }))
    })), "areaShaders");
    contains(values.generic.textureAtlas, genericDefaults.textureAtlas, "textureAtlas");
    assert.equal(values.generic.textureAtlasTolerance, genericDefaults.textureAtlasTolerance);
    for (const sex of [ "female", "male" ])
    {
        const row = genericDefaults.sexes.find(entry => entry.name === sex);
        for (const key of [ "headSkinMeshes", "headEyeMeshes", "headLashMeshes" ]) assert.deepEqual(values[sex][key], strs(row[key]), sex + "." + key);
    }
});

test("hair's area batch rows draw its hair-shader areas transparent", () =>
{
    const data = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" });
    const old = avatarData.partType.find(type => type.name === "hair").areaBatches;
    for (const sex of [ "female", "male" ])
    {
        const hair = data[sex].partTypes.find(type => type.name === "hair");
        contains(hair.GetValues({ skipGUIDs: true }).areaBatches, old, sex + " hair areaBatches");
    }
});

test("GetValues round-trips: the document read back writes the same JSON", () =>
{
    const values = CjsAvatarLibData.from(structuredClone(documentJson), { source: "json" }).GetValues({ skipGUIDs: true });
    assert.deepEqual(JSON.parse(JSON.stringify(values)), documentJson);
    const again = CjsAvatarLibData.from(JSON.parse(JSON.stringify(values)), { source: "json" }).GetValues({ skipGUIDs: true });
    assert.deepEqual(again, values);
});
