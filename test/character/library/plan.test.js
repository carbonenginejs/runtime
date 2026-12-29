import assert from "node:assert/strict";
import test from "node:test";
import {
    CjsAvatarLibData, CjsAvatarLibDataMgr, CjsAvatarPartData, CjsAvatarPartDataEntry, CjsAvatarPlan
} from "../../../npm/dist/character/avatar/library/index.js";

// Hair and tattoo take the same colours. Only the tattoo feeds a bake.
const library = new CjsAvatarLibDataMgr();
const data = CjsAvatarLibData.from({
    female: {
        name: "female",
        partTypes: [
            { name: "archetype", buildKind: "skinnedMesh", bake: "skin", partCategory: "archetypes" },
            { name: "feet", buildKind: "skinnedMesh", partCategory: "feet" },
            { name: "hair", buildKind: "hair", partCategory: "hair" },
            { name: "tattoo", buildKind: "none", bake: "skin", partCategory: "tattoo" }
        ],
        parts: [
            { name: "base", category: "archetype", dependants: [ "bare" ] },
            { name: "bare", category: "feet" },
            { name: "boots", category: "feet" },
            { name: "bob", category: "hair", colorSets: [ "black", "blue" ] },
            { name: "ink", category: "tattoo", colorSets: [ "black", "blue" ] }
        ]
    },
    generic: {},
    patterns: [ { name: "stripes", resFilePath: "res:/x/stripes.png" } ],
    colorSets: [
        { name: "black", colors: [ { name: "1", value: [ 0, 0, 0, 1 ] } ] },
        { name: "blue", colors: [ { name: "1", value: [ 0, 0, 1, 1 ] } ] }
    ]
}, { source: "json" });
assert.equal(library.SetData(data), true);

function recipe()
{
    return CjsAvatarPartData.from({
        sex: "female",
        parts: [
            { category: "archetype", name: "base" },
            { category: "hair", name: "bob" },
            { category: "tattoo", name: "ink" }
        ]
    }, { source: "json" });
}

function resolve(parts)
{
    const plan = new CjsAvatarPlan();
    plan.Setup(parts, library);
    return plan;
}

test("a recipe alone resolves worn parts, a carrier and the skin bake", () =>
{
    const plan = resolve(recipe());
    assert.equal(plan.IsValid(), true);
    assert.deepEqual([ ...plan.slots.keys() ], [ "archetype", "hair", "tattoo", "feet", "skin" ]);
    assert.equal(plan.GetSlot("feet").part.name, "bare");
    assert.equal(plan.GetSlot("hair").buildKind, "hair");
    assert.equal(plan.GetSlot("hair").colorSet.name, "black");
    const skin = plan.GetSlot("skin");
    assert.equal(skin.buildKind, "bake");
    assert.deepEqual(skin.reads.map(read => read.part.name), [ "base", "ink" ]);
});

test("GetValues through JSON restores the same plan and recipe values", () =>
{
    const parts = recipe();
    parts.scale = 1.125;
    parts.GetPart("hair").colorSet = "blue";
    parts.GetPart("tattoo").colors = [ [ 0, 1, 0, 1 ] ];
    const before = resolve(parts);
    const restored = CjsAvatarPartData.from(JSON.parse(JSON.stringify(parts.GetValues())), { source: "json" });
    assert.equal(restored.scale, parts.scale);
    assert.equal(restored.GetPart("hair").colorSet, "blue");
    assert.deepEqual(Array.from(restored.GetPart("tattoo").colors[0]), [ 0, 1, 0, 1 ]);
    assert.deepEqual(CjsAvatarPlan.compare(before, resolve(restored)), []);
});

test("boots replace the carrier in the feet slot alone", () =>
{
    const parts = recipe();
    const before = resolve(parts);
    parts.parts.push(CjsAvatarPartDataEntry.from({ category: "feet", name: "boots" }, { source: "json" }));
    const after = resolve(parts);
    assert.equal(after.GetSlot("feet").part.name, "boots");
    assert.deepEqual(CjsAvatarPlan.compare(before, after), [ "feet" ]);
});

test("scale changes no build slots", () =>
{
    const parts = recipe();
    const before = resolve(parts);
    parts.scale = 1.125;
    assert.deepEqual(CjsAvatarPlan.compare(before, resolve(parts)), []);
});

