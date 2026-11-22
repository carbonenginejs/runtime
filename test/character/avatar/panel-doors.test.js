// The panel's doors (character plan, layer 10g; layer 10 brief decision 8): what Graphene's character panel lists and
// edits, asked of the controller, which asks the avatar factory, which reads the catalogue. Each list door's answer is
// what Graphene's panel shows today, computed here from the same records the way Graphene's code computes it (as the
// 10a edit-door tests do): the option dropdowns, the palette menus with their labels and merges, a part's colours, the
// sculpt morph groups and the fitting weights, the sections, outfit, ranges and sexes now data. A part reset restores
// the sex's default; a foundation change builds a new avatar; and the sculpt range setting is free within the data's
// range by default and holds a morph to the archetype's limits when set.
//
// What Graphene's panel showed over today's records is a fixture, `fixtures/panel-doors/old-panel.json.gz`: today's options,
// menus and palette colours from `CjsCharacterLibraryManager` (`FetchOptions`, `FetchPalettes`, `FetchPalette`), the
// menus made by Graphene's rules over today's part classes (`CjsPaperDollDefinition`, `PaperDollPalettes`,
// `PaperDollBlend`, `PaperDollPaletteKind`), captured at runtime cbde4be24 by `fixtures/capture/panel-doors.mjs`, where
// those rules now live. No character library service is installed.
//
// Game files are never committed (org rule). The real-content tests read through tools-core's service and skip when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Graphene's literals were recorded once
// (`fixtures/panel-doors/old-panel-literals.json`, `fixtures/capture/panel-literals.mjs`).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarFactory, CjsAvatarPart
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/**
 * Today's panel literals, recorded once (`fixtures/capture/panel-literals.mjs`): Graphene d2e7ebd `TrinityCharacter.js`
 * SECTIONS (:105), OUTFIT (:185), SCULPT_RANGE (:197), SCULPT_GROUPS (:204), RANGES (:245), the sex field (:2015) and the
 * Shape split (:3049-3050).
 */
const LITERALS = ReadFixture("panel-doors", "old-panel-literals").answer;

const SECOND = 10000000;

let index = null;

/** A catalogue with the shipped data. */
function Catalogue()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    return mgr;
}

/** A controller over a new catalogue holding the shipped data, its factory and that catalogue. */
function Controller()
{
    const mgr = Catalogue(), factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory, mgr };
}

/**
 * Blue's services reading the character content from tools-core, for one test; they are put back after it.
 */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    if (PANEL.clientBuild !== resources.build) t.diagnostic("today's answers are build " + PANEL.clientBuild + "'s; the content is build " + resources.build + "'s");
    return { resMan };
}

/** Carbon's stub backend on the main-thread context and a device (the sculpt edit test's). */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const device = new TriDevice();
    device.SetRenderJobs(new Tr2RenderJobs());
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return device;
}

/** Ticks the device's preparation until the doll is good, letting loads progress between ticks. */
async function UntilGood(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (doll.IsGood()) return i;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the doll never became good");
}

/**
 * A controller holding a definition, its records loaded, whose doll updates are stood in for: each edit's update
 * (`_UpdateDoll`) is counted and takes the flags, and a new avatar would be a marker, so the definition's edits are what
 * the test reads (the doll updates are the edit tests').
 */
async function Editing(definition)
{
    const { controller, factory, mgr } = Controller(), calls = { updates: 0, avatars: 0 };
    controller._definition = definition;
    await factory.LoadRecords(definition);
    controller._avatar = { GetFrontDoll: () => null };
    controller._UpdateDoll = () =>
    {
        calls.updates++;
        controller._ClearChangedParts();
    };
    controller._Build = () =>
    {
        controller._ClearChangedParts();
        calls.avatars++;
        return { avatar: calls.avatars };
    };
    return { controller, factory, mgr, calls };
}

/** A part's values, as a definition writes them. */
function Values(part)
{
    return CjsGraph.get(part, { roundTrip: true, full: true, persistOnly: true });
}

/**
 * What Graphene's panel showed over today's records (`fixtures/capture/panel-doors.mjs`, at runtime cbde4be24): per sex
 * and part type, today's options (`FetchOptions`) and each option's palette menu and secondary menu, made by Graphene's
 * rules (`paletteMenus.js:69-113`; `preparePaletteMenus` :36-60 for a catalog part, whose one menu spans every option;
 * the hair source's lists, `CjsPaperDollHairSource.js:76-78`, labelled as `hairSupport.js:20` asks; a private accessory
 * slot's labels, `CjsPaperDollInstance.js:1770`) over today's palette records (`FetchPalettes`) and part classes; and
 * today's colours of the palettes the colour tests read (`FetchPalette`), by path.
 */
