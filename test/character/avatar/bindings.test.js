// The composed bindings (character plan, layer 8d; layer 8 brief decision 7): the factory binds each composed output of a
// doll to the built areas that sample it, by the generic's binding table (`outputBindings`), so a built default character
// draws with its composed maps. The lashes compose into their own output and the brow carrier draws the brow output (the
// eyebrows' ColorizedCopy, then the head parts after them); a single- or two-channel map an area samples as full colour
// is copied into a full-colour output of its own (the compact specular expansion); the EYES outputs are the eye meshes'
// own diffuse size; and a morph bake marks the tattoo output whose bake draws the re-baked head.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart, CjsCharacterFactory } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriRenderJob, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat } from "../../../npm/dist/global/consts/renderContext/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

const SECOND = 10000000;

/**
 * Today's binding table for a default character, by consumer group and parameter: the composed output each built area
 * samples once composed. Written from today's code, not from the new data, so the two are compared:
 * - the body's areas: the body diffuse (Graphene `TrinityCharacter.js:1548`, `prepareBodyComposition` over `bodyDiffuse`,
 *   after the skin's bind, `CjsPaperDollSkinComposer.js:120`), the body surface (`:1572-1573`,
 *   `CjsPaperDollSurfaceComposer.js:81`) and the cut mask (`:1582`);
 * - the face: the head diffuse (`:1600, 1659`) and the head surface (`:1572-1573`);
 * - the eyes: the composed eyes (`:1517`, `CjsPaperDollEyesComposer.js:95`);
 * - the lashes: their composed map (`:1498-1501`);
 * - the brow carrier: the brow output (Graphene `headComposition.js:33`);
 * - the head's other meshes: none.
 */
const TODAY = {
    bodyCarriers: { DiffuseMap: "bodyDiffuse", NormalMap: "surfaceBodyNormal", SpecularMap: "surfaceBodySpecular", CutMaskMap: "bodyCutMask" },
    headSkinMeshes: { DiffuseMap: "headDiffuse", NormalMap: "surfaceHeadNormal", SpecularMap: "surfaceHeadSpecular" },
    headEyeMeshes: { DiffuseMap: "eyesDiffuse", NormalMap: "eyesNormal", SpecularMap: "eyesSpecular" },
    headLashMeshes: { DiffuseMap: "lashesDiffuse" },
    browCarrier: { DiffuseMap: "browDiffuse" },
    headMeshes: {}
};

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core, for one test (the build test's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<BlueResMan>}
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
    CjsCharacterFactory.registerObjectBuilders(resMan);
    return resMan;
}

