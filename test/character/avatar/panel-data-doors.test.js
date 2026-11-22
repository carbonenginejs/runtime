// The panel's data doors: what each section shows and its labels, where the section map lists the sections, under
// which headings and with each sex's titles, the options' labels, the animation layers' titles,
// groups and default weights, the sculpt groups and morphs with their titles, labels and weights, a part's custom
// colours, a part's values, the stage's sun, ambient and clear colour, the backdrop modes', sexes' and recipes'
// labels. Each is catalogue data (`avatarData.json` generic or part-type rows) read through the controller and
// `CjsAvatarFactory`; the panel draws it and decides nothing. Where today's panel had the rule or the label, the
// answer is compared with it: the literals and labels recorded once in `fixtures/panel-doors/old-panel-literals.json`
// (`fixtures/capture/panel-literals.mjs`: Graphene d2e7ebd and the old part classes at runtime 335c68148), and the
// label rules Graphene's code applies, copied here with their sites. Each answer is the caller's own, and each door
// fails loudly with no avatar loaded or on a name the catalogue does not hold.
//
// Game files are never committed (org rule). The real-content tests read through tools-core's service and skip when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarPart } from "../../../npm/dist/character/index.js";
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
const skip = resources.skip ?? false;

/** Today's panel literals and the old part classes' field labels (`fixtures/capture/panel-literals.mjs`). */
const LITERALS = ReadFixture("panel-doors", "old-panel-literals").answer;

const SECOND = 10000000;

let index = null;

/**
 * A controller over a new avatar factory and a catalogue of the shipped data.
 * @returns {{ controller: CjsAvatarController, factory: CjsAvatarFactory, mgr: CjsAvatarDataMgr }}
 */
function Controller()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory, mgr };
}

/**
 * Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<void>}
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
}

/**
 * A controller holding a sex's default definition, its records loaded, with no avatar built: the doors that read the
 * definition answer, and an in-place edit writes the part only.
 * @param {string} sex The sex.
 * @returns {Promise<{ controller: CjsAvatarController, factory: CjsAvatarFactory, mgr: CjsAvatarDataMgr }>}
 */
async function Loaded(sex)
{
    const made = Controller();
    const definition = made.factory.ReadDefault(sex);
    await made.factory.LoadRecords(definition);
    made.controller._definition = definition;
    made.controller._SetPartValues = (partTypeName, values) =>
    {
        const part = definition.GetPart(partTypeName);
        if (part === null) throw new Error("Avatar edit: the definition has no " + partTypeName + " part");
        CjsGraph.set(part, values);
    };
    return made;
}

/**
 * Carbon's stub backend on the main-thread context and a device, for one test (panel-doors.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {TriDevice}
 */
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

/**
 * Ticks the device's preparation until the doll is good, letting loads progress between ticks.
 * @param {TriDevice} device The device.
 * @param {object} doll The doll.
 * @returns {Promise<void>}
 */
async function UntilGood(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (doll.IsGood()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the doll never became good");
}

test("the section fields' labels are the old part classes' for every class that has the field", () =>
{
    const { mgr } = Controller(), rows = new Map(mgr.GetGenericData().sectionFields.map(row => [ row.name, row.label ]));
    let compared = 0;
    for (const field of [ "strength", "weight", "secondaryPalette", "tuck" ])
    {
        for (const [ name, labels ] of Object.entries(LITERALS.fieldLabels))
        {
            if (labels[field] === undefined) continue;
            assert.equal(rows.get(field), labels[field], name + " " + field);
            compared++;
        }
    }
    assert.ok(compared >= 7, compared + " old labels compared");
    assert.equal(rows.get("sex"), "Sex");
    // The definition's scale has no old part class: its row is new, labelled Height.
    assert.equal(rows.get("scale"), "Height");
    assert.deepEqual(Array.from(rows.keys()), [ "sex", "enabled", "option", "strength", "scale", "weight", "palette", "secondaryPalette", "color1", "color2", "color3", "tuck" ]);

    // The palette and colour fields' labels: one row each, so the label most of the old classes gave the field (the eyes'
    // own colour names, and the hair's and eye shadow's "Colour" palette, are not kept). The old second area's label is
    // the secondary palette's, the creator's Secondary Color pick (character-creator-reference.md), so area 2 has its own.
    for (const field of [ "palette", "color1", "color3" ])
    {
        const counts = new Map();
        for (const labels of Object.values(LITERALS.fieldLabels)) if (labels[field] !== undefined) counts.set(labels[field], (counts.get(labels[field]) ?? 0) + 1);
        const most = Array.from(counts).sort((a, b) => b[1] - a[1])[0][0];
        assert.equal(rows.get(field), most, field);
    }
    assert.equal(rows.get("color2"), "Second colour");
    const colourLabels = [ "palette", "secondaryPalette", "color1", "color2", "color3" ].map(field => rows.get(field));
    assert.equal(new Set(colourLabels).size, colourLabels.length, "no two palette or colour rows share a label: " + colourLabels);

    // The palette and colour fields are colour controls, and each colour field sets its area.
    const generic = mgr.GetGenericData();
    assert.deepEqual(generic.sectionFields.filter(row => row.colors).map(row => [ row.name, row.colorArea ]),
        [ [ "palette", 0 ], [ "secondaryPalette", 0 ], [ "color1", 1 ], [ "color2", 2 ], [ "color3", 3 ] ]);
});

test("each part type that lists section fields lists those of the old part class that had them", () =>
{
    const { mgr } = Controller();
    const listed = name => mgr.GetPartTypeData(name).sectionFields;

    // The archetype has the sex and its strength and no switch, then the definition's scale (Height, new); the weighted
    // parts their weight (Blush, Eyeliner, Eyeshadow); eye shadow and hair a secondary palette. Tuck follows the content
    // (the next test).
    assert.deepEqual(listed("archetype"), [ "sex", "option", "strength", "scale" ]);
    assert.deepEqual(mgr.GetGenericData().defaultSectionFields, [ "enabled", "option", "palette", "color1", "color2", "color3" ]);
    for (const [ field, classes ] of [ [ "weight", { blush: "Blush", eyeliner: "Eyeliner", eyeshadow: "Eyeshadow" } ],
        [ "secondaryPalette", { eyeshadow: "Eyeshadow", hair: "Hair" } ] ])
    {
        const owners = mgr.ListPartTypeNames().filter(name => listed(name).includes(field));
        assert.deepEqual(owners.sort(), Object.keys(classes).sort(), field);
        for (const [ name, old ] of Object.entries(classes)) assert.ok(LITERALS.fieldLabels[old][field] !== undefined, old + " had " + field);
    }
});

test("the part types that list tuck are those with an option of two or more tuck states, both sexes, as Graphene showed it", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    const { mgr } = Controller(), listed = mgr.ListPartTypeNames().filter(name => mgr.GetPartTypeData(name).sectionFields.includes("tuck"));
    const found = new Set();
    for (const sex of [ "female", "male" ])
    {
        const { controller } = await Loaded(sex);
        for (const name of mgr.ListPartTypeNames())
        {
            if (mgr.GetPartTypeData(name).archetype) continue;
            await controller.LoadOptionData(name);
            const counts = controller.ListOptionNames(name).map(option => controller.ListTuckStateNames(name, option).length);
            // Graphene d2e7ebd TrinityCharacter.js:2668-2669: the Tucking field where the option has two or more states.
            if (counts.some(count => count >= 2))
            {
                found.add(name);
                t.diagnostic(sex + " " + name + ": " + counts.filter(count => count >= 2).length + " of " + counts.length + " options have tuck states");
            }
        }
    }
    assert.deepEqual(listed.sort(), Array.from(found).sort());
});

