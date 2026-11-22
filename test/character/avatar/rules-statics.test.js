// The paper doll rules' statics on synthetic input (character plan, layer 3): a metadata entry decoded by the character
// format (`CjsCharacterYamlFormat.decodeModifier`) and the catalogue (`CjsAvatarDataMgr.decodeModifier`) reads as a
// utility-shape request or occlusion (`CjsAvatarRules`), and the suppression walk runs from the roots. How the weights
// add, and the rules over a definition, are rules.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsAvatarRules } from "../../../npm/dist/character/index.js";
import { CjsCharacterYamlFormat } from "../../../npm/dist/resource/formats/character/index.js";

/** A metadata entry as the format and the catalogue read it: a dependant (`###`) or an occlusion (`#`). */
const read = (text, separator, label) => CjsAvatarDataMgr.decodeModifier(CjsCharacterYamlFormat.decodeModifier(text, separator, label), "utilityshapes");
const dependant = text => read(text, "###", "test dependantModifiers");
const occlusion = text => read(text, "#", "test occludesModifiers");

test("a dependant entry reads as a utility-shape request, an occlusion entry as an occlusion; a malformed entry is the format's to reject", () =>
{
    const decode = (text, relationWeight) => CjsAvatarRules.decodeUtilityShape(dependant(text), relationWeight);
    assert.deepEqual(decode("utilityshapes/LooseChestShape"),
        { modifierPath: "utilityshapes/loosechestshape", targetName: "loosechestshape", weight: 1, explicitWeight: false });
    assert.deepEqual(decode("utilityshapes/pinchtuckshape###0.30"),
        { modifierPath: "utilityshapes/pinchtuckshape", targetName: "pinchtuckshape", weight: 0.3, explicitWeight: true });
    assert.equal(decode("utilityshapes/pinchtuckshape###0.30", 0.5).weight, 0.5, "a typed relation's weight wins");
    // outer/jacketmilf01 authors a trailing `#` with no weight: the unweighted request.
    assert.deepEqual(decode("utilityshapes/pinchrightouterlowerhipsshape#"),
        { modifierPath: "utilityshapes/pinchrightouterlowerhipsshape", targetName: "pinchrightouterlowerhipsshape", weight: 1, explicitWeight: false });
    assert.throws(() => decode("utilityshapes/pinch#shape"), /no modifier form reads/);
    assert.throws(() => decode("utilityshapes/pinchtuckshape###x"), /no modifier form reads/);
    assert.equal(decode("dependants/drape/standard"), null, "not a utility shape");

    const decodeOcclusion = text => CjsAvatarRules.decodeUtilityOcclusion(occlusion(text));
    assert.deepEqual(decodeOcclusion("utilityshapes/TuckTopShape"), { modifierPath: "utilityshapes/tucktopshape", targetName: "tucktopshape", weight: null });
    assert.deepEqual(decodeOcclusion("utilityshapes/pushJacketHighShape#-0.25"), { modifierPath: "utilityshapes/pushjackethighshape", targetName: "pushjackethighshape", weight: -0.25 });
    assert.throws(() => decodeOcclusion("utilityshapes/tucktopshape#wat"), /no modifier form reads/);
    assert.throws(() => decodeOcclusion("utilityshapes/tucktopshape###0.5"), /no modifier form reads/);
});

test("suppression runs from the roots and leaves cycles active", () =>
{
    const edge = owner => ({ owner, rules: new Set([ "test" ]) });
    const chain = CjsAvatarRules.resolveSuppressions([ "A", "B", "C" ],
        new Map([ [ "B", [ edge("A") ] ], [ "C", [ edge("B") ] ] ]));
    assert.deepEqual(chain.cyclic, []);
    assert.deepEqual([ ...chain.applied.keys() ], [ "B" ]);

    const cycle = CjsAvatarRules.resolveSuppressions([ "A", "B", "C" ],
        new Map([ [ "A", [ edge("B") ] ], [ "B", [ edge("A") ] ], [ "C", [ edge("A") ] ] ]));
    assert.deepEqual(cycle.cyclic, [ "A", "B" ]);
    assert.deepEqual([ ...cycle.applied.keys() ], [ "C" ]);
});

test("what a worn part occludes is hidden whether that part is drawn or suppressed; filling and naming take a drawn part", () =>
{
    // A hood that a jacket suppresses still occludes the head and the torso; the suppressed hood names no body piece.
    const hood = { category: "outer", occludes: [ "head", "topinner" ], dependants: [ "sleeves" ] };
    const jacket = { category: "topouter", occludes: [ "outer" ], dependants: [] };
    const drawn = [ jacket ], worn = [ jacket, hood ];

    assert.equal(CjsAvatarRules.foundationShown("head/head_generic", worn), false, "the suppressed hood hides the head");
    assert.equal(CjsAvatarRules.carrierShown({ part: "torso", category: "topinner", path: "topinner/torso", garment: false }, drawn, worn), false,
        "the suppressed hood hides the carrier it occludes");
    assert.equal(CjsAvatarRules.carrierShown({ part: "sleeves", category: "sleeves", path: "sleeves", garment: true }, drawn, worn), false,
        "a suppressed part's dependants show no body piece");
    assert.equal(CjsAvatarRules.carrierShown({ part: "outer_nude", category: "outer", path: "outer/nude", garment: false }, [], worn), false,
        "the jacket occludes the outer category");
    assert.equal(CjsAvatarRules.carrierShown({ part: "feet_nude", category: "feet", path: "feet/nude", garment: false }, drawn, [ ...worn, { category: "feet", occludes: [], dependants: [] } ]), true,
        "a suppressed part does not fill a carrier's category");
    assert.equal(CjsAvatarRules.dependantMeshShown("dependants/drape/standard", [ [], [ "dependants/drape" ] ]), false);
});
