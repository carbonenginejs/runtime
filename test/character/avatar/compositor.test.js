// The compositor. `CjsAvatarCompositor.compose` builds, from the catalogue's output rows and
// operation table, one effect per layer and one render job per output of Carbon's ported steps; the doll's update hands
// the marked outputs' jobs to the device's one-off render jobs, which compose them in the render phase once their
// inputs are good. On Carbon's stub backend this proves the draw list, not pixels: the draws, clears, effects,
// viewports, rendering modes and mips per output; no draw while an input loads; a failed input's layer left out and
// logged; a released target composed again once the device recreates it.
//
// Game files are never committed (org rule). The real-content tests read through tools-core's service and skip when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarDollSlot, CjsAvatarPart, CjsAvatarSources, CjsAvatarStepComposeInputs, CjsAvatarTattooBake } from "../../../npm/dist/character/index.js";
import { BlueResFileSystemRemote, BlueResMan, MotherLode, blue } from "../../../npm/dist/blue/index.js";
import {
    Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, CjsTriDeviceResources, TriRenderJob, TriStepClear, TriStepGenerateMipMaps, TriTextureParameter, trinity
} from "../../../npm/dist/trinity/index.js";
import { TriRenderStep } from "../../../npm/dist/trinity/renderJob/step/TriRenderStep.js";
import { Tr2RenderContextALStub, Tr2ShaderProgramALStub } from "../../../npm/dist/trinityal/index.js";
import { RenderingMode } from "../../../npm/dist/global/consts/graphics/index.js";
import { PixelFormat } from "../../../npm/dist/trinityal/consts/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { RecordJobs } from "../../support/avatarJobs.js";

const resources = await clientResources();

const SECOND = 10000000;

/** The part types whose layers are composed (their `blend`). */
const COMPOSING = [ "DECAL", "COLORIZE", "MATERIAL", "PROJECTION" ];

/**
 * Each sex's foundation maps by region and channel, standing in for what the body build class reads from the
 * foundation's meshes: the diffuse is the foundation's own (the one tier the service serves), the normal and
 * specular flat colours. The eyes take the head's maps here; the eye meshes' own are the build's.
 */
const FOUNDATION = {
    female: { head: "res:/graphics/character/female/paperdoll/basenude/head/cdf01_", body: "res:/graphics/character/female/paperdoll/basenude/caucasianbody_" },
    male: { head: "res:/graphics/character/male/paperdoll/head/head_generic/genericmale_head_", body: "res:/graphics/character/male/paperdoll/head/head_generic/genericmalebody_" }
};

/** The foundation maps of one sex, as the sources take them. */
function Foundation(sex)
{
    const maps = stem => ({ DiffuseMap: stem + "d_256.dds", NormalMap: "dynamic:/color/0.5,0.5,1,1", SpecularMap: "dynamic:/color/0,0,0,1" });
    const { head, body } = FOUNDATION[sex];
    return { head: maps(head), body: maps(body), eyes: maps(head) };
}

/**
 * A device with an empty registry and a settable clock, Carbon's stub backend on the main-thread context, the
 * renderer's blitter prepared, and that device, holding one `Tr2RenderJobs`, as `trinity.device`.
 */
function Setup(t)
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

    return { device, context, al, jobs, at: seconds => { TriDevice.activeTime = (1000 + seconds) * SECOND; } };
}

/** Whether a device resource is registered: an entry at its current generation (CjsTriDeviceResources.Unregister leaves a stale one). */
function Registered(resource)
{
    const { _resourcesRegistered: entries, _registeredGenerations: generations } = TriDevice.resources;
    return entries.some((entry, i) => entry === resource && generations[i] === resource._generation);
}

/** One device tick: its preparation of pending resources, then the frame bracket around the render jobs (`TriDevice.Render`). */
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

