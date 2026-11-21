// The edit doors (character plan, layer 10a): the catalogue's `Has<Type>Data` doors the controller checks an edit
// with, as `EveSOFDNA::ValidateContent` checks a DNA's names (EveSOFDNA.cpp:130-199); the lists Graphene's panel
// shows: the tuck states, option colour areas and sculpt limits, each equal to the old library's answers for the same
// records, and the sculpt zones, equal to Graphene's own tables before the cutover (graphene 126c990^
// sculptPicking.js:13-28, pinned below as literals); the controller handing each on to the avatar factory; and the
// archetype part's sculpt map, round-tripping through the values a definition is read from and written to.
//
// Game files are never committed (org rule). The real-content tests read through tools-core's service and skip when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// The old library's answers
// are a fixture, `fixtures/edit-doors/old-library.json.gz` (`CjsCharacterLibraryManager.FetchSculptingLimits`,
// `FetchOptions`, `FetchPalettes`, `FetchColorAreas`, and the tuck states Graphene's rule makes over
// `FetchMeshDependants` and `FetchOptionPart`), captured at runtime cbde4be24 by `fixtures/capture/edit-doors.mjs`.
// No character library service is installed.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarPart, CjsAvatarFactory
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import "../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** A catalogue with the shipped data. */
function Catalogue()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    return mgr;
}

/**
 * Installs Blue's services reading the character content from tools-core, and the catalogue, for one test; they are
 * put back after it.
 */
