// The doll's compressed outputs (CjsAvatarDollPublisher.Compress). Outside editor mode, once the doll releases its
// composition, each composed output with a compression role is read back (Tr2HostBitmap::CopyFromRenderTarget) and
// compressed (Tr2HostBitmap::Compress) in the format its role chooses against the device's allowed formats
// (TriTextureRes.chooseLoadCompression); the compressed texture takes the target's place once it is made and the target
// is released, and an output only other outputs read has its target released with the composition. On Carbon's stub
// backend this proves the flow, not pixels: the formats by role, the swap, the release, a recompose putting the output
// back on a target, an abort, the switches and the teardown; one compression in flight across the library, so a
// dozen characters released together put one encode at a time on the callback manager's workers, which loads share.
import test, { after } from "node:test";
import { Worker } from "node:worker_threads";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarDataGeneric, CjsAvatarDataOutput, CjsAvatarDoll, CjsAvatarDollPublisher } from "../../../npm/dist/character/index.js";
import { BlueResMan, MotherLode, blue } from "../../../npm/dist/blue/index.js";
import {
    Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriTextureParameter, TriTextureRes, trinity
} from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat } from "../../../npm/dist/trinityal/consts/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { BCN_CALLBACK_MODULES } from "../../../npm/dist/resource/codecs/bcn/index.js";
import { BeCallbackMan } from "../../../npm/dist/blue/services/BlueCallbackMan.js";
import "../../support/frameLoop.js";

const SECOND = 10000000;

// The encode runs on BeCallbackMan, started once for this file as the library starts it: the codec's callback module
// registered, one worker thread, the generic worker entry served by a Node thread.
BeCallbackMan.RegisterCallbackModule("dds.compress", BCN_CALLBACK_MODULES["dds.compress"]);
BeCallbackMan.SetThreadCount(1);
BeCallbackMan.SetWorkerModule("callback-man-thread.mjs").SetWorkerFactory(() =>
{
    const thread = new Worker(new URL("../../resource/fixtures/callback-man-thread.mjs", import.meta.url));
    const listeners = new Map();
    return {
        postMessage: (message, transfer) => thread.postMessage(message, transfer),
        terminate() { void thread.terminate(); },
        addEventListener(type, callback)
        {
            const fn = value => callback(type === "message" ? { data: value } : { error: value, message: String(value) });
            listeners.set(type, fn);
            thread.on(type, fn);
        },
        removeEventListener(type) { thread.off(type, listeners.get(type)); listeners.delete(type); }
    };
}).Start(true);
after(() => BeCallbackMan.Stop());

/**
 * Carbon's stub backend on the main-thread context, a device holding one `Tr2RenderJobs` as `trinity.device`, a fresh
 * resource manager as `blue.resMan`, and BC3, BC4 and BC7 allowed on it, or the formats given.
 */
