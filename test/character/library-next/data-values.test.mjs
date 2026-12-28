// Checks that the reworked mockup carries every value of today's avatarData.json: each partType row on its Set, each
// generic key either on the Set it moved to (value compared) or listed as staying generic or leaving as UI.
import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { loadLibrary, carries, plainStrings, engineValues, runtime } from "./support.mjs";
const { blue } = await runtime("blue/index.js");
const data = JSON.parse(fs.readFileSync(new URL("../../../src/character/avatar/data/avatarData.json", import.meta.url), "utf8"));
const A = data.generic;

// Keys of the partType rows that are not carried: editor presentation (leaves for ClassInfoUI) and names the class gives.
const ROW_UI = [ "sectionFields", "paletteMenu", "paletteLabel", "optionLabel", "optionNamesPalette" ];
const ROW_CLASS = [ "name", "archetype" ];

// Generic keys that stay in the generic, by reason (PARTS.md, The generic).
const STAYS = {
    "every type's options and palettes": [ "defaultVariation", "textureGarmentRoles", "paletteAreas", "defaultPalettes", "sharedPaletteFolder", "utilityShapeFolder", "meshDependantVersionPattern", "defaultTuckStates", "patternFolder", "patternSuffix" ],
    "the compositor's targets and operations": [ "targetOrder", "coverageClears", "coverageClearOperation", "neutralLayers", "neutralOperation", "coverageChannel", "colorizedOperation", "colorizedPlainOperation", "patternOperation", "operations", "textureEncodings", "medianAlphaStride", "textureAtlasParameter", "materialMaps", "materialOperation" ],
    "the effect swaps' setups, V5 entries and V5 reflection rows (per effect or consumer group, no type)": [ "swapEffectSetups", "v5Effects", "spaceReflections" ],
    "morph names, any morph": [ "morphNameSuffix" ],
    "the library build's inputs": [ "coverItemsFile", "coverLocationsFile" ],
    "the shoe soles, by item, and the bones they move (the sole step reads them from the generic)": [ "feetSoles", "soleBones" ],
    "animation and movement": [ "additiveBlendMode", "animationLayers", "movementStatesFile", "movementGroup", "movementMaxAliasCount", "movementStartState", "movementBone", "movementPoseOrder", "movementUpdateThrottle", "movementStateVariable", "movementTurnVariable", "movementRequestVariable", "movementRotationVariable", "movementHandOverVariable", "movementBlendVariable", "movementClipEvent", "movementClipBlendTime", "movementClipVariable", "movementSequenceVariable", "movementSequenceCallback", "movementClipCallback", "movementSaveSequence", "movementLoadSequence", "movementClips", "movementSequences", "movementEmotes" ],
    "the sculpt tool": [ "sculptZoneMaps", "sculptZones", "sculptPattern", "sculptOverlayEffect", "sculptZoneMapParameter", "sculptPatternParameter", "sculptZoneParameter", "sculptPositionParameter", "sculptOverlayParameters", "sculptMorphPattern", "sculptMorphDirections", "sculptRange", "sculptDragScale", "sculptDragAxes", "sculptControls", "sculptGroups", "sculptFittingGroup", "sculptFittingGroupTitle", "sculptMorphLabelPattern", "sculptMorphLabelSeparator", "sculptMorphLabelJoin" ],
    "editor and stage (UI, leaves later)": [ "partValueRanges", "sections", "sectionMap", "sectionFields", "defaultSectionFields", "sexLabels", "recipeLabelPattern", "paletteLabelSeparator", "neutralPaletteLabel", "paletteShadeLabels", "paletteNameLabels", "optionLabelSeparator", "optionLabelJoin", "defaultLightSet", "defaultLightRig", "lightLabelPattern", "animationClipLabelPattern", "animationClipLabelSeparator", "animationClipLabelJoin", "debugModes", "debugModeLabels", "debugColors", "debugColorMap", "debugColorScales", "debugTextures" ]
};
const STAYS_PREFIX = { backdrop: "editor and stage (UI, leaves later)", stage: "editor and stage (UI, leaves later)" };

