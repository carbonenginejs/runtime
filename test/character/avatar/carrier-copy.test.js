// The mesh copy (the generic's meshCopyShare and meshCopyPositionScale; `CjsAvatarRules.carrierCopied`): a worn part
// whose model carries its own copy of a nude body carrier's mesh (a bottom's reshaped LegsShape, at least meshCopyShare
// of its bind-pose vertices on the carrier's) replaces that carrier, which is then not worn: not drawn and not a fitting
// item. The client's 24 clothed character-select bakes draw no legs_nude under any trousers. The copies are measured
// while the models load (`CjsAvatarFactory.LoadModels`), so an edit that puts trousers on or takes them off wears the
// carrier again or not through the same path, and the doll builds that carrier's slot again.
// A garment's own body piece that carries every vertex of a nude carrier's mesh (meshReplaceShare; the female collar's
// Torso4Shape is torso_nude's) replaces that carrier whole while it shows (`CjsAvatarRules.carrierReplaced`).
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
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

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

let index = null;

/** Blue's services reading the character content from tools-core, for one test (the build test's). */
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
    return resMan;
}

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the build test's). */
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

/** A controller over a new catalogue holding the shipped data, its factory and that catalogue. */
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

/** Puts a doll's pending update in once its slots are good, ticking the device's preparation between asks. */
async function Commit(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (!doll.IsUpdatePending()) return;
        if (doll.IsUpdateGood())
        {
            doll.CommitUpdate();
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the update never became good");
}

/** The legs carrier's path, the sex's nude carrier in the bottominner category. */
function LegsCarrier(rules)
{
    return rules.carriers.find(carrier => !carrier.garment && carrier.category === "bottominner");
}

test("every bottom the catalogue offers replaces the legs carrier, both sexes; a model whose same-named mesh is not the carrier's does not", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const definition = controller.GetDefinition();
        await controller.LoadOptionData("bottomOuter");

        // Each bottom's first option (one per item folder): every one replaces the legs carrier, the female families
        // that do not occlude bottominner by their LegsShape copy.
        const seen = new Set();
        let copied = 0;
        for (const option of controller.ListOptionNames("bottomOuter"))
        {
            definition.SetPart("bottomOuter", CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
            await factory.LoadRecords(definition);
            const item = factory.ReadRulesData(definition).options.get("bottomOuter").part;
            if (seen.has(item)) continue;
            seen.add(item);
            await factory.LoadModels(definition);
            const rules = factory.ApplyRules(definition), data = factory.ReadRulesData(definition), legs = LegsCarrier(rules);
            assert.equal(legs.shown, false, sex + " " + item + ": the legs carrier is not worn");
            if (data.copies.some(copy => copy.owner === "bottomOuter" && copy.carrier === legs.path && copy.share >= data.generic.meshCopyShare)) copied++;
        }
        assert.ok(seen.size >= 10 && copied >= 10, sex + ": " + seen.size + " bottoms, " + copied + " by a copy");
        t.diagnostic(sex + ": " + seen.size + " bottoms, " + copied + " replace the legs carrier by a copy");

        // The blank bottom's stub LegsShape (3 vertices) is named as the carrier's mesh but is not on it.
        if (sex !== "female") continue;
        const root = mgr.GetGenericData().sexes.find(value => value.name === sex).root;
        const blank = root + "bottomouter/blank/blank.black", carrier = root + "bottominner/legs_nude/legs_nude.black";
        assert.equal(await mgr.LoadModelData([ blank, carrier ]), true);
        await mgr.LoadMeshCopyData([ { model: blank, carrier } ]);
        assert.ok(mgr.GetMeshCopyData(blank, carrier) < mgr.GetGenericData().meshCopyShare, "the blank bottom copies " + mgr.GetMeshCopyData(blank, carrier));
    }
});

test("an edit that puts trousers on drops the legs carrier, and taking them off wears it again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const { controller, factory } = Controller();
    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await Commit(device, doll);
    const legsPath = LegsCarrier(doll.build.rules).path;
    const legsMeshes = () => doll.model.GetMeshes().filter(mesh => mesh.geometryResPath.toLowerCase().includes("/" + legsPath + "/"));
    assert.equal(LegsCarrier(doll.build.rules).shown, true, "the default wears the legs carrier");
    assert.ok(legsMeshes().length > 0 && legsMeshes().every(mesh => mesh.display), "and draws it");

    // pantscorpbusinessf01 does not occlude bottominner; its LegsShape copy replaces the carrier.
    await controller.LoadOptionData("bottomOuter");
    const trousers = controller.ListOptionNames("bottomOuter").find(name => name.startsWith("pantscorpbusinessf01"));
    await controller.SetEnabled("bottomOuter", true);
    await Commit(device, doll);
    await controller.SetOption("bottomOuter", trousers);
    await Commit(device, doll);
    assert.equal(LegsCarrier(doll.build.rules).shown, false, "the trousers replace the legs carrier");
    assert.ok(legsMeshes().every(mesh => !mesh.display), "none of its meshes draws");
    assert.ok(doll.model.GetMeshes().some(mesh => mesh.name === "LegsShape" && mesh.display), "the trousers' own LegsShape draws");
    assert.equal("beltinshape" in doll.build.rules.fitting.weights, false, "its utility shapes are not counted");

    await controller.SetEnabled("bottomOuter", false);
    await Commit(device, doll);
    assert.equal(LegsCarrier(doll.build.rules).shown, true, "without the trousers the carrier is worn again");
    assert.ok(legsMeshes().length > 0 && legsMeshes().every(mesh => mesh.display), "and drawn");
    assert.equal(doll.build.rules.fitting.weights.beltinshape, 1, "and counted");
});

test("a shown body piece that copies a nude carrier whole replaces it: the female collar the torso, and taking the shirt off wears the torso again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const { controller } = Controller();
    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await Commit(device, doll);
    const Torso = () => doll.build.rules.carriers.find(carrier => !carrier.garment && carrier.category === "topinner");
    const Collar = () => doll.build.rules.carriers.find(carrier => carrier.garment && carrier.path.startsWith("dependants/collar/"));
    const meshesOf = carrier => doll.model.GetMeshes().filter(mesh => mesh.geometryResPath.toLowerCase().includes("/" + carrier.path + "/"));
    assert.equal(Torso().shown, true, "the default wears the torso");

    // shirtmilf01 names dependants/collar/standard, whose Torso4Shape is every vertex of torso_nude's; it occludes no
    // topinner, so only the replacement hides the torso.
    await controller.LoadOptionData("topOuter");
    const shirt = controller.ListOptionNames("topOuter").find(name => name.startsWith("shirtmilf01"));
    await controller.SetEnabled("topOuter", true);
    await Commit(device, doll);
    await controller.SetOption("topOuter", shirt);
    await Commit(device, doll);
    assert.equal(Collar().shown, true, shirt + " shows its collar");
    assert.equal(Torso().shown, false, "the collar replaces the torso");
    assert.ok(meshesOf(Torso()).every(mesh => !mesh.display), "none of the torso's meshes draws");
    assert.ok(meshesOf(Collar()).length > 0 && meshesOf(Collar()).some(mesh => mesh.display), "the collar draws");
    assert.equal(doll.build.rules.carriers.find(carrier => !carrier.garment && carrier.category === "bottominner").shown, true, "the legs are still worn");

    await controller.SetEnabled("topOuter", false);
    await Commit(device, doll);
    assert.equal(Torso().shown, true, "without the shirt the torso is worn again");
    assert.ok(meshesOf(Torso()).some(mesh => mesh.display), "and drawn");
});
