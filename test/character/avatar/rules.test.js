// The paper doll rules (character plan, layer 3): `CjsAvatarRules.apply` computes the effective outfit, suppression,
// body carriers, dependant meshes and fitting from a definition and the catalogue copies the factory reads, and never
// changes the definition. A part's edit through the attribute set flags that part and its definition's bit only.
//
// The real-content test compares, for every shipped recipe, apply against today's statics (`CjsPaperDollInstance`),
// all but the fitting, which the old statics compute by another rule (fitting-oracle.test.js holds the client's),
// over the same recipe: the definition the new reader reads is laid onto today's `CjsPaperDollDefinition`, whose
// options are configured from today's library (`FetchOptions`) and resolved as today's garment source resolves them
// (`CjsPaperDollMaterialSource._Resolve`: `FetchOptionPart`, `FetchDependantPart`, `FetchRecipeOption`). Today's
// `.prs` reader refuses most recipes outright (every entry it does not apply throws), so it cannot read them; layer 2
// proved the new reader selects what today's library resolves per entry. The comparison goes at the cutover.
// Today's statics' answers are a fixture, `fixtures/rules/old-statics.json`, one per recipe run, captured at runtime
// cbde4be24 by `fixtures/capture/rules.mjs`, which holds the old `Today` and `Resolve` over `CjsPaperDollDefinition`,
// `CjsPaperDollInstance` and `CjsCharacterLibraryManager`. No character library service is installed.
//
// Game files are never committed (org rule). The real-content test reads through tools-core's service and skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarFactory, CjsAvatarPart, CjsAvatarRules
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

/** Every flag of a definition and its parts. */
function Flags(definition)
{
    return { definition: definition.IsDirty(), ...Object.fromEntries(definition.GetPartTypeNames().map(name => [ name, definition.GetPart(name).IsDirty() ])) };
}

/** A definition with the named parts, every flag clear. */
function Definition(sex, parts)
{
    const definition = new CjsAvatarDefinition();
    definition.sex = sex;
    for (const [ name, values ] of Object.entries(parts)) definition.SetPart(name, CjsGraph.from(CjsAvatarPart, values));
    for (const name of definition.GetPartTypeNames()) definition.GetPart(name).ClearDirty();
    definition.ClearDirty();
    return definition;
}

test("a part's edit through the attribute set flags that part and its definition's bit only; a direct write flags nothing", () =>
{
    const a = Definition("female", { hair: { enabled: true, option: "hair_01" }, topMiddle: { enabled: true, option: "top_01" } });
    const b = Definition("female", { hair: { enabled: true, option: "hair_01" }, topMiddle: { enabled: true, option: "top_01" } });
    const clear = { definition: false, hair: false, topMiddle: false };
    assert.deepEqual(Flags(a), clear);

    CjsGraph.set(a.GetPart("hair"), { option: "hair_02" });
    assert.deepEqual(Flags(a), { definition: true, hair: true, topMiddle: false }, "the part and the bit, not the other part");
    assert.deepEqual(Flags(b), clear, "the other definition is untouched");

    a.GetPart("hair").ClearDirty();
    a.ClearDirty();
    a.GetPart("topMiddle").option = "top_02";
    assert.deepEqual(Flags(a), clear, "a direct write fires nothing, as Carbon's");

    CjsGraph.set(b.GetPart("topMiddle"), { tuck: 1 });
    assert.deepEqual(Flags(b), { definition: true, hair: false, topMiddle: true }, "the tuck state notifies");
    assert.deepEqual(Flags(a), clear);
});

