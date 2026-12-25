// Reading a recipe and loading a definition's records read a `.type` part type's options from its `.type` files alone
// (`CjsAvatarDataMgr.LoadOptionTypeData`), and read an item's other records (metadata, colour variations, projections)
// only for the items the character wears. For the female default and a dressed recipe (`amarrfemaleclothing.prs`),
// the test loads the character through the controller twice, each time into a new catalogue: first as the factory
// loaded it before, every item of the definition's `.type` part types loaded whole ahead of the load, then as it loads
// now. Each run reads through a new resMan, and the test pins the character source files each reads, by kind
// (`.type`, `.color`, `.proj`, `metadata.yaml`, other `.yaml`), and checks that both runs give the same definition and
// build the same slots: the same meshes, areas, effects and effect values, textures,
// geometry and bake layers. The counts are those of the content build the service calls latest; a content build that
// adds or removes character files changes them.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDataPartType, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** The dressed recipe. */
const DRESSED = "res:/graphics/character/dnafiles/characterselect/amarrfemaleclothing.prs";

/** The character source files each run reads, by kind: before (every item whole), then now; content build 3857798. */
const READS = {
    female: {
        before: { type: 25, color: 93, proj: 0, metadata: 23, yaml: 2 },
        now: { type: 25, color: 80, proj: 0, metadata: 18, yaml: 2 }
    },
    dressed: {
        before: { type: 664, color: 1394, proj: 0, metadata: 134, yaml: 2 },
        now: { type: 664, color: 249, proj: 0, metadata: 27, yaml: 2 }
    }
};

let index = null;

/**
 * Installs new Blue services reading the character content from tools-core, until the test ends, when the ones it found
 * are put back.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<string[]>} The paths the new resMan reads, as it reads them.
 */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const read = [];
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => { read.push(String(path)); return resources.Read(path); } } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return read;
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`, as `trinity.device`, for
 * one test.
 * @param {import("node:test").TestContext} t The test.
 * @returns {void}
 */
function Device(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];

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
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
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

/**
 * The kind of a character source a run read.
 * @param {string} path Its `res:` path.
 * @returns {string}
 */
function Kind(path)
{
    const lower = path.toLowerCase();
    if (lower.endsWith("/metadata.yaml")) return "metadata";
    return lower.slice(lower.lastIndexOf(".") + 1);
}

/**
 * A definition's sex and each part's values, by part type.
 * @param {object} definition The definition.
 * @returns {object}
 */
function Values(definition)
{
    return { sex: definition.sex, parts: Object.fromEntries(definition.GetPartTypeNames().sort().map(name => [ name, definition.GetPart(name).GetValues() ])) };
}

/**
 * One effect: its file, and each parameter's value and each resource's path, by name.
 * @param {object|null} effect The effect.
 * @returns {object|null}
 */
function Effect(effect)
{
    if (effect === null) return null;
    const values = {};
    for (const parameter of effect.parameters) values[parameter.name] = parameter.value === undefined ? null : (typeof parameter.value === "number" ? parameter.value : Array.from(parameter.value));
    for (const resource of effect.resources) values[resource.name] = resource.resourcePath;
    return { path: effect.effectFilePath, values };
}

/**
 * The doll's slots: each its name, textures and geometry by path, bake layers, and its built meshes with their areas'
 * effects.
 * @param {object} doll The doll.
 * @returns {object[]}
 */
function Slots(doll)
{
    return doll._slots.map(slot => ({
        name: slot.name,
        textures: slot.textures.map(entry => entry.path),
        geometry: slot.geometry.map(entry => entry.path),
        layers: JSON.parse(JSON.stringify(slot.layers)),
        meshes: slot.built.filter(item => typeof item.GetAllAreas === "function").map(mesh => ({
            name: mesh.name,
            geometry: mesh.geometryResPath,
            areas: mesh.GetAllAreas().map(area => ({ name: area.name, effect: Effect(area.effect) }))
        }))
    }));
}

/**
 * Loads one character through a controller over a new catalogue and a new resMan, counting the character source files
 * it reads, and takes the avatar apart once it is described.
 * @param {import("node:test").TestContext} t The test.
 * @param {string} sex The sex, for the default.
 * @param {string} path The recipe, or "" for the sex's default.
 * @param {string[]} whole The `.type` part types whose every item loads whole first; none for a load as it runs now.
 * @returns {Promise<{ reads: object, values: object, slots: object[] }>}
 */
async function Load(t, sex, path, whole)
{
    const read = await Content(t);
    const { controller, mgr } = Controller();
    const names = whole.flatMap(name => mgr.ListPartNames(sex, name));
    assert.equal(await mgr.LoadPartData(names), true);
    const avatar = path === "" ? await controller.LoadDefault(sex) : await controller.Load(path);
    const described = { values: Values(controller.GetDefinition()), slots: Slots(avatar.GetFrontDoll()), definition: controller.GetDefinition(), mgr };
    avatar.Destruct();

    const kinds = {};
    for (const value of read) kinds[Kind(value)] = (kinds[Kind(value)] ?? 0) + 1;
    const reads = { type: kinds.type ?? 0, color: kinds.color ?? 0, proj: kinds.proj ?? 0, metadata: kinds.metadata ?? 0, yaml: kinds.yaml ?? 0 };
    return { reads, kinds, ...described };
}

for (const [ name, sex, path ] of [ [ "female", "female", "" ], [ "dressed", "female", DRESSED ] ])
{
    test(name + ": options read from the .type files and worn items' palettes only, building as when every item loaded whole", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
    {
        Device(t);

        const now = await Load(t, sex, path, []);
        const types = now.definition.GetPartTypeNames().filter(partTypeName => now.mgr.GetPartTypeData(partTypeName).options === CjsAvatarDataPartType.Options.type);
        const before = await Load(t, sex, path, types);
        t.diagnostic(name + " reads (build " + resources.build + "): before " + JSON.stringify(before.kinds) + ", now " + JSON.stringify(now.kinds));

        assert.deepEqual(now.values, before.values, "the same definition");
        assert.deepEqual(now.slots, before.slots, "the same slots");
        assert.deepEqual(before.reads, READS[name].before, "the reads with every item whole");
        assert.deepEqual(now.reads, READS[name].now, "the reads now");
    });
}