function Setup(t, formats = [ "bc3-rgba-unorm", "bc4-r-unorm", "bc7-rgba-unorm" ])
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device, previousResMan = blue.resMan;
    const previousCompress = TriTextureRes.compressUncompressedTextures;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();

    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);

    const jobs = new Tr2RenderJobs();
    const device = new TriDevice();
    device.SetRenderJobs(jobs);
    trinity.device = device;
    blue.resMan = new BlueResMan({ motherLode: new MotherLode(), autoPurgePolicy: false, source: { Read: () => null } });
    const releasePolicy = TriTextureRes.configureLoadCompression(blue.resMan, { texture2D: formats, texture3D: [], unaligned: false });
    TriTextureRes.compressUncompressedTextures = true;

    t.after(() =>
    {
        CjsAvatarDollPublisher.compressQueue.length = 0;
        CjsAvatarDollPublisher.compressing = false;
        releasePolicy();
        TriTextureRes.compressUncompressedTextures = previousCompress;
        blue.resMan = previousResMan;
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return { context, jobs };
}

/** A texture parameter of a name, bound to a texture. */
function Parameter(name, texture)
{
    const parameter = new TriTextureParameter();
    parameter.name = name;
    parameter.SetResource(texture);
    return parameter;
}

/** The outputs: name, mips, compression role, and the parameter that binds it ("" for none: read by others only). */
const OUTPUTS = [
    [ "colour", true, "colour", "DiffuseMap" ],
    [ "normal", true, "pack", "NormalMap" ],
    [ "cut", true, "mask", "CutMaskMap" ],
    [ "skin", false, "", "" ]
];

/**
 * Gives the doll a composition of the outputs, each 8x8 with no layers, creating each target it lacks, and marks
 * them to compose.
 */
function Compose(doll)
{
    const rows = new Map();
    for (const [ name, mips, role ] of OUTPUTS)
    {
        if (doll.GetTarget(name) === null) doll.SetTarget(name, CjsAvatarCompositor.createTarget(8, 8, mips));
        const output = new CjsAvatarDataOutput();
        output.name = name;
        output.mips = mips;
        output.compressRole = role;
        output.size[0] = output.size[1] = 8;
        rows.set(name, output);
    }
    doll.SetComposition(new CjsAvatarDataGeneric(), rows);
    for (const name of rows.keys()) doll.MarkOutput(name);
}

/**
 * A doll outside editor mode with the outputs composed, and one consumer effect whose parameters bind the three bound
 * outputs. The doll is made with `characterPublishSrgb` as `publish` says (off by default).
 */
function Doll(publish = false)
{
    const previous = CjsAvatarDollPublisher.characterPublishSrgb;
    CjsAvatarDollPublisher.characterPublishSrgb = publish;
    const doll = new CjsAvatarDoll();
    CjsAvatarDollPublisher.characterPublishSrgb = previous;
    Compose(doll);

    const parameters = {};
    for (const [ name, , , parameter ] of OUTPUTS) if (parameter !== "") parameters[name] = Parameter(parameter, doll.GetTarget(name));
    doll.consumers.set("areas", [ { resources: Object.values(parameters), effectResource: null, effectFilePath: "", options: [] } ]);
    return { doll, parameters };
}

/** One frame: the doll's update, then the device tick and the render jobs (`TriDevice.Render`). */
function Frame(doll, context, jobs)
{
    doll.Update(0);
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

/** Lets the library's queued compressions start and settle, and each doll's readbacks and encodes with them. */
async function Settle(...dolls)
{
    for (let i = 0; i < 2000; i++)
    {
        let pending = CjsAvatarDollPublisher.compressing || CjsAvatarDollPublisher.compressQueue.length > 0;
        for (const doll of dolls) for (const compressing of doll._publisher._compressing.values()) if (!compressing.done) pending = true;
        if (!pending) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the compressions did not settle");
}

/** The error lines logged while a test runs. */
function CaptureErrors(t)
{
    const lines = [];
    const sink = (channel, type, userData, message) => { lines.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    return lines;
}

test("outside editor mode each output with a role is compressed in its role's format and swapped in, its target released; an output nothing binds goes with the composition", async t =>
{
    const { context, jobs } = Setup(t);
    const errors = CaptureErrors(t);
    const { doll, parameters } = Doll();
    const targets = { colour: doll.GetTarget("colour"), normal: doll.GetTarget("normal"), cut: doll.GetTarget("cut") };

    Frame(doll, context, jobs);
    Frame(doll, context, jobs);
    assert.equal(doll.GetComposedOutputs().size, 0, "the composition is released once it is drawn");
    assert.equal(doll.GetTarget("skin"), null, "the output only others read goes with it");
    assert.equal(doll._publisher._compressing.size, 1, "one output is being compressed");
    assert.equal(CjsAvatarDollPublisher.compressQueue.length, 2, "the other two wait in the library's queue");
    assert.equal(parameters.colour.resource, targets.colour, "the target stays bound until the compressed texture is made");

    await Settle(doll);
    Frame(doll, context, jobs);

    const formats = { normal: PixelFormat.PIXEL_FORMAT_BC7_UNORM, cut: PixelFormat.PIXEL_FORMAT_BC4_UNORM };
    for (const name of [ "colour", "normal", "cut" ])
    {
        const compressed = doll.GetCompressedTarget(name);
        assert.notEqual(compressed, null, name);
        assert.equal(parameters[name].resource, compressed, name + " binds the compressed texture");
        assert.equal(doll.GetTarget(name), null, name + "'s target is released");
        assert.equal(targets[name].wrappedRenderTarget, null, name + "'s render target is disposed");
        assert.equal(compressed.GetPath(), "");
        assert.equal(compressed.GetWidth(), 8);
        assert.equal(compressed.GetMipLevelCount(), 4, name + " keeps its mips");
        if (name in formats) assert.equal(compressed.format, formats[name], name);
    }
    // The stub reads back zeros, alpha included: colour with alpha takes BC3.
    assert.equal(doll.GetCompressedTarget("colour").format, PixelFormat.PIXEL_FORMAT_BC3_UNORM);
    assert.deepEqual(new Set(blue.resMan.notify.GetByOwner(doll).map(link => link.resource)), new Set(doll._publisher.compressedTargets), "each is linked to the doll");
    assert.deepEqual(errors, []);

    // Settled: later frames compress nothing again.
    Frame(doll, context, jobs);
    assert.equal(doll._publisher._compressing.size, 0);
});

test("a later composition composes the output into a new target, which takes the compressed texture's place once composed", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, parameters } = Doll();
    Frame(doll, context, jobs);
    Frame(doll, context, jobs);
    await Settle(doll);
    Frame(doll, context, jobs);
    const compressed = doll.GetCompressedTarget("normal");

    // An edit: the doll is edited and composes again.
    doll.SetEditorMode(true);
    Compose(doll);
    const target = doll.GetTarget("normal");
    assert.notEqual(target, null);
    assert.equal(parameters.normal.resource, compressed, "the drawn areas keep the compressed texture until the output is composed");

    Frame(doll, context, jobs);
    assert.equal(parameters.normal.resource, compressed, "still composing");
    Frame(doll, context, jobs);
    assert.equal(parameters.normal.resource, target, "composed: the target takes its place");
    assert.equal(doll.GetCompressedTarget("normal"), null);
    assert.equal(compressed.GetBitmap(), null, "the compressed texture is shut down");
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll), []);
});