/** Renders frames until no one-off job is left, letting loads progress between them. */
async function RenderUntilDone(context, jobs, limit = 6000)
{
    for (let i = 0; i < limit; i++)
    {
        RenderFrame(context, jobs);
        if (jobs.once.length === 0) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the jobs " + jobs.once.map(job => job.name).join(", ") + " never finished");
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

/** A manager reading the client's files, installed as `blue.resMan` for one test. */
async function Manager(t)
{
    const previous = blue.resMan;
    const manager = new BlueResMan({ motherLode: new MotherLode(), autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(manager);
    // configureResourceManager installs a new blue.paths; the catalogue lists the client's files through it.
    blue.paths.RegisterFileSystem(new BlueResFileSystemRemote(resources.cache));
    t.after(() =>
    {
        try { manager.Clear(); }
        finally { blue.resMan = previous; }
    });
    return manager;
}

/** Every item option of a part type for one sex (the sources test's walk). */
function ListOptions(mgr, sex, partType)
{
    const options = [];
    for (const item of mgr.ListPartNames(sex.name, partType.name))
    {
        if (partType.options !== "type")
        {
            options.push({ item, partName: item, variation: "", colorVariant: "", id: item });
            continue;
        }
        const part = mgr.GetPartData(item);
        if (part === null) continue;
        for (const type of part.types)
        {
            if (type._pdpID.lastIndexOf("/types/") !== item.length) continue;
            options.push({ item, partName: sex.root + type.partPath.toLowerCase(), variation: type.variation, colorVariant: type.colorVariant, id: type._pdpID });
        }
    }
    return options;
}

/** Loads what one part type's options read (the sources test's loads). */
async function LoadOptions(mgr, sex, partType, generic)
{
    await mgr.LoadPartData(mgr.ListPartNames(sex.name, partType.name));
    const options = ListOptions(mgr, sex, partType), names = new Set();
    for (const option of options)
    {
        names.add(option.partName);
        if (option.variation !== "" && mgr.ListFolderNames(option.partName).includes(option.partName + "/" + option.variation)) names.add(option.partName + "/" + option.variation);
    }
    const shared = sex.root + partType.category + "/" + generic.sharedPaletteFolder;
    if (mgr.ListFolderNames(sex.root + partType.category).includes(shared)) names.add(shared);
    await mgr.LoadPartData(Array.from(names));
    return options;
}

/** What the factory hands the sources for one option. */
function SourceData(mgr, generic, option)
{
    return {
        maps: mgr.GetPartMapData(option.partName, option.item, option.variation),
        palettes: mgr.GetPartPaletteData(option.partName, option.item, option.variation, "", "", option.colorVariant),
        targets: generic.targetOrder,
        coverageClears: generic.coverageClears,
        coverageClearOperation: generic.coverageClearOperation,
        coverageChannel: generic.coverageChannel,
        colorizedOperation: generic.colorizedOperation,
        colorizedPlainOperation: generic.colorizedPlainOperation,
        patternOperation: generic.patternOperation,
        foundation: null
    };
}

/**
 * One sex's character as the factory would hand it to the compositor (the build does this from a recipe): the
 * foundation's base layers, then, in bake order, the first option with layers of each part type that composes.
 */
async function Character(mgr, generic, sexName)
{
    const sex = generic.sexes.find(value => value.name === sexName);
    const archetype = mgr.GetPartTypeData("archetype");
    const layers = CjsAvatarSources.getLayers(new CjsAvatarPart(), archetype, { targets: generic.targetOrder, foundation: Foundation(sexName) });
    const parts = [];
    for (const name of generic.bakeOrder)
    {
        const partType = mgr.GetPartTypeData(name);
        if (!COMPOSING.includes(partType.blend)) continue;
        for (const option of await LoadOptions(mgr, sex, partType, generic))
        {
            const found = CjsAvatarSources.getLayers(new CjsAvatarPart(), partType, SourceData(mgr, generic, option));
            if (found.length === 0) continue;
            layers.push(...found);
            parts.push(name);
            break;
        }
    }
    return { sex, layers, parts };
}

/** A doll whose slots hold every texture its layers read, as the layer build class writes them. */
function Doll(layers)
{
    const doll = new CjsAvatarDoll();
    const slot = new CjsAvatarDollSlot();
    const paths = new Set(layers.flatMap(layer => [ ...Object.values(layer.textures), ...(layer.bake === null ? [] : Object.values(layer.bake.textures)) ]));
    Array.from(paths).forEach(path => slot.SetTexture(path));
    doll.SetSlot("layers", slot);
    return doll;
}

/** The output rows by name. */
function Outputs(generic)
{
    return new Map(generic.targetOrder.flatMap(target => target.outputs.map(output => [ output.name, output ])));
}

/** An output's prepared layers, as its job's compose-inputs step holds them (`CjsAvatarCompositor.schedule`). */
function Prepared(doll, name)
{
    return { layers: doll.layers.filter(entry => entry.output === name) };
}

let catalogue = null;

async function Catalogue(t)
{
    await Manager(t);
    if (catalogue !== null) return catalogue;
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    catalogue = { mgr, generic: mgr.GetGenericData() };
    return catalogue;
}

test("the output rows and the operation table are data the catalogue copies out", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData();
    const outputs = Outputs(generic);
    assert.equal(outputs.size, 129);
    const partTypes = mgr.ListPartTypeNames();
    for (const output of outputs.values())
    {
        assert.ok(output.size[0] > 0 && output.size[1] > 0, output.name + " has a size");
        // The base is what its type says: the foundation and none name nothing, a path a texture, an output or a part
        // type one the catalogue has.
        const based = {
            foundation: output.base === "",
            path: output.base.includes(":/"),
            output: outputs.has(output.base),
            partType: partTypes.includes(output.base),
            none: output.base === ""
        }[output.baseType];
        assert.equal(based, true, output.name + " has a " + output.baseType + " base");
        // An empty base operation: no base (the first layer drawn as it is) or a part's layer with its own.
        if (output.baseOperation === "") assert.ok(output.baseType === "none" || output.baseType === "partType", output.name + " draws its base as it is");
        else assert.ok(generic.operations.some(row => row.name === output.baseOperation), output.name + " draws its base with a known operation");
        assert.ok(output.renderingMode === "" || RenderingMode[output.renderingMode] !== undefined, output.name + " draws under a known rendering mode");
    }
    const names = generic.operations.map(row => row.name);
    for (const name of [ generic.coverageClearOperation, generic.colorizedOperation, generic.colorizedPlainOperation, generic.patternOperation ])
    {
        assert.ok(names.includes(name), "the generic names the operation " + name);
    }
    for (const partType of mgr.ListPartTypeNames().map(name => mgr.GetPartTypeData(name)))
    {
        for (const entry of partType.channelOperations) assert.ok(names.includes(entry.value), partType.name + " names the operation " + entry.value);
    }
    for (const row of generic.operations)
    {
        assert.match(row.effect, /^res:\/graphics\/effect\/utility\/compositing\/[a-z]+\.fx$/u);
        assert.ok(RenderingMode[row.renderingMode] !== undefined, row.name + " draws under a known rendering mode");
        const bound = new Set(row.textures.map(entry => entry.name));
        for (const entry of row.textures)
        {
            assert.ok(entry.valueType === "role" || entry.valueType === "path", row.name + " " + entry.name + " binds a known type");
            assert.equal(entry.valueType === "path", entry.value.includes(":/"), row.name + " " + entry.name + " binds a " + entry.valueType);
        }
        for (const entry of [ ...row.cutouts, ...row.bounds, ...row.encodings ]) assert.ok(bound.has(entry.value), row.name + " reads its bound " + entry.value);
    }
    for (const entry of generic.textureEncodings) assert.ok(PixelFormat[entry.value] !== undefined, entry.value);

    // The catalogue's own record, read-only by convention: each call answers the same one.
    assert.equal(mgr.GetGenericData(), generic);
});

test("each sex's character composes: one draw per layer, one clear per output, each layer's effect, viewport, rendering mode and the mips", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { mgr, generic } = await Catalogue(t);
    const outputs = Outputs(generic), operations = new Map(generic.operations.map(row => [ row.name, row ]));
    const { device, context, al, jobs } = Setup(t);

    for (const sexName of [ "female", "male" ])
    {
        const { layers, parts } = await Character(mgr, generic, sexName);
        t.diagnostic(sexName + ": " + layers.length + " layers from " + parts.join(", "));
        const doll = Doll(layers), recorded = RecordJobs(t, doll);
        t.after(() => doll.Destruct());
        CjsAvatarCompositor.compose(doll, generic, layers, [ "meshShape" ], new Set(Outputs(generic).keys()));
        TriDevice.resources._PreparePendingResources();

        // Every output: a target of its row's size, a full chain where it has mips, RGBA where mipped.
        for (const output of outputs.values())
        {
            const target = doll.GetTarget(output.name).wrappedRenderTarget;
            assert.deepEqual([ target.GetWidth(), target.GetHeight() ], Array.from(output.size), output.name + " size");
            assert.equal(target.GetMipCount(), output.mips ? 1 + Math.floor(Math.log2(Math.max(output.size[0], output.size[1]))) : 1, output.name + " mips");
            assert.equal(target.GetFormat(), output.mips ? PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM : PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
        }

        // Nothing draws while the inputs load.
        const draws = al.GetDrawCount(), clears = al.GetClearCount();
        doll.Update(0);
        assert.equal(jobs.once.length, outputs.size, "every output's job is handed to the render jobs");
        RenderFrame(context, jobs);
        assert.ok(jobs.once.length > 0, "jobs wait while their inputs load");
        for (const job of jobs.once) assert.equal(job.status, TriRenderJob.Status.RJ_IN_PROGRESS);

        await RenderUntilDone(context, jobs);
        assert.equal(doll.marked.size, 0);

        // One draw per pass of each layer drawn (the blitter draws each pass, `Tr2Blitter.cpp:149-159`; the twist normal
        // has two), one clear per output and per bake.
        let drawn = 0, passes = 0, left = 0, bakes = 0;
        for (const name of outputs.keys())
        {
            const { job, steps } = recorded.get(name);
            assert.equal(job.status, TriRenderJob.Status.RJ_DONE, name + " composed");
            bakes += steps.filter(step => step.constructor === CjsAvatarTattooBake).length;
            for (const entry of Prepared(doll, name).layers)
            {
                if (!entry.steps[2].enabled)
                {
                    left++;
                    continue;
                }
                drawn++;
                passes += entry.effect.GetShaderStateInterface().GetPassCount(0);
            }
        }
        t.diagnostic(sexName + ": " + drawn + " layers drawn in " + passes + " passes, " + left + " left out, " + bakes + " bakes");
        assert.equal(left, 0, "no input failed");
        assert.equal(al.GetClearCount() - clears, outputs.size + bakes, "one clear per output and per bake");
        assert.equal(al.GetDrawCount() - draws, passes, "one draw per pass of each layer (a bake of a doll with no model draws nothing)");

        // Each layer: its operation's effect, its rendering mode, and the viewport of its region texture's cutout.
        for (const [ name, output ] of outputs)
        {
            const { steps } = recorded.get(name), prepared = Prepared(doll, name);
            // An output with no base of its own (the lashes) or a part type's base (the brow) takes its layers from the
            // build (build.test.js, bindings.test.js); this doll is handed none for it.
            if (prepared.layers.length === 0 && (output.baseType === "none" || output.baseType === "partType")) continue;
            if (output.baseOperation !== "") assert.equal(prepared.layers[0].layer.operation, output.baseOperation, name + " starts with its base");
            for (const entry of prepared.layers)
            {
                const operation = operations.get(entry.layer.operation);
                assert.equal(entry.effect.effectFilePath, operation.effect);
                assert.equal(entry.steps[1].renderingMode, RenderingMode[output.renderingMode === "" ? operation.renderingMode : output.renderingMode]);
                assert.equal(entry.steps[2].effect, entry.effect);
                assert.ok(steps.includes(entry.steps[2]));

                const role = operation.regionRole, path = entry.layer.textures[role];
                // A path's texture from resMan; a composed one (another output, or a tattoo's bake) as handed in.
                const texture = path !== undefined ? blue.resMan.GetResource(path) : entry.inputs.find(input => input.role === role).provider;
                if (path === undefined) assert.ok(entry.layer.reads !== "" ? texture === doll.GetTarget(entry.layer.reads) : doll.layers.some(value => value.bakeTarget === texture));
                const [ width, height ] = output.size;
                const x = Math.round(texture.cutoutX * width), y = Math.round(texture.cutoutY * height);
                assert.deepEqual([ entry.viewport.x, entry.viewport.y, entry.viewport.width, entry.viewport.height ],
                    [ x, y, Math.round((texture.cutoutX + texture.cutoutWidth) * width) - x, Math.round((texture.cutoutY + texture.cutoutHeight) * height) - y ],
                    name + " " + entry.layer.operation + " draws in its " + role + "'s cutout");
            }
            const last = steps.at(-1);
            if (output.mips) assert.equal(last.constructor, TriStepGenerateMipMaps, name + " generates its mips last");
            else assert.equal(steps.filter(step => step.constructor === TriStepGenerateMipMaps).length, 0);
            assert.equal(steps.filter(step => step.constructor === TriStepClear).length, 1 + steps.filter(step => step.constructor === CjsAvatarTattooBake).length);
        }

        // The skin outputs' base takes the median alpha of the skin's detail (`alphaFrom`).
        for (const name of [ "skinHead", "skinBody" ])
        {
            const [ base, skin ] = Prepared(doll, name).layers;
            const alpha = base.effect.GetParameterByName("AlphaMultiplier").value;
            const detail = skin.effect.GetResourceByName("DetailMap").resource;
            // The drawn DetailMap let go of its bitmap (TriTextureRes.textureCpuDataMode); a reader asks and waits.
            let bitmap = detail.GetBitmap();
            if (bitmap === null)
            {
                await blue.resMan.Ready(detail);
                bitmap = detail.GetBitmap();
            }
            const values = [], data = bitmap.GetMipRawData(0), pitch = bitmap.GetPitch();
            for (let y = 0; y < detail.height; y += generic.medianAlphaStride) for (let x = 0; x < detail.width; x += generic.medianAlphaStride) values.push(data[y * pitch + x * 4 + 3]);
            values.sort((a, b) => a - b);
            assert.equal(alpha, Math.fround(values[values.length >> 1] / 255), name + " base alpha");
            t.diagnostic(sexName + " " + name + " base AlphaMultiplier " + alpha.toFixed(4));
        }

        assert.equal(doll.IsGood(), true);
    }
});

test("a failed input's layer is left out and logged; the rest of its output composes", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { generic } = await Catalogue(t);
    const { device, context, al, jobs } = Setup(t);
    const errors = CaptureErrors(t);

    const layers = CjsAvatarSources.getBaseLayers({ targets: generic.targetOrder, foundation: Foundation("female") });
    const missing = "res:/graphics/character/female/paperdoll/none/missing_d.png";
    const failed = CjsAvatarSources.layer("HEAD", "head", "DiffuseMap", "Simple", { texture: missing }, null, 1);
    const good = CjsAvatarSources.layer("HEAD", "head", "DiffuseMap", "Simple", { texture: "dynamic:/color/1,0,0,1" }, null, 1);
    layers.push(failed, good);

    const doll = Doll(layers), recorded = RecordJobs(t, doll);
    t.after(() => doll.Destruct());
    CjsAvatarCompositor.compose(doll, generic, layers, [ "meshShape" ], new Set(Outputs(generic).keys()));
    TriDevice.resources._PreparePendingResources();
    doll.Update(0);
    const draws = al.GetDrawCount();
    await RenderUntilDone(context, jobs);

    const head = Prepared(doll, "headDiffuse").layers;
    assert.equal(head.length, 3);
    assert.deepEqual(head.map(entry => entry.steps.every(step => step.enabled)), [ true, false, true ], "only the failed layer is left out");
    assert.equal(recorded.get("headDiffuse").job.status, TriRenderJob.Status.RJ_DONE);
    assert.ok(errors.some(line => line.includes(missing) && line.includes("headDiffuse")), "logged: " + errors.join(" | "));

    const all = [ ...doll.GetComposedOutputs().keys() ].flatMap(name => Prepared(doll, name).layers).filter(entry => entry.steps[2].enabled);
    assert.equal(al.GetDrawCount() - draws, all.reduce((sum, entry) => sum + entry.effect.GetShaderStateInterface().GetPassCount(0), 0));
});

test("a released target is composed again once the device recreates it", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { generic } = await Catalogue(t);
    const { device, context, al, jobs, at } = Setup(t);

    // Flat colours only: the effects are the shipped compositing effects, the inputs dynamic textures.
    const flat = { DiffuseMap: "dynamic:/color/0.5,0.5,0.5,1", NormalMap: "dynamic:/color/0.5,0.5,1,1", SpecularMap: "dynamic:/color/0,0,0,1" };
    const layers = CjsAvatarSources.getBaseLayers({ targets: generic.targetOrder, foundation: { head: flat, body: flat, eyes: flat } });
    const doll = new CjsAvatarDoll(), recorded = RecordJobs(t, doll);
    t.after(() => doll.Destruct());
    CjsAvatarCompositor.compose(doll, generic, layers, [], new Set(Outputs(generic).keys()));
    TriDevice.resources._PreparePendingResources();
    doll.Update(0);
    await RenderUntilDone(context, jobs);
    assert.equal(recorded.get("headDiffuse").job.status, TriRenderJob.Status.RJ_DONE);

    const target = doll.GetTarget("bodyCutMask").wrappedRenderTarget, surface = target.GetRenderTarget();
    const draws = al.GetDrawCount();

    // Nothing asks for the doll's targets: the idle sweep releases them, which marks their outputs.
    at(CjsTriDeviceResources.resourceIdleRule + 1);
    TriDevice.resources.PurgeInactive();
    assert.equal(surface.IsValid(), false, "the idle sweep released the target");
    assert.ok(doll.marked.has("bodyCutMask"), "the release marks the output");

    // Its job waits, drawing nothing, until the device tick recreates it.
    doll.Update(0);
    RenderFrame(context, jobs);
    assert.equal(doll.GetRunningJob("bodyCutMask").status, TriRenderJob.Status.RJ_IN_PROGRESS, "a new job, built from the doll's layers");
    assert.ok(jobs.once.includes(doll.GetRunningJob("bodyCutMask")));
    assert.equal(al.GetDrawCount(), draws, "nothing drawn into a released target");

    // The device tick recreates it blank, which marks it again; the waiting job composes it, and that clears the mark.
    for (let i = 0; i < 64 && target.GetRenderTarget() === null; i++) TriDevice.resources._PreparePendingResources();
    const recreated = target.GetRenderTarget();
    assert.ok(recreated && recreated.IsValid() && recreated !== surface);
    assert.ok(doll.marked.has("bodyCutMask"));
    await RenderUntilDone(context, jobs);
    doll.Update(0);
    assert.equal(jobs.once.length, 0, "the recreation's mark was cleared by the composition that followed it");
    assert.equal(recorded.get("bodyCutMask").job.status, TriRenderJob.Status.RJ_DONE);
    assert.equal(doll.GetRunningJob("bodyCutMask"), null, "the doll keeps no job that has run");
    assert.ok(al.GetDrawCount() > draws, "the recreated target was drawn into");
    assert.equal(doll.marked.size, 0);
});

/** A bare doll composing the base layers in flat colours (the shipped compositing effects, dynamic textures), drawn. */
async function FlatComposed(t, generic, context, jobs, editorMode)
{
    const flat = { DiffuseMap: "dynamic:/color/0.5,0.5,0.5,1", NormalMap: "dynamic:/color/0.5,0.5,1,1", SpecularMap: "dynamic:/color/0,0,0,1" };
    const layers = CjsAvatarSources.getBaseLayers({ targets: generic.targetOrder, foundation: { head: flat, body: flat, eyes: flat } });
    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    doll.SetEditorMode(editorMode);
    CjsAvatarCompositor.compose(doll, generic, layers, [], new Set(Outputs(generic).keys()));

    // One area binding each output the binding table names, as a build binds them (CjsAvatarBuildLayer.bind).
    const resources = [];
    for (const name of new Set(generic.outputBindings.map(row => row.output)))
    {
        if (doll.GetTarget(name) === null) continue;
        const parameter = new TriTextureParameter();
        parameter.SetResource(doll.GetTarget(name));
        resources.push(parameter);
    }
    doll.consumers.set("areas", [ { resources, effectResource: null, effectFilePath: "", options: [] } ]);

    TriDevice.resources._PreparePendingResources();
    doll.Update(0);
    await RenderUntilDone(context, jobs);
    return doll;
}

test("outside editor mode a drawn composition is released: its layers, their effects and what it was composed with go, the bound targets stay and one nothing binds goes", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { generic } = await Catalogue(t);
    const { context, jobs } = Setup(t);
    const doll = await FlatComposed(t, generic, context, jobs, false);
    const effects = doll.layers.map(entry => entry.effect), targets = doll.targets.slice();
    // The render jobs let go of each job once it ran (Tr2RenderJobs.cpp:47-69); the job is still a device resource.
    const ran = doll._runningJobs.slice();
    assert.ok(ran.length > 0 && jobs.once.length === 0 && ran.every(Registered));
    assert.ok(effects.length > 0 && doll.IsComposed(), "composed, and kept until the next update");
    assert.ok(ran.every(job => job.IsDestructed() && !Registered(job)), "the doll, their last holder, ends the jobs that ran");

    doll.Update(0);
    assert.equal(doll.layers.length, 0, "the layers go");
    assert.ok(effects.every(effect => effect.IsDestructed()), "their effects end, and with them what they read");
    assert.equal(doll.GetComposedOutputs().size, 0);
    assert.equal(doll.GetCompositionGeneric(), null);
    const bound = new Set(generic.outputBindings.map(row => row.output));
    const kept = targets.filter(texture => bound.has(texture.name)), released = targets.filter(texture => !bound.has(texture.name));
    assert.deepEqual(released.map(texture => texture.name).sort(), [ "skinBody", "skinHead" ], "the skin only the diffuse outputs read");
    assert.deepEqual(doll.targets, kept, "the bound targets stay");
    assert.ok(kept.every(texture => texture.wrappedRenderTarget !== null));
    assert.ok(released.every(texture => texture.wrappedRenderTarget === null), "the released ones are disposed");
});