const PANEL = ReadFixture("panel-doors", "old-panel");

/** Today's options of a part type, as its option dropdown lists them, and their menus. */
function TodayOptions(sex, name)
{
    const recorded = PANEL.answer.menus[sex][name];
    assert.ok(recorded !== undefined, "today's answers hold " + sex + " " + name);
    return recorded;
}

/** Graphene's palette menu for today's option at an index (a catalog part's menu spans every option). */
function TodayMenu(recorded, index)
{
    return PANEL.answer.menuTable[recorded.catalogMenu ?? recorded.menus[index]];
}

/** Graphene's secondary menu for today's option at an index. */
function TodaySecondaryMenu(recorded, index)
{
    assert.ok(recorded.secondaryMenus !== undefined, "today's answers hold the secondary menus");
    return PANEL.answer.menuTable[recorded.secondaryMenus[index]];
}

/** Today's colours of a palette (`FetchPalette`, with its specular colours or without). */
function TodayPalette(path, specular)
{
    const read = (specular ? PANEL.answer.colours.specular : PANEL.answer.colours.plain)[path];
    assert.ok(read !== undefined, "today's answers hold the palette " + path);
    return read;
}

test("the controller hands each panel door on to the avatar factory, with the definition's sex", async () =>
{
    const calls = [], factory = {};
    for (const name of [ "LoadOptionData", "ListOptionNames", "GetPaletteListData", "GetSecondaryPaletteListData", "GetPartColorData",
        "ListSexNames", "ListRecipeNames", "GetValueRangeData", "GetSectionData" ])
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
    controller._definition.sex = "male";

    assert.equal(await controller.LoadOptionData("hair"), "LoadOptionData");
    assert.equal(controller.ListOptionNames("hair"), "ListOptionNames");
    assert.equal(controller.GetPaletteListData("hair", "hair_01"), "GetPaletteListData");
    assert.equal(controller.GetSecondaryPaletteListData("hair", "hair_01"), "GetSecondaryPaletteListData");
    assert.equal(controller.GetPartColorData("hair"), "GetPartColorData");
    assert.equal(controller.ListSexNames(), "ListSexNames");
    assert.equal(await controller.ListRecipeNames(), "ListRecipeNames");
    assert.equal(controller.GetValueRangeData(), "GetValueRangeData");
    assert.equal(controller.GetSectionData(), "GetSectionData");
    assert.deepEqual(calls, [
        [ "LoadOptionData", "male", "hair" ],
        [ "ListOptionNames", "male", "hair" ],
        [ "GetPaletteListData", "male", "hair", "hair_01" ],
        [ "GetSecondaryPaletteListData", "male", "hair", "hair_01" ],
        [ "GetPartColorData", controller._definition, "hair" ],
        [ "ListSexNames" ],
        [ "ListRecipeNames", "male" ],
        [ "GetValueRangeData" ],
        [ "GetSectionData", controller._definition ]
    ]);
});