test("a recompose aborts a compression being made, which is dropped without a log", async t =>
{
    const { context, jobs } = Setup(t);
    const errors = CaptureErrors(t);
    const { doll, parameters } = Doll();
    Frame(doll, context, jobs);
    Frame(doll, context, jobs);
    const compressing = doll._publisher._compressing.get("colour");
    assert.notEqual(compressing, undefined);

    doll.SetEditorMode(true);
    Compose(doll);
    assert.equal(compressing.controller.signal.aborted, true);

    await Settle(doll);
    Frame(doll, context, jobs);
    assert.equal(doll.GetCompressedTarget("colour"), null, "the stale result is dropped");
    assert.equal(parameters.colour.resource, doll.GetTarget("colour"));
    assert.deepEqual(errors, []);
});

test("nothing is compressed in editor mode, with characterPublishSrgb on, with compression off, or with no format allowed", async t =>
{
    for (const [ label, editor, publish, enabled, formats ] of [
        [ "editor mode", true, false, true, undefined ],
        [ "sRGB copies", false, true, true, undefined ],
        [ "compression off", false, false, false, undefined ],
        [ "no format", false, false, true, [] ]
    ])
    {
        await t.test(label, async t =>
        {
            const { context, jobs } = Setup(t, formats);
            TriTextureRes.compressUncompressedTextures = enabled;
            const { doll, parameters } = Doll(publish);
            doll.SetEditorMode(editor);
            Frame(doll, context, jobs);
            Frame(doll, context, jobs);
            await Settle(doll);
            Frame(doll, context, jobs);
            assert.equal(doll._publisher.compressedTargets.length, 0);
            assert.equal(parameters.colour.resource, doll.GetTarget("colour"));
            assert.notEqual(doll.GetTarget("colour"), null);
        });
    }
});

test("one compression is in flight across the library: two dolls released together submit one encode at a time, and all their outputs compress", async t =>
{
    const { context, jobs } = Setup(t);
    let inFlight = 0, most = 0;
    const submit = BeCallbackMan.Add__Name.bind(BeCallbackMan);
    t.mock.method(BeCallbackMan, "Add__Name", async (name, ...rest) =>
    {
        if (name !== "dds.compress") return submit(name, ...rest);
        most = Math.max(most, ++inFlight);
        try { return await submit(name, ...rest); }
        finally { inFlight--; }
    });
    const a = Doll(), b = Doll();
    for (let i = 0; i < 2; i++)
    {
        Frame(a.doll, context, jobs);
        Frame(b.doll, context, jobs);
    }
    assert.equal(a.doll._publisher._compressing.size + b.doll._publisher._compressing.size, 1, "one compression across both dolls");
    assert.equal(CjsAvatarDollPublisher.compressQueue.length, 5, "the rest queued");

    await Settle(a.doll, b.doll);
    Frame(a.doll, context, jobs);
    Frame(b.doll, context, jobs);
    assert.equal(most, 1, "never more than one encode submitted at a time");
    assert.equal(a.doll._publisher.compressedTargets.length + b.doll._publisher.compressedTargets.length, 6, "all six outputs compressed");
});

test("a released doll keeps its compressed textures when their links expire, as nothing could compose them again: re-linked, bound, nothing logged", async t =>
{
    const { context, jobs } = Setup(t);
    const errors = CaptureErrors(t);
    const { doll, parameters } = Doll();
    Frame(doll, context, jobs);
    Frame(doll, context, jobs);
    await Settle(doll);
    Frame(doll, context, jobs);
    const compressed = doll._publisher.compressedTargets.slice();
    assert.equal(compressed.length, 3);

    // A hidden avatar renews nothing: every link expires.
    blue.resMan.linkExpirySeconds = 1;
    blue.resMan.notify.Update(Number.MAX_SAFE_INTEGER);

    assert.deepEqual(doll._publisher.compressedTargets, compressed, "every compressed texture is kept");
    for (const texture of compressed) assert.notEqual(texture.GetBitmap(), null, texture.name + " keeps its pixels");
    for (const name of [ "colour", "normal", "cut" ]) assert.equal(parameters[name].resource, doll.GetCompressedTarget(name), name + " stays bound");
    assert.deepEqual(new Set(blue.resMan.notify.GetByOwner(doll).map(link => link.resource)), new Set(compressed), "linked to the doll again");
    assert.deepEqual(errors, []);
});

test("Destruct releases the compressed textures", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll } = Doll();
    Frame(doll, context, jobs);
    Frame(doll, context, jobs);
    await Settle(doll);
    Frame(doll, context, jobs);
    const publisher = doll._publisher, compressed = publisher.compressedTargets.slice();
    assert.equal(compressed.length, 3);

    doll.Destruct();
    assert.equal(publisher.compressedTargets.length, 0);
    for (const texture of compressed) assert.equal(texture.GetBitmap(), null);
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll), []);
});