test("hair colours are values while tattoo colours change only the skin bake", () =>
{
    const parts = recipe();
    const before = resolve(parts);
    parts.GetPart("hair").colorSet = "blue";
    const hair = resolve(parts);
    assert.equal(hair.GetSlot("hair").colorSet.name, "blue");
    assert.deepEqual(hair.GetSlot("hair").colors, []);
    assert.deepEqual(CjsAvatarPlan.compare(before, hair), []);

    parts.GetPart("hair").colors = [ [ 0, 1, 0, 1 ] ];
    const tinted = resolve(parts);
    assert.deepEqual(Array.from(tinted.GetSlot("hair").colors[0]), [ 0, 1, 0, 1 ]);
    assert.deepEqual(CjsAvatarPlan.compare(hair, tinted), []);

    parts.GetPart("tattoo").colorSet = "blue";
    const ink = resolve(parts);
    assert.deepEqual(CjsAvatarPlan.compare(tinted, ink), [ "skin" ]);

    parts.GetPart("tattoo").colors = [ [ 0, 1, 0, 1 ] ];
    assert.deepEqual(CjsAvatarPlan.compare(ink, resolve(parts)), [ "skin" ]);
});

test("installing a pattern again rebuilds the slots that read it", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    const plan = parts =>
    {
        const resolved = new CjsAvatarPlan();
        resolved.Setup(parts, mgr);
        return resolved;
    };
    const parts = recipe();
    parts.GetPart("tattoo").pattern = "stripes";
    const before = plan(parts);
    assert.equal(before.GetSlot("tattoo").reads[0].pattern, mgr.GetPatternData("stripes"));
    assert.deepEqual(CjsAvatarPlan.compare(before, plan(parts)), []);

    assert.equal(mgr.UpdatePattern("stripes", data.patterns[0]), true);
    assert.deepEqual(CjsAvatarPlan.compare(before, plan(parts)), [ "tattoo", "skin" ]);
});

test("installing the generic again rebuilds every slot", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(data), true);
    const before = new CjsAvatarPlan(), after = new CjsAvatarPlan();
    before.Setup(recipe(), mgr);
    assert.equal(before.genericData, mgr.GetGenericData());

    assert.equal(mgr.UpdateGeneric(data.generic), true);
    after.Setup(recipe(), mgr);
    assert.deepEqual(CjsAvatarPlan.compare(before, after), [ ...after.slots.keys() ]);
    assert.equal(after.slots.size, 5);
});

test("the morph holds the fitting weights, and only a change of weights or of a fitting part rebuilds it", () =>
{
    const shape = (name, weight) => ({ modifierPath: "utilityshapes/" + name, targetName: name, weight });
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from({
        female: {
            name: "female",
            partTypes: [
                { name: "archetype", buildKind: "skinnedMesh", archetype: true },
                { name: "topMiddle", buildKind: "skinnedMesh" },
                { name: "topOuter", buildKind: "skinnedMesh" },
                { name: "hair", buildKind: "hair" }
            ],
            parts: [
                { name: "base", category: "archetype" },
                { name: "shirt", category: "topMiddle", utilityRequests: [ shape("pinchhipsshape", 1), shape("loosechestshape", 0.3) ] },
                { name: "jacket", category: "topOuter", utilityRequests: [ shape("pinchhipsshape", 0.5) ], utilityOcclusions: [ shape("loosechestshape", 1) ] },
                { name: "bob", category: "hair" },
                { name: "bun", category: "hair" }
            ]
        },
        generic: {}
    }, { source: "json" })), true);
    const parts = CjsAvatarPartData.from({
        sex: "female",
        parts: [ { category: "archetype", name: "base" }, { category: "topMiddle", name: "shirt" }, { category: "topOuter", name: "jacket" }, { category: "hair", name: "bob" } ]
    }, { source: "json" });
    const plan = () =>
    {
        const resolved = new CjsAvatarPlan();
        resolved.Setup(parts, mgr);
        return resolved;
    };

    const before = plan(), morph = before.GetSlot(CjsAvatarPlan.MORPH);
    assert.equal(morph.buildKind, CjsAvatarPlan.MORPH);
    assert.deepEqual(Object.fromEntries(morph.weights), { pinchhipsshape: 1, loosechestshape: 0.3 - 1 });
    assert.deepEqual(morph.reads.map(read => read.part.name), [ "base", "shirt", "jacket" ]);
    assert.equal(before.GetSlot("hair").weights, null);

    parts.GetPart("hair").name = "bun";
    const hair = plan();
    assert.deepEqual(CjsAvatarPlan.compare(before, hair), [ "hair" ]);

    parts.utilityShapes.push(CjsAvatarPartData.from({ utilityShapes: [ { name: "utilityshapes/pinchinnershape", value: 1 } ] }, { source: "json" }).utilityShapes[0]);
    const own = plan();
    assert.equal(own.GetSlot(CjsAvatarPlan.MORPH).weights.get("pinchinnershape"), 1);
    assert.deepEqual(CjsAvatarPlan.compare(hair, own), [ CjsAvatarPlan.MORPH ]);

    parts.parts.Remove(2);
    const open = plan();
    assert.deepEqual(Object.fromEntries(open.GetSlot(CjsAvatarPlan.MORPH).weights), { pinchinnershape: 1, pinchhipsshape: 1, loosechestshape: 0.3 });
    assert.deepEqual(CjsAvatarPlan.compare(own, open), [ CjsAvatarPlan.MORPH, "topOuter" ]);

    // The archetype's strength and sculpt are the morph's reads alone.
    parts.GetPart("archetype").strength = 0.5;
    const strong = plan();
    assert.equal(strong.GetSlot(CjsAvatarPlan.MORPH).reads[0].strength, 0.5);
    assert.deepEqual(CjsAvatarPlan.compare(open, strong), [ CjsAvatarPlan.MORPH ]);
    parts.GetPart("archetype").sculpt.push(CjsAvatarPartDataEntry.from({ sculpt: [ { name: "cheeksupper_rightshape", value: 0.25 } ] }, { source: "json" }).sculpt[0]);
    const sculpted = plan();
    assert.deepEqual(sculpted.GetSlot(CjsAvatarPlan.MORPH).reads[0].sculpt, [ { name: "cheeksupper_rightshape", value: 0.25 } ]);
    assert.deepEqual(CjsAvatarPlan.compare(strong, sculpted), [ CjsAvatarPlan.MORPH ]);

    // Without the archetype there is nothing to morph onto, though the shirt still fits.
    parts.parts.Remove(0);
    assert.equal(plan().GetSlot(CjsAvatarPlan.MORPH), null);
});

