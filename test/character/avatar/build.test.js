// The build classes and the factory (character plan, layer 8b): the controller loads a sex's default character
// (`LoadDefault`, a definition of the generic's default DNA) and a recipe (`Load`), and the factory builds the first
// doll from data: the paper doll rules, then each build step of the generic's build order through its registered build
// class. The doll holds one `Tr2SkinnedModel`, the avatar's `visualModel`, whose meshes all reach good; each slot holds
// its textures and geometry by path; the compositor holds every part's layers. A part whose model fails is left out of
// the rules (it stops occluding), logged by its build class, and not drawn.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart, CjsAvatarSources, CjsCharacterFactory
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { normalizeResPath } from "../../../npm/dist/global/utils/path.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core, for one test: paths listing the character
 * index, and a manager reading the client's files, configured with the runtime's formats, through `read` when given.
 * They are put back after the test.
 * @param {import("node:test").TestContext} t The test.
 * @param {(path: string) => Promise<Uint8Array>} [read] The manager's source.
 * @returns {Promise<BlueResMan>}
 */
async function Content(t, read = path => resources.Read(path))
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: read } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsCharacterFactory.registerObjectBuilders(resMan);
    return resMan;
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`, as `trinity.device`, for
 * one test (the compositor test's).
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

/** A controller over a new catalogue holding the shipped data, and that catalogue. */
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

/** Collects the error log lines raised while a test runs. */
function CaptureErrors(t)
{
    const lines = [];
    const sink = (channel, type, userData, message) => { lines.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    return lines;
}

/**
 * Ticks the device's preparation until the doll is good, letting loads progress between ticks.
 * @param {TriDevice} device The device.
 * @param {CjsAvatarDoll} doll The doll.
 * @returns {Promise<number>} The ticks it took.
 */
async function UntilGood(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (doll.IsGood()) return i;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    const bad = [];
    for (const mesh of doll.model.GetMeshes())
    {
        const geometry = mesh.GetGeometryResource();
        if (!geometry || !geometry.IsGood()) bad.push(mesh.name + " geometry " + mesh.geometryResPath);
        for (const area of mesh.GetAllAreas()) if (area.effect !== null && !area.effect.IsGood()) bad.push(mesh.name + " " + area.name + " " + area.effect.effectFilePath);
    }
    throw new Error("the doll never became good: " + bad.slice(0, 20).join("; "));
}

/**
 * The doll's slots: each its name, textures and geometry by path, built objects and layers.
 * @param {CjsAvatarDoll} doll The doll.
 * @returns {Array<[ string, import("../../../npm/dist/character/avatar/CjsAvatarDollSlot.js").CjsAvatarDollSlot ]>}
 */
function Slots(doll)
{
    return Array.from(doll._slots);
}

/**
 * Checks one built avatar: one model, its `visualModel`; every mesh in a slot's built objects and its geometry held by
 * path; every slot entry a path; the compositor holding the slots' layers of each output an area samples, in one job per
 * such output.
 * @param {CjsAvatarDoll} doll The doll.
 * @param {object} avatar The avatar.
 * @param {object} generic The generic.
 * @returns {{ meshes: number, slots: number, layers: number, textures: number }}
 */
function CheckBuilt(doll, avatar, generic)
{
    assert.ok(doll.model !== null, "the doll has a model");
    assert.equal(avatar.visualModel, doll.model, "the avatar shows the doll's one model");
    assert.equal(avatar.GetFrontDoll(), doll);

    const meshes = doll.model.GetMeshes(), slots = Slots(doll);
    assert.ok(meshes.length > 0);
    let layers = 0, textures = 0;
    for (const [ name, slot ] of slots)
    {
        for (const [ key, entry ] of [ ...slot.textures, ...slot.geometry ])
        {
            assert.match(entry.path, /^(res|dynamic):\//u, name + " holds " + key + " by a path");
            assert.equal(key, entry.path);
        }
        layers += slot.layers.length;
        textures += slot.textures.size;
    }
    for (const mesh of meshes)
    {
        const holder = slots.find(([ , slot ]) => slot.built.includes(mesh));
        assert.ok(holder !== undefined, mesh.name + " is held by a slot");
        assert.ok(holder[1].geometry.has(mesh.geometryResPath), mesh.name + "'s geometry is held by path");
    }

    // The compositor composes each output an area samples (a binding row's output for a group the doll holds an effect
    // of), and each output one of those draws over, with its job; every slot layer that draws into a composed output is
    // composed, and no other.
    const rows = generic.targetOrder.flatMap(target => target.outputs.map(output => ({ target: target.target, output })));
    const sampled = new Set(generic.outputBindings.filter(row => (doll.consumers.get(row.consumer) ?? []).length > 0).map(row => row.output));
    for (const { output } of rows.slice().reverse()) if (sampled.has(output.name) && output.baseType === "output") sampled.add(output.base);
    assert.deepEqual(rows.map(({ output }) => output.name).filter(name => doll.jobs.has(name)), rows.map(({ output }) => output.name).filter(name => sampled.has(name)), "each sampled output has its job");
    const outputOf = layer => layer.output !== "" ? layer.output
        : rows.find(({ target, output }) => target === layer.target && output.region === layer.region && output.channel === layer.channel).output.name;
    let composed = 0;
    for (const [ , slot ] of slots) for (const layer of slot.layers) if (sampled.has(outputOf(layer))) composed++;
    assert.equal(doll.layers.filter(entry => rows.some(({ output }) => output.name === entry.output)).length, composed, "every slot layer of a sampled output is composed");
    return { meshes: meshes.length, slots: slots.length, layers, textures };
}

test("each sex's default character builds into one model whose meshes all reach good, its slots by path and its layers composed", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller(), generic = mgr.GetGenericData();
        const avatar = await controller.LoadDefault(sex);
        const doll = avatar.GetFrontDoll();
        t.after(() => avatar.Destruct());

        // The definition is the sex's default DNA.
        const definition = controller.GetDefinition();
        assert.equal(definition.sex, sex);
        assert.deepEqual(definition.GetPartTypeNames().sort(), Object.keys(generic.defaults[sex].parts).sort());

        const counts = CheckBuilt(doll, avatar, generic);
        const ticks = await UntilGood(device, doll);

        // Every mesh's geometry is good and on the model's skeleton; the morph bake (8c, morph.test.js) is set.
        for (const mesh of doll.model.GetMeshes()) assert.equal(mesh.GetGeometryResource().IsGood(), true, mesh.name);
        assert.ok(doll.model.GetSkeleton() !== null, "the model found its skeleton");
        assert.equal(typeof doll.morphBake, "function");

        // The body's slot holds the head, the carriers and the brow carrier; each worn layer part has its slot.
        const sexFacts = generic.sexes.find(value => value.name === sex);
        for (const { str: name } of [ ...sexFacts.headSkinMeshes, ...sexFacts.headEyeMeshes, ...sexFacts.headLashMeshes ])
        {
            assert.equal(doll.model.GetMeshes().filter(mesh => mesh.name === name).length, 1, name);
        }
        for (const name of definition.GetPartTypeNames()) assert.ok(doll.GetSlot(name) !== null, name + " has a slot");

        // The skin outputs compose over the foundation's maps, the eyes over the eye meshes' own.
        const archetype = doll.GetSlot("archetype");
        assert.ok(archetype.layers.length > 0 && archetype.layers.every(layer => layer.reads !== "" || Object.keys(layer.textures).length > 0));

        t.diagnostic(sex + ": " + counts.meshes + " meshes, " + counts.slots + " slots, " + counts.textures + " textures, " + counts.layers
            + " layers, good after " + ticks + " ticks");
    }
    assert.deepEqual(errors.filter(line => /^Avatar build/u.test(line)), [], "no build errors");
});

test("female/testchar.prs loads through Load to the female default", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const path = (await CjsCharacterFactory.listRecipes("female")).find(value => value.endsWith("/testchar.prs"));
    assert.ok(path !== undefined, "the client ships female/testchar.prs");

    const { controller, mgr } = Controller();
    const avatar = await controller.Load(path);
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    CheckBuilt(doll, avatar, mgr.GetGenericData());
    await UntilGood(device, doll);

    // It reads to the female default: the same parts, so the same meshes.
    const values = definition => Object.fromEntries(definition.GetPartTypeNames().sort()
        .map(name => [ name, CjsGraph.get(definition.GetPart(name), { full: true, persistOnly: false }) ]));
    const { controller: other } = Controller();
    const reference = await other.LoadDefault("female");
    t.after(() => reference.Destruct());
    assert.deepEqual(values(controller.GetDefinition()), values(other.GetDefinition()));
    assert.deepEqual(doll.model.GetMeshes().map(mesh => mesh.name), reference.GetFrontDoll().model.GetMeshes().map(mesh => mesh.name));
});

/**
 * The female default wearing the first feet option that ships a model, and that option's model path.
 * @param {CjsAvatarFactory} factory The factory.
 * @param {CjsAvatarDataMgr} mgr Its catalogue.
 * @returns {Promise<{ definition: object, model: string }>}
 */
async function WithFeet(factory, mgr)
{
    const root = mgr.GetGenericData().sexes.find(value => value.name === "female").root;
    const items = mgr.ListPartNames("female", "feet");
    await mgr.LoadPartData(items);
    for (const item of items)
    {
        for (const type of mgr.GetPartData(item).types)
        {
            const model = mgr.GetPartModelData(root + type.partPath.toLowerCase(), type.variation);
            if (model === "") continue;
            const definition = factory.ReadDefault("female");
            definition.SetPart("feet", CjsGraph.from(CjsAvatarPart, { enabled: true, option: CjsAvatarDataMgr.optionName(type._pdpID) }));
            return { definition, model };
        }
    }
    throw new Error("no female feet option ships a model");
}

test("a part whose model fails is left out of the rules, logged by its build class and not drawn", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    // The feet worn: its meshes drawn, and the bare feet carrier hidden (a worn item fills its category).
    await Content(t);
    const device = Device(t);
    const { factory, mgr } = Controller();
    const { definition, model } = await WithFeet(factory, mgr);
    assert.equal(await factory.LoadRecords(definition), true);
    assert.equal(await factory.LoadModels(definition), true);
    const worn = new CjsAvatarDoll();
    t.after(() => worn.Destruct());
    factory.BuildFromDefinition(definition, worn);
    const feet = worn.GetSlot("feet");
    assert.ok(feet !== null && feet.built.length > 0, "the feet are built");
    const feetMeshes = new Set(feet.built);
    assert.ok(worn.model.GetMeshes().some(mesh => feetMeshes.has(mesh)), "the feet's meshes are drawn");
    const bare = factory.ApplyRules(definition).carriers.find(carrier => carrier.path.startsWith("feet/"));
    assert.equal(bare.shown, false, "the feet hide " + bare.path);
    const bareMeshes = worn.model.GetMeshes().length;
    await UntilGood(device, worn);

    // The same feet, their model now failing to read: left out, logged, not drawn; the bare feet carrier is back.
    const read = path => path === model
        ? Promise.reject(Object.assign(new Error(path + " is not in this build"), { code: "CJS_RESMAN_FILE_NOT_FOUND" }))
        : resources.Read(path);
    await Content(t, read);
    const errors = CaptureErrors(t);
    const { factory: failing, mgr: failingMgr } = Controller();
    const again = (await WithFeet(failing, failingMgr)).definition;
    assert.equal(await failing.LoadRecords(again), true);
    assert.equal(await failing.LoadModels(again), false, "a model did not load");
    assert.equal(failingMgr.HasModelData(model), false);

    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    failing.BuildFromDefinition(again, doll);
    assert.equal(doll.GetSlot("feet"), null, "the failed feet have no slot");
    assert.ok(errors.some(line => line.includes("feet") && line.includes(model) && /not drawn/u.test(line)), "logged: " + errors.join(" | "));
    assert.ok(failing.ApplyRules(again, [ "feet" ]).carriers.find(carrier => carrier.path === bare.path).shown, "the bare feet show again");
    const root = failingMgr.GetGenericData().sexes.find(value => value.name === "female").root;
    const key = mesh => mesh.geometryResPath + "#" + mesh.meshIndex;
    const bareKeys = new Set(Array.from(failingMgr.GetModelData(failingMgr.GetPartModelData(root + bare.path, "")).meshes, key));
    assert.ok(doll.model.GetMeshes().some(mesh => bareKeys.has(key(mesh)) && mesh.display), "the bare feet carrier is drawn");
    // Every carrier is built (layer 10 decision 5): the bare feet were joined but not displayed while the feet were worn.
    assert.ok(!worn.model.GetMeshes().some(mesh => bareKeys.has(key(mesh)) && mesh.display), "and was not while the feet were worn");
    t.diagnostic("worn feet: " + feetMeshes.size + " meshes of " + bareMeshes + "; failed feet: " + doll.model.GetMeshes().length + " meshes, the bare carrier among them");
    await UntilGood(device, doll);
});

test("recipes wearing meshed garments, hair, a beard and a drape build, every mesh good", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const errors = CaptureErrors(t);
    const { factory, mgr } = Controller(), generic = mgr.GetGenericData();
    const stepOf = name => generic.buildOrder.find(step => step.partTypes.includes(name)).buildClass;

    // The first recipe of each sex that wears a kind not yet built: garment, hair, beard, drape.
    const built = new Set(), report = [], unoffered = [];
    const authored = new Set(generic.meshDependantEffects.map(row => row.name)), replacements = new Set(generic.meshDependantEffects.map(row => row.value));
    let replaced = 0;
    for (const sex of [ "male", "female" ])
    {
        for (const path of await CjsCharacterFactory.listRecipes(sex))
        {
            // A recipe whose archetype the catalogue does not offer is a data error (layer 8a decision 8).
            const definition = await factory.ReadRecipe(path, sex);
            await factory.LoadRecords(definition);
            try { await factory.LoadModels(definition); }
            catch (error)
            {
                if (!/^Unknown foundation /u.test(error.message)) throw error;
                unoffered.push(path);
                continue;
            }
            const rules = factory.ApplyRules(definition);
            const kinds = new Set(rules.parts.map(stepOf).filter(name => name !== "CjsAvatarBuildLayer"));
            if (rules.dependants.some(entry => entry.shown)) kinds.add("CjsAvatarBuildDrape");
            // A beard is built again until one with fur is.
            if (rules.parts.includes("beard") && !built.has("fur")) kinds.add("fur " + path);
            if (Array.from(kinds).every(kind => built.has(kind + " " + sex))) continue;

            const doll = new CjsAvatarDoll();
            t.after(() => doll.Destruct());
            factory.BuildFromDefinition(definition, doll);
            await UntilGood(device, doll);
            for (const kind of kinds) built.add(kind + " " + sex);

            // Each worn meshed part's meshes are in the one model; a beard with fur adds shells to the face.
            for (const name of rules.parts)
            {
                const slot = doll.GetSlot(name), meshes = slot === null ? [] : slot.built.filter(value => doll.model.GetMeshes().includes(value));
                if (stepOf(name) === "CjsAvatarBuildGarment") assert.ok(meshes.length > 0, path + " draws " + name);
            }
            const beard = doll.GetSlot("beard"), shells = beard === null ? 0 : beard.built.length - 1;
            if (shells > 0)
            {
                built.add("fur");
                const effect = beard.built.at(-1);
                assert.ok(beard.built.slice(0, -1).every(area => area.effect === effect && area.name === generic.beardAreaName), "every shell draws the fur");
            }

            // A shown drape's areas draw no effect a swap row names (`meshDependantEffects`), compared normalised.
            for (const dependant of rules.dependants)
            {
                if (!dependant.shown) continue;
                for (const mesh of doll.GetSlot(dependant.path).built.filter(value => doll.model.GetMeshes().includes(value)))
                {
                    for (const area of mesh.GetAllAreas())
                    {
                        if (area.effect === null) continue;
                        const effectPath = normalizeResPath(area.effect.effectFilePath);
                        assert.ok(!authored.has(effectPath), path + " " + dependant.path + " still draws " + effectPath);
                        if (replacements.has(effectPath)) replaced++;
                    }
                }
            }
            report.push(path.slice(path.lastIndexOf("/", path.lastIndexOf("/") - 1) + 1) + ": " + Array.from(kinds).filter(kind => kind.startsWith("CjsAvatarBuild")).map(kind => kind.slice("CjsAvatarBuild".length)).join("+")
                + ", " + doll.model.GetMeshes().length + " meshes" + (shells > 0 ? ", " + shells + " fur shells" : ""));
        }
    }
    t.diagnostic(report.join("; "));
    t.diagnostic(built.has("fur") ? "a beard with fur was built" : "no recipe wears a beard with fur");
    t.diagnostic(replaced + " drape areas draw a swapped effect");
    t.diagnostic(unoffered.length + " recipes name an archetype the catalogue does not offer: " + unoffered.join(", "));
    for (const kind of [ "CjsAvatarBuildGarment", "CjsAvatarBuildHair", "CjsAvatarBuildBeard", "CjsAvatarBuildDrape" ])
    {
        assert.ok(Array.from(built).some(value => value.startsWith(kind + " ")), kind + " was built");
    }
    assert.ok(replaced > 0, "a drape area draws a swapped effect");
    assert.deepEqual(errors.filter(line => /^Avatar build/u.test(line)), [], "no build errors");
});

test("a recipe's hair takes its palette's colours from the category's shared colours, which LoadRecords loads", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const errors = CaptureErrors(t);
    const { factory, mgr } = Controller(), generic = mgr.GetGenericData();

    // The first recipe of each sex whose hair takes a palette outside its item folder.
    const report = [];
    for (const sex of [ "female", "male" ])
    {
        const root = generic.sexes.find(value => value.name === sex).root;
        for (const path of await CjsCharacterFactory.listRecipes(sex))
        {
            const definition = await factory.ReadRecipe(path, sex), hair = definition.GetPart("hair");
            if (hair === null || !hair.enabled) continue;
            await factory.LoadRecords(definition);
            const options = factory._GetOptionFolders(definition), where = options.get("hair");
            if (where === undefined || where === null) continue;
            const own = factory._ReadPartSource(definition, "hair", generic, options, null).source.palettes;
            if (own === null || own.palette === "" || own.palette.startsWith(root + where.path + "/")) continue;
            try { await factory.LoadModels(definition); }
            catch (error)
            {
                if (!/^Unknown foundation /u.test(error.message)) throw error;
                continue;
            }
            if (!factory.ApplyRules(definition).parts.includes("hair")) continue;

            // The palette answer the build hands the hair, and the colours its sources take from it.
            const answers = new Map(), original = mgr.GetPartPaletteData;
            const recorder = t.mock.method(mgr, "GetPartPaletteData", function (partName, option, ...rest)
            {
                const answer = original.call(this, partName, option, ...rest);
                answers.set(partName + "|" + option, answer);
                return answer;
            });
            const doll = new CjsAvatarDoll();
            t.after(() => doll.Destruct());
            try { factory.BuildFromDefinition(definition, doll); }
            finally { recorder.mock.restore(); }

            const answer = answers.get(where.base + "|" + root + where.path);
            assert.ok(answer !== undefined && doll.GetSlot("hair") !== null, path + ": the hair is built with a palette answer");
            assert.equal(answer.palette, own.palette, path + ": the hair takes " + own.palette);
            const colours = CjsAvatarSources.getColours(definition.GetPart("hair"), mgr.GetPartTypeData("hair"), answer);
            assert.ok(colours !== null && answer.colors.some(color => color !== null && color !== undefined), path + ": the palette gives the hair colours");
            await UntilGood(device, doll);
            report.push(path + ": " + answer.palette);
            break;
        }
    }
    t.diagnostic(report.join("; "));
    assert.equal(report.length, 2, "a recipe of each sex wears hair coloured from the shared palettes");
    assert.deepEqual(errors.filter(line => / is not loaded/u.test(line)), [], "no palette is left unloaded");
    assert.deepEqual(errors.filter(line => /^Avatar build/u.test(line)), [], "no build errors");
});