test("the sculpt range setting: free within the data's range (-1..1 shipped) by default, held to the limits when set", t =>
{
    assert.equal(CjsAvatarController.characterSculptRestricted, false);
    const shipped = Catalogue().GetGenericData().sculptRange;
    assert.equal(shipped, 1);
    t.after(() => { CjsAvatarController.characterSculptRestricted = false; });

    // Every face limit starts at 0 in the shipped files; the stand-in limits are one of them. The range is the data's.
    let range = shipped;
    const factory = {
        GetArchetypeName: () => "archetype",
        GetSculptLimitData: () => [ { name: "chin_forwardshape", min: 0, max: 0.14 } ],
        GetDefaultMorphData: () => [],
        GetSculptRangeData: () => range
    };
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    const definition = new CjsAvatarDefinition();
    definition.SetPart("archetype", CjsGraph.from(CjsAvatarPart, { option: "archetypes/cdshape" }));
    controller._definition = definition;
    controller._SetPartValues = (name, values) => CjsGraph.set(definition.GetPart(name), values);
    const sculpt = () => Object.fromEntries(definition.GetPart("archetype").sculpt);

    // Free: a face morph goes below its limits' 0 and above their greatest, to the range and no further.
    controller.SetSculpt({ Chin_forwardShape: -0.5, NoseTip_upShape: 3, fatShape: -2.5 });
    assert.deepEqual(sculpt(), { chin_forwardshape: -0.5, nosetip_upshape: 1, fatshape: -1 });
    assert.deepEqual(controller.GetSculptRangeData("Chin_forwardShape"), { min: -1, max: 1 });

    // A configured range is honoured.
    range = 2;
    assert.deepEqual(controller.GetSculptRangeData("Chin_forwardShape"), { min: -2, max: 2 });
    controller.SetSculpt({ NoseTip_upShape: 3, fatShape: -1.5 });
    assert.deepEqual(sculpt(), { chin_forwardshape: -0.5, nosetip_upshape: 2, fatshape: -1.5 });
    range = shipped;

    // Held to the limits: a morph they name is clamped to them, one they do not keeps the range.
    CjsAvatarController.characterSculptRestricted = true;
    assert.deepEqual(controller.GetSculptRangeData("Chin_forwardShape"), { min: 0, max: 0.14 });
    assert.deepEqual(controller.GetSculptRangeData("NoseTip_upShape"), { min: -1, max: 1 });
    controller.SetSculpt({ Chin_forwardShape: 0.5, NoseTip_upShape: -3 });
    assert.deepEqual(sculpt(), { chin_forwardshape: Math.fround(0.14), nosetip_upshape: -1, fatshape: -1.5 });
    controller.SetSculpt({ Chin_forwardShape: -1 });
    assert.equal(definition.GetPart("archetype").sculpt.has("chin_forwardshape"), false);
});

test("the sculpt range setting over each sex's real limits", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    t.after(() => { CjsAvatarController.characterSculptRestricted = false; });
    for (const sex of [ "female", "male" ])
    {
        CjsAvatarController.characterSculptRestricted = false;
        const { controller, factory } = await Editing(Controller().factory.ReadDefault(sex));
        const limits = factory.GetSculptLimitData(controller.GetDefinition()), face = limits.find(limit => limit.name === "chin_forwardshape");
        assert.equal(face.min, 0, sex);

        // Free by default: -0.5 stays, -3 stops at the range's -1; held: 0, so the morph leaves the sculpt.
        controller.SetSculpt({ Chin_forwardShape: -0.5 });
        assert.equal(controller.GetDefinition().GetPart("archetype").sculpt.get("chin_forwardshape"), -0.5, sex);
        controller.SetSculpt({ Chin_forwardShape: -3 });
        assert.equal(controller.GetDefinition().GetPart("archetype").sculpt.get("chin_forwardshape"), -1, sex);
        CjsAvatarController.characterSculptRestricted = true;
        controller.SetSculpt({ Chin_forwardShape: -1 });
        assert.equal(controller.GetDefinition().GetPart("archetype").sculpt.has("chin_forwardshape"), false, sex);
        controller.SetSculpt({ Chin_forwardShape: 5 });
        assert.equal(controller.GetDefinition().GetPart("archetype").sculpt.get("chin_forwardshape"), Math.fround(face.max), sex);
    }
});