test("the scene inputs are read by every slot that draws meshes, and by nothing else", () =>
{
    const interior = new CjsAvatarPlan(), v5 = new CjsAvatarPlan();
    interior.Setup(recipe(), library);
    v5.Setup(recipe(), library, 1);
    assert.equal(interior.sceneInputs, 0);
    assert.equal(v5.GetSlot("hair").reads[0].sceneInputs, 1);
    assert.equal(v5.GetSlot("skin").reads[0].sceneInputs, null);
    const drawn = [ ...v5.slots.values() ].filter(slot => slot.buildKind !== "" && slot.buildKind !== CjsAvatarPlan.BAKE).map(slot => slot.name);
    assert.deepEqual(CjsAvatarPlan.compare(interior, v5), drawn);
});

test("a part's weight is a read of its bake alone", () =>
{
    const parts = recipe();
    const before = resolve(parts);
    assert.equal(before.GetSlot("skin").reads[1].weight, 1);
    parts.GetPart("tattoo").weight = 0.5;
    const after = resolve(parts);
    assert.equal(after.GetSlot("skin").reads[1].weight, 0.5);
    assert.deepEqual(CjsAvatarPlan.compare(before, after), [ "skin" ]);
});

test("a hood suppresses the shirt it occludes and hides the generic head; the carrier still shows", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from({
        female: {
            name: "female",
            genericHead: "head/head_generic",
            partTypes: [
                { name: "archetype", buildKind: "skinnedMesh", archetype: true, partCategory: "archetypes" },
                { name: "topinner", buildKind: "skinnedMesh", partCategory: "topinner" },
                { name: "topMiddle", buildKind: "skinnedMesh", partCategory: "topmiddle" },
                { name: "outer", buildKind: "skinnedMesh", partCategory: "outer" }
            ],
            parts: [
                { name: "base", category: "archetype", partPath: "archetypes/cdshape", dependants: [ "torso" ] },
                { name: "torso", category: "topinner", partPath: "topinner/torso_nude" },
                { name: "shirt", category: "topMiddle", partPath: "topmiddle/shirt01" },
                { name: "hood", category: "outer", partPath: "outer/hood01", occludes: [ "head", "topmiddle" ] }
            ]
        },
        generic: {}
    }, { source: "json" })), true);
    const parts = CjsAvatarPartData.from({
        sex: "female",
        parts: [ { category: "archetype", name: "base" }, { category: "topMiddle", name: "shirt" }, { category: "outer", name: "hood" } ]
    }, { source: "json" });
    const plan = new CjsAvatarPlan();
    plan.Setup(parts, mgr);
    assert.deepEqual([ ...plan.slots.keys() ], [ "archetype", "outer", "topinner", CjsAvatarPlan.MORPH ]);
    assert.equal(plan.GetSlot("archetype").reads[0].shown, false);

    parts.parts.Remove(2);
    plan.Setup(parts, mgr);
    assert.deepEqual([ ...plan.slots.keys() ], [ "archetype", "topMiddle", "topinner", CjsAvatarPlan.MORPH ]);
    assert.equal(plan.GetSlot("archetype").reads[0].shown, true);
});

