// The morph Setup on the default document: an archetype with a strength and a sculpt, and a jacket requesting a
// utility shape, planned against it. The weights the bake reads come from the plan's morph slot and the sex
// (`CjsAvatarLibMorph.getWeights`); the generic's corrections are read as the old catalogue read them; and each Granny
// file the doll's meshes draw becomes a morph source (`CjsAvatarLibFactory.SetupMorph`). Baking needs the geometry
// itself, which the factory test's content covers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
    CjsAvatarLibData, CjsAvatarLibFactory, CjsAvatarLibMorph, CjsAvatarPartData, CjsAvatarPlan
} from "../../../npm/dist/character/avatar/library/index.js";
import { CjsAvatarDoll } from "../../../npm/dist/character/index.js";
import { CjsAvatarModelData } from "../../../npm/dist/character/avatar/CjsAvatarModelData.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/index.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));

/** A plan of the female archetype, at half strength with one sculpt, wearing a jacket that requests a utility shape. */
function Plan()
{
    const json = structuredClone(documentJson);
    json.female.parts = [
        { name: "base", category: "archetype", morphTarget: "Deteis" },
        { name: "jacket", category: "topOuter", utilityRequests: [ { modifierPath: "utilityshapes/pinchhipsshape", targetName: "pinchhipsshape", weight: 0.75 } ] }
    ];
    const factory = new CjsAvatarLibFactory();
    assert.equal(factory.dataMgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    const plan = factory.CreatePlan(CjsAvatarPartData.from({
        sex: "female",
        parts: [
            { category: "archetype", name: "base", strength: 0.5, sculpt: [ { name: "CheeksUpper_RightShape", value: 0.25 } ] },
            { category: "topOuter", name: "jacket" }
        ]
    }, { source: "json" }));
    return { factory, plan };
}

test("the weights: the archetype's target at its strength, the default morphs, the fitting and the sculpt over them", () =>
{
    const { plan } = Plan(), weights = CjsAvatarLibMorph.getWeights(plan, plan.GetSlot(CjsAvatarPlan.MORPH));
    const defaults = documentJson.female.defaultMorphs;
    assert.equal(weights.archetype, "deteis");
    assert.equal(weights.strength, 0.5);
    assert.equal(weights.named.get(defaults[0].name.toLowerCase()), Math.fround(defaults[0].value));
    assert.equal(weights.named.get("pinchhipsshape"), 0.75);
    assert.equal(weights.named.get("cheeksupper_rightshape"), Math.fround(0.25));
    assert.equal(weights.archetypePattern.test("Deteis2"), true);
    assert.equal(weights.archetypePattern.test("Civire"), false);
    assert.equal("fatShape2".replace(weights.nameSuffix, ""), "fatShape");
});

test("the corrections are read as the old catalogue read them", () =>
{
    const { plan } = Plan(), generic = plan.genericData, weights = CjsAvatarLibMorph.getWeights(plan, plan.GetSlot(CjsAvatarPlan.MORPH));
    assert.ok(generic.morphCorrections.length > 0 && generic.weightCorrections.length > 0);
    assert.deepEqual(weights.corrections.map(rule => rule.correction), Object.values(CjsAvatarModelData.morphCorrections(generic)));
    assert.deepEqual(weights.weightCorrections, Object.values(CjsAvatarModelData.weightCorrections(generic)));
    assert.deepEqual(weights.corrections.map(rule => rule.morph.source), generic.morphCorrections.map(row => row.morph));
});

test("each Granny file the doll's meshes draw becomes a morph source with the doll's weights", () =>
{
    const { factory, plan } = Plan(), doll = new CjsAvatarDoll();
    doll.model = CjsAvatarLibFactory.createModel(plan.sexData);
    const paths = [ "res:/x/body.gr2", "res:/x/body.gr2", "res:/x/jacket.gr2" ];
    for (let i = 0; i < paths.length; i++)
    {
        const mesh = new Tr2Mesh();
        mesh.geometryResPath = paths[i];
        mesh.meshIndex = i;
        doll.model.meshes.push(mesh);
    }

    factory.SetupMorph(plan, plan.GetSlot(CjsAvatarPlan.MORPH), doll, []);
    assert.equal(doll.morphBake, CjsAvatarLibMorph.bake);
    assert.deepEqual(doll.GetMorphBakePaths(), [ "res:/x/body.gr2", "res:/x/jacket.gr2" ]);
    const body = doll.GetMorphBake("res:/x/body.gr2"), jacket = doll.GetMorphBake("res:/x/jacket.gr2");
    assert.deepEqual(body.meshes.map(mesh => mesh.meshIndex), [ 0, 1 ]);
    assert.equal(body.weights, jacket.weights, "one weights record for every source");
    assert.equal(body.weights.strength, 0.5);
    assert.equal(doll.GetSlot("res:/x/body.gr2"), body.slot);
});
