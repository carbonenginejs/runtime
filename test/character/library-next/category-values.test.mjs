// Checks that the reworked mockup carries every value of today's generic.js: each categories row on its Set, each
// other key either on the Set it moved to (value compared) or listed as staying generic.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { loadLibrary, carries, plainStrings, runtime } from "./support.mjs";
const { blue } = await runtime("blue/index.js");
const { genericDefaults: G } = await runtime("character/avatar/data/defaults/generic.js");
for (const ownerName of ["female", "male"])
test("category and relocated generic rules match today" + " (" + ownerName + ")", () => {

const { library: R, CjsAvatarPartData, Part } = loadLibrary();
const L = R[ownerName];
let issues = 0, checked = 0;
const check = (label, expected, actual) =>
{
    checked++;
    if (!carries(expected, actual)) { issues++; console.log(`DIFFERS ${label}: data ${JSON.stringify(expected).slice(0, 300)} mockup ${JSON.stringify(actual).slice(0, 300)}`); }
};

// The Set each categories row is about (the check's own table: the library build reads it from the location table).
const SET_OF = { "archetypes": "archetype", "skintone/basic": "skin", "makeup/eyes": "eyes", "makeup/eyebrows": "eyebrows", "makeup/blush": "blush", "makeup/freckles": "freckles", "makeup/aging": "aging", "makeup/scarring": "scarring", "scars": "scars", "tattoo/head": "tattoo", "makeup/augmentations": "augmentations", "makeup/bodyaugmentations": "bodyAugmentation", "makeup/armleft": "armLeft", "makeup/armright": "armRight", "makeup/eyeshadow": "eyeshadow", "makeup/eyeliner": "eyeliner", "makeup/lipstick": "lipstick", "bottomunderwear": "bottomUnderwear", "topunderwear": "topUnderwear", "bottommiddle": "bottomMiddle", "topmiddle": "topMiddle", "bottomouter": "bottomOuter", "feet": "feet", "topouter": "topOuter", "outer": "outer", "hair": "hair", "beard": "beard", "accessories/glasses": "glasses", "accessories/earslow": "earsLow", "accessories/earshigh": "earsHigh", "accessories/ears": "ears", "accessories/nose": "nose", "accessories/lips": "lips", "accessories/chin": "chin", "accessories/brow": "brow", "accessories/masks": "mask", "makeup/eyelashes": "eyelashes" };
const FOLDER_OF_PART = { [Part.GLASSES]: "accessories/glasses", [Part.EARS_LOW]: "accessories/earslow", [Part.EARS_HIGH]: "accessories/earshigh", [Part.NOSE]: "accessories/nose", [Part.LIPS]: "accessories/lips", [Part.CHIN]: "accessories/chin", [Part.BROW]: "accessories/brow", [Part.MASK]: "accessories/masks", [Part.EARS]: "accessories/ears", [Part.PIERCINGS]: "accessories/piercings" };
const sets = Object.entries(L).filter(([ , v ]) => blue.classes.DynamicCast(v, CjsAvatarPartData) !== null);
const ACCESSORIES = [ "glasses", "earsLow", "earsHigh", "ears", "nose", "lips", "chin", "brow", "mask" ];

// ---- categories ----
const noType = [];
for (const row of G.categories)
{
    const name = SET_OF[row.name];
    if (!name) { noType.push(row.name); continue; }
    const set = L[name];
    check(`${row.name} is ${name}'s folder`, row.name, set.folder);
    for (const [ key, value ] of Object.entries(row))
    {
        if (key === "name") continue;
        if (key === "optionSources") check(`${row.name}.optionSources`, value, set.optionSources.map(part => FOLDER_OF_PART[part]));
        else if (key === "paletteOrder") check(`${row.name}.paletteOrder`, value, set.paletteOrder);
        else check(`${row.name}.${key}`, value, set[key]);
    }
}

// ---- area rules: every rule naming a category is on the Set (or mesh dependant) about it ----
const RULE_HOLDER = category => SET_OF[category] ? [ L[SET_OF[category]] ]
    : category.startsWith("dependants/drape") ? [ L.topMiddle.drape ]
    : category.startsWith("dependants/tuck") ? [ L.bottomOuter.topTuckMesh ]
    : [ R.generic.foundation ];
for (const shader of G.areaShaders)
    for (const rule of shader.rules)
        for (const category of rule.categories.map(c => c.str))
            for (const holder of RULE_HOLDER(category))
            {
                const expected = { shader: shader.shader, batches: rule.batches, regions: rule.regions, parameters: rule.parameters };
                checked++;
                if (!holder.areaRules.some(r => carries(expected, r))) { issues++; console.log(`MISSING areaShaders ${shader.shader} rule for ${category}`); }
            }
const ruleCount = [ ...sets.map(([ , s ]) => s), R.generic.foundation, L.topMiddle.drape, L.bottomOuter.topTuckMesh ].reduce((n, s) => n + (s.areaRules?.length ?? 0), 0);

// ---- the other keys that moved ----
const regionSizes = () => [ [ "body", G.accessoryBodySize ], [ "head", G.accessoryHeadSize ], [ "hair", G.accessoryHairSize ], [ "acc", G.accessoryAccSize ] ].map(([ region, [ width, height ] ]) => ({ region, width, height }));
const mesh = (entry, holder, owner) => [ entry, { path: holder.path, owner, ...(holder.diffuseOwner ? { diffuseOwner: Object.keys(Part).find(k => Part[k] === holder.diffuseOwner).toLowerCase().replace(/_(\w)/g, (m, c) => c.toUpperCase()) } : {}), state: holder.state, diffuseSize: [ holder.diffuseWidth, holder.diffuseHeight ] } ];
const sex = name =>
{
    const f = R[name].foundation, s = G.sexes.find(e => e.name === name);
    // `eyelashOption` (the sex's one eyelash item) is content now: it is in the library document, not in a class.
    const { eyelashOption, ...rules } = s;
    return [ rules, {
        name, root: f.root, skeleton: f.skeleton, defaultMorphs: f.defaultMorphs, genericHead: f.genericHead, headSkinMeshes: f.headSkinMeshes, headEyeMeshes: f.headEyeMeshes, headLashMeshes: f.headLashMeshes,
        eyelashCategory: Object.keys(SET_OF).find(k => SET_OF[k] === "eyelashes"), eyelashWidth: L.eyelashes.width, eyelashHeight: L.eyelashes.height,
        body: f.body, bodyFallbacks: f.bodyFallbacks, eyeWetReference: f.eyeWetReference, eyeWetMesh: f.eyeWetMesh, coverSex: f.coverSex
    } ];
};
const MOVED = {
    accessoryBodySize: () => [ ACCESSORIES.map(regionSizes), ACCESSORIES.map(n => L[n].regionSizes) ],
    accessoryHeadSize: () => [ 0, 0 ], accessoryHairSize: () => [ 0, 0 ], accessoryAccSize: () => [ 0, 0 ],
    hairTargetSize: () => [ G.hairTargetSize, [ L.hair.targetWidth, L.hair.targetHeight ] ],
    hairScalpTargetSize: () => [ G.hairScalpTargetSize, [ L.hair.scalpTargetWidth, L.hair.scalpTargetHeight ] ],
    beardLengthTargetSize: () => [ G.beardLengthTargetSize, [ L.beard.lengthTargetWidth, L.beard.lengthTargetHeight ] ],
    foundationMaps: () => [ G.foundationMaps, R.generic.foundation.maps ],
    foundationRequiredMaps: () => [ G.foundationRequiredMaps, R.generic.foundation.requiredMaps ],
    foundationHeadModel: () => [ G.foundationHeadModel, R.generic.foundation.headModel ],
    browSupportPrefix: () => [ G.browSupportPrefix, L.eyebrows.browSupportPrefix ],
    sculptingLimitsPattern: () => [ G.sculptingLimitsPattern, L.archetype.sculptingLimitsPattern ],
    sculptingLimitsDefault: () => [ G.sculptingLimitsDefault, L.archetype.sculptingLimitsDefault ],
    categories: () => [ 0, 0 ],
    areaShaders: () => [ 0, 0 ],
    sexes: () => { const [ f, fm ] = sex("female"), [ m, mm ] = sex("male"); return [ [ f, m ], [ fm, mm ] ]; },
    bloodlineRule: () => [ G.bloodlineRule, L.archetype.bloodlineRule ],
    bloodlineMorphTargetRule: () => [ G.bloodlineMorphTargetRule, L.archetype.bloodlineMorphTargetRule ],
    meshDependants: () => [ G.meshDependants, [ mesh(G.meshDependants[0], L.topMiddle.drape, "topMiddle")[1], mesh(G.meshDependants[1], L.bottomOuter.topTuckMesh, "bottomOuter")[1] ] ],
    exclusiveParts: () => {
        const expected = {}, actual = {};
        for (const group of G.exclusiveParts) for (const member of group.members)
        {
            expected[member.str] = group.members.filter(other => other.str !== member.str).map(other => L[other.str].part);
            actual[member.str] = L[member.str].exclusiveWith;
        }
        return [ expected, actual ];
    },
    coverExcept: () => [ G.coverExcept, sets.filter(([ , s ]) => s.coversApply === false).map(([ n ]) => Object.keys(SET_OF).find(k => SET_OF[k] === n)) ],
    bodyCarriers: () => [ G.bodyCarriers, R.generic.foundation.bodyCarriers ],
    bodyCarrierGarmentDependants: () => [ G.bodyCarrierGarmentDependants, R.generic.foundation.bodyCarrierGarmentDependants ],
    cutMaskClipResource: () => [ G.cutMaskClipResource, R.generic.foundation.cutMaskClipResource ],
    cutMaskClipInfluence: () => [ G.cutMaskClipInfluence, R.generic.foundation.cutMaskClipInfluence ],
    cutMaskClipAbove: () => [ G.cutMaskClipAbove, R.generic.foundation.cutMaskClipAbove ],
    cutMaskClipParameter: () => [ G.cutMaskClipParameter, R.generic.foundation.cutMaskClipParameter ],
    shellsDraw: () => [ G.shellsDraw, R.generic.foundation.shellsDraw ],
    backingCutoutParameter: () => [ G.backingCutoutParameter, R.generic.foundation.backingCutoutParameter ],
    backingCutoutAlpha: () => [ G.backingCutoutAlpha, R.generic.foundation.backingCutoutAlpha ]
};
const STAYS = {
    "the garment build class's configuration, shared by 13 types": [ "garmentRegion", "garmentDiffuseMap", "garmentSurfaceMaps", "garmentSupportMaps" ],
    "the compositor's texture roles and atlas": [ "textureRoles", "textureRegions", "textureAtlas", "textureAtlasTolerance", "textureGarmentMaps" ],
    "mesh copy measuring, any garment": [ "meshCopyShare", "meshCopyPositionScale", "meshReplaceShare" ],
    "rows keyed by model: morph corrections and cloth": [ "morphCorrections", "cloth" ],
    "the stage's light sets": [ "lightSets" ],
    "the library build's inputs": [ "sourceRoots", "sourceExcludes", "sourceTypes", "sourceRows", "sourceBlackPatterns", "sourceTagNames", "sourceStaticNames", "sourceListForms" ]
};
for (const [ key ] of Object.entries(G))
{
    if (MOVED[key]) { const [ expected, actual ] = MOVED[key](); check(`generic.${key}`, expected, actual); continue; }
    if (!Object.values(STAYS).some(keys => keys.includes(key))) { issues++; console.log(`UNCLASSIFIED generic.js key ${key}`); }
}
// The shader-level fields of areaShaders (parameters, default textures) stay generic: they are about shaders.
console.log(`generic.js: ${G.categories.length} categories rows (${noType.length} with no part type stay generic: ${noType.join(", ")}); ${G.areaShaders.length} area shaders, ${ruleCount} rule copies on Sets; ${Object.keys(G).length} keys (${Object.keys(MOVED).length} moved, ${Object.values(STAYS).flat().length} stay); ${checked} values compared; issues: ${issues}`);

assert.equal(issues, 0);
});