for (const ownerName of ["female", "male"])
test("all part-type values and moved avatar generic values match today" + " (" + ownerName + ")", async () =>
{
    const { library: R, CjsAvatarPartData } = loadLibrary();
const L = R[ownerName];
    let issues = 0, checked = 0;
    const check = (label, expected, actual) =>
    {
        checked++;
        if (!carries(expected, actual)) { issues++; console.log(`DIFFERS ${label}: data ${JSON.stringify(expected).slice(0, 300)} mockup ${JSON.stringify(actual).slice(0, 300)}`); }
    };

    // ---- the partType rows ----
    for (const row of data.partType)
    {
        const set = L[row.name];
        if (!set) { issues++; console.log(`MISSING Set ${row.name}`); continue; }
        for (const [ key, value ] of Object.entries(row))
        {
            if (ROW_UI.includes(key) || ROW_CLASS.includes(key)) continue;
            if (key === "targets") check(`${row.name}.targets`, value.reduce((mask, name) => mask | CjsAvatarPartData.Target[name], 0), set.targets);
            else if (key === "partCategory") check(`${row.name}.folder`, value, set.folder);
            else if (key === "bakeSize") check(`${row.name}.bakeSize`, value, [ set.bakeWidth, set.bakeHeight ]);
            else check(`${row.name}.${key}`, value, set[key]);
        }
        if (row.numColorAreas === undefined) check(`${row.name}.numColorAreas (default)`, 3, set.numColorAreas);
        for (const key of [ "weighted", "gloss", "colorLocation", "baseColor" ])
            if (!(key in row) && key in set) { issues++; console.log(`EXTRA ${row.name}.${key}: not in the row`); }
    }

    // ---- the generic keys that moved ----
    const swapPairs = rows => rows.map(e => ({ name: e.effect, value: e.replacement }));
    const allBindings = [ R.generic.foundation, L.topMiddle.drape, L.bottomOuter.topTuckMesh, ...Object.values(L).filter(v => blue.classes.DynamicCast(v, CjsAvatarPartData) !== null) ].flatMap(set => set.outputBindings ?? []);
    // the garment rows are declared by each of the four garment Sets, so compare the distinct rows
    const sortJ = list => [ ...new Set(list.map(e => JSON.stringify({ consumer: e.consumer, parameter: e.parameter, output: e.output }))) ].sort();
    const MOVED = {
        eyeMaps: () => [ A.eyeMaps.map(e => ({ name: e.name, resFilePath: e.value })), L.eyes.eyeMaps ],
        eyeRegion: () => [ A.eyeRegion, L.eyes.eyeRegion ],
        eyeWetBatch: () => [ A.eyeWetBatch, L.eyes.eyeWetBatch ],
        browMaps: () => [ A.browMaps, plainStrings(L.eyebrows.browMaps) ],
        hairPrimaryArea: () => [ A.hairPrimaryArea, L.hair.primaryArea ],
        beardEffectFile: () => [ A.beardEffectFile, L.beard.effectFile ],
        beardEffectShader: () => [ A.beardEffectShader, L.beard.effectShader ],
        beardEffectBatch: () => [ A.beardEffectBatch, L.beard.effectBatch ],
        beardSourceBatches: () => [ A.beardSourceBatches, plainStrings(L.beard.sourceBatches) ],
        beardAreaName: () => [ A.beardAreaName, L.beard.areaName ],
        eyelashMaps: () => [ A.eyelashMaps, L.eyelashes.eyelashMaps ],
        lashMaps: () => [ A.lashMaps, L.eyelashes.lashMaps ],
        eyelashOutput: () => [ A.eyelashOutput, L.eyelashes.output ],
        eyelashColors: () => [ A.eyelashColors, L.eyelashes.colors ],
        eyelashNumColorAreas: () => [ A.eyelashNumColorAreas, L.eyelashes.numColorAreas ],
        bloodlineHeadFolder: () => [ A.bloodlineHeadFolder, L.archetype.bloodlineHeadFolder ],
        bloodlinePattern: () => [ A.bloodlinePattern, L.archetype.bloodlinePattern ],
        archetypeMorphPattern: () => [ A.archetypeMorphPattern, L.archetype.archetypeMorphPattern ],
        morphTargetPattern: () => [ A.morphTargetPattern, L.archetype.morphTargetPattern ],
        morphTargetUpperCase: () => [ A.morphTargetUpperCase, L.archetype.morphTargetUpperCase ],
        morphTargetSuffix: () => [ A.morphTargetSuffix, L.archetype.morphTargetSuffix ],
        defaultScale: () => [ A.defaultScale, L.archetype.defaultScale ],
        foundationBindings: () => [ A.foundationBindings, R.generic.foundation.bindings ],
        foundationSupportMaps: () => [ A.foundationSupportMaps, R.generic.foundation.supportMaps ],
        headSupportMaps: () => [ A.headSupportMaps, plainStrings(R.generic.foundation.headSupportMaps) ],
        bodyMaps: () => [ A.bodyMaps, R.generic.foundation.bodyMaps ],
        cutMaskClipValue: () => [ A.cutMaskClipValue, R.generic.foundation.cutMaskClipValue ],
        bodyEffects: () => [ A.bodyEffects, swapPairs(R.generic.foundation.effects) ],
        meshDependantEffects: () => [ [ A.meshDependantEffects, A.meshDependantEffects ], [ swapPairs(L.topMiddle.drape.effects), swapPairs(L.bottomOuter.topTuckMesh.effects) ] ],
        garmentEffects: () =>
        {
            const sets = [ "bottomOuter", "feet", "topOuter", "outer", "hair", "glasses", "earsLow", "earsHigh", "ears", "nose", "lips", "chin", "brow", "mask" ];
            const others = data.partType.map(r => r.name).filter(n => !sets.includes(n) && L[n].effects !== undefined);
            if (others.length) { issues += others.length; console.log(`EXTRA effects on ${others}`); }
            return [ sets.map(() => A.garmentEffects), sets.map(n => swapPairs(L[n].effects)) ];
        },
        outputBindings: () => [ sortJ(A.outputBindings), sortJ(allBindings) ],
        bakeOrder: () => [ A.bakeOrder, R.generic.bakeOrder ],
        // A step keeps its part types, flags and reads; `sources` is gone; a step with part types takes its build class
        // from their Sets (each compared below); the body step also builds the eyelashes, now a type.
        buildOrder: () =>
        {
            for (const step of A.buildOrder) for (const name of step.partTypes) check(`buildOrder ${step.buildClass} builds ${name}`, step.buildClass, L[name].buildClass);
            check("eyelashes are built by the body step", "CjsAvatarBuildBody", L.eyelashes.buildClass);
            return [ A.buildOrder.map(({ sources, ...step }) => ({ ...step, buildClass: step.partTypes.length ? "" : step.buildClass, partTypes: step.buildClass === "CjsAvatarBuildBody" ? [ ...step.partTypes, "eyelashes" ] : step.partTypes, reads: step.reads ?? [] })), R.generic.buildOrder ];
        }
    };
    const stays = [], unclassified = [];
    for (const key of Object.keys(A))
    {
        if (MOVED[key]) { const [ expected, actual ] = MOVED[key](); check(`generic.${key}`, expected, actual); continue; }
        const reason = Object.entries(STAYS).find(([ , keys ]) => keys.includes(key))?.[0] ?? Object.entries(STAYS_PREFIX).find(([ p ]) => key.startsWith(p))?.[1];
        if (reason) stays.push(key); else unclassified.push(key);
    }
    if (unclassified.length) { issues += unclassified.length; console.log(`UNCLASSIFIED generic keys: ${unclassified.join(", ")}`); }
    console.log(`avatarData.json: ${data.partType.length} rows, ${Object.keys(A).length} generic keys (${Object.keys(MOVED).length} moved, ${stays.length} stay); ${checked} values compared; issues: ${issues}`);
    assert.equal(issues, 0);
});

