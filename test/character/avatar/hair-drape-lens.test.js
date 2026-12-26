// The hair, drape, accessory and beard length maps: today's character composes a hair style's maps and scalp, a mesh dependant's own diffuse, an accessory's maps per
// region and a beard's fur length into targets of their own, and binds them to the built areas by region. The avatar
// composes them as output rows and binds them by its binding table and each part type's area routing. For the
// tank top, hair and glasses, both sexes, every area's DiffuseMap, NormalMap and SpecularMap that today binds is bound,
// to an output of today's target size drawing today's maps; and a male beard's fur takes its length output.
//
// Today's side is computed from today's library's answers (`CjsCharacterLibraryManager`: the option's maps, its area
// records, its palette, the mesh dependants and the target sizes; and `CjsPaperDollCompositor.clear`), recorded in
// `fixtures/hair-drape-lens/old-library.json` at runtime cbde4be24 by `fixtures/capture/hair-drape-lens.mjs`, and today's
// binding rules, restated below from today's code, not from the new data. No character library service is installed.
// The rules:
// - hair (`CjsPaperDollHairSource.GetAreaBindings`, `:261-281`; `_PrepareRegion`, `:382-420`; `DrawMaps`, `:319-332`):
//   an area of the hair, body or acc region takes the three hair maps, each drawing the hair region's map of its channel
//   (the diffuse the colourise detail, else the baked one, colourised through the zone map where the style has a
//   palette; the normal and specular through the diffuse's coverage); a head-region opaque area the composed head
//   diffuse, another head-region area the scalp, drawing the head region's diffuse alone; a head-region area the head
//   surface; any other area is hidden;
// - an accessory (`CjsPaperDollInstance._CreatePart`, `:2129-2144`; `loadMaps`, `:1848-1860`; `show`, `:2316-2331`): an
//   area of the body, head, hair or acc region takes that region's three maps, each drawing the region's map of its
//   channel, uncovered; any other area is hidden;
// - a mesh dependant (`CjsPaperDollBodyComposer.CreateDependantDiffuse` and `ApplyDependantDiffuse`, `:98-123`; Graphene
//   `bodyComposition.js:78-81, 179-180`): its areas take a target of the dependant's `diffuseSize` drawing its diffuse
//   owner's diffuse alone (`CjsPaperDollMaterialSource.GetDiffuse`, `:391-396`), and the body surface;
// - a beard (`CjsPaperDollBeardSource.PrepareEffect` and `DrawLength`, `:62-73, 100`): its fur effect's `LengthTexture`
//   takes a target of the library's beard size drawing the style's own diffuse alone;
// - a hair option set by the panel (`characterComponentEditing.js:115-145`): its default palette (the style's,
//   `ResolveColors`) and its default secondary palette (the style's first palette that does not set area 1, where it
//   paints more than one colour area, `CjsPaperDollHairSource.js:76-85`; `paletteMenus.js:139-143`), the secondary's
//   colours over areas 2 and 3 (`PaletteColors`, `:34-51`).
// Each such target is written whole per draw (`writeRGBA`), so each output draws under RM_OPAQUE; each is cleared to
// today's clear (`CjsPaperDollCompositor.clear`, transparent black), and a channel whose map the region has none of
// draws today's neutral layer over the whole target instead (`NeutralLayers`, `CjsPaperDollCompositor.js:723-730`:
// a `Simple` of a flat colour; `CjsPaperDollHairSource.js:326, 329`, `CjsPaperDollInstance.js:2327`).
// The hair's mesh comes before the accessories' in the model, as Carbon draws one skinned object's meshes in model
// order (`Tr2IntSkinnedObject::GetBatches`, `Tr2IntSkinnedObject.cpp:195-230`); no shipped hair style lacks a hair
// normal map, so the neutral normal is checked on the style with its normal row taken out.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { normalizeResPath } from "../../../npm/dist/blue/services/path.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { IsOutputComposed } from "../../support/avatarJobs.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

const SECOND = 10000000;

/** The edit options, by sex and part type. */
const GATE = {
    female: { topMiddle: "tanktopf01_black", hair: "hair_bob_02", glasses: "glasses_01_red" },
    male: { topMiddle: "tanktopm01_black", hair: "hair_backcombed_01", glasses: "glasses_01_red" }
};

