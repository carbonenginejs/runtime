// The body carriers are library data with a default (the generic's body carrier members, shipped in
// factory/defaults/generic.js), and the paper doll applies the
// cut-clip rule from it (CjsPaperDollInstance.cutMaskClipEffects); no carrier list or clip rule lives in a consumer.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterDataBodyCarrier, CjsCharacterLibrary, CjsCharacterLibraryManager, CjsPaperDollInstance } from "../../../npm/dist/character/index.js";

/** The shipped body carrier rules, as the library builds them from the shipped generic. */
const fileCarriers = () => structuredClone(new CjsCharacterLibraryManager()._BodyCarriers());

const visibilityCarrier = (part, mesh, extra = {}) => ({ part, path: part, category: part.split("/")[0],
    garment: false, shown: false, meshes: [ mesh ], shells: new Set(), replaces: [], ...extra });

test("carrier visibility recomputes replacement by object identity across consecutive outfits", t =>
{
    const base = visibilityCarrier("base/nude", { name: "base" });
    const equalPath = visibilityCarrier("base/nude", { name: "other" });
    const piece = visibilityCarrier("dependants/collar", { name: "piece" }, { garment: true, replaces: [ base ] });
    const carriers = [ base, equalPath, piece ], rules = { meshCopy: { share: .5, positionScale: 123 }, shells: { draw: true } };
    t.mock.method(CjsPaperDollInstance, "meshCopyShare", () => assert.fail("no matching garment mesh"));
    CjsPaperDollInstance.ApplyBodyCarrierVisibility(carriers, [ { category: "top", occludes: [], dependants: [ "dependants/collar" ] } ], [], rules);
    assert.deepEqual(carriers.map(carrier => carrier.shown), [ true, true, true ]);
    assert.deepEqual(carriers.map(carrier => carrier.meshes[0].display), [ false, true, true ]);
    CjsPaperDollInstance.ApplyBodyCarrierVisibility(carriers, [], [], rules);
    assert.deepEqual(carriers.map(carrier => carrier.meshes[0].display), [ true, true, false ]);
});

test("shown nude meshes collect exact-name duplicate copy shares even when shells or replacements hide them", t =>
{
    const mesh = { name: "Exact" }, shell = { name: "Exact" }, hidden = { name: "Exact" }, garment = { name: "Exact" };
    const base = visibilityCarrier("base/nude", mesh);
    const shellCarrier = visibilityCarrier("shell/nude", shell, { shells: new Set([ shell ]) });
    const hiddenCarrier = visibilityCarrier("hidden/nude", hidden);
    const piece = visibilityCarrier("dependants/piece", garment, { garment: true, replaces: [ base ] });
    const carriers = [ base, shellCarrier, hiddenCarrier, piece ];
    const first = { name: "Exact" }, mismatch = { name: "exact" }, second = { name: "Exact" }, calls = [];
    const rules = { meshCopy: { share: .5, positionScale: 321 }, shells: { draw: false } };
    t.mock.method(CjsPaperDollInstance, "meshCopyShare", (copy, original, scale) =>
    {
        calls.push([ copy, original, scale ]);
        return copy === first ? .2 : .6;
    });
    const shares = CjsPaperDollInstance.ApplyBodyCarrierVisibility(carriers,
        [ { category: "top", occludes: [ "hidden" ], dependants: [ "dependants/piece" ] } ], [ first, mismatch, second, first ], rules);
    assert.deepEqual(calls, [ [ first, mesh, 321 ], [ second, mesh, 321 ], [ first, mesh, 321 ],
        [ first, shell, 321 ], [ second, shell, 321 ], [ first, shell, 321 ] ]);
    assert.deepEqual(shares, [ .2, .6, .2, .2, .6, .2 ].map(share => ({ name: "Exact", share })));
    assert.deepEqual(carriers.map(carrier => carrier.meshes[0].display), [ false, false, false, true ]);
});

test("all carrier visibility facts are computed before display changes, and display failure retains prior updates", t =>
{
    const carriers = [ "first", "second", "last" ].map(name => visibilityCarrier(name + "/nude", { name, display: "untouched" }));
    const error = Error("display failed"), order = [];
    t.mock.method(CjsPaperDollInstance, "carrierShown", carrier => { order.push(carrier.part); return true; });
    let displays = 0;
    t.mock.method(CjsPaperDollInstance, "carrierMeshDrawn", () =>
    {
        assert.ok(carriers.every(carrier => carrier.shown));
        if (++displays === 2) throw error;
        return true;
    });
    assert.throws(() => CjsPaperDollInstance.ApplyBodyCarrierVisibility(carriers, [], [], fileCarriers()), value => value === error);
    assert.deepEqual(order, carriers.map(carrier => carrier.part));
    assert.deepEqual(carriers.map(carrier => carrier.meshes[0].display), [ true, "untouched", "untouched" ]);
});