test("a composition released before its jobs run disables and ends them; the render jobs drop them at their next run", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { generic } = await Catalogue(t);
    const { context, jobs } = Setup(t);
    const flat = { DiffuseMap: "dynamic:/color/0.5,0.5,0.5,1", NormalMap: "dynamic:/color/0.5,0.5,1,1", SpecularMap: "dynamic:/color/0,0,0,1" };
    const layers = CjsAvatarSources.getBaseLayers({ targets: generic.targetOrder, foundation: { head: flat, body: flat, eyes: flat } });
    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    CjsAvatarCompositor.compose(doll, generic, layers, [], new Set(Outputs(generic).keys()));
    TriDevice.resources._PreparePendingResources();
    doll.Update(0);
    const scheduled = jobs.once.slice();
    assert.ok(scheduled.length > 0, "the jobs wait in the render jobs");

    doll.ReleaseComposition();
    assert.ok(scheduled.every(job => !job.enabled && job.IsDestructed()), "released, they are disabled and ended");
    RenderFrame(context, jobs);
    assert.equal(jobs.once.length, 0, "the render jobs drop them, running no step");
    assert.equal(doll._runningJobs.length, 0, "the doll keeps none of them");
});

test("in editor mode the composition stays; turning editor mode off releases it at the next update", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { generic } = await Catalogue(t);
    const { context, jobs } = Setup(t);
    const doll = await FlatComposed(t, generic, context, jobs, true);
    const layers = doll.layers.length, outputs = doll.GetComposedOutputs().size;

    doll.Update(0);
    doll.Update(0);
    assert.ok(layers > 0 && doll.layers.length === layers && doll.GetComposedOutputs().size === outputs, "kept while edited");

    doll.SetEditorMode(false);
    doll.Update(0);
    assert.equal(doll.layers.length, 0);
    assert.equal(doll.GetComposedOutputs().size, 0);
});

