// The paper doll rules' statics on synthetic input: a metadata entry decoded by the character
// format (`CjsCharacterYamlFormat.decodeModifier`), held as its record (`CjsCharacterModifier`) and decoded by the
// catalogue (`CjsAvatarDataMgr.decodeModifier`) reads as a utility-shape request or occlusion (`CjsAvatarRules`), the
// suppression walk runs from the roots, and a drawn part's dependants' own folders hide dependant meshes
// (`meshDependantStates`). How the weights add, and the rules over a definition, are rules.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarPart, CjsAvatarRules, CjsCharacterModifier } from "../../../npm/dist/character/index.js";
import { normalizeCharacterYamlValues } from "../../../npm/dist/character/formats/yaml.js";
import { CjsCharacterYamlFormat } from "@carbonenginejs/resources/formats/character";
import { blue } from "../../../npm/dist/blue/index.js";

/**
 * A metadata entry as the format, its record and the catalogue read it: a dependant (`###`) or an occlusion (`#`). An
 * entry that states no weight reads at its record's default, 1.
 */
const read = (text, separator, label) => CjsAvatarDataMgr.decodeModifier(blue.classes.graph.ClassFrom(CjsCharacterModifier,
    normalizeCharacterYamlValues(CjsCharacterModifier, CjsCharacterYamlFormat.decodeModifier(text, separator, label), {})), "utilityshapes");
const dependant = text => read(text, "###", "test dependantModifiers");
const occlusion = text => read(text, "#", "test occludesModifiers");

