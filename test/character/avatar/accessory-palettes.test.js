// An accessory's palettes in a build (character plan, layer 10): the catalogue lists an accessory's palettes by its part
// type's `folders` rule (`CjsAvatarDataMgr.GetPartPaletteData`), from folders that can lie outside every part type's
// items, loaded by `LoadPartPaletteData`. For every shipped recipe that wears an accessory, the palette answer the avatar
// factory hands each built accessory's slot, and the colours its sources take from it (`CjsAvatarSources.getColours`)
// at the accessory's colour areas, equal today's library's for the same option and recipe colours (`FetchPalettes`,
// `ResolveColors`). Today's recipe reader applies no accessory (`CjsCharacterFactory.notAppliedYet`), so today's result
// is the library's for the option the recipe's entry selects. Today's library's answers are a fixture,
// `fixtures/accessory-palettes/old-palettes.json` (`CjsCharacterLibraryManager.FetchOptions`, `FetchPalettes`,
// `ResolveColors`, `FetchColorAreas`, per run and accessory), captured at runtime cbde4be24 by
// `fixtures/capture/accessory-palettes.mjs`. Today's library stays installed as Blue's character library service until
// that service goes (cutover step 2); nothing here asks it.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarSources, CjsCharacterFactory, CjsCharacterLibraryManager
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/**
 * Installs Blue's services reading the character content from tools-core, with today's library, for one test; they are
 * put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<CjsCharacterLibraryManager>} Today's library.
 */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const library = new CjsCharacterLibraryManager();
    const previous = installBlueServices({ paths, resMan, characterLibrary: library }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    library.Initialize({ resMan });
    CjsCharacterFactory.registerObjectBuilders(resMan);
    return library;
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`, as `trinity.device`, for
 * one test (the build test's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {TriDevice}
 */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];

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
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return device;
}

/**
 * Ticks the device's preparation until the doll is good, letting loads progress between ticks, for a bounded time; the
 * doll's goodness is the build test's (build.test.js), not this one's.
 * @param {TriDevice} device The device.
 * @param {CjsAvatarDoll} doll The doll.
 * @returns {Promise<string[]>} What is not good after the time: each mesh's bad geometry or area effect.
 */
async function UntilGood(device, doll)
{
    for (let i = 0; i < 2000; i++)
    {
        device._PreparePendingResources();
        if (doll.IsGood()) return [];
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    const bad = [];
    for (const mesh of doll.model.GetMeshes())
    {
        const geometry = mesh.GetGeometryResource();
        if (!geometry || !geometry.IsGood()) bad.push(mesh.name + " geometry " + mesh.geometryResPath);
        for (const area of mesh.GetAllAreas()) if (area.effect !== null && !area.effect.IsGood()) bad.push(mesh.name + " " + area.name + " " + area.effect.effectFilePath);
    }
    return bad.length > 0 ? bad : [ "the doll" ];
}

/** A colour list as plain numbers, null kept. */
function Plain(colors)
{
    return colors.map(color => color === null || color === undefined ? null : Array.from(color));
}

test("every shipped recipe's built accessories take today's palettes and colours", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    // Today's library's answers, by run and accessory (`fixtures/capture/accessory-palettes.mjs`, at runtime cbde4be24).
    const recorded = ReadFixture("accessory-palettes", "old-palettes");
    if (recorded.clientBuild !== resources.build) t.diagnostic("today's answers are build " + recorded.clientBuild + "'s; the content is build " + resources.build + "'s");
    const todays = new Map(recorded.answer.map(entry => [ entry.path + "|" + entry.sex + "|" + entry.given + "|" + entry.partType, entry ]));
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const generic = mgr.GetGenericData();
    const roots = Object.fromEntries(generic.sexes.map(sex => [ sex.name, sex.root ]));

    // Every recipe that names a sex; each that names none, read with each sex given (recipes.test.js).
    const runs = [];
    for (const sex of Object.keys(generic.defaults)) for (const path of await CjsCharacterFactory.listRecipes(sex)) runs.push({ path, sex, given: "" });
    const listed = new Set(runs.map(run => run.path));
    for (const path of Array.from(blue.paths.Filter(CjsCharacterFactory.recipeConfiguration.match)).filter(value => !listed.has(value)).sort())
    {
        for (const sex of Object.keys(generic.defaults)) runs.push({ path, sex, given: sex });
    }

    const failures = [], report = [], unoffered = [], hidden = [], notGood = [];
    let compared = 0, coloured = 0;
    for (const { path, sex, given } of runs)
    {
        const definition = await factory.ReadRecipe(path, given), root = roots[sex], label = path + " (" + sex + ")";
        const accessories = definition.GetPartTypeNames().filter(name => mgr.GetPartTypeData(name).palettes === "folders"
            && (definition.GetPart(name).option !== "" || definition.GetPart(name).recipePath !== ""));
        if (accessories.length === 0) continue;
        // An accessory takes no recipe folder option (no part type of the folders rule does); one that did is not compared.
        for (const name of accessories) if (definition.GetPart(name).option === "") failures.push(label + ": " + name + " names a recipe folder");

        // The records, then each part's palette folders: the load the factory's LoadRecords is to make.
        await factory.LoadRecords(definition);
        for (const name of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(name);
            if (mgr.GetPartTypeData(name).archetype || part.option === "" && part.recipePath === "") continue;
            const where = mgr.GetOptionFolderData(sex, name, part.option, part.recipePath, part.recipeVariation);
            if (where !== null) assert.equal(await mgr.LoadPartPaletteData(where.base, root + where.path, where.variation), true, label + " " + name);
        }
        try { await factory.LoadModels(definition); }
        catch (error)
        {
            // A recipe whose archetype the catalogue does not offer is a data error (layer 8a decision 8).
            if (!/^Unknown foundation /u.test(error.message)) throw error;
            unoffered.push(label);
            continue;
        }

        // The palette answers the build hands its slots, by item.
        const answers = new Map(), original = mgr.GetPartPaletteData;
        const recorder = t.mock.method(mgr, "GetPartPaletteData", function (partName, option, ...rest)
        {
            const answer = original.call(this, partName, option, ...rest);
            answers.set(partName + "|" + option, answer);
            return answer;
        });
        const doll = new CjsAvatarDoll();
        try { factory.BuildFromDefinition(definition, doll); }
        finally { recorder.mock.restore(); }
        const shown = factory.ApplyRules(definition).parts;

        for (const name of accessories)
        {
            const part = definition.GetPart(name), partType = mgr.GetPartTypeData(name);
            if (part.option === "") continue;
            if (!shown.includes(name))
            {
                hidden.push(label + " " + name);
                continue;
            }
            const where = mgr.GetOptionFolderData(sex, name, part.option, "", "");
            const answer = answers.get(where.base + "|" + root + where.path);
            if (answer === undefined || doll.GetSlot(name) === null)
            {
                failures.push(label + ": " + name + " " + part.option + " was not built with a palette answer");
                continue;
            }

            // Today's: the library's option of that name (the first, as the catalogue takes the first), its palettes, and
            // its colours for the recipe's palette name or own colours, at its colour areas.
            const item = label + ": " + name + " " + part.option;
            const today = todays.get(path + "|" + sex + "|" + given + "|" + name);
            if (today === undefined || today.option !== part.option || today.colorVariation !== part.colorVariation || today.customColors !== part.customColors)
            {
                failures.push(item + ": today's answer was not recorded for this option and colours");
                continue;
            }
            const palettes = today.palettes.map(value => ({ path: value })), areas = today.areas;
            const colors = { palette: today.palette, pattern: today.patternIsNull ? null : {}, colors: today.colors, specularColors: today.specularColors };
            if (JSON.stringify(answer.palettes.map(value => value.path)) !== JSON.stringify(palettes.map(value => value.path)))
                failures.push(item + " palettes " + JSON.stringify(answer.palettes.map(value => value.path)) + " != " + JSON.stringify(palettes.map(value => value.path)));
            if (answer.palette !== (colors.palette ?? "")) failures.push(item + " takes " + answer.palette + ", today " + colors.palette);
            if ((answer.pattern === null) !== (colors.pattern === null)) failures.push(item + " pattern differs");

            const taken = CjsAvatarSources.getColours(part, partType, answer) ?? { colors: [ null, null, null ], specularColors: [ null, null, null ] };
            const at = list => areas.map(area => list[area - 1]);
            if (JSON.stringify(Plain(at(taken.colors))) !== JSON.stringify(Plain(at(colors.colors))))
                failures.push(item + " colours " + JSON.stringify(Plain(at(taken.colors))) + " != " + JSON.stringify(Plain(at(colors.colors))));
            if (JSON.stringify(Plain(at(taken.specularColors))) !== JSON.stringify(Plain(at(colors.specularColors))))
                failures.push(item + " specular colours differ");
            compared++;
            if (areas.length > 0 && answer.palette !== "") coloured++;
            report.push(item + ": " + palettes.length + " palettes, takes " + (answer.palette || "none") + ", areas " + JSON.stringify(areas) + (part.customColors ? ", own colours" : ""));
        }

        const bad = await UntilGood(device, doll);
        if (bad.length > 0) notGood.push(label + ": " + bad.slice(0, 5).join("; "));
        doll.Destruct();
    }

    t.diagnostic(report.join("\n"));
    t.diagnostic(compared + " built accessories compared, " + coloured + " coloured from a palette; " + hidden.length + " hidden by the rules: " + hidden.join(", "));
    t.diagnostic(notGood.length + " dolls not good after the wait (build.test.js owns that): " + notGood.join("\n"));
    t.diagnostic(unoffered.length + " recipes name an archetype the catalogue does not offer: " + unoffered.join(", "));
    assert.ok(compared > 0, "a shipped recipe wears an accessory");
    assert.deepEqual(failures, []);
});