test("the catalogue refuses a section field it has no row for, and choices it cannot count", () =>
{
    const mgr = new CjsAvatarDataMgr();
    const unknown = CjsAvatarDataMgr.shippedData();
    unknown.partType.find(row => row.name === "hair").sectionFields = [ "enabled", "colorVariation" ];
    assert.throws(() => mgr.SetData(unknown), /Part type hair has an unknown section field "colorVariation"/u);

    const fallback = CjsAvatarDataMgr.shippedData();
    fallback.generic.defaultSectionFields = [ "enabled", "colour" ];
    assert.throws(() => mgr.SetData(fallback), /unknown default section field "colour"/u);

    const choices = CjsAvatarDataMgr.shippedData();
    choices.generic.sectionFields.find(row => row.name === "tuck").choices = "tucks";
    assert.throws(() => mgr.SetData(choices), /Section field tuck has an unknown choices "tucks"/u);

    const misspelt = CjsAvatarDataMgr.shippedData();
    misspelt.generic.sectionFields.push({ name: "palete", label: "Palette" });
    assert.throws(() => mgr.SetData(misspelt), /Section field palete is no part or definition member/u);
});

/**
 * A section map's nodes as titles: a heading as `[ title, contents ]`, a row as its title.
 * @param {object[]} nodes The nodes (`GetSectionMapData`).
 * @returns {Array<string|Array>}
 */
function MapTitles(nodes)
{
    return nodes.map(node => node.section === null ? [ node.title, MapTitles(node.contents) ] : node.title);
}

/**
 * The section map's rows in order, each its section.
 * @param {object[]} nodes The nodes (`GetSectionMapData`).
 * @returns {object[]}
 */
function MapRows(nodes)
{
    return nodes.flatMap(node => node.section === null ? MapRows(node.contents) : [ node.section ]);
}