test("the rules compute the effective outfit and never change the definition", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData(), root = generic.sexes.find(sex => sex.name === "female").root;
    const partTypes = new Map(mgr.ListPartTypeNames().map(name => [ name, mgr.GetPartTypeData(name) ]));

    // Catalogue copies made by hand: each worn part's `.type` names its item folder (or its options rule does), whose
    // metadata occludes the paths given.
    const Data = worn =>
    {
        const options = new Map(), metadata = new Map();
        for (const [ name, { item, occludes = [] } ] of Object.entries(worn))
        {
            options.set(name, partTypes.get(name).options === "type"
                ? { path: item, part: item, base: root + item, variation: "", colorVariant: "" }
                : mgr.GetOptionFolderData("female", name, option(item), "", ""));
            metadata.set(root + item, CjsAvatarDataMgr.decodePartMetadata({ _pdpID: root + item + "/metadata.yaml",
                occludesModifiers: occludes.map(path => ({ path, weight: null })), dependantModifiers: [] }, generic.utilityShapeFolder));
        }
        return { generic, partTypes, options, metadata, carriers: [], recipeShapes: [], copies: [], browCarrier: "", covers: new Map() };
    };
    const option = item => item.slice(item.lastIndexOf("/") + 1);

    // An exclusive group (topMiddle, topOuter): the later part stays; the earlier stays on in the definition.
    const tops = { topMiddle: { item: "topmiddle/shirt" }, topOuter: { item: "topouter/jacket" } };
    const definition = Definition("female", Object.fromEntries(Object.entries(tops).map(([ name, { item } ]) => [ name, { enabled: true, option: option(item) } ])));
    const values = JSON.stringify(definition.GetPartTypeNames().map(name => CjsGraph.get(definition.GetPart(name))));
    const result = CjsAvatarRules.apply(definition, Data(tops));
    assert.deepEqual(result.parts, [ "topOuter" ]);
    assert.equal(definition.GetPart("topMiddle").enabled, true, "the rules switch nothing off");
    assert.equal(JSON.stringify(definition.GetPartTypeNames().map(name => CjsGraph.get(definition.GetPart(name)))), values);
    assert.deepEqual(Flags(definition), { definition: false, topMiddle: false, topOuter: false }, "and flag nothing");

    // A chain: A suppresses B, B's own edge stops applying; a cycle stays active.
    const chain = { outer: { item: "outer/coat", occludes: [ "topouter" ] }, topOuter: { item: "topouter/jacket", occludes: [ "bottommiddle" ] },
        bottomMiddle: { item: "bottommiddle/skirt" }, hair: { item: "hair/long", occludes: [ "beard" ] }, beard: { item: "beard/full", occludes: [ "hair/long" ] } };
    const chained = CjsAvatarRules.apply(Definition("female", Object.fromEntries(Object.entries(chain).map(([ name, { item } ]) => [ name, { enabled: true, option: option(item) } ]))), Data(chain));
    assert.deepEqual(chained.suppressed, [ "topOuter" ]);
    assert.deepEqual(chained.cyclic, [ "hair", "beard" ]);
    assert.deepEqual(chained.parts, [ "bottomMiddle", "outer", "hair", "beard" ]);

    // A held part (not overridable) is worn while switched off, unless a worn part occludes it.
    const held = { bottomUnderwear: { item: "bottomunderwear/briefs" }, bottomOuter: { item: "bottomouter/pants", occludes: [ "bottomunderwear" ] } };
    const off = { bottomUnderwear: { enabled: false, option: "briefs", overridable: false } };
    assert.deepEqual(CjsAvatarRules.apply(Definition("female", off), Data(held)).parts, [ "bottomUnderwear" ]);
    const covered = CjsAvatarRules.apply(Definition("female", { ...off, bottomOuter: { enabled: true, option: "pants" } }), Data(held));
    assert.deepEqual(covered.parts, [ "bottomOuter" ]);
    assert.deepEqual(covered.suppressed, [], "not held, so not worn, so not suppressed");
});