test("the sections, outfit, ranges, shape controls, sculpt groups and sexes equal Graphene's literals; the sculpt range is the data's", () =>
{
    const { controller, factory, mgr } = Controller();
    assert.deepEqual(factory.ListSexNames(), [ "female", "male" ]);
    controller._definition = factory.ReadDefault("female");

    // Graphene's SECTIONS, OUTFIT and RANGES, as data. The titles of the entries the game's creator shows are its names
    // since the section map (the character creator reference § Sections, entries and controls), on purpose.
    const creatorTitles = {
        beard: "Facial Hair", glasses: "Eyewear", earsLow: "Ears – Low", earsHigh: "Ears – High", nose: "Nose", lips: "Lips",
        chin: "Chin", brow: "Eyebrows", feet: "Feet", topOuter: "Mid Layer", tattoo: "Head", scars: "Head"
    };
    assert.equal(LITERALS.sections.length, 36);
    assert.deepEqual(mgr.GetGenericData().sections.map(section => ({
        name: section.name, title: section.title, neutral: section.neutral, availableOnly: section.availableOnly, colors: section.colors
    })), LITERALS.sections.map(section => ({ ...section, title: creatorTitles[section.name] ?? section.title })));
    assert.deepEqual(factory.GetOutfitData(), LITERALS.outfit);
    // Graphene's strength range was 0 to 2; the data's is 0 to 1 (cppctamber ruling, runtime 4d49b5a18), so it is compared
    // apart, as the sculpt range is below.
    const ranges = LITERALS.ranges.filter(range => range.name !== "strength").map(range => ({ ...range, step: Math.fround(range.step) }));
    const partRanges = controller.GetValueRangeData().filter(range => ranges.some(row => row.name === range.name));
    assert.deepEqual(partRanges.map(range => ({ ...range, step: Math.fround(range.step) })), ranges);
    assert.equal(LITERALS.ranges.find(range => range.name === "strength").max, 2);
    const strength = controller.GetValueRangeData().find(range => range.name === "strength");
    assert.ok(strength.min === 0 && strength.max === 1, "the data's strength range is 0 to 1");

    // Graphene's SCULPT_RANGE is 2, for testing; the shipped data is 1.
    assert.equal(LITERALS.sculptRange, 2);
    assert.equal(factory.GetSculptRangeData(), 1);
    assert.deepEqual(LITERALS.sexes, factory.ListSexNames(), "Graphene's sex literal moved");

    // The groups' patterns are Graphene's regular expressions, as data.
    const groups = mgr.GetGenericData().sculptGroups;
    assert.deepEqual(groups.map(group => group.title), LITERALS.sculptGroups.map(group => group.title));
    for (const group of groups)
    {
        const code = LITERALS.sculptGroups.find(row => row.title === group.title).code;
        if (group.pattern !== "") assert.ok(code.includes("/" + group.pattern + "/u"), group.name + " pattern");
        if (group.exclude !== "") assert.ok(code.includes("/" + group.exclude + "/u"), group.name + " exclusion");
    }
    // The shape controls: Weight over thinShape below 0 and fatShape above, Muscularity over muscularShape.
    assert.equal(LITERALS.shapeSplit, true, "Graphene's Weight sets thinShape below 0 and fatShape above");
    assert.deepEqual(mgr.GetGenericData().sculptControls.map(control => [ control.name, control.morph, control.negativeMorph ]),
        [ [ "weight", "fatshape", "thinshape" ], [ "muscularity", "muscularshape", "" ] ]);
});

test("every part type's option list and palette menus, both sexes, equal Graphene's panel over today's records",
    { skip: resources.skip ?? false, timeout: 7200000 }, async t =>
{
    await Content(t);
    const { factory, mgr } = Controller(), generic = mgr.GetGenericData();
    const failures = [], counts = [];
    for (const sex of generic.sexes)
    {
        for (const name of mgr.ListPartTypeNames())
        {
            const partType = mgr.GetPartTypeData(name);
            if (partType.archetype) continue;
            await factory.LoadOptionData(sex.name, name);
            const names = factory.ListOptionNames(sex.name, name), recorded = TodayOptions(sex.name, name), today = recorded.options.map(id => ({ id }));

            // The dropdown: today's ids, in today's order; a repeated id is qualified by its folder now (wave B).
            const short = names.map(value => value.slice(value.lastIndexOf("/") + 1));
            if (JSON.stringify(short) !== JSON.stringify(today.map(option => option.id))) failures.push(sex.name + " " + name + " options " + JSON.stringify(short) + " != " + JSON.stringify(today.map(option => option.id)));
            for (const value of names) assert.equal(factory.HasOptionData(sex.name, name, value), true, sex.name + " " + name + " " + value);

            // The menus: Graphene's rule for today's class over today's records, for each option, with the neutral entry
            // first where Graphene's section offered it (3bcd4b0 TrinityCharacter.js:2119; LITERALS.sections' neutral).
            const neutral = LITERALS.sections.find(section => section.name === name).neutral === true;
            const label = generic.neutralPaletteLabel;
            let menus = 0;
            for (let i = 0; i < names.length && i < today.length; i++)
            {
                if (short[i] !== today[i].id) continue;
                const menu = factory.GetPaletteListData(sex.name, name, names[i]).map(entry => ({ path: entry.path, label: entry.label }));
                const expected = neutral ? [ { path: "", label }, ...TodayMenu(recorded, i) ] : TodayMenu(recorded, i);
                if (JSON.stringify(menu) !== JSON.stringify(expected)) failures.push(sex.name + " " + name + " " + names[i] + " menu " + JSON.stringify(menu) + " != " + JSON.stringify(expected));
                if (partType.secondaryPalettes)
                {
                    const secondary = factory.GetSecondaryPaletteListData(sex.name, name, names[i]).map(entry => ({ path: entry.path, label: entry.label }));
                    const expectedSecondary = TodaySecondaryMenu(recorded, i);
                    if (JSON.stringify(secondary) !== JSON.stringify(expectedSecondary)) failures.push(sex.name + " " + name + " " + names[i] + " secondary " + JSON.stringify(secondary) + " != " + JSON.stringify(expectedSecondary));
                }
                if (menu.length > 0) menus++;
                // A merged menu spans every option: one comparison stands for all.
                if (partType.paletteMenu === "merged") break;
            }
            counts.push(sex.name + " " + name + " " + names.length + " options, " + menus + " menus");
        }
    }
    t.diagnostic(counts.join("; "));
    assert.deepEqual(failures, []);
});