test("the section map lists the creator's headings and rows in its order, with each sex's titles, every section once", () =>
{
    const { factory, mgr } = Controller();
    const generic = mgr.GetGenericData();

    // The creator's headings and rows (character creator reference § Sections, entries and controls), with ours for the
    // part types its screenshots do not show: Foundation, Complexion, the mask, tights, underwear, ears, Augmentations.
    const expected = {
        female: [
            [ "Foundation", [ "Foundation" ] ],
            [ "Complexion", [ "Skin", "Aging", "Freckles", "Scarring" ] ],
            [ "Eyes", [ "Eyes" ] ],
            [ "Hair & Headwear", [ "Hair", "Eyebrows", "Facial Hair", "Mask" ] ],
            [ "Makeup", [ "Eye Shadow", "Eyeliner", "Blush", "Lipstick" ] ],
            [ "Clothes", [ "Outer", "Mid Layer", "Top", "Bottom", "Tights", "Feet", "Eyewear", "Underwear (top)", "Underwear (bottom)" ] ],
            [ "Body Modifications", [
                [ "Piercings", [ "Eyebrows", "Nose", "Ears – High", "Ears – Low", "Ears", "Lips", "Chin" ] ],
                [ "Tattoos", [ "Head" ] ],
                [ "Scars", [ "Head" ] ],
                [ "Augmentations", [ "Augmentations", "Body augmentation", "Left arm augmentation", "Right arm augmentation" ] ]
            ] ]
        ]
    };
    expected.male = structuredClone(expected.female);
    expected.male[4] = [ "Skin Details", [ "Eye Details", "Lash Thickness", "Cheek Color", "Lip Tone" ] ];

    for (const sex of [ "female", "male" ])
    {
        const definition = factory.ReadDefault(sex), map = factory.GetSectionMapData(definition);
        assert.deepEqual(MapTitles(map), expected[sex], sex);

        // Each row is its section as the section door gives it, and every section is placed exactly once.
        const rows = MapRows(map), sections = factory.GetSectionData(definition);
        assert.equal(rows.length, generic.sections.length, sex);
        assert.deepEqual([ ...rows ].sort((a, b) => a.name.localeCompare(b.name)), [ ...sections ].sort((a, b) => a.name.localeCompare(b.name)), sex);
        assert.deepEqual(new Set(rows.map(row => row.name)), new Set(generic.sections.map(row => row.name)), sex);

        // A row's title is its section's, for the sex: the male creator names the makeup entries otherwise.
        const titles = Object.fromEntries(sections.map(section => [ section.name, section.title ]));
        assert.deepEqual([ titles.eyeshadow, titles.eyeliner, titles.blush, titles.lipstick ],
            sex === "male" ? [ "Eye Details", "Lash Thickness", "Cheek Color", "Lip Tone" ] : [ "Eye Shadow", "Eyeliner", "Blush", "Lipstick" ], sex);
    }

    // Each answer is a new object: changing it changes neither the catalogue nor the next answer.
    const definition = factory.ReadDefault("male"), first = factory.GetSectionMapData(definition);
    first[0].title = "changed";
    first[0].contents.length = 0;
    assert.equal(factory.GetSectionMapData(definition)[0].title, "Foundation");
    assert.equal(generic.sectionMap[0].contents.length, 1);
});

test("the catalogue refuses a section map that places a section twice or not at all, or a row with no section", () =>
{
    const mgr = new CjsAvatarDataMgr();
    const twice = CjsAvatarDataMgr.shippedData();
    twice.generic.sectionMap[0].contents.push({ partType: "hair" });
    assert.throws(() => mgr.SetData(twice), /places section hair 2 times, not once/u);

    const missing = CjsAvatarDataMgr.shippedData();
    missing.generic.sectionMap[2].contents = [];
    assert.throws(() => mgr.SetData(missing), /places section eyes 0 times, not once/u);

    const unknown = CjsAvatarDataMgr.shippedData();
    unknown.generic.sectionMap[0].contents.push({ partType: "cape" });
    assert.throws(() => mgr.SetData(unknown), /The section map has an unknown part type "cape"/u);
});

test("each section shows the fields its part type lists, a field with choices only while the part has enough, both sexes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = await Loaded(sex);
        const definition = controller.GetDefinition(), generic = mgr.GetGenericData();
        const rows = new Map(generic.sectionFields.map(row => [ row.name, row ])), colors = new Map(generic.sections.map(row => [ row.name, row.colors ]));
        const sections = controller.GetSectionData();
        assert.equal(sections.length, generic.sections.length, sex);

        for (const section of sections)
        {
            const partType = mgr.GetPartTypeData(section.name), part = definition.GetPart(section.name);
            const states = part === null || part.option === "" ? 0 : factory.ListTuckStateNames(sex, section.name, part.option).length;
            const counts = { options: factory.ListOptionNames(sex, section.name).length, tuckStates: states };
            const expected = (partType.sectionFields.length > 0 ? partType.sectionFields : generic.defaultSectionFields)
                .filter(name => !rows.get(name).colors || colors.get(section.name))
                .filter(name => rows.get(name).choices === "" || counts[rows.get(name).choices] >= rows.get(name).minimumChoices);
            assert.deepEqual(section.fields, expected.map(name => ({ name, label: rows.get(name).label, colorArea: rows.get(name).colorArea })), sex + " " + section.name);
            assert.equal(section.fields.some(field => rows.get(field.name).colors), section.colors, sex + " " + section.name + " colour fields");
            if (!section.availableOnly) assert.equal(section.offered, true, sex + " " + section.name);
        }

        // A top with tuck states shows the field once worn with one (graphene d2e7ebd TrinityCharacter.js:2668-2669:
        // two or more states); a section offered only with options is offered once its options list one.
        await controller.LoadOptionData("topMiddle");
        const tucked = controller.ListOptionNames("topMiddle").find(option => controller.ListTuckStateNames("topMiddle", option).length >= 2);
        assert.ok(tucked !== undefined, sex + ": a top with tuck states");
        definition.SetPart("topMiddle", CjsGraph.from(CjsAvatarPart, { enabled: true, option: tucked }));
        const top = () => controller.GetSectionData().find(section => section.name === "topMiddle").fields.map(field => field.name);
        assert.deepEqual(top(), [ "enabled", "option", "tuck", "palette", "color1", "color2", "color3" ], sex + " " + tucked);
        CjsGraph.set(definition.GetPart("topMiddle"), { option: "" });
        assert.deepEqual(top(), [ "enabled", "option", "palette", "color1", "color2", "color3" ], sex + ": no top, no tuck states");

        // A section that shows no colour controls lists no palette or colour field, though its part type's list has them.
        const augmentations = controller.GetSectionData().find(section => section.name === "augmentations");
        assert.equal(augmentations.colors, false, sex);
        assert.deepEqual(augmentations.fields.filter(field => rows.get(field.name).colors), [], sex + " augmentations");

        for (const section of sections.filter(row => row.availableOnly))
        {
            const before = section.offered;
            await controller.LoadOptionData(section.name);
            const offered = controller.GetSectionData().find(row => row.name === section.name).offered;
            assert.equal(offered, controller.ListOptionNames(section.name).length > 0, sex + " " + section.name);
            t.diagnostic(sex + " " + section.name + ": offered " + before + " before its options loaded, " + offered + " after");
        }

        // An answer is the caller's own.
        const copy = structuredClone(controller.GetSectionData()), mine = controller.GetSectionData();
        mine[0].fields.length = 0;
        mine.length = 0;
        assert.deepEqual(controller.GetSectionData(), copy, sex);
    }
});