test("a released composition's targets are exempt from the idle sweep; one the device recreates blank anyway is logged once and not marked", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { generic } = await Catalogue(t);
    const { context, jobs, at } = Setup(t);
    const doll = await FlatComposed(t, generic, context, jobs, false);
    doll.Update(0);
    assert.equal(doll.GetComposedOutputs().size, 0, "released");
    const errors = CaptureErrors(t);

    // Nothing asks for the doll's targets, as for a hidden avatar: the idle sweep passes them over, as they hold the only
    // copy of their pixels. Asking a target would renew it, so the registry is read instead.
    const target = doll.GetTarget("bodyCutMask").wrappedRenderTarget;
    assert.equal(target._neverPurge, true);
    at(CjsTriDeviceResources.resourceIdleRule + 1);
    TriDevice.resources.PurgeInactive();
    assert.ok(TriDevice.resources.GetResourcesRegistered().includes(target), "the sweep keeps the target");
    doll.Update(0);
    assert.equal(doll.marked.size, 0);
    assert.deepEqual(errors, [], "nothing logged");

    // A target the device loses anyway (a device loss): the device tick recreates it blank, which marks its output, and
    // nothing can compose it again.
    target._neverPurge = false;
    at(2 * CjsTriDeviceResources.resourceIdleRule + 2);
    TriDevice.resources.PurgeInactive();
    for (let i = 0; i < 64 && target.GetRenderTarget() === null; i++) TriDevice.resources._PreparePendingResources();
    doll.Update(0);
    assert.equal(doll.marked.size, 0, "nothing is marked: nothing could compose it");
    assert.equal(doll.IsComposed(), true, "an update can still go in");
    assert.equal(errors.filter(line => line.includes("bodyCutMask") && line.includes("released")).length, 1, "logged once: " + errors.join(" | "));
});