/**
 * Carbon's stub backend on the main-thread context, the renderer's blitter prepared, a settable clock and a device
 * holding one `Tr2RenderJobs`, as `trinity.device`, for one test (the compositor test's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }}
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

    const jobs = new Tr2RenderJobs();
    const device = new TriDevice();
    device.SetRenderJobs(jobs);
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return { device, context, jobs };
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

/** Collects the error log lines raised while a test runs. */
function CaptureErrors(t)
{
    const lines = [];
    const sink = (channel, type, userData, message) => { lines.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    return lines;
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

/** One device tick and one frame of the render jobs (`TriDevice.Render`'s bracket). */
function RenderFrame(context, jobs)
{
    trinity.device._PreparePendingResources();
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    try { jobs.Run(0, 0, context); }
    finally
    {
        Tr2Renderer.EndRenderContext();
        Tr2Renderer.EndFrame();
    }
}

/** Updates the doll and renders frames until no one-off job is left. */
async function ComposeUntilDone(doll, context, jobs, limit = 6000)
{
    for (let i = 0; i < limit; i++)
    {
        doll.Update(0);
        RenderFrame(context, jobs);
        if (jobs.once.length === 0 && doll.marked.size === 0) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the jobs " + jobs.once.map(job => job.name).join(", ") + " never finished");
}

/**
 * Each consumer group's mesh names in a definition's build: the shown carriers', the head's by the sex's lists, the head's
 * others and the brow carrier's (`ReadBuildData`, which the build reads them from).
 * @returns {Map<string, string>} The group of each mesh name.
 */
function Groups(factory, definition, sex)
{
    const data = factory.ReadBuildData(definition, factory.ApplyRules(definition), []);
    const groups = new Map(), lists = [ "headSkinMeshes", "headEyeMeshes", "headLashMeshes" ];
    for (const { model } of data.body.carriers) for (const mesh of model.meshes) groups.set(mesh.name, "bodyCarriers");
    for (const mesh of data.body.head.model.meshes)
    {
        const list = lists.find(name => sex[name].some(entry => entry.str === mesh.name));
        if (mesh.name !== sex.eyeWetMesh) groups.set(mesh.name, list ?? "headMeshes");
    }
    for (const mesh of data.body.brow.model.meshes) groups.set(mesh.name, "browCarrier");
    return groups;
}

/**
 * What each group's areas bind to a composed output, by group, parameter and output name; an output named by a texture
 * path is a full-colour copy of that texture.
 */
function Bound(doll, groups)
{
    const names = new Map(Array.from(doll.targets, ([ name, texture ]) => [ texture, name ]));
    const bound = {};
    for (const mesh of doll.model.GetMeshes())
    {
        const group = groups.get(mesh.name);
        if (group === undefined) continue;
        bound[group] ??= {};
        for (const area of mesh.GetAllAreas())
        {
            if (area.effect === null) continue;
            for (const parameter of area.effect.resources)
            {
                const name = names.get(parameter.resource);
                if (name === undefined) continue;
                (bound[group][parameter.name] ??= new Set()).add(name);
            }
        }
    }
    return bound;
}

test("each sex's default character binds every composed output where today's binds it, the lashes and brow composed", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const errors = CaptureErrors(t);

    for (const sexName of [ "female", "male" ])
    {
        const { controller, factory, mgr } = Controller(), generic = mgr.GetGenericData();
        const sex = generic.sexes.find(value => value.name === sexName);
        const avatar = await controller.LoadDefault(sexName);
        const doll = avatar.GetFrontDoll();
        t.after(() => avatar.Destruct());
        await UntilGood(device, doll);
        await ComposeUntilDone(doll, context, jobs);

        // The binding table matches today's, group by group; the other bindings are full-colour copies of compact maps.
        const definition = controller.GetDefinition(), groups = Groups(factory, definition, sex), bound = Bound(doll, groups);
        const copies = [];
        for (const [ group, channels ] of Object.entries(TODAY))
        {
            assert.ok(bound[group] !== undefined, sexName + ": the " + group + " are built");
            const composed = {}, expected = {};
            for (const [ parameter, outputs ] of Object.entries(bound[group]))
            {
                for (const name of outputs)
                {
                    if (doll.targets.get(name) !== undefined && name.includes(":/")) copies.push({ group, parameter, name });
                    else (composed[parameter] ??= []).push(name);
                }
            }
            for (const [ parameter, name ] of Object.entries(channels)) expected[parameter] = [ name ];
            assert.deepEqual(composed, expected, sexName + " " + group + ": today's table");
        }

        // Every composed output a default character's groups sample is bound; garments and dependants have none here.
        for (const row of generic.outputBindings)
        {
            if (!(row.consumer in TODAY)) continue;
            assert.ok(Array.from(bound[row.consumer][row.parameter] ?? []).includes(row.output), sexName + " " + row.consumer + " " + row.parameter + " takes " + row.output);
        }

        // A full-colour copy is made only of a single- or two-channel map of the generic's materialMaps.
        const compact = new Set(generic.textureEncodings.map(entry => PixelFormat[entry.value]));
        for (const { parameter, name } of copies)
        {
            assert.ok(generic.materialMaps.includes(parameter));
            const source = blue.resMan.GetResource(name);
            assert.ok(source.IsGood() && compact.has(source.format), name + " is compact");
            assert.equal(doll.jobs.get(name).status, TriRenderJob.Status.RJ_DONE, name + " is copied");
        }

        // The lashes: the eyelash detail colourised through its zone map in the eyelash colours, composed.
        const lashData = mgr.GetEyelashData(sexName);
        const lashes = doll.layers.filter(entry => entry.output === "lashesDiffuse").map(entry => entry.layer);
        assert.equal(lashes.length, 1);
        assert.equal(lashes[0].operation, "ColorizedCopy");
        assert.deepEqual(lashes[0].textures, { texture: lashData.maps.detail, zone: lashData.maps.zones });
        assert.deepEqual(lashes[0].colours, mgr.GetEyelashColorData(sexName));
        assert.ok(lashes[0].colours.some(colour => colour !== null), "the lash zone map selects a colour area");

        // The lash meshes take the eyelash specular map, or its full-colour copy.
        const lashMesh = doll.model.GetMeshes().find(mesh => groups.get(mesh.name) === "headLashMeshes");
        const lashSpecular = lashMesh.GetAllAreas()[0].effect.GetResourceByName("SpecularMap");
        assert.equal(lashSpecular.resourcePath, lashData.maps.specular);

        // The brow: the eyebrows' head diffuse drawn as ColorizedCopy, then the head parts after them; the carrier takes
        // the eyebrow option's normal and specular.
        const eyebrows = doll.GetSlot("eyebrows").layers.find(layer => layer.target === "HEAD" && layer.channel === "DiffuseMap");
        const brow = doll.layers.filter(entry => entry.output === "browDiffuse").map(entry => entry.layer);
        assert.equal(brow[0].operation, "ColorizedCopy");
        assert.deepEqual(brow[0].textures, eyebrows.textures);
        assert.deepEqual(brow[0].colours, eyebrows.colours);
        const after = generic.bakeOrder.slice(generic.bakeOrder.indexOf("eyebrows") + 1);
        const later = after.flatMap(name => doll.GetSlot(name) === null ? [] : doll.GetSlot(name).layers.filter(layer => layer.target === "HEAD" && layer.region === "head" && layer.channel === "DiffuseMap"));
        assert.equal(brow.length, 1 + later.length);
        const roles = doll.GetSlot("eyebrows").layers.length > 0 ? CarrierMaps(factory, definition, generic) : {};
        const browMesh = doll.model.GetMeshes().find(mesh => groups.get(mesh.name) === "browCarrier");
        for (const channel of generic.browMaps)
        {
            assert.equal(browMesh.GetAllAreas()[0].effect.GetResourceByName(channel).resourcePath, roles[channel], "the brow carrier's " + channel);
        }

        // Both composed: every layer's inputs good, so no layer is left out.
        for (const name of [ "lashesDiffuse", "browDiffuse" ])
        {
            const job = doll.jobs.get(name);
            assert.equal(job.status, TriRenderJob.Status.RJ_DONE, name + " composed");
            assert.ok(job.steps.every(step => step.enabled), name + ": no layer left out");
        }

        // The EYES outputs are the eye meshes' own diffuse size (`CjsPaperDollEyesComposer.js:88-89`).
        const eyesBase = doll.layers.find(entry => entry.output === "eyesDiffuse").layer.textures.texture;
        const own = blue.resMan.GetResource(eyesBase);
        assert.ok(own.IsGood());
        for (const name of [ "eyesDiffuse", "eyesNormal", "eyesSpecular" ])
        {
            const target = doll.GetTarget(name).wrappedRenderTarget;
            assert.deepEqual([ target.GetWidth(), target.GetHeight() ], [ own.width, own.height ], name + " is " + eyesBase + "'s size");
        }

        t.diagnostic(sexName + ": " + Object.keys(bound).length + " groups bound; lashes " + lashData.maps.detail + " colours "
            + JSON.stringify(lashes[0].colours.map(colour => colour === null ? null : Array.from(colour))) + "; brow layers " + brow.length
            + "; full-colour copies " + JSON.stringify(copies.map(copy => copy.group + " " + copy.parameter + " " + copy.name + " " + blue.resMan.GetResource(copy.name).format))
            + "; eyes " + own.width + "x" + own.height);
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

/** The worn carrier part's (the eyebrows') maps of the generic's browMaps channels, by channel, from its map roles. */
function CarrierMaps(factory, definition, generic)
{
    const data = factory.ReadBuildData(definition, factory.ApplyRules(definition), []);
    const maps = {};
    for (const read of data.parts.values())
    {
        if (!read.partType.carrier) continue;
        for (const role of read.source.maps.roles) if (generic.browMaps.includes(role.property)) maps[role.property] = role.path;
    }
    return maps;
}

/**
 * The male default wearing each head tattoo option in turn until one projects (its build has a baked layer), built
 * into a new doll, its records and models loaded.
 */
async function WithTattoo(t, factory, mgr)
{
    const root = mgr.GetGenericData().sexes.find(value => value.name === "male").root;
    const items = mgr.ListPartNames("male", "tattoo");
    await mgr.LoadPartData(items);
    for (const item of items)
    {
        for (const type of mgr.GetPartData(item).types)
        {
            if (type._pdpID.lastIndexOf("/types/") !== item.length) continue;
            const definition = factory.ReadDefault("male");
            definition.SetPart("tattoo", CjsGraph.from(CjsAvatarPart, { enabled: true, option: CjsAvatarDataMgr.optionName(type._pdpID) }));
            await factory.LoadRecords(definition);
            await factory.LoadModels(definition);
            const doll = new CjsAvatarDoll();
            t.after(() => doll.Destruct());
            factory.BuildFromDefinition(definition, doll);
            const tattoo = doll.layers.find(entry => entry.layer.bake !== null);
            if (tattoo !== undefined) return { doll, tattoo, option: type._pdpID, root };
            doll.Destruct();
        }
    }
    throw new Error("no male head tattoo projects");
}

test("a morph bake marks the tattoo output whose bake draws the re-baked head", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const { factory, mgr } = Controller();
    const { doll, tattoo, option } = await WithTattoo(t, factory, mgr);
    await UntilGood(device, doll);
    await ComposeUntilDone(doll, context, jobs);

    // The head skin meshes draw the doll's baked geometry, not the raw source.
    const sex = mgr.GetGenericData().sexes.find(value => value.name === "male");
    const head = doll.model.GetMeshes().find(mesh => mesh.name === sex.headSkinMeshes[0].str);
    const source = doll.GetSlot(head.geometryResPath);
    assert.ok(source !== null && source.built.length === 1, "the head's Granny file is a morph source");
    assert.equal(head.GetGeometryResource(), source.built[0], "the head draws the doll's baked geometry");

    // The source good again: baked again, and the tattoo's output marked.
    doll.marked.clear();
    doll.RebuildCachedData(source.geometry.get(head.geometryResPath).resource);
    assert.ok(doll.marked.has(tattoo.output), "a re-bake marks " + tattoo.output);

    // The correction switch bakes again: marked too.
    await ComposeUntilDone(doll, context, jobs);
    doll.marked.clear();
    doll.SetMorphCorrection(false);
    assert.ok(doll.marked.has(tattoo.output), "the correction switch marks " + tattoo.output);
    await ComposeUntilDone(doll, context, jobs);
    assert.equal(doll.jobs.get(tattoo.output).status, TriRenderJob.Status.RJ_DONE);
    t.diagnostic("tattoo " + option + " into " + tattoo.output);
});