test("the archetype offers no option until its bloodline heads are loaded, so the panel's sections answer before then, both sexes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        // The definition's own records, but not the heads a foundation's bloodline is found among.
        const { controller, factory, mgr } = Controller();
        const definition = factory.ReadDefault(sex), root = mgr.GetGenericData().sexes.find(row => row.name === sex).root;
        controller._definition = definition;
        await mgr.LoadPartData(mgr.ListFolderNames(root + mgr.GetGenericData().bloodlineHeadFolder).slice(1));
        assert.equal(factory.ListOptionNames(sex, "archetype").length, 0, sex + ": none offered with a head not loaded");
        assert.ok(controller.GetSectionData().length > 0, sex + ": the sections answer");

        await controller.LoadOptionData("archetype");
        assert.ok(factory.ListOptionNames(sex, "archetype").length > 0, sex + ": offered once loaded");
    }
});

test("a section whose part type offers one option shows only its switch, which wears that option, both sexes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    let found = 0;
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = await Loaded(sex);
        const definition = controller.GetDefinition();
        controller._UpdateDoll = () => {};
        for (const name of mgr.ListPartTypeNames())
        {
            await controller.LoadOptionData(name);
            const options = controller.ListOptionNames(name), fields = () => controller.GetSectionData().find(section => section.name === name).fields.map(field => field.name);
            if (mgr.GetPartTypeData(name).archetype || options.length !== 1) continue;

            // A section with one option has only its switch: no Item field; Worn on, with no option, wears the one.
            assert.ok(!fields().includes("option"), sex + " " + name + " shows no option field");
            definition.SetPart(name, CjsGraph.from(CjsAvatarPart, {}));
            await controller.SetEnabled(name, true);
            assert.equal(definition.GetPart(name).option, options[0], sex + " " + name + " wears its one option");
            assert.equal(definition.GetPart(name).enabled, true, sex + " " + name);
            found++;
        }

        // A part type with a choice keeps no option when worn with none.
        const many = mgr.ListPartTypeNames().find(name => !mgr.GetPartTypeData(name).archetype && controller.ListOptionNames(name).length > 1);
        definition.SetPart(many, CjsGraph.from(CjsAvatarPart, {}));
        await controller.SetEnabled(many, true);
        assert.equal(definition.GetPart(many).option, "", sex + " " + many + " keeps no option");
    }
    assert.ok(found > 0, found + " part types with one option");
    t.diagnostic(found + " part types with one option, over both sexes");
});

test("the doors that read the character need a loaded avatar", () =>
{
    const { controller } = Controller();
    assert.throws(() => controller.GetSectionData(), /no avatar is loaded/);
    assert.throws(() => controller.GetOptionListData("hair"), /no avatar is loaded/);
    assert.throws(() => controller.GetMorphListData("face"), /no avatar is loaded/);
    assert.throws(() => controller.SetCustomColors("hair"), /no avatar is loaded/);
    assert.throws(() => controller.SetColor("hair", 1, [ 1, 0, 0, 1 ]), /no avatar is loaded/);
    assert.throws(() => controller.GetPartData("hair"), /no avatar is loaded/);
    return controller.GetRecipeListData().then(() => assert.fail("GetRecipeListData answered"), error => assert.match(error.message, /no avatar is loaded/));
});

test("the doors that take a part type refuse one the catalogue does not hold", () =>
{
    const { controller, factory } = Controller();
    controller._definition = factory.ReadDefault("female");
    for (const door of [ () => controller.GetOptionListData("hiar"), () => controller.GetPartData("hiar"), () => controller.SetCustomColors("hiar"),
        () => controller.SetColor("hiar", 1, [ 1, 0, 0, 1 ]) ])
        assert.throws(door, /the catalogue holds no part type hiar/u);

    // A part type the catalogue holds that the definition has no part for: no values, and no colours to turn on.
    const missing = factory._dataMgr.ListPartTypeNames().find(name => controller._definition.GetPart(name) === null);
    assert.ok(missing !== undefined && controller.GetPartData(missing) === null, missing + " answers null");
    assert.throws(() => controller.SetCustomColors(missing), /the definition has no/u);
});

test("a foundation is labelled by its bloodline head, as Graphene's foundation.js labels it, and every other option by its name, both sexes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = await Loaded(sex);
        const root = mgr.GetGenericData().sexes.find(value => value.name === sex).root;
        for (const name of mgr.ListPartTypeNames())
        {
            await controller.LoadOptionData(name);
            const listed = controller.GetOptionListData(name);
            assert.deepEqual(listed.map(option => option.name), controller.ListOptionNames(name), sex + " " + name + " names");
            if (!mgr.GetPartTypeData(name).archetype)
            {
                for (const option of listed) assert.equal(option.label, option.name, sex + " " + name + " " + option.name);
                continue;
            }

            // Graphene's rule (foundation.js:25-31): the head folder's name, split at "_", each word capitalised.
            for (const option of listed)
            {
                const bloodline = mgr.GetBloodlineData(sex, root + option.name);
                const head = bloodline === null ? null : bloodline.head.slice(bloodline.head.lastIndexOf("/") + 1);
                const expected = head === null ? option.name : head.split("_").map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
                assert.equal(option.label, expected, sex + " " + option.name);
            }
            t.diagnostic(sex + " foundations: " + listed.map(option => option.name + " = " + option.label).join(", "));
        }

        // An answer is the caller's own.
        const copy = controller.GetOptionListData("hair"), mine = controller.GetOptionListData("hair");
        mine[0].label = "changed";
        assert.deepEqual(controller.GetOptionListData("hair"), copy, sex);
    }
});