test("a part's colours and specular colours, both sexes' default parts, equal today's palette colours", { skip: resources.skip ?? false, timeout: 1200000 }, async t =>
{
    await Content(t);
    let compared = 0;
    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = await Editing(Controller().factory.ReadDefault(sex));
        const definition = controller.GetDefinition(), root = mgr.GetGenericData().sexes.find(value => value.name === sex).root;
        for (const name of definition.GetPartTypeNames())
        {
            const partType = mgr.GetPartTypeData(name), part = definition.GetPart(name);
            if (partType.archetype || part.option === "") continue;
            const where = mgr.GetOptionFolderData(sex, name, part.option, "", "");
            const palettes = mgr.GetPartPaletteData(where.base, root + where.path, where.variation, part.palette, part.colorVariation, where.colorVariant, part.secondaryPalette);
            const shown = controller.GetPartColorData(name);
            if (palettes.palette === "" || part.customColors) continue;

            // Graphene's PaletteColors (characterComponentEditing.js:26-51): the palette file's colours where it sets them.
            const read = TodayPalette(palettes.palette, true);
            const areas = palettes.palettes.find(value => value.path === palettes.palette).areas;
            for (const area of areas)
            {
                assert.deepEqual(Array.from(shown.colors[area - 1]), Array.from(Float32Array.from(read.colors[area - 1])), sex + " " + name + " area " + area);
                assert.deepEqual(Array.from(shown.specularColors[area - 1]), Array.from(Float32Array.from(read.specularColors[area - 1])), sex + " " + name + " specular " + area);
            }
            compared++;
        }

        // A palette chosen by the door shows its colours at once.
        const skin = factory.GetPaletteListData(sex, "skin", definition.GetPart("skin").option);
        await controller.SetPalette("skin", skin.at(-1).path);
        const read = TodayPalette(skin.at(-1).path, true);
        assert.deepEqual(Array.from(controller.GetPartColorData("skin").colors[0]), Array.from(Float32Array.from(read.colors[0])), sex + " skin after SetPalette");
    }
    assert.ok(compared > 4, compared + " parts compared");
});

test("a secondary palette gives its areas over the palette's, as Graphene's PaletteColors does", { skip: resources.skip ?? false, timeout: 1200000 }, async t =>
{
    await Content(t);
    const { controller, factory } = await Editing(Controller().factory.ReadDefault("female"));
    await controller.LoadOptionData("eyeshadow");
    const option = factory.ListOptionNames("female", "eyeshadow").find(value => factory.GetSecondaryPaletteListData("female", "eyeshadow", value).length > 0);
    assert.ok(option !== undefined, "an eye shadow with secondary palettes");
    await controller.SetOption("eyeshadow", option);
    await controller.SetEnabled("eyeshadow", true);

    const primary = controller.GetPaletteListData("eyeshadow", option)[0].path, secondary = controller.GetSecondaryPaletteListData("eyeshadow", option)[0].path;
    await controller.SetPalette("eyeshadow", primary);
    await controller.SetSecondaryPalette("eyeshadow", secondary);
    const shown = controller.GetPartColorData("eyeshadow"), read = TodayPalette(secondary, false);
    for (const area of [ 2, 3 ]) assert.deepEqual(Array.from(shown.colors[area - 1]), Array.from(Float32Array.from(read.colors[area - 1])), "area " + area);
    assert.deepEqual(Array.from(shown.colors[0]), Array.from(Float32Array.from(TodayPalette(primary, false).colors[0])));
    await assert.rejects(controller.SetSecondaryPalette("eyeshadow", "res:/graphics/character/female/paperdoll/no/such.color"));
});