test("utility weights add: the highest request, less every occlusion; an unweighted occlusion counts 1", () =>
{
    // The client's character-select output (fitting-oracle.test.js): `#0.01` under a request of 1 leaves 0.99, a
    // `###0.62` request the waist tuck occludes is -0.38, and a path only occlusions name is no morph.
    const request = (owner, weight) => ({ modifierPath: "utilityshapes/pinchtuckshape", targetName: "pinchtuckshape", weight, owner });
    const occlusion = (owner, weight) => ({ modifierPath: "utilityshapes/pinchtuckshape", targetName: "pinchtuckshape", weight, owner });
    const items = list => list.map(([ owner, requests, occlusions ]) => ({ owner, requests, occlusions }));
    const fitting = (list, recipe = []) => CjsAvatarRules.fitting(items(list), recipe).weights;
    assert.deepEqual(fitting([ [ "topMiddle", [ request("topMiddle", 1) ], [] ], [ "outer", [], [ occlusion("outer", 0.25) ] ] ]), { pinchtuckshape: 0.75 });
    assert.deepEqual(fitting([ [ "bottomOuter", [ request("bottomOuter", 0.62) ], [ occlusion("bottomOuter", null) ] ] ]), { pinchtuckshape: -0.38 });
    assert.deepEqual(fitting([ [ "outer", [], [ occlusion("outer", 0.25) ] ] ]), {});

    // A path asked for twice applies its highest request once, not its last; each occlusion still counts.
    const twice = [ [ "topMiddle", [ request("topMiddle", 1) ], [] ], [ "bottomOuter", [ request("bottomOuter", 0.5) ], [ occlusion("bottomOuter", null) ] ],
        [ "topinner/torso_nude", [], [ occlusion("topinner/torso_nude", null) ] ] ];
    assert.deepEqual(fitting(twice), { pinchtuckshape: -1 });

    // A recipe's utility-shape entry is a request too.
    const recipe = [ CjsAvatarDataMgr.decodeModifier({ path: "utilityshapes/PinchInnerShape", weight: 1 }, "utilityshapes") ];
    assert.deepEqual(fitting([], recipe), { pinchinnershape: 1 });
});

/**
 * Installs Blue's services reading the character content from tools-core, and the catalogue, for one test; they are
 * put back after it.
 */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => Bytes(path.replace(/\.black$/u, ".red")) } });
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);

    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    return { mgr, factory, generic: mgr.GetGenericData() };
}