test("each animation layer's default weight is its graph parameter's default, 1 with none, both sexes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = await Loaded(sex);
        await factory.LoadAnimation(controller.GetDefinition());

        // The graphs' root-level parameters nodes, decoded on their own (`decodeParameterNodes`).
        const defaults = new Map();
        for (const graph of mgr.GetAnimationData(sex).graphs)
        {
            for (const node of graph.parameterNodes) for (const parameter of node.parameters) defaults.set(graph.path + "|" + node.name + "|" + parameter.name, parameter.value);
        }
        const graphs = new Map(mgr.GetAnimationData(sex).layers.map(layer => [ layer.layer, layer.graph ]));

        const layers = controller.GetAnimationListData();
        let weighted = 0;
        for (const layer of layers)
        {
            if (layer.parameters === "")
            {
                assert.equal(layer.weight, 1, sex + " layer '" + layer.layer + "'");
                continue;
            }
            const key = graphs.get(layer.layer) + "|" + layer.parameters + "|" + layer.amount;
            assert.ok(defaults.has(key), sex + " " + key);
            assert.equal(layer.weight, defaults.get(key), sex + " layer '" + layer.layer + "'");
            weighted++;
        }
        assert.ok(weighted > 2, sex + " " + weighted + " weighted layers");
        t.diagnostic(sex + ": " + layers.map(layer => (layer.layer || "base") + " " + layer.weight).join(", "));
    }
});

test("the sculpt groups and controls carry their titles, and each group's morphs Graphene's labels, their weights and ranges, both sexes",
    { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();
        await UntilGood(device, doll);
        const definition = controller.GetDefinition(), generic = mgr.GetGenericData();

        // The groups: the sculpt groups' titles, then the fitting group's.
        const groups = controller.GetSculptGroupData();
        assert.deepEqual(groups, [ ...generic.sculptGroups.map(group => ({ name: group.name, title: group.title })), { name: "fitting", title: "Fitting" } ]);
        assert.deepEqual(groups.slice(0, -1).map(group => group.title), LITERALS.sculptGroups.map(group => group.title), "Graphene's SCULPT_GROUPS titles");
        assert.equal(groups.at(-1).title, LITERALS.morphsLabels.fitting, "Graphene's Fitting separator");
        const controls = controller.GetSculptControlData(), titles = [ [ "weight", LITERALS.morphsLabels.weight ], [ "muscularity", LITERALS.morphsLabels.muscularity ] ];
        assert.deepEqual(controls.map(control => [ control.name, control.title ]), controls.length === 0 ? [] : titles, sex);
        assert.throws(() => controller.GetMorphListData("nosuchgroup"), /no sculpt group nosuchgroup/u);

        // Graphene's label rule over the names as the meshes spell them (d2e7ebd TrinityCharacter.js:3004): each target's
        // name, its trailing digits cut, without its Shape ending, its underscores spaces; the first mesh's spelling.
        const spelled = new Map();
        for (const path of doll.GetMorphBakePaths())
        {
            const morphs = doll.GetMorphBake(path), geometry = morphs.slot.built[0];
            for (const mesh of morphs.meshes)
            {
                if (geometry.GetMeshData(mesh.meshIndex) === null) continue;
                for (const target of geometry.GetCMFData().meshes[mesh.meshIndex].morphTargets.targets)
                {
                    const name = target.name.replace(/\d+$/u, "");
                    if (!spelled.has(name.toLowerCase())) spelled.set(name.toLowerCase(), name);
                }
            }
        }

        // A sculpted morph shows its sculpt; a default morph its default; any other 0.
        controller._SetPartValues = (name, values) => CjsGraph.set(definition.GetPart(name), values);
        const defaults = new Map(mgr.GetDefaultMorphData(sex).map(entry => [ entry.name, entry.value ]));
        const face = controller.ListMorphNames("face");
        assert.ok(face.length > 10, sex + " face morphs");
        controller.SetSculpt({ [face[0]]: 0.25 });

        let listed = 0;
        for (const group of groups)
        {
            const morphs = controller.GetMorphListData(group.name);
            assert.deepEqual(morphs.map(morph => morph.name), controller.ListMorphNames(group.name), sex + " " + group.name);
            for (const morph of morphs)
            {
                assert.equal(morph.label, spelled.get(morph.name).replace(/Shape$/u, "").replaceAll("_", " "), sex + " " + morph.name);
                const sculpt = definition.GetPart("archetype").sculpt;
                assert.equal(morph.weight, sculpt.get(morph.name) ?? defaults.get(morph.name) ?? 0, sex + " " + morph.name + " weight");
                assert.deepEqual({ min: morph.min, max: morph.max }, controller.GetSculptRangeData(morph.name), sex + " " + morph.name + " range");
            }
            listed += morphs.length;
        }
        assert.equal(controller.GetMorphListData("face")[0].weight, 0.25, sex + " the sculpted morph");
        t.diagnostic(sex + ": " + listed + " morphs; " + controller.GetMorphListData("face").slice(0, 3).map(morph => morph.name + " = " + morph.label).join(", "));

        // An answer is the caller's own.
        const copy = controller.GetMorphListData("face"), mine = controller.GetMorphListData("face");
        mine[0].label = "changed";
        assert.deepEqual(controller.GetMorphListData("face"), copy, sex);
    }
});