test("a carrier visibility failure preserves earlier facts without starting mesh updates", t =>
{
    const carriers = [ "first", "second", "last" ].map(name => visibilityCarrier(name + "/nude", { name, display: "untouched" }));
    const error = Error("visibility failed");
    t.mock.method(CjsPaperDollInstance, "carrierShown", carrier => { if (carrier === carriers[1]) throw error; return true; });
    t.mock.method(CjsPaperDollInstance, "carrierMeshDrawn", () => assert.fail("display pass started early"));
    assert.throws(() => CjsPaperDollInstance.ApplyBodyCarrierVisibility(carriers, [], [], fileCarriers()), value => value === error);
    assert.deepEqual(carriers.map(carrier => carrier.shown), [ true, false, false ]);
    assert.deepEqual(carriers.map(carrier => carrier.meshes[0].display), [ "untouched", "untouched", "untouched" ]);
});

test("the shipped generic holds the body carriers, and the library has no public getter or setter for them", () =>
{
    const carriers = fileCarriers();
    assert.deepEqual(carriers.parts.map(part => part.path), [ "topinner/torso_nude", "bottominner/legs_nude", "hands/hands_nude", "feet/feet_nude" ]);
    assert.deepEqual(carriers.parts[0].dependants, [ "dependants/sleevesupper", "dependants/sleeveslower" ]);
    assert.deepEqual(carriers.garmentDependants, [ "dependants/sleevesupper", "dependants/sleeveslower", "dependants/collar", "dependants/hood" ]);
    assert.deepEqual(carriers.cutMaskClip, { resource: "CutMaskMap", influence: "CutMaskInfluence", above: 0, clip: "DecalClip" });
    assert.deepEqual(carriers.meshCopy, { share: 0.1, positionScale: 10000 });
    assert.deepEqual(carriers.shells, { draw: false });
    assert.deepEqual(carriers.backingCutout, { parameter: "MaterialCutoutColor", alpha: 0 });
    for (const name of [ "GetBodyCarriers", "SetBodyCarriers" ])
        assert.equal(typeof CjsCharacterLibraryManager.prototype[name], "undefined", "no " + name + ": only the library holds them");
});

test("an installed library that holds body carriers replaces the shipped set whole, and must give the rules too", () =>
{
    const installed = new CjsCharacterLibrary();
    installed.generic.bodyCarriers.push(Object.assign(new CjsCharacterDataBodyCarrier(), { path: "custom/nude" }));
    assert.throws(() => new CjsCharacterLibraryManager(installed)._BodyCarriers(), /body carriers need their cut mask, mesh copy and backing cutout rules too/);
    Object.assign(installed.generic, { cutMaskClipResource: "Mask", cutMaskClipInfluence: "Influence", cutMaskClipAbove: .5, cutMaskClipParameter: "Clip",
        meshCopyShare: .2, meshCopyPositionScale: 100, shellsDraw: true, backingCutoutParameter: "Cutout", backingCutoutAlpha: .25 });
    assert.deepEqual(new CjsCharacterLibraryManager(installed)._BodyCarriers(), {
        parts: [ { path: "custom/nude", dependants: [] } ], garmentDependants: [],
        cutMaskClip: { resource: "Mask", influence: "Influence", above: .5, clip: "Clip" }, meshCopy: { share: .2, positionScale: 100 },
        shells: { draw: true }, backingCutout: { parameter: "Cutout", alpha: .25 }
    }, "not merged with the shipped nude parts or garment dependants");
});

test("the cut mask clips the areas holding the rule's mask whose influence is above the rule's threshold", () =>
{
    // A stand-in for Tr2Effect's two lookups, which return null for a name the effect does not have.
    const Effect = (name, resources, parameters) => ({
        name,
        GetResourceByName: key => resources.includes(key) ? {} : null,
        FindParameterByName: key => key in parameters ? { GetValue: () => parameters[key] } : null
    });
    const effects = [
        Effect("torso", [ "CutMaskMap" ], { CutMaskInfluence: 0.999 }),
        Effect("legs at 0", [ "CutMaskMap" ], { CutMaskInfluence: 0 }),
        Effect("no mask", [], { CutMaskInfluence: 1 }),
        Effect("no influence", [ "CutMaskMap" ], {}),
        Effect("hands", [ "CutMaskMap" ], { CutMaskInfluence: 0.5 })
    ];
    const rule = fileCarriers().cutMaskClip;
    assert.deepEqual(CjsPaperDollInstance.cutMaskClipEffects(effects, rule).map(effect => effect.name), [ "torso", "hands" ]);
    assert.deepEqual(CjsPaperDollInstance.cutMaskClipEffects(effects, { ...rule, above: 0.6 }).map(effect => effect.name), [ "torso" ], "the threshold is the rule's");
});

