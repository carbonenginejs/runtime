// The body's and a garment's effect replacements (`generic.bodyEffects`, applied by `CjsAvatarBuildBody`;
// `generic.garmentEffects`, by `CjsAvatarBuildGarment`): the client's baked characters build every DoubleLinear area of
// the body carriers, the generic head, the brow carrier and the trousers' skin piece on SinglePassSkin_Double, as they
// build the drape (`generic.meshDependantEffects`), and the body's Linear areas on SinglePassSkin_Single; a garment's
// Linear areas keep their effect. The test reads the 25 baked characters
// (`res:/graphics/character/unique/characterselect/<name>/unique.black`) through resMan, keys each baked area by its
// geometry, mesh index and area index, and checks a built doll of each sex against them: every body area the bakes
// build on an avatar BRDF effect draws the effect they build it on. The drape and the torso areas it lies on then draw one effect (the drape's seam), and the lashes draw the effect whose Shadow pass clips
// by the composed lash alpha.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarBuildBody, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart
} from "../../../npm/dist/character/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { LOADOBJECT_INIT_FLAG } from "../../../npm/dist/global/consts/blue.js";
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

const SECOND = 10000000;

/** A top of each sex whose drape is shown (the edit gate's, `hair-drape-lens.test.js`). */
const TOPS = { female: { topMiddle: "tanktopf01_black" }, male: { topMiddle: "tanktopm01_black" } };

/** Trousers of each sex whose model authors a DoubleLinear skin piece (`LegsShape`), as the bakes build them. */
const TROUSERS = { female: "pantscf01_achura", male: "pantscm01_achura" };

/** The baked characters' folder and file. */
const BAKES = /^res:\/graphics\/character\/unique\/characterselect\/[^/]+\/unique\.black$/iu;

/** The baked effect files that are SinglePassSkin_Double (the plain one and its compressed-normal variant). */
const SKIN_DOUBLE = /^skinnedavatarbrdfsinglepassskin_double(_dxt5n)?\.fx$/u;

/** The avatar BRDF family, whose effect the bakes and the build are compared by. */
const BRDF = /^skinnedavatarbrdf/u;

/** An effect's file name without the bakes' compressed-normal variant ending. */
function PlainName(effect)
{
    return FileName(effect).replace("_dxt5n.fx", ".fx");
}

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<string[]>} The character paths of the build's index.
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
    return index.map(line => line.split(",")[0]);
}

/**
 * Carbon's stub backend on the main-thread context, a settable clock and a device holding one `Tr2RenderJobs`, as
 * `trinity.device`, for one test.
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
        if (doll.IsGood()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the doll never became good");
}

/** A geometry area's key: its geometry path, lowercase, its mesh index and its area index. */
function AreaKey(geometry, meshIndex, areaIndex)
{
    return normalizeResPath(geometry).toLowerCase() + "#" + meshIndex + "#" + areaIndex;
}

/** An effect's file name, lowercase. */
function FileName(effect)
{
    return effect.effectFilePath.slice(effect.effectFilePath.lastIndexOf("/") + 1).toLowerCase();
}

/**
 * The baked characters' areas: by area key, the effect file every bake that builds the area builds it on, without the
 * compressed-normal ending (`PlainName`).
 * A key the bakes disagree on (an older bake over another geometry of the same path) is left out and counted.
 * @param {string[]} paths The build's character paths.
 * @returns {Promise<{ areas: Map<string, string>, bakes: number, mixed: number }>}
 */
async function BakedAreas(paths)
{
    const seen = new Map(), bakes = paths.filter(path => BAKES.test(path));
    for (const path of bakes)
    {
        const baked = await blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
        for (const mesh of baked.visualModel.meshes)
        {
            for (const area of mesh.GetAllAreas())
            {
                if (area.effect === null) continue;
                const key = AreaKey(mesh.geometryResPath, mesh.meshIndex, area.index);
                if (!seen.has(key)) seen.set(key, new Set());
                seen.get(key).add(PlainName(area.effect));
            }
        }
    }
    const areas = new Map();
    let mixed = 0;
    for (const [ key, values ] of seen)
    {
        if (values.size === 1) areas.set(key, values.values().next().value);
        else mixed++;
    }
    return { areas, bakes: bakes.length, mixed };
}