test("custom colours turn on from the colours a part draws, an area it draws none for keeping its own, and one area is set, both sexes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    let gaps = 0, parts = 0;
    for (const sex of [ "female", "male" ])
    {
        const { controller } = await Loaded(sex);
        const definition = controller.GetDefinition();

        // From palette colours, the first time: one area set turns the part's own colours on, the rest as the palette
        // drew them.
        await controller.SetPalette("skin", controller.GetPaletteListData("skin", definition.GetPart("skin").option).at(-1).path);
        const skin = controller.GetPartColorData("skin");
        controller.SetColor("skin", 3, [ 0, 0, 1, 1 ]);
        assert.equal(definition.GetPart("skin").customColors, true, sex);
        assert.deepEqual(Array.from(controller.GetPartColorData("skin").colors[0]), Array.from(skin.colors[0]), sex + " skin area 1 as drawn");
        assert.throws(() => controller.SetColor("skin", 4, [ 0, 0, 0, 1 ]), RangeError);

        // A palette edit keeps the part's own colours, and choosing custom colours again gives them back, as Graphene's
        // panel kept them (d2e7ebd characterComponentEditing.js:2-15, 88-104).
        await controller.SetPalette("skin", controller.GetPaletteListData("skin", definition.GetPart("skin").option)[0].path);
        assert.equal(definition.GetPart("skin").customColors, false, sex);
        assert.deepEqual(Array.from(definition.GetPart("skin").color3), [ 0, 0, 1, 1 ], sex + " the palette leaves the own colours");
        controller.SetCustomColors("skin");
        assert.deepEqual(Array.from(controller.GetPartColorData("skin").colors[2]), [ 0, 0, 1, 1 ], sex + " skin draws its own area 3 again");
        assert.deepEqual(Array.from(controller.GetPartColorData("skin").colors[0]), Array.from(skin.colors[0]), sex + " and its own area 1");

        for (const name of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(name);
            if (part.customColors) continue;
            const drawn = controller.GetPartColorData(name);
            const own = [ 1, 2, 3 ].map(area => Array.from(part["color" + area])), ownSpecular = [ 1, 2, 3 ].map(area => Array.from(part["specularColor" + area]));

            controller.SetCustomColors(name);
            assert.equal(part.customColors, true, sex + " " + name);
            const shown = controller.GetPartColorData(name);
            for (let i = 0; i < 3; i++)
            {
                const color = drawn === null ? null : drawn.colors[i], specular = drawn === null ? null : drawn.specularColors[i];
                if (color === null || specular === null) gaps++;
                assert.deepEqual(Array.from(shown.colors[i]), color === null ? Array.from(Float32Array.from(own[i])) : Array.from(color), sex + " " + name + " area " + (i + 1));
                assert.deepEqual(Array.from(shown.specularColors[i]), specular === null ? Array.from(Float32Array.from(ownSpecular[i])) : Array.from(specular), sex + " " + name + " specular " + (i + 1));
            }

            // One area set; the others as drawn.
            controller.SetColor(name, 2, [ 1, 0, 0, 1 ]);
            const after = controller.GetPartColorData(name);
            assert.deepEqual(Array.from(after.colors[1]), [ 1, 0, 0, 1 ], sex + " " + name + " area 2 set");
            assert.deepEqual(Array.from(after.colors[0]), Array.from(shown.colors[0]), sex + " " + name + " area 1 kept");
            assert.deepEqual(Array.from(after.colors[2]), Array.from(shown.colors[2]), sex + " " + name + " area 3 kept");
            parts++;
        }
    }
    assert.ok(parts > 6, parts + " parts");
    t.diagnostic(parts + " parts, " + gaps + " areas their palette and defaults draw no colour for");
});

test("a palette menu offers the neutral entry first where its section says so, which SetPalette takes as none, dropping a recipe's colour variation; colour fields name their areas, both sexes",
    { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = await Loaded(sex);
        const definition = controller.GetDefinition(), generic = mgr.GetGenericData();
        const sections = controller.GetSectionData();

        // Skin offers no neutral entry; the eyes and eyebrows do (Graphene 3bcd4b0 TrinityCharacter.js:110-119), first.
        for (const name of [ "skin", "eyes", "eyebrows" ])
        {
            await controller.LoadOptionData(name);
            const section = sections.find(entry => entry.name === name), option = definition.GetPart(name).option;
            const menu = controller.GetPaletteListData(name, option);
            assert.equal(section.neutral, name !== "skin", sex + " " + name);
            assert.equal(menu[0].path === "", section.neutral, sex + " " + name + " neutral entry first");
            if (section.neutral) assert.deepEqual(menu[0], { path: "", label: generic.neutralPaletteLabel, paths: [ "" ] }, sex + " " + name);
            assert.ok(menu.slice(section.neutral ? 1 : 0).every(entry => entry.path !== ""), sex + " " + name + " every other entry a palette");

            // The colour fields set areas 1 to 3, in order; the panel shows those the option paints.
            const colours = section.fields.filter(field => field.colorArea !== 0);
            assert.deepEqual(colours.map(field => [ field.name, field.colorArea ]), [ [ "color1", 1 ], [ "color2", 2 ], [ "color3", 3 ] ], sex + " " + name);
            const areas = controller.GetOptionColorAreaData(name, option);
            assert.ok(areas.length > 0 && areas.every(area => area >= 1 && area <= 3), sex + " " + name + " paints " + areas);
            assert.ok(section.fields.some(field => field.name === "palette"), sex + " " + name + " palette field");
        }

        // None chosen drops a recipe's colour variation, which would choose by name; a palette chosen keeps it.
        const part = definition.GetPart("eyebrows"), menu = controller.GetPaletteListData("eyebrows", part.option);
        CjsGraph.set(part, { colorVariation: "default" });
        await controller.SetPalette("eyebrows", menu[1].path);
        assert.deepEqual([ part.palette, part.colorVariation ], [ menu[1].path, "default" ], sex);
        await controller.SetPalette("eyebrows", "");
        assert.deepEqual([ part.palette, part.colorVariation ], [ "", "" ], sex + ": none chosen");
    }
});