test("a carrier is shown unless a worn item fills or occludes it; a garment's body piece only while one names it", () =>
{
    const legs = { part: "bottominner/legs_nude", category: "bottominner", path: "bottominner/legs_nude", garment: false };
    const collar = { part: "dependants/collar/standard", category: "dependants/collar", path: "dependants/collar/standard", garment: true };
    const sleeves = { part: "dependants/sleevesupper/standard", category: "dependants/sleevesupper", path: "dependants/sleevesupper/standard", garment: false };
    const item = (category, occludes = [], dependants = []) => ({ category, occludes, dependants });
    assert.equal(CjsPaperDollInstance.carrierShown(legs, []), true);
    assert.equal(CjsPaperDollInstance.carrierShown(legs, [ item("bottominner") ]), false, "a worn item fills its category");
    assert.equal(CjsPaperDollInstance.carrierShown(legs, [ item("bottomouter", [ "bottominner" ]) ]), false, "occluded by category");
    assert.equal(CjsPaperDollInstance.carrierShown(sleeves, [ item("outer", [ "dependants/sleevesupper" ]) ]), false, "occluded by a parent path");
    assert.equal(CjsPaperDollInstance.carrierShown(sleeves, [ item("outer", [ "dependants/sleeves" ]) ]), true, "a prefix that is not a folder occludes nothing");
    assert.equal(CjsPaperDollInstance.carrierShown(collar, []), false, "a garment's piece needs a worn item that names it");
    assert.equal(CjsPaperDollInstance.carrierShown(collar, [ item("topouter", [], [ "dependants/collar/Standard" ]) ]), true, "named, in any case");
    assert.equal(CjsPaperDollInstance.carrierShown(collar, [ item("topouter", [], [ "dependants/collar/standard" ]), item("outer", [ "dependants/collar" ]) ]), false, "named but occluded");
});

test("carrier meshes: shells by the clip rule, backing cutouts cleared, and which meshes draw", () =>
{
    const carriers = fileCarriers();
    // A stand-in effect: one parameter object per name, as Tr2Effect.FindParameterByName returns.
    const area = (influence, cutout) =>
    {
        const parameters = {};
        if (influence !== undefined) parameters.CutMaskInfluence = { GetValue: () => influence };
        if (cutout !== undefined) parameters.MaterialCutoutColor = { value: cutout, SetValue(value) { this.value = Float32Array.from(value); } };
        return { effect: { FindParameterByName: name => parameters[name] ?? null } };
    };
    const mesh = (opaque, decal, transparent) => ({ opaqueAreas: opaque, decalAreas: decal, transparentAreas: transparent });
    const shell = mesh([], [], [ area(0.999), area(0.5) ]);
    const partly = mesh([], [], [ area(0.999), area(0) ]);
    const solid = mesh([ area(0.999) ], [], [ area(0.999) ]);
    assert.deepEqual(CjsPaperDollInstance.carrierShells([ shell, partly, solid ], carriers.cutMaskClip), [ shell ]);

    const backing = area(undefined, [ 0.2, 0.3, 0.4, 0.7 ]), clean = area(undefined, [ 0.2, 0.3, 0.4, 0 ]);
    CjsPaperDollInstance.clearBackingCutout([ mesh([ backing ], [ clean ], []) ], carriers.backingCutout);
    const cutout = backing.effect.FindParameterByName("MaterialCutoutColor").value;
    assert.deepEqual(Array.from(cutout, value => Math.round(value * 100) / 100), [ 0.2, 0.3, 0.4, 0 ], "colour kept, weight the rule's");

    const facts = { shown: true, garment: false, replaced: false, shell: false, copyShares: [] };
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn(facts, carriers), true);
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn({ ...facts, shown: false }, carriers), false);
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn({ ...facts, replaced: true }, carriers), false);
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn({ ...facts, shell: true }, carriers), false, "shells do not draw");
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn({ ...facts, shell: true }, { ...carriers, shells: { draw: true } }), true, "unless the data says so");
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn({ ...facts, copyShares: [ 0.209 ] }, carriers), false, "a bottom's LegsShape copies it");
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn({ ...facts, copyShares: [ 0 ] }, carriers), true, "a robe's cloth TorsoShape does not");
    assert.equal(CjsPaperDollInstance.carrierMeshDrawn({ ...facts, garment: true, copyShares: [ 1 ] }, carriers), true, "a garment's piece draws whole");
});