test("a job waits while a layer's device program links, and composes once it is good", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { generic } = await Catalogue(t);
    const { device, context, al, jobs } = Setup(t);
    const errors = CaptureErrors(t);

    // Every stub program answers not good until `linked` is set, as a WebGL2 program does while
    // KHR_parallel_shader_compile links it (`Tr2ShaderProgramALWebgl2.IsGood`).
    let linked = false;
    const IsGood = Tr2ShaderProgramALStub.prototype.IsGood;
    t.mock.method(Tr2ShaderProgramALStub.prototype, "IsGood", function () { return linked && IsGood.call(this); });

    const flat = { DiffuseMap: "dynamic:/color/0.5,0.5,0.5,1", NormalMap: "dynamic:/color/0.5,0.5,1,1", SpecularMap: "dynamic:/color/0,0,0,1" };
    const layers = CjsAvatarSources.getBaseLayers({ targets: generic.targetOrder, foundation: { head: flat, body: flat, eyes: flat } });
    const doll = new CjsAvatarDoll(), recorded = RecordJobs(t, doll);
    t.after(() => doll.Destruct());
    CjsAvatarCompositor.compose(doll, generic, layers, [], new Set(Outputs(generic).keys()));
    TriDevice.resources._PreparePendingResources();
    doll.Update(0);
    const draws = al.GetDrawCount();

    // Frames until every layer's effect and textures are good, then one more: the jobs wait on the programs alone.
    for (let i = 0; i < 6000 && doll.layers.some(entry => CjsAvatarStepComposeInputs.getFailed(entry) !== ""); i++)
    {
        RenderFrame(context, jobs);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.layers.some(entry => CjsAvatarStepComposeInputs.getFailed(entry) !== ""), false, "every input is good");
    RenderFrame(context, jobs);
    // An output with no layers (this doll is handed none for the parts' outputs) has no program to wait for.
    const drawing = [ ...doll.GetComposedOutputs().keys() ].filter(name => Prepared(doll, name).layers.length > 0);
    assert.ok(drawing.length > 0);
    for (const name of drawing)
    {
        assert.equal(doll.GetRunningJob(name).status, TriRenderJob.Status.RJ_IN_PROGRESS, name + " waits");
        assert.ok(jobs.once.includes(doll.GetRunningJob(name)), name + " stays in the render jobs");
    }
    assert.equal(al.GetDrawCount(), draws, "nothing drawn while a program links");

    // The programs link: every output composes, with every layer drawn.
    linked = true;
    await RenderUntilDone(context, jobs);
    for (const [ name, { job } ] of recorded) assert.equal(job.status, TriRenderJob.Status.RJ_DONE, name + " composed");
    const all = [ ...doll.GetComposedOutputs().keys() ].flatMap(name => Prepared(doll, name).layers);
    assert.equal(all.filter(entry => !entry.steps[2].enabled).length, 0, "no layer left out");
    assert.equal(al.GetDrawCount() - draws, all.reduce((sum, entry) => sum + entry.effect.GetShaderStateInterface().GetPassCount(0), 0), "one draw per pass of each layer");
    assert.equal(errors.filter(line => line.includes("left out")).length, 0, errors.join(" | "));
    assert.equal(doll.marked.size, 0);
});