async function Content(t)
{
    const lines = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(lines.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    const mgr = Catalogue();
    const indexed = new Set(lines.map(line => line.slice(0, line.indexOf(","))));
    // Today's library's answers (`fixtures/capture/edit-doors.mjs`, at runtime cbde4be24), by sex.
    const today = ReadFixture("edit-doors", "old-library");
    if (today.clientBuild !== resources.build) t.diagnostic("today's answers are build " + today.clientBuild + "'s; the content is build " + resources.build + "'s");
    return { today: today.answer, mgr, generic: mgr.GetGenericData(), indexed };
}

/**
 * Loads what a part type's options read for one sex: its items, then each option's part folder, its variation's folder
 * and the category's shared palette folder, then the dependants their metadata names, then the folders each option's
 * palettes are read from (`LoadPartPaletteData`).
 * @returns {Promise<string[]>} The options' names, each once.
 */
async function LoadOptions(mgr, generic, sex, name)
{
    await mgr.LoadPartData(mgr.ListPartNames(sex.name, name));
    const partType = mgr.GetPartTypeData(name), options = mgr.GetOptionData(sex.name, name), folders = new Set();
    for (const option of options)
    {
        const where = mgr.GetOptionFolderData(sex.name, name, option.name, "", "");
        if (where === null) continue;
        folders.add(where.base);
        if (where.variation !== "" && mgr.ListFolderNames(where.base).includes(where.base + "/" + where.variation)) folders.add(where.base + "/" + where.variation);
    }
    const shared = sex.root + partType.category + "/" + generic.sharedPaletteFolder;
    if (mgr.ListFolderNames(sex.root + partType.category).includes(shared)) folders.add(shared);
    await mgr.LoadPartData(Array.from(folders));

    const dependants = new Set();
    for (const folder of folders)
    {
        const record = mgr.GetPartData(folder);
        if (record === null || record.metadata === null) continue;
        for (const modifier of record.metadata.dependantModifiers)
        {
            const path = sex.root + modifier.path.toLowerCase();
            if (mgr.HasFolderData(path)) dependants.add(path);
        }
    }
    await mgr.LoadPartData(Array.from(dependants));

    for (const option of options)
    {
        const where = mgr.GetOptionFolderData(sex.name, name, option.name, "", "");
        if (where !== null) await mgr.LoadPartPaletteData(where.base, sex.root + where.path, where.variation);
    }
    return Array.from(new Set(options.map(option => option.name)));
}

/**
 * Today's options of a part type, by name (the first of each name, as the catalogue's option lookup takes the first),
 * each with today's answers for it: its palettes (the `folders` rule), its tuck states and its colour areas.
 */
function TodayOptions(today, sex, name)
{
    const options = today[sex.name].partTypes[name];
    assert.ok(options !== undefined, "today's answers hold " + sex.name + " " + name);
    return new Map(Object.entries(options));
}

test("the archetype's sculpt map has an empty default and round-trips through the part's values", () =>
{
    const fresh = new CjsAvatarPart();
    assert.ok(fresh.sculpt instanceof Map);
    assert.equal(fresh.sculpt.size, 0);

    // The values a definition's parts are read from (`CjsAvatarFactory.ReadRecipe`, `ReadDefault`).
    const weights = { CheeksUpper_rightShape: 0.5, NoseTip_upShape: -1.25, fatShape: 0.75 };
    const part = CjsGraph.from(CjsAvatarPart, { option: "archetypes/cdshape", sculpt: weights });
    assert.deepEqual(Object.fromEntries(part.sculpt), weights);

    // Written out as values and read back, and copied, it is equal and its own.
    const values = CjsGraph.get(part, { roundTrip: true, typeTags: true, full: true, persistOnly: true });
    const read = CjsGraph.from(null, values);
    assert.deepEqual(Object.fromEntries(read.sculpt), weights);
    assert.notEqual(read.sculpt, part.sculpt);
    const copy = blue.classes.CloneTo(part, null);
    assert.deepEqual(Object.fromEntries(copy.sculpt), weights);
    copy.sculpt.set("fatShape", 0);
    assert.equal(part.sculpt.get("fatShape"), 0.75);

    // A part type that does not sculpt keeps the default through the same trip.
    const plain = CjsGraph.from(null, CjsGraph.get(CjsGraph.from(CjsAvatarPart, { option: "basic" }), { roundTrip: true, typeTags: true, full: true, persistOnly: true }));
    assert.equal(plain.sculpt.size, 0);

    // Set through the attribute set, it notifies, as the other members do.
    const definition = new CjsAvatarDefinition();
    definition.SetPart("archetype", part);
    part.ClearDirty();
    definition.ClearDirty();
    CjsGraph.set(part, { sculpt: { fatShape: 1 } });
    assert.equal(part.sculpt.get("fatShape"), 1);
    assert.equal(part.IsDirty(), true);
    assert.equal(definition.IsDirty(), true);
});

test("Has<Type>Data knows every part type and rejects an unknown name", () =>
{
    const mgr = Catalogue();
    for (const name of mgr.ListPartTypeNames()) assert.equal(mgr.HasPartTypeData(name), true, name);
    assert.equal(mgr.HasPartTypeData("noSuchPartType"), false);
    assert.equal(mgr.HasPaletteData("res:/graphics/character/female/paperdoll/no/such.color"), false);
});

test("the controller hands each edit door on to the avatar factory, with the definition's sex", () =>
{
    // A factory that records each door it is asked and answers the door's name.
    const calls = [], factory = {};
    for (const name of [ "HasPartTypeData", "HasOptionData", "HasPaletteData", "ListTuckStateNames", "GetOptionColorAreaData", "GetSculptLimitData", "GetSculptData" ])
    {
        factory[name] = (...args) =>
        {
            calls.push([ name, ...args ]);
            return name;
        };
    }
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    controller._definition = new CjsAvatarDefinition();
    controller._definition.sex = "female";

    assert.equal(controller.HasPartTypeData("hair"), "HasPartTypeData");
    assert.equal(controller.HasOptionData("hair", "hair_01"), "HasOptionData");
    assert.equal(controller.HasPaletteData("res:/p.color"), "HasPaletteData");
    assert.equal(controller.ListTuckStateNames("topMiddle", "top_01"), "ListTuckStateNames");
    assert.equal(controller.GetOptionColorAreaData("hair", "hair_01"), "GetOptionColorAreaData");
    assert.equal(controller.GetSculptLimitData(), "GetSculptLimitData");
    assert.equal(controller.GetSculptData(), "GetSculptData");
    assert.deepEqual(calls, [
        [ "HasPartTypeData", "hair" ],
        [ "HasOptionData", "female", "hair", "hair_01" ],
        [ "HasPaletteData", "res:/p.color" ],
        [ "ListTuckStateNames", "female", "topMiddle", "top_01" ],
        [ "GetOptionColorAreaData", "female", "hair", "hair_01" ],
        [ "GetSculptLimitData", controller._definition ],
        [ "GetSculptData", "female" ]
    ]);
});

test("the sculpt zones and each sex's region patterns are shipped content, and equal the pre-cutover editor's vein atlases", { skip: resources.skip ?? false }, async t =>
{
    const { mgr, indexed, generic } = await Content(t);
    // The pre-cutover editor's HexGridMap per sex and region (graphene fe8b5cd sculptPicking.js:291-292): the vein
    // atlases, not the hex tile facesetup/sculptgrid.png.
    for (const sex of generic.sexes)
    {
        for (const region of mgr.GetSculptData(sex.name).regions)
        {
            assert.equal(region.pattern, "res:/graphics/character/global/facesetup/" + sex.name + "_" + region.name + "_fx.png");
            assert.ok(indexed.has(region.pattern), "the pattern " + region.pattern + " is not shipped");
        }
    }
    const sculpt = mgr.GetSculptData("female");
    for (const region of sculpt.regions) assert.ok(indexed.has(region.zoneMap), "the " + region.name + " zone map " + region.zoneMap + " is not shipped");
    assert.deepEqual(sculpt.regions.map(region => region.name), [ "head", "body" ]);

});

test("the sculpt zone maps and tables, both sexes, equal Graphene's before the cutover", () =>
{
    // Graphene's HEAD_ZONE_MAP, BODY_ZONE_MAP, HEAD_ZONES and BODY_ZONES (graphene 126c990^ sculptPicking.js:13-28).
    const HEAD_ZONE_MAP = "res:/graphics/character/global/facesetup/sculptzones.png";
    const BODY_ZONE_MAP = "res:/graphics/character/global/facesetup/bodysculptzones.png";
    const HEAD_ZONES = new Map([
        [ 10, "Nose" ], [ 20, "NoseTip" ], [ 30, "Nostrils" ], [ 40, "CheeksUpper" ], [ 50, "Jaw" ], [ 60, "Chin" ],
        [ 70, "MouthCorner" ], [ 80, "LowerLip" ], [ 91, "UpperLip" ], [ 101, "InnerBrow" ], [ 111, "OuterBrow" ], [ 120, "Ears" ],
        [ 130, "Eyes" ], [ 141, "CheeksMiddle" ], [ 150, "NoseBone" ], [ 170, "EyesOuter" ], [ 180, "JawCheek" ]
    ]);
    const BODY_ZONES = new Map([
        [ 10, "Legs" ], [ 20, "Abs" ], [ 30, "Pelvis" ], [ 40, "Shoulders" ], [ 50, "Chest" ], [ 60, "Feet" ], [ 70, "Neck" ]
    ]);
    const zones = table => Array.from(table, ([ value, location ]) => ({ value, location }));
    const expected = [
        { name: "head", zoneMap: HEAD_ZONE_MAP, zones: zones(HEAD_ZONES) },
        { name: "body", zoneMap: BODY_ZONE_MAP, zones: zones(BODY_ZONES) }
    ];

    const mgr = Catalogue();
    for (const sex of mgr.GetGenericData().sexes)
    {
        const regions = mgr.GetSculptData(sex.name).regions.map(({ name, zoneMap, zones }) => ({ name, zoneMap, zones }));
        assert.deepEqual(regions, expected, sex.name);
    }
});

test("every archetype's sculpt limits, both sexes, equal today's library's", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { today: answers, mgr, generic } = await Content(t);
    const archetype = mgr.ListPartTypeNames().find(name => mgr.GetPartTypeData(name).archetype);
    const counts = [];
    for (const sex of generic.sexes)
    {
        const archetypes = mgr.ListPartNames(sex.name, archetype), files = new Set();
        assert.ok(archetypes.length > 0, sex.name);
        for (const path of archetypes)
        {
            assert.equal(await mgr.LoadSculptLimitData(sex.name, path), true, path);
            // Each morph named in the spelling the bake keys by, lower case.
            const limits = mgr.GetSculptLimitData(sex.name, path);
            // Today's (`FetchSculptingLimits`): the archetype's limits file, and that file's limits, lower case.
            const file = answers[sex.name].sculptLimits[path];
            assert.ok(file !== undefined, "today's answers hold " + path);
            assert.deepEqual(limits, answers[sex.name].limitFiles[file], path);
            files.add(file);
        }
        counts.push(sex.name + " " + archetypes.length + " archetypes, " + files.size + " limit files");
    }
    t.diagnostic(counts.join("; "));
});