test("the palette a part draws is the one its rule takes: a recipe's colour variation alone names a palette the menu lists, and none is drawn where neutral shows",
    { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    let found = 0;
    for (const sex of [ "female", "male" ])
    {
        // A part that holds only a colour variation (a recipe entry with no colours of its own) draws that palette, the
        // menu entry standing for it; its own palette is "".
        const { controller } = await Loaded(sex);
        const definition = controller.GetDefinition();
        await controller.LoadOptionData("eyebrows");
        const part = definition.GetPart("eyebrows"), menu = controller.GetPaletteListData("eyebrows", part.option);
        const named = menu.find(entry => entry.path !== "" && !entry.paths.includes(part.palette));
        CjsGraph.set(part, { palette: "", colorVariation: CjsAvatarDataMgr.paletteName(named.path) });
        const drawn = controller.GetDrawnPalette("eyebrows");
        assert.ok(named.paths.includes(drawn), sex + ": the variation's palette is drawn, " + drawn);

        // The eyes' default chooses none, and none is drawn: the neutral entry shows.
        assert.equal(definition.GetPart("eyes").palette, "", sex);
        assert.equal(controller.GetDrawnPalette("eyes"), "", sex + ": the eyes draw no palette");

        // After a shipped recipe's load: each part holding a colour variation and no palette draws one its menu lists.
        for (const recipe of (await controller.GetRecipeListData()).slice(0, 12))
        {
            const read = Controller();
            const loaded = await read.factory.ReadRecipe(recipe.name, sex);
            await read.factory.LoadRecords(loaded);
            read.controller._definition = loaded;
            for (const name of loaded.GetPartTypeNames())
            {
                const entry = loaded.GetPart(name);
                if (entry.palette !== "" || entry.colorVariation === "" || entry.option === "") continue;
                await read.controller.LoadOptionData(name);
                const path = read.controller.GetDrawnPalette(name), list = read.controller.GetPaletteListData(name, entry.option);
                if (path === "") continue;
                assert.ok(list.some(value => value.path !== "" && value.paths.includes(path)), recipe.name + " " + name + " draws " + path + ", listed");
                found++;
            }
        }
    }
    assert.ok(found > 0, found + " recipe parts with a colour variation alone");
    t.diagnostic(found + " recipe parts draw a palette named by their colour variation alone");
});

test("animation layers: each its row's title, the visemes one group, and the layer weight's range, both sexes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = await Loaded(sex);
        await factory.LoadAnimation(controller.GetDefinition());
        const rows = mgr.GetGenericData().animationLayers.filter(row => row.sex === sex);
        const layers = controller.GetAnimationListData();
        for (const layer of layers)
        {
            const row = layer.group === "" ? rows.find(value => value.layer === layer.layer) : rows.find(value => value.layer === layer.group);
            assert.ok(row !== undefined, sex + " layer '" + layer.layer + "' has its row");
            assert.equal(layer.title, row.title, sex + " " + layer.layer);
            assert.equal(layer.group === "", row.blends === "", sex + " " + layer.layer + " group");
        }
        assert.deepEqual(layers.filter(layer => layer.group === "").map(layer => layer.title), [ "Idle", "Expression", "Breathing" ], sex);
        const mouth = layers.filter(layer => layer.group !== "");
        assert.ok(mouth.length > 10 && mouth.every(layer => layer.title === "Mouth pose" && layer.parameters === mouth[0].parameters), sex + " the visemes share a group and title");
    }

    // Graphene's Expression and Breathing amounts (d2e7ebd TrinityCharacter.js:2040, 2042): 0 to 1 in steps of .05.
    const range = Controller().controller.GetValueRangeData().find(row => row.name === "layerWeight");
    for (const amount of Object.values(LITERALS.amountRanges))
        assert.deepEqual({ ...range, step: Math.fround(range.step) }, { name: "layerWeight", min: amount.min, max: amount.max, step: Math.fround(amount.step) });
});

test("the backdrop fits and wraps are labelled as Graphene's background menu labels them", () =>
{
    // Graphene d2e7ebd SceneLoader.js:226, 243; the data keeps its own order of the modes.
    const { fits, wraps } = Controller().controller.GetBackdropPlacementData();
    const byName = list => [ ...list ].sort((a, b) => a.name.localeCompare(b.name));
    assert.deepEqual(byName(fits), byName(LITERALS.backdropFits));
    assert.deepEqual(byName(wraps), byName(LITERALS.backdropWraps));
    assert.deepEqual(fits.map(entry => entry.name), [ "stretch", "cover", "contain" ]);
});

