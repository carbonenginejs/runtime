// The paper doll rules' statics on synthetic input (character plan, layer 3): a metadata entry decoded by the character
// format (`CjsCharacterYamlFormat.decodeModifier`) and the catalogue (`CjsAvatarDataMgr.decodeModifier`) reads as a
// utility-shape request or occlusion (`CjsAvatarRules`), the suppression walk runs from the roots, and a drawn part's
// dependants' own folders hide dependant meshes (`meshDependantStates`). How the weights
// add, and the rules over a definition, are rules.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarPart, CjsAvatarRules } from "../../../npm/dist/character/index.js";
import { CjsCharacterYamlFormat } from "../../../npm/dist/resource/formats/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";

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

test("only a drawn part hides: a part another suppresses covers nothing, so the head and carriers it occludes show", () =>
{
    // A hood a jacket suppresses is not drawn, so the head and the torso it occludes show; the jacket's own occludes hide.
    const jacket = { category: "topouter", occludes: [ "outer", "topinner/torso" ], dependants: [] };
    const drawn = [ jacket ];
    assert.equal(CjsAvatarRules.foundationShown("head/head_generic", drawn), true, "the suppressed hood hides no head");
    assert.equal(CjsAvatarRules.carrierShown({ part: "torso", category: "topinner", path: "topinner/torso", garment: false }, drawn), false,
        "the drawn jacket hides the carrier it occludes");
    assert.equal(CjsAvatarRules.carrierShown({ part: "sleeves", category: "sleeves", path: "sleeves", garment: true }, drawn), false,
        "no drawn part names the body piece");
    assert.equal(CjsAvatarRules.dependantMeshShown("dependants/drape/standard", [ [ "dependants/drape" ] ]), false);
});

test("a drawn part's dependants' own folders' occludes hide dependant meshes, their versions' do not, and an undrawn part's hide nothing", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData(), root = generic.sexes.find(sex => sex.name === "female").root;
    const partTypes = new Map(mgr.ListPartTypeNames().map(name => [ name, mgr.GetPartTypeData(name) ]));
    const entry = (path, weight = null) => ({ path, weight });
    const metadata = (folder, dependants = [], occludes = []) => [ root + folder, CjsAvatarDataMgr.decodePartMetadata({ _pdpID: root + folder + "/metadata.yaml",
        dependantModifiers: dependants.map(path => entry(path)), occludesModifiers: occludes.map(path => entry(path)) }, generic.utilityShapeFolder) ];
    const drawnMeshes = generic.meshDependants.map(value => value.path);
    assert.ok(drawnMeshes.includes("dependants/tuck/basic") && drawnMeshes.includes("dependants/drape/standard"), "the shipped mesh dependants");

    // A draped top and trousers at variation v1 that list the tuck mesh and a waist tuck: the waist tuck's own folder
    // occludes the tuck; its v1 occludes the drape.
    const Rules = (trousers, extra = {}) =>
    {
        const worn = { topMiddle: { item: "topmiddle/shirt", variation: "" }, bottomOuter: { item: "bottomouter/pants", variation: "v1" }, ...extra };
        const options = new Map(Object.entries(worn).map(([ name, { item, variation } ]) => [ name, { path: item, part: item, base: root + item, variation, colorVariant: "" } ]));
        const data = {
            generic, partTypes, options, carriers: [], recipeShapes: [], copies: [], browCarrier: "",
            metadata: new Map([
                metadata("topmiddle/shirt", [ "dependants/drape/standard" ]),
                metadata("bottomouter/pants", trousers),
                metadata("dependants/drape/standard"),
                metadata("dependants/tuck/basic"),
                metadata("dependants/waisttucking/standard", [], [ "dependants/tuck", "dependants/masktuck" ]),
                metadata("dependants/waisttucking/standard/v1", [], [ "dependants/drape" ]),
                ...Object.values(extra).map(value => metadata(value.item, value.dependants, value.occludes))
            ])
        };
        const definition = new CjsAvatarDefinition();
        definition.sex = "female";
        for (const name of Object.keys(worn)) definition.SetPart(name, CjsGraph.from(CjsAvatarPart, { enabled: true, option: worn[name].item.slice(worn[name].item.indexOf("/") + 1) }));
        const result = CjsAvatarRules.apply(definition, data);
        return { result, shown: Object.fromEntries(result.dependants.map(value => [ value.path, value.shown ])) };
    };

    const tucked = Rules([ "dependants/tuck/basic", "dependants/waisttucking/standard" ]);
    assert.deepEqual(tucked.result.suppressed, [], "the version's drape occlude suppresses no part");
    assert.equal(tucked.shown["dependants/tuck/basic"], false, "the trousers' waist tuck hides the tuck mesh they list");
    assert.equal(tucked.shown["dependants/drape/standard"], true, "the waist tuck's v1 occludes the drape; its own folder does not");

    const untucked = Rules([ "dependants/tuck/basic" ]);
    assert.equal(untucked.shown["dependants/tuck/basic"], true, "without the waist tuck the tuck mesh draws");
    assert.equal(untucked.shown["dependants/drape/standard"], true);

    // A coat listing the waist tuck, suppressed by a skirt, is not drawn: its dependant's occludes hide nothing.
    const hidden = Rules([ "dependants/tuck/basic" ], {
        outer: { item: "outer/coat", variation: "", dependants: [ "dependants/waisttucking/standard" ] },
        bottomMiddle: { item: "bottommiddle/skirt", variation: "", occludes: [ "outer" ] }
    });
    assert.ok(hidden.result.suppressed.includes("outer"), "the skirt suppresses the coat");
    assert.equal(hidden.shown["dependants/tuck/basic"], true, "a suppressed part's dependants hide nothing");
});