test("every option of every part type, both sexes: Has knows it, and its tuck states, colour areas and accessory palettes equal today's",
    { skip: resources.skip ?? false, timeout: 7200000 }, async t =>
{
    const { today: answers, mgr, generic } = await Content(t);
    const failures = [], counts = [];
    let accessoryPalettes = 0;
    for (const sex of generic.sexes)
    {
        for (const name of mgr.ListPartTypeNames())
        {
            const partType = mgr.GetPartTypeData(name);
            if (partType.archetype) continue;
            const options = await LoadOptions(mgr, generic, sex, name), today = TodayOptions(answers, sex, name);

            // Has: every listed option, and no made-up one.
            for (const option of options) assert.equal(mgr.HasOptionData(sex.name, name, option), true, sex.name + " " + name + " " + option);
            assert.equal(mgr.HasOptionData(sex.name, name, "noSuchOption"), false);
            // Every listed palette is known; an accessory's (the `folders` rule) are today's `FetchPalettes`, in order.
            const palettes = new Set();
            for (const option of options)
            {
                const where = mgr.GetOptionFolderData(sex.name, name, option, "", "");
                if (where === null) continue;
                const listed = mgr.GetPartPaletteData(where.base, sex.root + where.path, where.variation, "", "", where.colorVariant).palettes.map(palette => palette.path);
                for (const path of listed) palettes.add(path);
                if (partType.palettes !== "folders" || !today.has(option)) continue;
                const expected = today.get(option).palettes;
                if (JSON.stringify(listed) !== JSON.stringify(expected)) failures.push(sex.name + " " + name + " " + option + " palettes " + JSON.stringify(listed) + " != " + JSON.stringify(expected));
                if (listed.length > 0) accessoryPalettes++;
            }
            for (const path of palettes) assert.equal(mgr.HasPaletteData(path), true, path);

            // Tuck states: Graphene's tuckStates over today's drapes and the garment's dependants (TrinityCharacter.js:1849-1853).
            let tucked = 0;
            for (const option of options)
            {
                const own = today.get(option);
                if (own === undefined) continue;
                // Recorded: today's drape versions of the garment's dependant, or its one untucked state.
                if (!Array.isArray(own.tuck)) throw new Error(own.tuck.error);
                const expected = own.tuck;
                const states = mgr.ListTuckStateNames(sex.name, name, option);
                if (JSON.stringify(states) !== JSON.stringify(expected)) failures.push(sex.name + " " + name + " " + option + " tuck " + JSON.stringify(states) + " != " + JSON.stringify(expected));
                if (states.length > 1) tucked++;
            }

            // Colour areas: today's FetchColorAreas over the same option.
            let coloured = 0;
            await mgr.LoadOptionColorAreaData(sex.name, name, options);
            for (const option of options)
            {
                const own = today.get(option);
                if (own === undefined)
                {
                    failures.push(sex.name + " " + name + " " + option + ": not one of today's options");
                    continue;
                }
                let areas;
                const expected = own.areas;
                try { areas = mgr.GetOptionColorAreaData(sex.name, name, option); }
                catch (error) { areas = "throws"; }
                if (JSON.stringify(areas) !== JSON.stringify(expected)) failures.push(sex.name + " " + name + " " + option + " areas " + JSON.stringify(areas) + " != " + JSON.stringify(expected));
                if (Array.isArray(areas) && areas.length > 0) coloured++;
            }
            counts.push(sex.name + " " + name + " " + options.length + " options, " + tucked + " tucked, " + coloured + " coloured");
        }
    }
    t.diagnostic(counts.join("; "));
    t.diagnostic(accessoryPalettes + " accessory options (the folders rule) list palettes, each equal to today's");
    assert.deepEqual(failures, []);
});