test("a part reset restores the sex's default, and a foundation change is an edit of the same avatar, both sexes", { skip: resources.skip ?? false, timeout: 1800000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, calls } = await Editing(Controller().factory.ReadDefault(sex));
        const definition = controller.GetDefinition(), defaults = factory.ReadDefault(sex);

        // Edits over default parts and a part the default does not wear.
        await controller.LoadOptionData("hair");
        const hair = factory.ListOptionNames(sex, "hair")[1];
        assert.equal(await controller.SetOption("hair", hair), undefined);
        await controller.SetEnabled("hair", true);
        const skin = factory.GetPaletteListData(sex, "skin", definition.GetPart("skin").option);
        await controller.SetPalette("skin", skin.at(-1).path);
        controller.SetSculpt({ fatShape: 0.5 });
        assert.notDeepEqual(Values(definition.GetPart("skin")), Values(defaults.GetPart("skin")));

        assert.equal(await controller.ResetPart("skin"), undefined);
        assert.deepEqual(Values(definition.GetPart("skin")), Values(defaults.GetPart("skin")), sex + " skin");
        await controller.ResetPart("hair");
        assert.deepEqual(Values(definition.GetPart("hair")), Values(defaults.GetPart("hair") ?? new CjsAvatarPart()), sex + " hair");
        controller.ResetSculpt();
        assert.deepEqual(Values(definition.GetPart("archetype")), Values(defaults.GetPart("archetype")), sex + " sculpt");
        assert.equal(calls.avatars, 0);

        // Another foundation of the sex is one more edit of the same avatar (the skeleton and updater are the sex's); so is
        // resetting it.
        await controller.LoadOptionData("archetype");
        const archetypes = factory.ListOptionNames(sex, "archetype"), other = archetypes.find(value => value !== definition.GetPart("archetype").option);
        assert.ok(factory.HasOptionData(sex, "archetype", other));
        const before = calls.updates;
        assert.equal(await controller.SetOption("archetype", other), undefined, sex + ": no new avatar");
        assert.equal(calls.updates, before + 1, sex + ": one update of the doll");
        assert.equal(definition.GetPart("archetype").option, other);
        assert.equal(await controller.ResetPart("archetype"), undefined);
        assert.equal(calls.updates, before + 2);
        assert.equal(calls.avatars, 0, sex + ": no avatar built");
        assert.deepEqual(Values(definition.GetPart("archetype")), Values(defaults.GetPart("archetype")), sex + " archetype");
    }
});

test("an option change keeps or resets the chosen palette by the part type's optionPalette rule", { skip: resources.skip ?? false, timeout: 1200000 }, async t =>
{
    await Content(t);
    const { controller, factory } = await Editing(Controller().factory.ReadDefault("female"));
    const definition = controller.GetDefinition();

    // A garment (`reset`, Graphene's optionNamesPalette): the new option's own palette rule picks.
    await controller.LoadOptionData("topMiddle");
    const [ first, second ] = factory.ListOptionNames("female", "topMiddle");
    await controller.SetOption("topMiddle", first);
    await controller.SetPalette("topMiddle", controller.GetPaletteListData("topMiddle", first).at(-1).path);
    await controller.SetOption("topMiddle", second);
    assert.equal(definition.GetPart("topMiddle").palette, "");

    // Blush (`keep`, a catalog part): the chosen palette stays.
    await controller.LoadOptionData("blush");
    const blushes = factory.ListOptionNames("female", "blush"), menu = controller.GetPaletteListData("blush", blushes[0]);
    // Blush's section offers the neutral entry first (`neutral`); the first palette follows it.
    assert.deepEqual(menu[0], { path: "", label: Controller().mgr.GetGenericData().neutralPaletteLabel, paths: [ "" ] });
    await controller.SetOption("blush", blushes[0]);
    await controller.SetPalette("blush", menu[1].path);
    await controller.SetOption("blush", blushes[1]);
    assert.equal(definition.GetPart("blush").palette, menu[1].path);
});