/**
 * Each built area of the body step (its effect in one of the body's consumer groups), with the effect path its model
 * authors (the catalogue's copy, `GetModelData`, paired by mesh and by batch type and position) and its area key.
 * @returns {Array<{ slot: string, mesh: object, area: object, authored: string, key: string }>}
 */
function BodyAreas(doll, mgr)
{
    const effects = new Set();
    for (const group of Object.values(CjsAvatarBuildBody.consumers)) for (const effect of doll.consumers.get(group) ?? []) effects.add(effect);

    const rows = [];
    for (const name of doll.GetUpdateSlotNames())
    {
        const source = mgr.GetModelData(name), slot = doll.GetSlot(name);
        if (source === null || slot === null || source.meshes === undefined) continue;
        for (const mesh of slot.built.filter(item => typeof item.GetAreas === "function"))
        {
            const authoredMesh = Array.from(source.meshes).find(value => value.meshIndex === mesh.meshIndex && value.name === mesh.name);
            assert.ok(authoredMesh !== undefined, name + " authors mesh " + mesh.name);
            for (let batchType = 0; batchType < 9; batchType++)
            {
                const areas = mesh.GetAreas(batchType), authoredAreas = authoredMesh.GetAreas(batchType);
                for (let i = 0; i < areas.length; i++)
                {
                    const area = areas[i];
                    if (area.effect === null || !effects.has(area.effect)) continue;
                    rows.push({
                        slot: name, mesh, area, authored: normalizeResPath(authoredAreas[i].effect.effectFilePath),
                        key: AreaKey(mesh.geometryResPath, mesh.meshIndex, area.index)
                    });
                }
            }
        }
    }
    return rows;
}