test("retained category-builder values, unused categories, shader defaults and paper dolls survive", () =>
{
    const { library: L } = loadLibrary();
    for (const key of ["defaultVariation","textureGarmentRoles","paletteAreas","defaultPalettes","sharedPaletteFolder","utilityShapeFolder","meshDependantVersionPattern","defaultTuckStates","patternFolder","patternSuffix","targetOrder","coverageClears","coverageClearOperation","neutralLayers","neutralOperation","coverageChannel","colorizedOperation","colorizedPlainOperation","patternOperation","operations","textureEncodings","medianAlphaStride","textureAtlasParameter","materialMaps","materialOperation","swapEffectSetups","morphNameSuffix","additiveBlendMode","animationLayers","movementStatesFile","movementGroup","movementMaxAliasCount","movementStartState","movementBone","movementPoseOrder","movementUpdateThrottle","movementStateVariable","movementTurnVariable","movementRequestVariable","movementRotationVariable","movementHandOverVariable","movementBlendVariable","movementClipEvent","movementClipVariable","movementSequenceVariable","movementSequenceCallback","movementClipCallback","movementSaveSequence","movementLoadSequence","movementClips","movementSequences","movementEmotes","sculptZoneMaps","sculptZones","sculptPattern","sculptOverlayEffect","sculptZoneMapParameter","sculptPatternParameter","sculptZoneParameter","sculptPositionParameter","sculptOverlayParameters","sculptMorphPattern","sculptMorphDirections","sculptRange","sculptDragScale","sculptDragAxes","sculptControls","sculptGroups","sculptFittingGroup","garmentRegion","garmentDiffuseMap","garmentSurfaceMaps","garmentSupportMaps","textureRoles","textureRegions","textureAtlas","textureAtlasTolerance","textureGarmentMaps","meshCopyShare","meshCopyPositionScale","meshReplaceShare","morphCorrections","cloth","sourceRoots","sourceExcludes","sourceTypes","sourceRows","sourceBlackPatterns","sourceTagNames","sourceStaticNames","sourceListForms"])
    {
        if (Object.hasOwn(G, key)) assert.ok(carries(G[key], L.generic[key]), key);
    }
    const setOf = {"archetypes":"archetype","skintone/basic":"skin","makeup/eyes":"eyes","makeup/eyebrows":"eyebrows","makeup/blush":"blush","makeup/freckles":"freckles","makeup/aging":"aging","makeup/scarring":"scarring","scars":"scars","tattoo/head":"tattoo","makeup/augmentations":"augmentations","makeup/bodyaugmentations":"bodyAugmentation","makeup/armleft":"armLeft","makeup/armright":"armRight","makeup/eyeshadow":"eyeshadow","makeup/eyeliner":"eyeliner","makeup/lipstick":"lipstick","bottomunderwear":"bottomUnderwear","topunderwear":"topUnderwear","bottommiddle":"bottomMiddle","topmiddle":"topMiddle","bottomouter":"bottomOuter","feet":"feet","topouter":"topOuter","outer":"outer","hair":"hair","beard":"beard","accessories/glasses":"glasses","accessories/earslow":"earsLow","accessories/earshigh":"earsHigh","accessories/ears":"ears","accessories/nose":"nose","accessories/lips":"lips","accessories/chin":"chin","accessories/brow":"brow","accessories/masks":"mask","makeup/eyelashes":"eyelashes"};
    assert.ok(carries(G.categories.filter(row => !setOf[row.name]), L.generic.categories));
    assert.ok(carries(G.areaShaders.map(({ rules, ...row }) => row), L.generic.areaShaders));
    for (const sex of [ "female", "male" ])
    {
        const title = sex[0].toUpperCase() + sex.slice(1);
        const original = JSON.parse(fs.readFileSync(new URL("../../../src/character/avatar/data/defaults/default" + title + "PaperDoll.json", import.meta.url), "utf8"));
        assert.deepEqual(L[sex].foundation.defaultPaperDoll, original);
    }
    assert.equal(L.female.eyelashes.listing.length, 0, "eyelash items belong to the document");
    for (const sex of G.sexes)
    {
        L[sex.name].eyelashes.Create( sex.eyelashOption, { folder: sex.eyelashOption });
        assert.deepEqual(L[sex.name].eyelashes.ListNames(), [ sex.eyelashOption ]);
    }
});