test("a tattoo's job waits for the head geometry its bake draws, and bakes once it is good", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { mgr, generic } = await Catalogue(t);
    const { context, jobs } = Setup(t);
    const { layers } = await Character(mgr, generic, "female");
    const doll = Doll(layers), recorded = RecordJobs(t, doll);
    t.after(() => doll.Destruct());
    CjsAvatarCompositor.compose(doll, generic, layers, [ "meshShape" ], new Set(Outputs(generic).keys()));
    TriDevice.resources._PreparePendingResources();
    doll.Update(0);

    // The head mesh's geometry is good only after the job's inputs are: the bake must not run before it.
    const tattoo = doll.layers.find(entry => entry.layer.bake !== null);
    assert.ok(tattoo !== undefined, "the character has a tattoo");
    let good = false;
    const geometry = { IsGood: () => good, GetPath: () => "res:/head.gr2" };
    tattoo.bake.model = { GetMeshes: () => [ { name: "meshShape", GetGeometryResource: () => geometry } ] };
    t.after(() => { tattoo.bake.model = null; });
    let baked = 0;
    t.mock.method(CjsAvatarTattooBake.prototype, "Execute", function () { baked++; return TriRenderStep.Result.RS_OK; });

    // Frames until every layer's effect and textures are good, then one more: the job waits on the head geometry alone.
    for (let i = 0; i < 6000 && doll.layers.some(entry => CjsAvatarStepComposeInputs.getFailed(entry) !== ""); i++)
    {
        RenderFrame(context, jobs);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    RenderFrame(context, jobs);
    assert.equal(doll.GetRunningJob(tattoo.output).status, TriRenderJob.Status.RJ_IN_PROGRESS, "the tattoo's output waits");
    assert.equal(baked, 0, "nothing baked before the head geometry is good");

    // The geometry is good: the job bakes and composes.
    good = true;
    await RenderUntilDone(context, jobs);
    assert.equal(recorded.get(tattoo.output).job.status, TriRenderJob.Status.RJ_DONE, "the tattoo's output composed");
    assert.ok(baked > 0, "the bake ran once the head geometry is good");
});