test("the layer 3 findings rows the catalogue data can test", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { mgr, factory, generic } = await Content(t);

    // A sex's default with items worn, each a part folder below the root and, where it matters, its `.type`'s name.
    async function Wear(sex, items)
    {
        const root = generic.sexes.find(value => value.name === sex).root;
        const definition = new CjsAvatarDefinition();
        definition.sex = sex;
        for (const [ name, values ] of Object.entries(generic.defaults[sex].parts)) definition.SetPart(name, CjsGraph.from(CjsAvatarPart, values));
        for (const [ folder, stem = "" ] of items)
        {
            const name = mgr.GetPartTypeName(root + folder), names = mgr.ListPartNames(sex, name);
            await mgr.LoadPartData(names);
            const type = names.flatMap(item => mgr.GetPartData(item).types).sort((a, b) => a._pdpID < b._pdpID ? -1 : 1)
                .find(value => value.partPath.toLowerCase() === folder && (stem === "" || CjsAvatarDataMgr.optionName(value._pdpID) === stem));
            assert.ok(type, sex + " " + folder + " " + stem + " is in the build");
            definition.SetPart(name, CjsGraph.from(CjsAvatarPart, { enabled: true, option: CjsAvatarDataMgr.optionName(type._pdpID) }));
        }
        await factory.LoadRecords(definition);
        const result = factory.ApplyRules(definition);
        const state = CjsAvatarRules.readState(definition, factory.ReadRulesData(definition), root);
        return {
            ...result, state,
            hidden: result.carriers.filter(carrier => !carrier.garment && !carrier.shown).map(carrier => carrier.part),
            pieces: result.carriers.filter(carrier => carrier.garment && carrier.shown).map(carrier => carrier.part)
        };
    }
    const sleeves = [ "dependants/sleevesupper/standard", "dependants/sleeveslower/standard" ];

    // A-V02, A-V15: a garment without sleeve dependants keeps the standard sleeves; one with them shows its own pieces
    // (named in mixed case) and hides the standard ones it occludes, each once.
    assert.deepEqual((await Wear("female", [ [ "topmiddle/tanktopf01" ] ])).hidden, []);
    const shirt = await Wear("female", [ [ "topmiddle/shirtcf01" ] ]);
    assert.deepEqual(shirt.hidden, sleeves);
    assert.deepEqual(shirt.pieces, [ "dependants/sleevesupper/creased_01", "dependants/sleeveslower/longcreased_01" ]);
    // Its metadata names them in mixed case; the catalogue decodes res paths lower-case, as they are indexed.
    assert.ok(shirt.state.resolved.get("topMiddle").dependants.includes("dependants/sleevesupper/creased_01"));
    assert.equal(new Set(shirt.carriers.map(carrier => carrier.part)).size, shirt.carriers.length);

    // A-V10: the robe's typed topinner occlusion hides the torso (and the upper sleeves it occludes; the lower stay).
    assert.deepEqual((await Wear("male", [ [ "outer/robeam01", "robeam01_default" ] ])).hidden, [ "topinner/torso_nude", sleeves[0] ]);

    // A-V11: PantsAM01 hides the legs only.
    assert.deepEqual((await Wear("male", [ [ "bottomouter/pantsam01" ] ])).hidden, [ "bottominner/legs_nude" ]);

    // A-V12: the Drifter costume hides torso, legs, feet and, by its own `hands` occlusion, the hands; the lab coat the
    // upper body only.
    assert.deepEqual((await Wear("male", [ [ "outer/costumejm01", "costumejm01_drifter" ] ])).hidden,
        [ "topinner/torso_nude", "bottominner/legs_nude", "hands/hands_nude", "feet/feet_nude", ...sleeves ]);
    assert.deepEqual((await Wear("male", [ [ "outer/labcoatm01", "labcoatm01_cyan" ] ])).hidden, [ "topinner/torso_nude", sleeves[0] ]);

    // A-V16, A-V32, A-V65, B-23, B-46: spacesuit_01 occludes bottominner, not topinner: legs hidden, torso kept; its
    // suppressed underwear is in no applied part; it owns the waist tuck request.
    const spacesuit = await Wear("female", [ [ "bottomouter/spacesuit_01" ] ]);
    assert.deepEqual(spacesuit.hidden, [ "bottominner/legs_nude" ]);
    assert.deepEqual(spacesuit.suppressed, [ "bottomUnderwear", "topUnderwear" ]);
    assert.ok(!spacesuit.parts.includes("bottomUnderwear"));
    assert.ok(spacesuit.state.resolved.get("bottomOuter").dependants.includes("dependants/waisttucking/middleonly"));

    // A-V22: TanktopF01 occludes the top underwear.
    assert.deepEqual((await Wear("female", [ [ "topmiddle/tanktopf01" ] ])).suppressed, [ "topUnderwear" ]);

    // A-V27: JacketAF suppresses the top; JacketCF keeps it.
    assert.ok((await Wear("female", [ [ "outer/jacketaf01", "jacketaf01_generic01" ], [ "topmiddle/tanktopf01" ] ])).suppressed.includes("topMiddle"));
    assert.ok((await Wear("female", [ [ "outer/jacketcf01" ], [ "topmiddle/tanktopf01" ] ])).parts.includes("topMiddle"));

    // A-V28: the robe's hood occludes hair in its v1 and v2 versions only.
    assert.ok((await Wear("male", [ [ "outer/robeam01", "robeam01_brown" ], [ "hair/hair_armycut_03" ] ])).suppressed.includes("hair"), "v1");
    assert.ok((await Wear("male", [ [ "outer/robeam01", "robeam01_blue" ], [ "hair/hair_armycut_03" ] ])).suppressed.includes("hair"), "v2");
    assert.ok((await Wear("male", [ [ "outer/robeam01", "robeam01_default" ], [ "hair/hair_armycut_03" ] ])).parts.includes("hair"), "base");

    // A-V29: jacketmilf02 depends on bottomouter/blank, which replaces no part.
    const jacket = await Wear("female", [ [ "outer/jacketmilf02" ], [ "bottomouter/pantsmilf01" ] ]);
    assert.ok(jacket.state.resolved.get("outer").dependants.includes("bottomouter/blank"));
    // It brings its own bottom (bottomouter/blank, and it occludes bottominner), so its cover takes the trousers off.
    assert.ok(!jacket.parts.includes("bottomOuter") && !jacket.suppressed.includes("bottomOuter"), "the jacket covers the trousers");

    // A-V30: the shown carriers are fitting items: the default's legs ask for their drape shapes.
    const bare = await Wear("female", []);
    assert.equal(bare.fitting.weights.tightdrapeshape, 0.95);
    assert.equal(bare.fitting.weights.beltinshape, 1);

    // A-V56, A-V62, B-24: a boot's height comes from its dependants, a swap takes the other's, and a worn shoe fills
    // the feet carrier's category, so the nude feet hide (the shoe height included: today's rule).
    const low = await Wear("female", [ [ "feet/bootsaf01" ] ]), shin = await Wear("female", [ [ "feet/bootscf01" ] ]);
    assert.equal(low.fitting.weights.pantstucklowshape, 1);
    assert.equal(low.fitting.weights.pantstuckshinshape, undefined);
    assert.equal(shin.fitting.weights.pantstuckshinshape, 1);
    assert.equal(shin.fitting.weights.pantstucklowshape, undefined);
    const shoe = await Wear("female", [ [ "feet/bootsgf01" ] ]);
    assert.equal(shoe.fitting.weights.pantstuckshoeshape, 0.35);
    for (const worn of [ low, shin, shoe ]) assert.deepEqual(worn.hidden, [ "feet/feet_nude" ]);

    // B-50: the pilot glasses' pushhairglassesshape applies at 1.
    assert.equal((await Wear("female", [ [ "accessories/glasses/glasses_pilot_01" ] ])).fitting.weights.pushhairglassesshape, 1);
});