test("the morph groups and fitting weights, both sexes' default dolls, equal Graphene's rules over the same meshes",
    { skip: resources.skip ?? false, timeout: 1800000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, factory } = Controller();
        const avatar = await controller.LoadDefault(sex);
        const doll = avatar.GetFrontDoll();
        await UntilGood(device, doll);
        const definition = controller.GetDefinition();

        // Graphene's catalogue (CjsPaperDollMorphController.js:98-109): each target name, its trailing digits cut, the
        // archetype targets left out; body where a head, body or brow mesh carries it (archetypeMorphs.js:3, 41-46).
        const archetypes = new Set(factory._dataMgr.ListArchetypeMorphNames(sex)), catalogue = new Map();
        // The body is the body step's slots: each carrier's, the generic head's and the brow carrier's, by their model paths.
        const bodyMeshes = new Set();
        for (const name of factory._GetBodySlotNames(definition, doll.build.rules))
        {
            const slot = doll.GetSlot(name);
            if (slot !== null) for (const mesh of slot.built) bodyMeshes.add(mesh);
        }
        for (const path of doll.GetMorphBakePaths())
        {
            const morphs = doll.GetMorphBake(path), geometry = morphs.slot.built[0];
            assert.ok(geometry !== undefined, path + " baked");
            for (const mesh of morphs.meshes)
            {
                if (geometry.GetMeshData(mesh.meshIndex) === null) continue;
                for (const target of geometry.GetCMFData().meshes[mesh.meshIndex].morphTargets.targets)
                {
                    const name = target.name.replace(/\d+$/u, ""), key = name.toLowerCase();
                    if (archetypes.has(key)) continue;
                    if (!catalogue.has(key)) catalogue.set(key, { name, roles: new Set() });
                    catalogue.get(key).roles.add(bodyMeshes.has(mesh) ? "body" : "fitted");
                }
            }
        }
        const names = kind => Array.from(catalogue.values()).filter(({ roles }) => (kind === "fitting") === !roles.has("body")).map(({ name }) => name).sort();

        // Graphene's DescribeSculpt (TrinityCharacter.js:2527-2558) with SCULPT_GROUPS (:203-208) and ShapeMorphs (:2609-2616).
        const remaining = new Set(names("body")), find = wanted => names("body").find(name => name.toLowerCase() === wanted);
        const shape = { thin: find("thinshape"), fat: find("fatshape"), muscular: find("muscularshape") };
        if (shape.thin && shape.fat && shape.muscular) for (const name of Object.values(shape)) remaining.delete(name);
        const groups = [
            [ "face", name => /^[A-Z][A-Za-z]*_[a-z]+Shape$/u.test(name) && !/Eye(Patch|Missing)/u.test(name) ],
            [ "body", name => /^[a-z]/u.test(name) ], [ "eyes", name => /Eye(Patch|Missing)Shape$/u.test(name) ], [ "other", () => true ]
        ];
        let listed = 0;
        for (const [ group, member ] of groups)
        {
            const expected = [ ...remaining ].filter(member);
            for (const name of expected) remaining.delete(name);
            assert.deepEqual(controller.ListMorphNames(group), expected.map(name => name.toLowerCase()), sex + " " + group);
            listed += expected.length;
        }
        assert.deepEqual(controller.ListMorphNames("fitting"), names("fitting").map(name => name.toLowerCase()), sex + " fitting");
        assert.ok(listed > 20, sex + " " + listed + " sculpt morphs");
        assert.deepEqual(controller.GetSculptControlData().map(control => control.name), shape.thin && shape.fat && shape.muscular ? [ "weight", "muscularity" ] : []);

        // The fitting weights are the rules' (Graphene's morphs.fitting, archetypeMorphs.js:47).
        assert.deepEqual(Object.fromEntries(controller.GetFittingWeightData().map(entry => [ entry.name, entry.weight ])), doll.build.rules.fitting.weights);

        // The Weight control splits over its two morphs, as Graphene's does.
        if (controller.GetSculptControlData().length > 0)
        {
            controller._SetPartValues = (name, values) => CjsGraph.set(definition.GetPart(name), values);
            controller.SetSculptControl("weight", -0.5);
            const sculpt = definition.GetPart("archetype").sculpt;
            assert.equal(sculpt.get("thinshape"), 0.5);
            assert.equal(sculpt.get("fatshape") ?? 0, 0);
        }
        t.diagnostic(sex + ": " + listed + " sculpt morphs, " + names("fitting").length + " fitting");
    }
});