test("the stage's sun, ambient and clear colour are data beside the light set, as Graphene's stage set them", () =>
{
    // Graphene d2e7ebd TrinityCharacter.js:1458-1461, 1470, as 32-bit floats.
    const { controller } = Controller(), stage = controller.GetDefaultLightData();
    assert.equal(stage.set, "creator");
    for (const [ name, value ] of Object.entries(LITERALS.stage)) assert.deepEqual(stage[name], Array.from(Float32Array.from(value)), name);

    // An answer is the caller's own.
    stage.ambientColor[0] = 9;
    assert.equal(controller.GetDefaultLightData().ambientColor[0], Math.fround(0.15));
});

test("the sexes' labels are data, as Graphene's sex field labels them", () =>
{
    const { controller } = Controller();
    // Graphene d2e7ebd TrinityCharacter.js:2015.
    assert.deepEqual(controller.GetSexListData(), LITERALS.sexes.map(name => ({ name, label: LITERALS.sexLabels[name] })));
    assert.deepEqual(controller.GetSexListData().map(entry => entry.name), controller.ListSexNames());
});

test("the recipes' labels are their paths below the character root, without the extension, as Graphene's recipe list labels them", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    const { controller } = await Loaded("female");
    const recipes = await controller.GetRecipeListData();
    assert.deepEqual(recipes.map(entry => entry.name), await controller.ListRecipeNames());
    assert.ok(recipes.length > 10, recipes.length + " recipes");
    // Graphene's rule (d2e7ebd CharacterSaveControls.js:106): the path below the character root, without its extension.
    for (const { name, label } of recipes) assert.equal(label, name.replace(/^res:\/graphics\/character\//u, "").replace(/\.prs$/u, ""), name);
    t.diagnostic(recipes.slice(0, 3).map(entry => entry.label).join(", "));
});

test("a part's values come as a plain copy, never the live part", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    const { controller } = await Loaded("male");
    const definition = controller.GetDefinition();

    for (const name of definition.GetPartTypeNames())
    {
        const part = definition.GetPart(name), data = controller.GetPartData(name);
        assert.deepEqual(JSON.parse(JSON.stringify(data)), data, name + " is plain data");
        for (const key of [ "enabled", "option", "tuck", "overridable", "palette", "secondaryPalette", "customColors", "weight", "strength" ])
            assert.ok(data[key] === part[key], name + " " + key);
        assert.deepEqual(data.color1, Array.from(part.color1), name + " color1");
        if (part.sculpt.size > 0) assert.deepEqual(data.sculpt, Object.fromEntries(part.sculpt), name + " sculpt");

        // Changing the copy leaves the part.
        data.option = "changed";
        data.color1[0] = 9;
        assert.ok(part.option !== "changed" && part.color1[0] !== 9, name + " is a copy");
    }
    const missing = controller.GetSectionData().map(section => section.name).find(name => definition.GetPart(name) === null);
    assert.ok(missing !== undefined && controller.GetPartData(missing) === null, "a part type with no part answers null");
});

test("the colour doors and a sculpt edit change the shown doll in place on a built avatar; the section door's cost", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();
        await UntilGood(device, doll);
        const skin = doll.GetSlot("skin");
        const drawn = () => skin.layers.filter(layer => layer.colours !== null).map(layer => Array.from(layer.colours[0]));
        assert.ok(drawn().length > 0, sex + ": skin draws colourised layers");

        // One area of the skin's own colours, through the one door on the shown doll: in at once, the same slot.
        controller.SetColor("skin", 1, [ 1, 0, 0, 1 ]);
        assert.ok(!doll.IsUpdatePending(), sex + ": in at once");
        assert.ok(avatar.GetFrontDoll() === doll && doll.GetSlot("skin") === skin, sex + ": the same doll and slot");
        assert.ok(drawn().every(colour => JSON.stringify(colour) === JSON.stringify([ 1, 0, 0, 1 ])), sex + ": the skin's layers draw the new area 1");

        controller.SetCustomColors("skin");
        assert.ok(!doll.IsUpdatePending() && drawn().every(colour => JSON.stringify(colour) === JSON.stringify([ 1, 0, 0, 1 ])), sex + ": turning them on again keeps them");

        // A palette edit draws the palette and keeps the own colours, which choosing custom colours gives back.
        await controller.SetPalette("skin", controller.GetPaletteListData("skin", controller.GetPartData("skin").option)[0].path);
        assert.ok(!drawn().some(colour => JSON.stringify(colour) === JSON.stringify([ 1, 0, 0, 1 ])), sex + ": the palette draws");
        controller.SetCustomColors("skin");
        assert.ok(!doll.IsUpdatePending() && drawn().every(colour => JSON.stringify(colour) === JSON.stringify([ 1, 0, 0, 1 ])), sex + ": the kept colours draw again");

        // A sculpt edit bakes the doll's morphs again with the new weight, in place.
        const morph = controller.ListMorphNames("face")[0];
        controller.SetSculpt({ [morph]: 0.3 });
        const bake = doll.GetMorphBake(doll.GetMorphBakePaths()[0]);
        assert.equal(bake.weights.named.get(morph), Math.fround(0.3), sex + ": the bake takes the weight");
        assert.ok(!doll.IsUpdatePending() && avatar.GetFrontDoll() === doll, sex + ": in at once, on the same doll");
        assert.equal(controller.GetMorphListData("face").find(entry => entry.name === morph).weight, Math.fround(0.3), sex);

        // What the panel's describe costs: the section door, every section, on the built avatar.
        const runs = 50, start = performance.now();
        for (let i = 0; i < runs; i++) controller.GetSectionData();
        t.diagnostic(sex + ": GetSectionData takes " + ((performance.now() - start) / runs).toFixed(3) + " ms on a built avatar (" + runs + " runs)");
    }
});