/** Today's channels, in its material layer's order (`CjsPaperDollCompositor.NeutralLayers`, `:726`). */
const CHANNELS = [ "DiffuseMap", "NormalMap", "SpecularMap" ];

/**
 * Today's neutral layer colours by channel, each drawn as a `Simple` of the colour over the whole target
 * (`CjsPaperDollCompositor.NeutralLayers`, `:726-727`).
 */
const TODAY_NEUTRAL = { DiffuseMap: "0,0,0,0", NormalMap: "0.5,0.5,0,1", SpecularMap: "0,0,0,0" };

/** Today's neutral layer for a channel, as the comparison reads a layer: its operation and textures. */
function TodayNeutral(channel)
{
    return { operation: "Simple", textures: { texture: "dynamic:/color/" + TODAY_NEUTRAL[channel] } };
}

/** Today's hair binding regions (`CjsPaperDollHairSource.js:263`). */
const HAIR_REGIONS = [ "hair", "body", "acc", "head" ];

/** Today's library's answers for the gate (`fixtures/capture/hair-drape-lens.mjs`, at runtime cbde4be24). */
const TODAY = ReadFixture("hair-drape-lens", "old-library");

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * Today's library's answers for the gate.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<object>} Today's answers.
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
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    if (TODAY.clientBuild !== resources.build) t.diagnostic("today's answers are build " + TODAY.clientBuild + "'s; the content is build " + resources.build + "'s");
    return TODAY.answer;
}

/**
 * Carbon's stub backend on the main-thread context, the renderer's blitter prepared, a settable clock and a device
 * holding one `Tr2RenderJobs`, as `trinity.device`, for one test (the bindings test's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }}
 */
function Device(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];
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
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return { device, context, jobs };
}

/** A factory over a new catalogue holding the shipped data, and that catalogue. */
function Factory()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    return { factory, mgr };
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
 * Puts a doll's pending update in once its slots are good, as the avatar does at its visibility query (`CjsAvatar.SetLOD`),
 * ticking the device's preparation between asks.
 * @returns {Promise<boolean>} Whether the model gained or lost a mesh (`CjsAvatarDoll.CommitUpdate`).
 */
async function Commit(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        TriDevice.resources._PreparePendingResources();
        if (!doll.IsUpdatePending()) return false;
        if (doll.IsUpdateGood()) return doll.CommitUpdate();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the update never became good");
}

/** Ticks the device's preparation until the doll is good, letting loads progress between ticks. */
async function UntilGood(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        TriDevice.resources._PreparePendingResources();
        if (doll.IsGood()) return i;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the doll never became good");
}