test("retained avatar generic values are preserved; presentation stays outside the library", () =>
{
    const { library: L } = loadLibrary();
    for (const key of ["outfitParts", "bodyParts"])
    {
        assert.equal(key in data.generic, false, key + " is demo policy, not runtime catalogue data");
        assert.equal(key in L.generic, false, key + " must not enter the protected library");
    }
    const ui = ["partValueRanges","sections","sectionMap","sectionFields","defaultSectionFields","sexLabels","recipeLabelPattern","paletteLabelSeparator","neutralPaletteLabel","paletteShadeLabels","paletteNameLabels","optionLabelSeparator","optionLabelJoin","defaultLightSet","defaultLightRig","lightLabelPattern","animationClipLabelPattern","animationClipLabelSeparator","animationClipLabelJoin","debugModes","debugModeLabels","debugColors","debugColorMap","debugColorScales","debugTextures","sculptFittingGroupTitle","sculptMorphLabelPattern","sculptMorphLabelSeparator","sculptMorphLabelJoin"];
    for (const key of ["defaultVariation","textureGarmentRoles","paletteAreas","defaultPalettes","sharedPaletteFolder","utilityShapeFolder","meshDependantVersionPattern","defaultTuckStates","patternFolder","patternSuffix","targetOrder","coverageClears","coverageClearOperation","neutralLayers","neutralOperation","coverageChannel","colorizedOperation","colorizedPlainOperation","patternOperation","operations","textureEncodings","medianAlphaStride","textureAtlasParameter","materialMaps","materialOperation","swapEffectSetups","v5Effects","spaceReflections","feetSoles","soleBones","morphNameSuffix","additiveBlendMode","animationLayers","movementStatesFile","movementGroup","movementMaxAliasCount","movementStartState","movementBone","movementPoseOrder","movementUpdateThrottle","movementStateVariable","movementTurnVariable","movementRequestVariable","movementRotationVariable","movementHandOverVariable","movementBlendVariable","movementClipEvent","movementClipBlendTime","movementClipVariable","movementSequenceVariable","movementSequenceCallback","movementClipCallback","movementSaveSequence","movementLoadSequence","movementClips","movementSequences","movementEmotes","sculptZoneMaps","sculptZones","sculptPattern","sculptOverlayEffect","sculptZoneMapParameter","sculptPatternParameter","sculptZoneParameter","sculptPositionParameter","sculptOverlayParameters","sculptMorphPattern","sculptMorphDirections","sculptRange","sculptDragScale","sculptDragAxes","sculptControls","sculptGroups","sculptFittingGroup","garmentRegion","garmentDiffuseMap","garmentSurfaceMaps","garmentSupportMaps","textureRoles","textureRegions","textureAtlas","textureAtlasTolerance","textureGarmentMaps","meshCopyShare","meshCopyPositionScale","meshReplaceShare","morphCorrections","sourceRoots","sourceExcludes","sourceTypes","sourceRows","sourceBlackPatterns","sourceTagNames","sourceStaticNames","sourceListForms","categories","areaShaders"])
    {
        if (Object.hasOwn(data.generic, key)) assert.ok(carries(engineValues(key, data.generic[key]), L.generic[key]), key);
    }
    for (const key of Object.keys(data.generic))
    {
        if (ui.includes(key) || /^(stage|backdrop)/.test(key)) assert.equal(key in L.generic, false, key);
    }
});