test("the brow carrier shows while a drawn part dresses it and none occludes it", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from({
        female: {
            name: "female",
            genericHead: "head/head_generic",
            partTypes: [
                { name: "archetype", buildKind: "skinnedMesh", archetype: true, partCategory: "archetypes" },
                { name: "eyebrows", buildKind: "", carrier: true, partCategory: "makeup/eyebrows" },
                { name: "accessories/browbase", buildKind: "skinnedMesh", partCategory: "accessories/browbase", consumer: "browCarrier" },
                { name: "mask", buildKind: "skinnedMesh", partCategory: "accessories/masks" }
            ],
            parts: [
                { name: "base", category: "archetype", partPath: "archetypes/cdshape", dependants: [ "brow" ] },
                { name: "brow", category: "accessories/browbase", partPath: "accessories/browbase/cd" },
                { name: "thin", category: "eyebrows", partPath: "makeup/eyebrows/thin" },
                { name: "paint", category: "mask", partPath: "accessories/masks/paint", occludes: [ "accessories/browbase" ] }
            ]
        },
        generic: { browCarrier: "accessories/browbase" }
    }, { source: "json" })), true);
    const plan = entries =>
    {
        const resolved = new CjsAvatarPlan();
        resolved.Setup(CjsAvatarPartData.from({ sex: "female", parts: entries }, { source: "json" }), mgr);
        return resolved;
    };
    const base = { category: "archetype", name: "base" }, thin = { category: "eyebrows", name: "thin" }, paint = { category: "mask", name: "paint" };
    assert.equal(plan([ base ]).GetSlot("accessories/browbase"), null, "nothing dresses it");
    assert.equal(plan([ base, thin ]).GetSlot("accessories/browbase").part.name, "brow");
    assert.equal(plan([ base, thin, paint ]).GetSlot("accessories/browbase"), null, "a face paint occludes it");
});

test("a mesh dependant draws in the version its owner's tuck picks, while its owner lists it and nothing hides it", () =>
{
    const mgr = new CjsAvatarLibDataMgr();
    assert.equal(mgr.SetData(CjsAvatarLibData.from({
        female: {
            name: "female",
            partTypes: [
                { name: "topMiddle", buildKind: "skinnedMesh", partCategory: "topmiddle" },
                { name: "outer", buildKind: "skinnedMesh", partCategory: "outer" },
                { name: "dependants/drape", buildKind: "skinnedMesh", partCategory: "dependants/drape", consumer: "dependants/drape/standard" }
            ],
            parts: [
                { name: "shirt", category: "topMiddle", partPath: "topmiddle/shirt01", modifierDependants: [ "dependants/drape/standard" ] },
                { name: "plain", category: "topMiddle", partPath: "topmiddle/plain01" },
                { name: "coat", category: "outer", partPath: "outer/coat01", meshOccludes: [ "dependants/drape" ] },
                { name: "drape", category: "dependants/drape", partPath: "dependants/drape/standard", version: 0 },
                { name: "drape_tuck", category: "dependants/drape", partPath: "dependants/drape/standard", version: 1 }
            ]
        },
        generic: { meshDependants: [ { path: "dependants/drape/standard", owner: "topMiddle", diffuseOwner: "", state: "tuck" } ] }
    }, { source: "json" })), true);
    const parts = CjsAvatarPartData.from({ sex: "female", parts: [ { category: "topMiddle", name: "shirt" } ] }, { source: "json" });
    const plan = () =>
    {
        const resolved = new CjsAvatarPlan();
        resolved.Setup(parts, mgr);
        return resolved;
    };
    const path = "dependants/drape/standard";

    const standard = plan();
    assert.equal(standard.GetSlot(path).part.name, "drape");
    parts.GetPart("topMiddle").tuck = 1;
    const tucked = plan();
    assert.equal(tucked.GetSlot(path).part.name, "drape_tuck");
    assert.deepEqual(CjsAvatarPlan.compare(standard, tucked), [ path ], "a tuck edit rebuilds the drape alone");

    parts.parts.push(CjsAvatarPartDataEntry.from({ category: "outer", name: "coat" }, { source: "json" }));
    assert.equal(plan().GetSlot(path), null, "a coat's meshOccludes hide it");
    parts.parts.Remove(1);
    parts.GetPart("topMiddle").name = "plain";
    assert.equal(plan().GetSlot(path), null, "an owner that does not list it draws none");
});

test("an unknown worn part leaves its slot for the carrier", () =>
{
    const parts = recipe();
    const before = resolve(parts);
    parts.parts.push(CjsAvatarPartDataEntry.from({ category: "feet", name: "missing" }, { source: "json" }));
    const after = resolve(parts);
    assert.equal(after.IsValid(), true);
    assert.equal(after.GetSlot("feet").part.name, "bare");
    assert.deepEqual(CjsAvatarPlan.compare(before, after), []);
});

test("an unknown sex invalidates the plan and clears previously resolved slots", () =>
{
    const parts = recipe();
    const plan = resolve(parts);
    parts.sex = "unknown";
    plan.Setup(parts, library);
    assert.equal(plan.IsValid(), false);
    assert.equal(plan.slots.size, 0);
});