/** One device tick and one frame of the render jobs (`TriDevice.Render`'s bracket). */
function RenderFrame(context, jobs)
{
    TriDevice.resources._PreparePendingResources();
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
 * A sex's default definition wearing the given options, its option, record and model data loaded.
 * @returns {Promise<import("../../../npm/dist/character/index.js").CjsAvatarDefinition>}
 */
async function Wearing(factory, sex, options)
{
    const definition = factory.ReadDefault(sex);
    for (const [ name, option ] of Object.entries(options))
    {
        await factory.LoadOptionData(sex, name);
        assert.ok(factory.ListOptionNames(sex, name).includes(option), sex + " " + name + " offers " + option);
        definition.SetPart(name, CjsAvatarPart.from({ enabled: true, option }));
    }
    assert.equal(await factory.LoadRecords(definition), true);
    await factory.LoadModels(definition);
    return definition;
}

/** A new doll built from a definition, good and composed. */
async function Built(t, gpu, factory, definition)
{
    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    factory.BuildFromDefinition(definition, doll);
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    return doll;
}

/**
 * What one composed output is: its name, its target's size, its layers and its job's state, for the texture a
 * parameter samples; null for a texture that is no composed output.
 */
function Output(doll, texture)
{
    for (const [ name, target ] of doll.targets.map(item => [ item.name, item ]))
    {
        if (target !== texture) continue;
        const surface = target.wrappedRenderTarget;
        return {
            name, size: [ surface.GetWidth(), surface.GetHeight() ], mips: surface.GetMipCount() > 1,
            layers: doll.layers.filter(entry => entry.output === name).map(entry => entry.layer),
            done: IsOutputComposed(doll, name)
        };
    }
    return null;
}

/**
 * Today's answers for a gate option (`FetchOptions` entry, with accessories' location resolved): per mesh, its area
 * records (`FetchPartBuildInput`), each its region and batch type; its maps; its palette and colour area count.
 */
function TodayEntry(today, sex, name, option)
{
    const entry = today.sexes[sex][name];
    assert.equal(entry.option, option, "today's answers are for " + sex + " " + name + " " + option);
    return entry;
}

/**
 * The doll's built areas of a part's slot, paired with today's area records (`FetchPartBuildInput`) as today pairs
 * them: the mesh in file order, the area by batch type and position (`CjsPaperDollInstance.js:2100-2108`).
 */
function TodayAreas(slot, input)
{
    const meshes = slot.built.filter(item => typeof item.GetAreas === "function"), pairs = [];
    assert.equal(meshes.length, input.meshes.length, "today's model has the slot's meshes");
    for (let i = 0; i < meshes.length; i++)
    {
        const counts = new Map();
        for (const record of input.meshes[i])
        {
            const ordinal = counts.get(record.batchType) ?? 0;
            counts.set(record.batchType, ordinal + 1);
            pairs.push({ mesh: meshes[i], area: meshes[i].GetAreas(record.batchType)[ordinal], record });
        }
    }
    return pairs;
}

/** Today's maps of one region by family and suffix (`FetchOptionMaps` roles, `CjsPaperDollHairSource.js:392`). */
function RegionMaps(roles, region)
{
    const find = (family, suffix) =>
    {
        const found = roles.find(role => role.family === family && role.region === region && role.suffix === suffix);
        return found === undefined ? null : found.path ?? null;
    };
    return { detail: find("colorize", "l"), zones: find("colorize", "z"), baked: find("comp", "d"), normal: find("comp", "n"), specular: find("comp", "s") };
}

/**
 * The layer today draws into a channel's target from a region's maps (`CjsPaperDollCompositor.CreateMaterialLayer`,
 * `:743-755`): the diffuse the detail (else the baked map), colourised through the zones where today colours it; the
 * normal and specular as they are or through the diffuse's coverage; null where the region has no such map.
 */
function TodayLayer(maps, channel, coloured, coverage)
{
    const source = maps.detail ?? maps.baked;
    if (channel === "DiffuseMap")
    {
        if (source === null) return null;
        const colourised = maps.detail !== null && maps.zones !== null && coloured;
        return { operation: colourised ? "Colorized" : "Simple", textures: colourised ? { texture: source, zone: maps.zones } : { texture: source } };
    }
    const path = channel === "NormalMap" ? maps.normal : maps.specular;
    if (path === null) return null;
    return { operation: "Simple", textures: coverage && source !== null ? { texture: path, coverage: source } : { texture: path } };
}

/** An output's single drawn layer, as today's comparison reads it: its operation and textures. */
function Drawn(output)
{
    assert.ok(output.layers.length <= 1, output.name + " draws one layer: " + output.layers.length);
    return output.layers.length === 0 ? null : { operation: output.layers[0].operation, textures: output.layers[0].textures };
}

test("the tank top drape, hair and glasses bind today's maps, both sexes", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const today = await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const roles = today.roles;

    for (const sex of [ "female", "male" ])
    {
        const { factory, mgr } = Factory(), generic = mgr.GetGenericData();
        const definition = await Wearing(factory, sex, GATE[sex]);
        const doll = await Built(t, gpu, factory, definition);
        const opaque = output =>
        {
            const row = generic.targetOrder.flatMap(target => target.outputs).find(value => value.name === output.name);
            assert.equal(row.renderingMode, "RM_OPAQUE", output.name + " is written whole");
            assert.deepEqual(Array.from(row.clearColor), Array.from(today.clear), output.name + " is cleared to today's clear");
        };
        const report = [];

        // The face's own bound maps: today's composed head diffuse and head surface, which a head-region hair area takes.
        const head = doll.model.GetMeshes().find(mesh => mesh.name === generic.sexes.find(value => value.name === sex).headSkinMeshes[0].str);
        const face = Object.fromEntries(CHANNELS.map(channel => [ channel, head.GetAllAreas()[0].effect.GetResourceByName(channel).GetResource() ]));

        // (A) The drape: the shown dependant's areas take the dependant's own diffuse, the top's diffuse alone at today's
        // size, and the body surface; it draws with today's swapped effect.
        const dependants = today.sexes[sex].diffuseSizes.map(diffuseSize => ({ diffuseSize })), rules = factory.ApplyRules(definition);
        const bodyCarrier = doll.model.GetMeshes().find(mesh => mesh.GetAllAreas().length > 0 && doll.consumers.get("bodyCarriers").includes(mesh.GetAllAreas()[0].effect));
        let drapes = 0;
        for (const [ i, state ] of rules.dependants.entries())
        {
            const slot = doll.GetSlot(state.path);
            assert.equal(slot !== null, state.shown, sex + " " + state.path + " is built when shown");
            if (slot === null) continue;
            const owner = doll.GetSlot(state.diffuseOwner).layers.find(layer => layer.target === "BODY" && layer.region === "body" && layer.channel === "DiffuseMap");
            for (const mesh of slot.built.filter(item => typeof item.GetAreas === "function")) for (const area of mesh.GetAllAreas())
            {
                const effect = area.effect;
                const replacement = generic.meshDependantEffects.find(entry => entry.name === normalizeResPath(effect.effectFilePath));
                assert.equal(replacement, undefined, sex + " drape " + area.name + " draws the swapped effect " + effect.effectFilePath);
                const diffuse = Output(doll, effect.GetResourceByName("DiffuseMap").GetResource());
                assert.ok(diffuse !== null, sex + " drape " + area.name + " takes a composed diffuse");
                assert.deepEqual(diffuse.size, Array.from(dependants[i].diffuseSize), "today's dependant diffuse size");
                assert.ok(diffuse.mips && diffuse.done, diffuse.name + " has mips and is composed");
                opaque(diffuse);
                assert.equal(diffuse.layers.length, 1, diffuse.name + " draws its owner's diffuse alone");
                assert.deepEqual({ ...diffuse.layers[0], output: "" }, { ...owner, output: "" }, diffuse.name + " is " + state.diffuseOwner + "'s diffuse");
                for (const channel of [ "NormalMap", "SpecularMap" ])
                {
                    const surface = bodyCarrier.GetAllAreas()[0].effect.GetResourceByName(channel).GetResource();
                    assert.equal(effect.GetResourceByName(channel).GetResource(), surface, sex + " drape " + channel + " is the body surface");
                }
                drapes++;
                report.push("drape " + area.name + " " + diffuse.name + " " + diffuse.size.join("x"));
            }
        }
        assert.ok(drapes > 0, sex + ": the tank top shows its drape");

        // (B) Hair and (C) glasses: each area routed by today's region rule, each channel's output at today's size drawing
        // today's layer for its region.
        for (const name of [ "hair", "glasses" ])
        {
            const entry = TodayEntry(today, sex, name, GATE[sex][name]);
            const input = entry;
            const todayRoles = name === "hair" ? entry.roles : null;
            const todayRegions = name === "glasses" ? entry.regions : null;
            const colors = { palette: entry.palette }, areas = { length: entry.colorAreaCount };
            const coloured = name === "hair" ? colors.palette !== null && colors.palette !== "" : !!colors.palette && areas.length > 0;
            const pairs = TodayAreas(doll.GetSlot(name), input);
            assert.ok(pairs.length > 0);

            for (const { area, record, mesh } of pairs)
            {
                const where = sex + " " + name + " " + mesh.name + " " + record.region + " " + record.batchType;
                const accessory = name === "glasses", bound = accessory ? Object.hasOwn(roles.accessorySizes, record.region) : HAIR_REGIONS.includes(record.region);
                assert.equal(area.display, bound, where + (bound ? " is drawn" : " is hidden, as today"));
                if (!bound) continue;

                const scalp = !accessory && record.region === "head" && record.batchType !== TriBatchType.TRIBATCHTYPE_OPAQUE;
                for (const channel of CHANNELS)
                {
                    const parameter = area.effect.GetResourceByName(channel);
                    assert.ok(parameter !== null, where + " has " + channel);
                    const texture = parameter.GetResource();
                    if (!accessory && record.region === "head" && (channel !== "DiffuseMap" || !scalp))
                    {
                        // Today's head consumers: the composed head diffuse (opaque) and the head surface.
                        assert.equal(texture, face[channel], where + " " + channel + " is the face's");
                        continue;
                    }

                    const output = Output(doll, texture);
                    assert.ok(output !== null, where + " " + channel + " takes a composed output");
                    opaque(output);
                    assert.ok(output.mips && output.done, output.name + " has mips and is composed");
                    let size, layer;
                    if (accessory)
                    {
                        size = roles.accessorySizes[record.region];
                        const maps = todayRegions[record.region], path = role => (maps[role] === undefined ? null : maps[role].path ?? null);
                        layer = TodayLayer({ detail: path("l"), zones: path("z"), baked: path("d"), normal: path("n"), specular: path("s") }, channel, coloured, false);
                    }
                    else if (scalp)
                    {
                        size = roles.hairSizes.scalp;
                        layer = TodayLayer(RegionMaps(todayRoles, "head"), channel, coloured, true);
                    }
                    else
                    {
                        size = roles.hairSizes.hair;
                        layer = TodayLayer(RegionMaps(todayRoles, "hair"), channel, coloured, true);
                    }
                    assert.deepEqual(output.size, Array.from(size), where + " " + channel + ": today's target size");
                    assert.deepEqual(Drawn(output), layer ?? TodayNeutral(channel), where + " " + channel + (layer === null ? ": today's neutral" : ": today's map"));
                    report.push(name + " " + record.region + " " + channel + " " + output.name + " " + output.size.join("x") + " " + (layer === null ? "neutral" : layer.operation));
                }
            }
        }

        // The hair's meshes come before the glasses' in the model; the garments' (the tank top's drape) before the hair's.
        const meshes = Array.from(doll.model.GetMeshes()), at = name => doll.GetSlot(name).built.filter(item => typeof item.GetAreas === "function").map(mesh => meshes.indexOf(mesh));
        const hairAt = at("hair"), glassesAt = at("glasses");
        assert.ok(hairAt.length > 0 && glassesAt.length > 0 && Math.max(...hairAt) < Math.min(...glassesAt), sex + ": hair " + hairAt + " before glasses " + glassesAt);
        report.push("meshes " + meshes.slice(Math.min(...hairAt, ...glassesAt)).map(mesh => mesh.name).join(", "));

        // Only what an area samples is composed: the glasses' regions with no area have no output.
        const glassesRegions = new Set(TodayAreas(doll.GetSlot("glasses"), TodayEntry(today, sex, "glasses", GATE[sex].glasses)).map(pair => pair.record.region));
        const glasses = mgr.GetPartTypeData("glasses");
        for (const row of glasses.regions)
        {
            for (const target of generic.targetOrder) for (const output of target.outputs)
            {
                if (output.region === row.name) assert.equal(doll.GetTarget(output.name) !== null, glassesRegions.has(row.value), output.name + " composed only where an area samples it");
            }
        }
        t.diagnostic(sex + ": " + report.join("; "));
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("a hair style with no hair normal map draws today's neutral normal over today's clear, both sexes", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const today = await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        // The style, its hair-region normal row taken out of the catalogue's answer: no shipped style lacks one.
        const { factory, mgr } = Factory(), generic = mgr.GetGenericData();
        const original = mgr.GetPartMapData;
        t.mock.method(mgr, "GetPartMapData", function (partName, option, variation)
        {
            const data = original.call(this, partName, option, variation);
            if (!option.endsWith("/" + GATE[sex].hair)) return data;
            const roles = data.roles.filter(role => !(role.region === "hair" && role.property === "NormalMap"));
            assert.equal(roles.length, data.roles.length - 1, sex + " " + GATE[sex].hair + " ships one hair normal map");
            return { ...data, roles };
        });
        const definition = await Wearing(factory, sex, { hair: GATE[sex].hair });
        const doll = await Built(t, gpu, factory, definition);

        const effects = doll.consumers.get(mgr.GetPartTypeData("hair").areaConsumers.find(row => row.region === "hair").consumer);
        assert.ok(effects.length > 0, sex + ": the hair has hair-region areas");
        const rows = generic.targetOrder.flatMap(target => target.outputs);
        for (const channel of CHANNELS)
        {
            const output = Output(doll, effects[0].GetResourceByName(channel).GetResource());
            assert.ok(output !== null && output.done, sex + " hair " + channel + " is composed");
            assert.deepEqual(Array.from(rows.find(row => row.name === output.name).clearColor), Array.from(today.clear), output.name + ": today's clear");
            const drawn = Drawn(output);
            if (channel === "NormalMap") assert.deepEqual(drawn, TodayNeutral(channel), output.name + ": today's neutral normal, over the whole target");
            else assert.notDeepEqual(drawn, TodayNeutral(channel), output.name + ": the style's own map, no neutral");
            if (channel === "NormalMap") assert.equal(output.layers[0].output, output.name, "the neutral layer names its output");
        }
        assert.ok(doll.GetSlot("hairNormal") !== null, sex + ": the doll holds the neutral layer in a slot of its output");
        t.diagnostic(sex + " " + GATE[sex].hair + " without its normal: hairNormal draws " + JSON.stringify(TodayNeutral("NormalMap")));
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("a male beard's fur takes its own diffuse alone as its length, at today's size", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const roles = (await Content(t)).roles;
    const gpu = Device(t);
    const { factory, mgr } = Factory(), generic = mgr.GetGenericData();
    const beard = mgr.GetPartTypeData("beard");

    // The first male beard whose style ships a fur effect.
    await factory.LoadOptionData("male", "beard");
    let definition = null;
    for (const option of factory.ListOptionNames("male", "beard"))
    {
        const candidate = await Wearing(factory, "male", { beard: option });
        if (factory.ReadBuildData(candidate, factory.ApplyRules(candidate), []).parts.get("beard").effect !== null)
        {
            definition = candidate;
            break;
        }
    }
    assert.ok(definition !== null, "a male beard ships a fur effect");
    const doll = await Built(t, gpu, factory, definition);

    const fur = doll.consumers.get(beard.consumer);
    assert.equal(fur.length, 1, "the fur effect joins the beard's group");
    const parameter = fur[0].GetResourceByName(generic.outputBindings.find(row => row.consumer === beard.consumer).parameter);
    assert.equal(parameter.name, "LengthTexture", "today's fur length parameter (CjsPaperDollBeardSource.js:100)");
    const output = Output(doll, parameter.GetResource());
    assert.ok(output !== null && output.mips && output.done, "the length is composed");
    assert.deepEqual(output.size, Array.from(roles.beardSize), "today's beard size");
    const own = doll.GetSlot("beard").layers.find(layer => layer.target === "HEAD" && layer.region === "head" && layer.channel === "DiffuseMap");
    assert.equal(output.layers.length, 1, "the style's own diffuse alone");
    assert.deepEqual({ ...output.layers[0], output: "" }, { ...own, output: "" });
    t.diagnostic("beard " + definition.GetPart("beard").option + " length " + output.name + " " + output.size.join("x"));
});

test("glasses worn and taken off in place compose their outputs and then release them", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const { factory, mgr } = Factory(), generic = mgr.GetGenericData();
    const regions = new Set(mgr.GetPartTypeData("glasses").regions.map(row => row.name));
    const names = generic.targetOrder.flatMap(target => target.outputs).filter(output => regions.has(output.region)).map(output => output.name);

    const definition = await Wearing(factory, "female", {});
    const doll = await Built(t, gpu, factory, definition);
    assert.deepEqual(names.filter(name => doll.GetTarget(name) !== null), [], "no glasses output before");

    const worn = await Wearing(factory, "female", { glasses: GATE.female.glasses });
    factory.UpdateSlots(worn, doll, [ "glasses" ]);
    await Commit(gpu.device, doll);
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    const composed = names.filter(name => doll.GetTarget(name) !== null);
    assert.ok(composed.length > 0, "the glasses' sampled outputs are composed");
    for (const name of composed) assert.ok(IsOutputComposed(doll, name), name);

    factory.UpdateSlots(definition, doll, [ "glasses" ]);
    await Commit(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    assert.deepEqual(names.filter(name => doll.GetTarget(name) !== null || (doll.GetComposedOutput(name) !== null)), [], "taken off: released");
    assert.equal(doll.layers.some(entry => composed.includes(entry.output)), false, "their layers left the composition");
    assert.equal(doll.IsComposed(), true);
    t.diagnostic("composed then released: " + composed.join(", "));
});

test("CE-501: hair and glasses hold the model's first meshes, ahead of the head's transparent areas, on a build and worn in place, so the interior's reversal draws them last", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const { factory } = Factory();
    const headTransparent = /^(Eyelashes|EyeBrows|EyeShadow|EyeWet)/u;
    // Each worn slot's meshes come before the first of the head's transparent meshes.
    const check = (doll, names, label) =>
    {
        const meshes = Array.from(doll.model.GetMeshes());
        const head = meshes.findIndex(mesh => headTransparent.test(mesh.name) && mesh.transparentAreas.length > 0);
        assert.ok(head > 0, label + ": the head has transparent meshes");
        for (const name of names)
        {
            const own = doll.GetSlot(name).built.filter(item => meshes.includes(item));
            assert.ok(own.length > 0, label + ": " + name + " has meshes in the model");
            for (const mesh of own) assert.ok(meshes.indexOf(mesh) < head, label + ": " + name + " " + mesh.name + " at " + meshes.indexOf(mesh) + ", the head's first transparent mesh at " + head);
        }
        return meshes.map(mesh => mesh.name);
    };

    for (const sex of [ "female", "male" ])
    {
        const doll = await Built(t, gpu, factory, await Wearing(factory, sex, GATE[sex]));
        t.diagnostic(sex + ": " + check(doll, [ "hair", "glasses" ], sex).join(", "));
    }

    // Worn in place on a doll built without them: the update joins them in the same order.
    const doll = await Built(t, gpu, factory, await Wearing(factory, "female", {}));
    factory.UpdateSlots(await Wearing(factory, "female", GATE.female), doll, [ "hair", "glasses", "topMiddle" ]);
    await Commit(gpu.device, doll);
    await UntilGood(gpu.device, doll);
    t.diagnostic("in place: " + check(doll, [ "hair", "glasses" ], "in place").join(", "));
});

test("a hair option set on the default doll is colourised in today's default palettes, both sexes", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const answers = await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        // The default doll, then the controller's option edit and wear, as Graphene's glue calls them.
        const { factory, mgr } = Factory();
        const controller = new CjsAvatarController();
        controller.SetFactory(factory);
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        await controller.LoadOptionData("hair");
        assert.equal(await controller.SetOption("hair", GATE[sex].hair), undefined);
        await controller.SetEnabled("hair", true);
        const doll = avatar.GetFrontDoll();
        await Commit(gpu.device, doll);
        await UntilGood(gpu.device, doll);
        await ComposeUntilDone(doll, gpu.context, gpu.jobs);

        // Today's colours for the option the panel sets: the default palette's, its default secondary's over areas 2-3.
        // (`ResolveColors`, `FetchPalettes` without area 1, `FetchColorAreas`, `FetchPalette`; recorded.)
        const recorded = answers.sexes[sex].hairColours;
        assert.equal(recorded.option, GATE[sex].hair);
        const resolved = { palette: recorded.palette }, areas = { length: recorded.colorAreaCount }, secondaries = recorded.secondaryCount > 0 ? [ { path: recorded.secondary } ] : [];
        assert.ok(resolved.palette && areas.length > 1 && secondaries.length > 0, sex + ": today's style has a default palette and secondary");
        const today = recorded.colours;

        // Every hair-region area's composed diffuse draws the colourised detail in those colours.
        const group = mgr.GetPartTypeData("hair").areaConsumers.find(row => row.region === "hair").consumer;
        const effects = doll.consumers.get(group);
        assert.ok(effects.length > 0, sex + ": the hair has hair-region areas");
        for (const effect of effects)
        {
            const output = Output(doll, effect.GetResourceByName("DiffuseMap").GetResource());
            assert.ok(output !== null && output.done, sex + ": the hair diffuse is composed");
            assert.equal(output.layers.length, 1);
            const [ layer ] = output.layers;
            assert.equal(layer.operation, "Colorized", sex + ": the hair diffuse is colourised");
            assert.ok(layer.textures.zone, sex + ": through the style's zone map");
            assert.deepEqual(layer.colours.map(color => color === null ? null : Array.from(color)), today, sex + ": today's palette and secondary colours");
        }
        t.diagnostic(sex + " " + GATE[sex].hair + ": " + resolved.palette + " + " + secondaries[0].path);
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});