test("for every shipped recipe, apply equals today's statics over the same recipe", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { factory, generic } = await Content(t);

    // Today's statics over each run's definition (`fixtures/capture/rules.mjs`, at runtime cbde4be24), by run.
    const recorded = ReadFixture("rules", "old-statics");
    if (recorded.clientBuild !== resources.build) t.diagnostic("today's answers are build " + recorded.clientBuild + "'s; the content is build " + resources.build + "'s");
    const todays = new Map(recorded.answer.map(run => [ run.path + "|" + run.sex + "|" + run.given, run.today ]));

    // Every recipe that names a sex, by sex; each that names none, read with each sex given.
    const runs = [];
    for (const sex of Object.keys(generic.defaults)) for (const path of await CjsAvatarFactory.listRecipes(sex)) runs.push({ path, sex, given: "" });
    const listed = new Set(runs.map(run => run.path));
    for (const path of Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).filter(path => !listed.has(path)).sort())
        for (const sex of Object.keys(generic.defaults)) runs.push({ path, sex, given: sex });

    const failures = [], report = [], totals = { runs: 0, worn: 0, suppressed: 0, cyclic: 0, hidden: 0, pieces: 0, dependants: 0, dependantsHidden: 0, weights: 0, fittingErrors: 0 };
    for (const { path, sex, given } of runs)
    {
        const label = path + " (" + sex + ")";
        const definition = await factory.ReadRecipe(path, given);
        await factory.LoadRecords(definition);
        for (const name of definition.GetPartTypeNames()) definition.GetPart(name).ClearDirty();
        definition.ClearDirty();
        const before = JSON.stringify(definition.GetPartTypeNames().map(name => CjsGraph.get(definition.GetPart(name))));

        let ours;
        try { ours = Shape(factory.ApplyRules(definition)); }
        catch (error) { ours = { error: error.message }; }
        if (JSON.stringify(definition.GetPartTypeNames().map(name => CjsGraph.get(definition.GetPart(name)))) !== before) failures.push(label + ": apply changed the definition");
        if (Object.values(Flags(definition)).some(Boolean)) failures.push(label + ": apply flagged the definition");

        const today = todays.get(path + "|" + sex + "|" + given);
        if (today === undefined)
        {
            failures.push(label + ": today's answer was not recorded");
            continue;
        }
        // The fitting is not compared: today's rule set a weighted occlusion's weight, and the client's own output adds
        // (fitting-oracle.test.js).
        for (const key of [ "error", "parts", "suppressed", "cyclic", "carriers", "dependants" ])
        {
            const left = JSON.stringify(ours[key]), right = JSON.stringify(today[key]);
            if (left === right) continue;

            // Res paths compare without case (the catalogue decodes metadata lower-case); today's library compares an
            // occlusion as authored. alixmoreau's spacesuit top occludes `dependants/SleevesLower` and
            // `dependants/Sleevesupper`, which hide her shirt's own sleeve pieces here and not today.
            if (key === "carriers" && path.endsWith("/npc/alixmoreau.prs") && sex === "female")
            {
                const differing = ours.carriers.filter((carrier, index) => JSON.stringify(carrier) !== JSON.stringify(today.carriers[index]));
                if (JSON.stringify(differing.map(carrier => [ carrier.part, carrier.shown ])) === JSON.stringify([ [ "dependants/sleevesupper/creased_01", false ], [ "dependants/sleeveslower/longcreased_01", false ] ])) continue;
            }

            // A drawn part's dependants' own folders' occludes hide dependant meshes too (`meshDependantStates`); today's
            // read the parts' own occludes only. Each mesh shown today and hidden here must be one those occludes name.
            if (key === "dependants" && ours.error === undefined && ours.dependants.length === today.dependants.length)
            {
                const state = CjsAvatarRules.readState(definition, factory.ReadRulesData(definition), generic.sexes.find(value => value.name === definition.sex).root);
                const hiding = ours.parts.flatMap(name => state.resolved.has(name) ? state.resolved.get(name).dependantOwnOccludes : []);
                const same = (left, right) => left.path === right.path && left.owner === right.owner && left.diffuseOwner === right.diffuseOwner;
                const explained = ours.dependants.every((entry, index) =>
                {
                    const old = today.dependants[index];
                    if (JSON.stringify(entry) === JSON.stringify(old)) return true;
                    return same(entry, old) && !entry.shown && old.shown && CjsAvatarRules.occludes(hiding, entry.path);
                });
                if (explained)
                {
                    totals.dependantsHidden += ours.dependants.filter((entry, index) => !entry.shown && today.dependants[index].shown).length;
                    continue;
                }
            }
            failures.push(label + ": " + key + " " + left + ", today " + right);
        }

        if (ours.error === undefined)
        {
            totals.runs++;
            totals.worn += ours.parts.length + ours.suppressed.length;
            totals.suppressed += ours.suppressed.length;
            totals.cyclic += ours.cyclic.length;
            totals.hidden += ours.carriers.filter(carrier => !carrier.garment && !carrier.shown).length;
            totals.pieces += ours.carriers.filter(carrier => carrier.garment && carrier.shown).length;
            totals.dependants += ours.dependants.filter(dependant => dependant.shown).length;
            totals.weights += Object.keys(ours.fitting.weights).length;
            report.push(label + ": " + ours.parts.length + " parts; suppressed " + (ours.suppressed.join(" ") || "-") + (ours.cyclic.length ? "; cyclic " + ours.cyclic.join(" ") : "")
                + "; hidden " + (ours.carriers.filter(carrier => !carrier.garment && !carrier.shown).map(carrier => carrier.part).join(" ") || "-")
                + "; pieces " + (ours.carriers.filter(carrier => carrier.garment && carrier.shown).map(carrier => carrier.part).join(" ") || "-")
                + "; dependants " + (ours.dependants.filter(dependant => dependant.shown).map(dependant => dependant.path).join(" ") || "-")
                + "; weights " + JSON.stringify(ours.fitting.weights));
        }
        else
        {
            totals.fittingErrors++;
            report.push(label + ": " + ours.error);
        }
    }

    t.diagnostic("per recipe:\n" + report.join("\n"));
    t.diagnostic("totals: " + JSON.stringify(totals));
    assert.deepEqual(failures, []);
});

/** A rules result in the form compared: carriers by part, shown and garment. */
function Shape(result)
{
    return {
        parts: result.parts, suppressed: result.suppressed, cyclic: result.cyclic,
        carriers: result.carriers.map(carrier => ({ part: carrier.part, garment: carrier.garment, shown: carrier.shown })),
        dependants: result.dependants, fitting: result.fitting
    };
}