test("a dependant entry reads as a utility-shape request, an occlusion entry as an occlusion; a malformed entry is the format's to reject", () =>
{
    const decode = (text, relationWeight) => CjsAvatarRules.decodeUtilityShape(dependant(text), relationWeight);
    assert.deepEqual(decode("utilityshapes/LooseChestShape"),
        { modifierPath: "utilityshapes/loosechestshape", targetName: "loosechestshape", weight: 1 });
    assert.deepEqual(decode("utilityshapes/pinchtuckshape###0.30"),
        { modifierPath: "utilityshapes/pinchtuckshape", targetName: "pinchtuckshape", weight: 0.3 });
    assert.equal(decode("utilityshapes/pinchtuckshape###0.30", 0.5).weight, 0.5, "a typed relation's weight wins");
    // outer/jacketmilf01 authors a trailing `#` with no weight: the unweighted request.
    assert.deepEqual(decode("utilityshapes/pinchrightouterlowerhipsshape#"),
        { modifierPath: "utilityshapes/pinchrightouterlowerhipsshape", targetName: "pinchrightouterlowerhipsshape", weight: 1 });
    assert.throws(() => decode("utilityshapes/pinch#shape"), /no modifier form reads/);
    assert.throws(() => decode("utilityshapes/pinchtuckshape###x"), /no modifier form reads/);
    assert.equal(decode("dependants/drape/standard"), null, "not a utility shape");

    const decodeOcclusion = text => CjsAvatarRules.decodeUtilityOcclusion(occlusion(text));
    assert.deepEqual(decodeOcclusion("utilityshapes/TuckTopShape"), { modifierPath: "utilityshapes/tucktopshape", targetName: "tucktopshape", weight: 1 });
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
    const entry = (path, weight = 1) => ({ path, weight });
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
            generic, partTypes, options, carriers: [], recipeShapes: [], copies: [], browCarrier: "", covers: new Map(),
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
        for (const name of Object.keys(worn)) definition.SetPart(name, CjsAvatarPart.from({ enabled: true, option: worn[name].item.slice(worn[name].item.indexOf("/") + 1) }));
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

test("a drawn part's cover leaves out another worn part of a covered category; an exempt part stays, and an undrawn part covers nothing", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData(), root = generic.sexes.find(sex => sex.name === "female").root;
    const partTypes = new Map(mgr.ListPartTypeNames().map(name => [ name, mgr.GetPartTypeData(name) ]));
    const category = name => partTypes.get(name).partCategory;

    // Catalogue copies made by hand: each worn part's item folder, what its metadata occludes and its covers.
    const Rules = (worn, rules = generic) =>
    {
        const options = new Map(), metadata = new Map(), covers = new Map();
        for (const [ name, { item, occludes = [], cover } ] of Object.entries(worn))
        {
            options.set(name, { path: item, part: item, base: root + item, variation: "", colorVariant: "", type: root + item + "/types/" + name + ".type" });
            metadata.set(root + item, CjsAvatarDataMgr.decodePartMetadata({ _pdpID: root + item + "/metadata.yaml",
                occludesModifiers: occludes.map(path => ({ path, weight: 1 })), dependantModifiers: [] }, generic.utilityShapeFolder));
            if (cover) covers.set(name, cover);
        }
        const definition = new CjsAvatarDefinition();
        definition.sex = "female";
        for (const [ name, { item } ] of Object.entries(worn)) definition.SetPart(name, CjsAvatarPart.from({ enabled: true, option: item.slice(item.indexOf("/") + 1) }));
        const result = CjsAvatarRules.apply(definition, { generic: rules, partTypes, options, metadata, carriers: [], recipeShapes: [], copies: [], browCarrier: "", covers });
        return { result, definition };
    };

    // A suit bottom that covers the top's category: the top is not worn, and the definition keeps it on.
    const suit = { item: "bottomouter/suit", cover: { covers: [ category("topMiddle") ], except: false } };
    const covered = Rules({ bottomOuter: suit, topMiddle: { item: "topmiddle/shirt" } });
    assert.deepEqual(covered.result.parts, [ "bottomOuter" ], "the suit leaves the top out");
    assert.deepEqual(covered.result.suppressed, [], "a covered part is not worn, so not suppressed");
    assert.equal(covered.definition.GetPart("topMiddle").enabled, true, "the definition keeps its switch");
    assert.deepEqual(Rules({ topMiddle: { item: "topmiddle/shirt" } }).result.parts, [ "topMiddle" ], "without the suit the top is worn");

    // A part whose own option is exempt stays under the cover.
    const exempt = Rules({ bottomOuter: suit, topMiddle: { item: "topmiddle/shirt", cover: { covers: [], except: true } } });
    assert.deepEqual(exempt.result.parts.toSorted(), [ "bottomOuter", "topMiddle" ]);

    // A suit another part suppresses is not drawn: it covers nothing.
    const hidden = Rules({ bottomOuter: suit, topMiddle: { item: "topmiddle/shirt" }, outer: { item: "outer/coat", occludes: [ category("bottomOuter") ] } });
    assert.deepEqual(hidden.result.suppressed, [ "bottomOuter" ]);
    assert.ok(hidden.result.parts.includes("topMiddle"), "the suppressed suit leaves the top worn");

    // The covers walk from the roots: a part another covers covers nothing itself.
    const chain = Rules({ bottomOuter: suit, topMiddle: { item: "topmiddle/shirt", cover: { covers: [ category("feet") ], except: false } }, feet: { item: "feet/boots" } });
    assert.deepEqual(chain.result.parts.toSorted(), [ "bottomOuter", "feet" ]);

    // The generic's coverExcept: the shipped list names the body augmentations' category, so an augmentation's cover of
    // the outer category applies nothing; with an empty list it covers as any item does.
    assert.deepEqual([ ...generic.coverExcept ], [ category("bodyAugmentation") ]);
    const augmentation = { bodyAugmentation: { item: "makeup/bodyaugmentations/arm", cover: { covers: [ category("outer") ], except: false } }, outer: { item: "outer/coat" } };
    assert.deepEqual(Rules(augmentation).result.parts.toSorted(), [ "bodyAugmentation", "outer" ], "the coat stays under the augmentation");
    assert.deepEqual(Rules(augmentation, { ...generic, coverExcept: [] }).result.parts, [ "bodyAugmentation" ], "with an empty list the augmentation covers the coat");
});