test("the body draws SinglePassSkin_Double on exactly the areas the baked characters do, the drape's seam on one effect, both sexes", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const paths = await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const bakes = await BakedAreas(paths);
    assert.ok(bakes.bakes > 0, "the build ships baked characters");
    t.diagnostic(bakes.bakes + " baked characters, " + bakes.areas.size + " baked areas, " + bakes.mixed + " the bakes disagree on");

    for (const sex of [ "female", "male" ])
    {
        const mgr = new CjsAvatarDataMgr();
        assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
        const factory = new CjsAvatarFactory();
        factory.SetDataMgr(mgr);
        const generic = mgr.GetGenericData(), rows = generic.bodyEffects, garmentRows = generic.garmentEffects;
        const replacement = rows.find(row => SKIN_DOUBLE.test(row.value.slice(row.value.lastIndexOf("/") + 1))).value;
        assert.ok(rows.length > 0, "the generic names a body effect replacement");
        const replaced = path => rows.find(row => row.name === path);

        const definition = factory.ReadDefault(sex);
        for (const [ name, option ] of Object.entries({ ...TOPS[sex], bottomOuter: TROUSERS[sex] }))
        {
            await factory.LoadOptionData(sex, name);
            definition.SetPart(name, CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
        }
        assert.equal(await factory.LoadRecords(definition), true);
        await factory.LoadModels(definition);
        const doll = new CjsAvatarDoll();
        t.after(() => doll.Destruct());
        factory.BuildFromDefinition(definition, doll);
        await UntilGood(gpu.device, doll);

        // Every body area draws the replacement of the effect it authors where a row names it, and its own otherwise; and
        // where the bakes build the area, it draws SinglePassSkin_Double exactly where they do.
        const body = BodyAreas(doll, mgr);
        let swapped = 0, matched = 0, matchedSwapped = 0;
        for (const { slot, mesh, area, authored, key } of body)
        {
            const built = normalizeResPath(area.effect.effectFilePath), row = replaced(authored);
            assert.ok(built === (row === undefined ? authored : row.value), sex + " " + mesh.name + " " + area.name + " draws " + built + ", authors " + authored);
            if (row !== undefined) swapped++;
            if (!bakes.areas.has(key)) continue;
            matched++;
            const baked = bakes.areas.get(key);
            if (!BRDF.test(baked)) continue;
            if (SKIN_DOUBLE.test(baked)) matchedSwapped++;
            assert.ok(PlainName(area.effect) === baked, sex + " " + slot + " " + mesh.name + " " + area.name + " draws " + PlainName(area.effect) + " as the bakes do: " + baked);
        }
        assert.ok(swapped > 0 && matched > 0 && matchedSwapped > 0, sex + " body areas were swapped and checked against the bakes");
        t.diagnostic(sex + ": " + body.length + " body areas, " + swapped + " swapped, " + matched + " built in the bakes, " + matchedSwapped + " of them on SinglePassSkin_Double");

        // The drape and the carrier areas that author DoubleLinear (the torso area under the drape's top edge among them)
        // draw one effect.
        const rules = factory.ApplyRules(definition), drapes = [];
        for (const dependant of rules.dependants)
        {
            if (!dependant.shown) continue;
            for (const mesh of doll.GetSlot(dependant.path).built.filter(item => typeof item.GetAreas === "function"))
            {
                for (const area of mesh.GetAllAreas()) if (area.effect !== null) drapes.push(normalizeResPath(area.effect.effectFilePath));
            }
        }
        const carriers = new Set(doll.consumers.get(CjsAvatarBuildBody.consumers.carriers));
        const seam = body.filter(row => carriers.has(row.area.effect) && replaced(row.authored) !== undefined && replaced(row.authored).value === replacement).map(row => normalizeResPath(row.area.effect.effectFilePath));
        assert.ok(drapes.length > 0 && seam.length > 0, sex + " wears a drape over DoubleLinear carrier areas");
        assert.ok(drapes.every(path => path === seam[0]) && seam.every(path => path === seam[0]), sex + " the drape and the carriers' DoubleLinear areas draw one effect");

        // The lash areas draw the replacement, sampling the composed lashes, so its Shadow pass clips by their alpha.
        const lashNames = mgr.GetGenericData().sexes.find(entry => entry.name === sex).headLashMeshes.map(entry => entry.str);
        const lashes = body.filter(row => lashNames.includes(row.mesh.name)), lashTarget = doll.GetTarget(generic.eyelashOutput);
        assert.ok(lashes.length > 0, sex + " builds lash areas");
        for (const { area } of lashes)
        {
            assert.ok(normalizeResPath(area.effect.effectFilePath) === replacement, sex + " lash " + area.name + " draws the replacement");
            assert.ok(area.effect.GetResourceByName("DiffuseMap").GetResource() === lashTarget, sex + " lash " + area.name + " samples the composed lashes");
            assert.ok(area.effect.FindParameterByName("CutMaskInfluence").GetValue() < 1, sex + " lash " + area.name + " clips its shadow by the diffuse alpha");
        }
        // The trousers' areas (a meshed part, `CjsAvatarBuildGarment`) draw no effect a row replaces, and their skin
        // piece draws the replacement.
        const worn = doll.GetSlot("bottomOuter");
        assert.ok(worn !== null, sex + " wears the trousers");
        let garmentSwapped = 0;
        for (const mesh of worn.built.filter(item => typeof item.GetAreas === "function"))
        {
            for (const area of mesh.GetAllAreas())
            {
                if (area.effect === null) continue;
                const built = normalizeResPath(area.effect.effectFilePath);
                assert.ok(garmentRows.find(row => row.name === built) === undefined, sex + " trousers " + mesh.name + " " + area.name + " draws " + built + ", which a row replaces");
                if (garmentRows.some(row => row.value === built)) garmentSwapped++;
            }
        }
        assert.ok(garmentSwapped > 0, sex + " the trousers' skin piece draws the replacement");
    }
    assert.ok(!errors.some(line => /^Avatar build/u.test(line)), "no build errors: " + errors.filter(line => /^Avatar build/u.test(line)).join("; "));
});