test("the composed outputs' draw lists: cut masks, clears, draw order, sizes, mips, blending, eyes, gloss and tattoo rebakes",{ skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { mgr, generic } = await Catalogue(t);
    const outputs = Outputs(generic);
    const { device } = Setup(t);
    const { layers } = await Character(mgr, generic, "female");
    const doll = Doll(layers), recorded = RecordJobs(t, doll);
    t.after(() => doll.Destruct());
    CjsAvatarCompositor.compose(doll, generic, layers, [ "meshShape" ], new Set(Outputs(generic).keys()));
    TriDevice.resources._PreparePendingResources();
    // The update builds each output's job, and with it each layer's steps.
    doll.Update(0);

    // The body cut mask is its own output, on a white base drawn opaque.
    const cut = Prepared(doll, "bodyCutMask").layers[0];
    assert.equal(cut.layer.textures.texture, "dynamic:/color/1,1,1,1");
    assert.equal(cut.steps[1].renderingMode, RenderingMode.RM_OPAQUE);

    // A garment's coverage clears draw before its normal and specular.
    for (const name of [ "surfaceBodyNormal", "surfaceBodySpecular" ])
    {
        const operations = Prepared(doll, name).layers.map(entry => entry.layer.operation);
        const clear = operations.indexOf("CoverageClear");
        assert.ok(clear > 0, name + " clears under a garment's coverage");
        assert.ok(operations.slice(clear + 1).length > 0, name + " draws the garment after its clear");
    }

    // Within a garment, a normal (n or mn) draws before its twist normal (tn).
    const normal = Prepared(doll, "surfaceBodyNormal").layers.map(entry => entry.layer.operation);
    t.diagnostic("surfaceBodyNormal draws " + normal.join(", "));
    if (normal.includes("Twist")) assert.ok(normal.lastIndexOf("Twist") > normal.findIndex(value => value === "Simple" || value === "MaskedNormal"));

    // Every output a mesh samples at a distance has a full chain generated after its draws.
    // 8-bit RGBA; body 2048 square, head 2048x1024.
    for (const [ name, output ] of outputs)
    {
        const target = doll.GetTarget(name).wrappedRenderTarget;
        if (output.mips) assert.equal(recorded.get(name).steps.at(-1).renderTarget, target);
        if (output.region === "body") assert.deepEqual([ target.GetWidth(), target.GetHeight() ], [ 2048, 2048 ]);
        if (output.region === "head") assert.deepEqual([ target.GetWidth(), target.GetHeight() ], [ 2048, 1024 ]);
        assert.ok([ PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM ].includes(target.GetFormat()));
    }

    // Every layer over a base draws under RM_ALPHA_ADDITIVE, whose standard states write RGB only
    // (Tr2EffectStateManager's standard state table), save the eyes' normal and specular, copied with all four channels.
    for (const name of outputs.keys())
    {
        for (const entry of Prepared(doll, name).layers.slice(1))
        {
            const expected = entry.layer.operation.startsWith("Copy") ? RenderingMode.RM_OPAQUE : RenderingMode.RM_ALPHA_ADDITIVE;
            assert.equal(entry.steps[1].renderingMode, expected, name + " " + entry.layer.operation);
        }
    }

    // Target sizes do not depend on how many characters there are.
    const second = new CjsAvatarDoll();
    t.after(() => second.Destruct());
    CjsAvatarCompositor.compose(second, generic, layers, [ "meshShape" ], new Set(Outputs(generic).keys()));
    for (const name of outputs.keys())
    {
        const a = doll.GetTarget(name).wrappedRenderTarget, b = second.GetTarget(name).wrappedRenderTarget;
        assert.deepEqual([ a.GetWidth(), a.GetHeight() ], [ b.GetWidth(), b.GetHeight() ]);
        assert.notEqual(a, b, "each doll has its own targets");
    }

    // The eyes draw into the eyes outputs; their normal and specular are copied (the normal as a normal).
    const eyes = layers.filter(layer => layer.target === "EYES" && layer.region === "eyes");
    assert.ok(eyes.some(layer => layer.channel === "NormalMap" && layer.operation === "CopyNormal"));
    assert.ok(eyes.some(layer => layer.channel === "SpecularMap" && layer.operation === "Copy"));

    // Each layer's viewport is its region texture's own cutout (checked per layer in the composition test).

    // A lipstick's gloss pass writes each area's specular W into Color1.
    const gloss = Prepared(doll, "surfaceHeadSpecular").layers.find(entry => entry.layer.operation === "BlitIntoAlphaWithZones");
    assert.ok(gloss !== undefined, "the lipstick draws its gloss");
    {
        const colours = gloss.layer.colours, value = gloss.effect.GetParameterByName("Color1").value;
        for (let i = 0; i < 3; i++) assert.equal(value[i], colours[i] === null ? 0 : Math.fround(colours[i][3]));
    }

    // A tattoo bakes again when the head geometry its bake draws is good again.
    const tattoo = doll.layers.find(entry => entry.layer.bake !== null);
    assert.ok(tattoo !== undefined, "the character has a tattoo");
    {
        const geometry = { IsGood: () => true, GetPath: () => "res:/head.gr2" };
        const model = tattoo.bake.model;
        tattoo.bake.model = { GetMeshes: () => [ { name: "meshShape", GetGeometryResource: () => geometry } ] };
        doll.marked.clear();
        doll.RebuildCachedData(geometry);
        assert.ok(doll.marked.has(tattoo.output), "the tattoo's output is marked");
        tattoo.bake.model = model;
    }
});
