import assert from "node:assert/strict";
import test, { after } from "node:test";
import { Worker } from "node:worker_threads";
import { Backend, cjs, CjsWebGLProbe, Tr2PlatformInfo, Tr2VideoAdapter } from "../../../npm/dist/core/index.js";
import { CjsLibraryBackendWebgpu } from "../../../npm/dist/core/CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackendWebgl } from "../../../npm/dist/core/CjsLibraryBackendWebgl.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { BlueResManQueue } from "../../../npm/dist/blue/interfaces/IBlueResMan.js";
import { blue, BlueResMan, BluePaths } from "../../../npm/dist/blue/index.js";
import { BeCallbackMan } from "../../../npm/dist/blue/services/BlueCallbackMan.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { HoldFrameLoop } from "../../support/frameLoop.js";
import { freshOS } from "../../support/freshOS.js";

const proof = () => ({ sample: { status: "proven" }, filter: { status: "proven" }, texture3D: { status: "unproven" } });
const proofs = () => Object.fromEntries(["bc1-rgba-unorm", "bc1-rgba-unorm-srgb", "bc3-rgba-unorm", "bc4-r-unorm", "bc5-rg-unorm"].map(name => [name, proof()]));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

function packet(format = 28)
{
    const data = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([45, 100, 200, 255], i);
    return { description: { type: 2, format, width: 8, height: 8, depth: 1, mipCount: 1, arraySize: 1 }, data };
}

// Only transport is adapted: CjsLibrary registers the real modules before Blue starts BeCallbackMan.
let terminated = 0;
BeCallbackMan.SetWorkerFactory(() => {
    const thread = new Worker(new URL("../../resource/fixtures/callback-man-thread.mjs", import.meta.url));
    const listeners = new Map();
    return {
        postMessage: (message, transfer) => thread.postMessage(message, transfer),
        terminate() { terminated++; void thread.terminate(); },
        addEventListener(type, callback) {
            const listener = value => callback(type === "message" ? { data: value } : { error: value, message: String(value) });
            listeners.set(type, listener); thread.on(type, listener);
        },
        removeEventListener(type) { thread.off(type, listeners.get(type)); listeners.delete(type); }
    };
});
after(() => BeCallbackMan.Stop());

async function startup(t, { formatProofs = proofs(), features = ["texture-compression-bc"], settings = {}, source = packet(), initialize = true, backend = Backend.WEBGPU } = {})
{
    const adapter = Object.assign(new Tr2VideoAdapter(), { features, enabledFeatures: features, formatProofs });
    t.mock.method(Tr2PlatformInfo, "Detect", async () => new Tr2PlatformInfo({ backend, adapter: backend === Backend.WEBGPU ? adapter : null,
        webgl: backend === Backend.WEBGL2 ? new CjsWebGLProbe({ available:true, formatProofs,
            limits:{MAX_VERTEX_TEXTURE_IMAGE_UNITS:16,MAX_TEXTURE_IMAGE_UNITS:16} }) : null }));
    const canvas = {};
    // Realization is the backend classes'; here each gives a stand-in AL and the device's enabled features.
    for (const Owner of [ CjsLibraryBackendWebgpu, CjsLibraryBackendWebgl ])
    {
        t.mock.method(Owner, "create", target =>
        {
            target.name = Owner === CjsLibraryBackendWebgpu ? Backend.WEBGPU : Backend.WEBGL2;
            // The stub AL stands in for the browser's: Trinity starts on it.
            target.al = new Tr2RenderContextALStub();
            target.al.CreateDevice({ mode: { width: 1, height: 1 } });
            return Owner === CjsLibraryBackendWebgpu ? { enabledFeatures: [...features].sort(), limits: {} } : {};
        });
        t.mock.method(Owner, "getEffectConfiguration", () => ({}));
    }
    // DDS DX10 fixture: uncompressed RGBA8, one 8x8 2D image.
    const bytes = new Uint8Array(148 + source.data.length), header = new DataView(bytes.buffer);
    for (const [offset, value] of [[0,0x20534444],[4,124],[8,0x100f],[12,8],[16,8],[20,32],[28,1],
        [76,32],[80,4],[84,0x30315844],[108,0x1000],[128,source.description.format],[132,3],[140,1]])
        header.setUint32(offset, value, true);
    bytes.set(source.data,148);
    const owners = { resMan: new BlueResMan(), paths: new BluePaths(), os: freshOS() };
    const library = cjs;
    const sections = { preference: [backend], backends: { webgpu: { device: { requiredFeatures: features } } },
        resMan: { source: { Read: () => bytes } } };
    // Each start of the library in this test, the restarts included, takes this test's library and settings.
    const start = library.Initialize;
    t.mock.method(library, "Initialize", function({ library: given = {}, ...more } = {})
    {
        return start.call(this, { ...settings, callbackManThreadCount: 1, ...more, library: { ...sections, ...given } });
    });
    const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os };
    Object.assign(blue, { resMan: owners.resMan, paths: owners.paths, os: owners.os });
    t.after(async () =>
    {
        await library.Shutdown();
        Object.assign(blue, previous);
    });
    if (initialize) {
        await library.Initialize({ library: { canvas } });
        assert.equal(owners.resMan.GetExtensionRoute("dds").Handler, TriTextureRes);
    }
    return { library, owners };
}

test("registered texture loading runs the real callback job and publishes compressed bytes and diagnostic", async t => {
    const { owners } = await startup(t);
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const texture = await owners.resMan.FetchResource("res:/colour.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 71);
    assert.equal(texture.GetBitmap().GetRawData().length, 32);
    assert.equal(texture.compression.outcome, "compressed");
    assert.equal(texture.compression.requested, true);
    assert.deepEqual(jobs.mock.calls.map(call => call.arguments[0]), ["dds.compress"]);
    assert.equal(jobs.mock.calls[0].arguments[1].format, 5);
    assert.equal(terminated, 0);
    texture.compression.allowed.texture2D.length = 0;
    const later = await owners.resMan.FetchResource("res:/later.dds", { textureRole: "colour" });
    assert.equal(later.compression.outcome, "compressed", "published diagnostics do not mutate installed evidence");
    const same = await owners.resMan.FetchResource("res:/colour.dds", { textureRole: "data", reload: true });
    assert.equal(same, texture);
    assert.equal(same.compression.role, "colour", "a handle retains its original promised output on reload");
});

test("unknown roles, failed filter proof, unproven 3D and partial edges never enqueue encoding", async t => {
    const formatProofs = proofs(); formatProofs["bc1-rgba-unorm"].filter.status = "failed";
    const { owners } = await startup(t, { formatProofs });
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const unknown = await owners.resMan.FetchResource("res:/unknown.dds");
    assert.equal(unknown.compression.reason, "unknown-texture-role");
    const failed = await owners.resMan.FetchResource("res:/failed.dds", { textureRole: "colour" });
    assert.equal(failed.compression.reason, "bc1-rgba-unorm:not-allowed");
    assert.equal(failed.GetBitmap().GetFormat(), 28);
    assert.equal(jobs.mock.callCount(), 0);
    const request = { enabled: true, role: "colour", policy: { texture2D: ["bc1-rgba-unorm", "bc3-rgba-unorm"], texture3D: [], unaligned: false } };
    const choose = TriTextureRes.chooseLoadCompression;
    const volume = packet(); volume.description.type = 3; volume.description.depth = 4;
    assert.equal(choose(volume, request).reason, "bc1-rgba-unorm:not-allowed");
    const partial = packet(); partial.description.width = 7;
    assert.equal(choose(partial, request).reason, "unaligned-sizes-not-allowed");
    assert.equal(choose(partial, { ...request, policy: { ...request.policy, unaligned: true } }).mode, 5, "unaligned sizes compress where the device allows them");
    assert.equal(choose(packet(), { ...request, policy: null }).reason, "no-compressed-formats-configured");
    assert.equal(choose(packet(29), request).reason, "bc1-rgba-unorm-srgb:not-allowed");
});

test("each backend derives the compressed formats its device allows", () => {
    const formatProofs = proofs();
    formatProofs["bc1-rgba-unorm"].filter.status = "failed";
    formatProofs["bc4-r-unorm"].texture3D.status = "proven";
    formatProofs["bc7-rgba-unorm"] = proof();
    const proven2D = ["bc1-rgba-unorm-srgb", "bc3-rgba-unorm", "bc4-r-unorm", "bc5-rg-unorm", "bc7-rgba-unorm"];
    const all = ["texture-compression-bc", "texture-compression-bc-sliced-3d", "texture-compression-unaligned"];
    assert.deepEqual(CjsLibraryBackendWebgpu.getCompressedFormats({ formatProofs }, all),
        { texture2D: proven2D, texture3D: ["bc4-r-unorm"], unaligned: true });
    assert.deepEqual(CjsLibraryBackendWebgpu.getCompressedFormats({ formatProofs }, ["texture-compression-bc"]),
        { texture2D: proven2D, texture3D: [], unaligned: false });
    assert.deepEqual(CjsLibraryBackendWebgpu.getCompressedFormats({ formatProofs }, []),
        { texture2D: [], texture3D: [], unaligned: false }, "no BC feature, no compressed formats");
    assert.deepEqual(CjsLibraryBackendWebgl.getCompressedFormats({ formatProofs }, []),
        { texture2D: proven2D, texture3D: ["bc4-r-unorm"], unaligned: false }, "WebGL's BC extensions take only multiples of 4");
});

for (const boundary of ["decode", "compression"])
test(`backend replacement during ${boundary} declines stale optional encoding without dropping the load`, async t => {
    const { owners, library } = await startup(t);
    const reached = deferred(), resume = deferred();
    const jobs = [];
    const add = BeCallbackMan.Add__Name;
    t.mock.method(BeCallbackMan, "Add__Name", async function (...args) {
        jobs.push(args[0]);
        const output = await add.apply(this, args);
        if (boundary === "compression") { reached.resolve(); await resume.promise; }
        return output;
    });
    if (boundary === "decode") {
        const read = owners.resMan.ReadFormatOnce;
        t.mock.method(owners.resMan, "ReadFormatOnce", async function (...args) {
            const bitmap = await read.apply(this, args); reached.resolve(); await resume.promise; return bitmap;
        });
    }
    const loading = owners.resMan.FetchResource(`res:/${boundary}.dds`, { textureRole: "colour" });
    await reached.promise;
    await library.Shutdown();
    await library.Initialize(); // Same cache, now explicitly no canvas/GPU-free.
    resume.resolve();
    const texture = await loading;
    assert.equal(texture.GetBitmap().GetFormat(), 28);
    assert.equal(texture.compression.reason, "selected-backend-changed-during-load");
    assert.equal(texture.compression.outcome, "skipped");
    assert.deepEqual(jobs, boundary === "decode" ? [] : ["dds.compress"]);
    assert.equal(terminated, 0, "the shared callback worker is not owned by this texture load");
});

test("LOAD preferences remain current while new device proof replaces prior proof", async t => {
    const { library, owners } = await startup(t, { settings: { compressUncompressedTextures: false } });
    await library.Shutdown(); await library.Initialize();
    blue.settings.SetValue("compressUncompressedTextures", true);
    const reused = await owners.resMan.FetchResource("res:/reused.dds", { textureRole: "colour" });
    assert.equal(reused.compression.requested, true);
    assert.equal(reused.compression.reason, "bc1-rgba-unorm:not-allowed");
    await library.Shutdown();
    const fresh = { ...owners, resMan: new BlueResMan() };
    blue.resMan = fresh.resMan;
    await library.Initialize();
    // A start applies the configuration; the user's later choice is a settings write again.
    blue.settings.SetValue("compressUncompressedTextures", true);
    const changed = await fresh.resMan.FetchResource("res:/fresh.dds", { textureRole: "colour" });
    assert.equal(changed.compression.requested, true);
    assert.deepEqual(changed.compression.allowed, { texture2D: [], texture3D: [], unaligned: false });
    assert.equal(changed.GetBitmap().GetFormat(), 28);
});

test("worker failure keeps original bytes; cancellation publishes no compressed result or worker destruction", async t => {
    const { owners } = await startup(t);
    const add = BeCallbackMan.Add__Name;
    const jobs = t.mock.method(BeCallbackMan, "Add__Name", function (name, payload, ...rest) {
        return add.call(this, name, { ...payload, format: 99 }, ...rest);
    });
    const failed = await owners.resMan.FetchResource("res:/worker-failed.dds", { textureRole: "colour" });
    assert.equal(failed.GetBitmap().GetFormat(), 28);
    assert.match(failed.compression.reason, /^worker-failed:/);
    jobs.mock.restore();
    const reached = deferred(), resume = deferred(), controller = new AbortController();
    t.mock.method(BeCallbackMan, "Add__Name", async function (...args) {
        const result = await add.apply(this, args); reached.resolve(); await resume.promise; return result;
    });
    const loading = owners.resMan.FetchResource("res:/cancel.dds", { textureRole: "colour", signal: controller.signal });
    const rejected = assert.rejects(loading, /cancel|abort/i);
    await reached.promise; controller.abort(); resume.resolve(); await rejected;
    assert.equal(terminated, 0);
});

test("startup failure preserves installed policy until explicit shutdown; later startup selects fresh evidence", async t => {
    const { library, owners } = await startup(t, { initialize: false });
    const install = t.mock.method(TriTextureRes, "configureLoadCompression");
    const start = t.mock.method(library.character, "Initialize", async () => { throw new Error("startup failure"); });
    await assert.rejects(library.Initialize({ library: { canvas: {} } }), /startup failure/);
    assert.equal(install.mock.callCount(), 1, "policy is installed before the library's own roots start");
    assert.notEqual(library.backend.al, null, "startup failure does not roll back backend ownership");
    await library.Shutdown();
    assert.equal(library.backend.al, null);
    start.mock.restore();
    await library.Initialize();
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const texture = await owners.resMan.FetchResource("res:/failed-startup.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 28);
    assert.equal(jobs.mock.callCount(), 0);
});

test("sRGB output uses its own proven format through the registered load route", async t => {
    const { owners } = await startup(t, { source: packet(29) });
    const texture = await owners.resMan.FetchResource("res:/srgb.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 72);
    assert.equal(texture.compression.outputFormat, 72);
});


for (const revoke of [false, true])
test(`MAIN preparation ${revoke ? "declines revoked" : "publishes current"} encoded output`, async t => {
    const { library, owners } = await startup(t);
    const queued = deferred();
    const add = owners.resMan.AddToQueue;
    let texture;
    t.mock.method(owners.resMan, "AddToQueue", function (queue, callback, context, ...rest) {
        // The texture has completed its real encoder job when native _LoadAsync queues preparation.
        if (queue === BlueResManQueue.BRMQ_MAIN && context === texture && texture.loadedBitmap !== null) {
            HoldFrameLoop(t);
            queued.resolve();
        }
        return add.call(this, queue, callback, context, ...rest);
    });
    texture = owners.resMan.GetResource("res:/queued.dds", { textureRole:"colour" });
    const ready = owners.resMan.FetchResource("res:/queued.dds");
    await queued.promise;
    assert.equal(texture.loadedBitmap.GetFormat(),71,"encoding has completed before MAIN runs");
    assert.equal(texture.IsPrepared(),false);
    if (revoke) { await library.Shutdown(); await library.Initialize(); }
    owners.resMan.Update();
    await ready;
    assert.equal(texture.GetBitmap().GetFormat(),revoke ? 28 : 71);
    assert.equal(texture.compression.outcome,revoke ? "skipped" : "compressed");
    assert.equal(texture.compression.outputBytes,revoke ? 256 : 32);
    if (revoke) {
        assert.equal(texture.compression.reason,"selected-backend-changed-during-load");
        assert.deepEqual(texture.GetBitmap().GetRawData(),packet().data,"revoked publication keeps the original decoded bytes");
    } else {
        const published=texture.GetBitmap();
        await library.Shutdown(); await library.Initialize();
        const cached=await owners.resMan.FetchResource("res:/queued.dds");
        assert.equal(cached.GetBitmap(),published,"completed cached resources are outside pending-publication policy");
        const copy = new TriTextureRes();
        assert.equal(copy.CreateFromHostBitmap(published),true);
        assert.equal(copy.GetBitmap(),published,"successful publication consumes the temporary fallback record");
    }
});

test("registered texture packs encode R8/RG8 after mip generation and preserve wider storage", async t => {
    const { owners } = await startup(t);
    const jobs = t.mock.method(BeCallbackMan,"Add__Name");
    for (const [channels,format] of [["r",80],["rg",83],["rgb",87],["rgba",87]]) {
        const path=`dynamic:/texturepack/res:/pack.dds:${channels}`;
        const texture=await owners.resMan.FetchResource(path);
        assert.equal(texture.GetBitmap().GetFormat(),format);
        assert.equal(texture.GetBitmap().GetTrueMipCount(),4);
        assert.equal(texture.compression.role,"pack");
        if (channels.length<3) assert.equal(texture.compression.outcome,"compressed");
        else assert.equal(texture.compression.reason,"bc7-rgba-unorm:not-allowed");
        if (channels==="rg") {
            const reloaded=await owners.resMan.FetchResource(path,{reload:true});
            assert.equal(reloaded,texture);
            assert.equal(reloaded.GetBitmap().GetFormat(),83,"the recipe retains its explicit pack role on reload");
        }
    }
    assert.deepEqual(jobs.mock.calls.filter(call=>call.arguments[0]==="dds.compress").map(call=>[call.arguments[0],call.arguments[1].format]),
        [["dds.compress",8],["dds.compress",9],["dds.compress",9]]);
});

test("where BC7 is proven, opaque colour and three- and four-channel packs encode to BC7", async t => {
    const formatProofs = proofs(); formatProofs["bc7-rgba-unorm"] = proof();
    const { owners } = await startup(t, { formatProofs });
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const colour = await owners.resMan.FetchResource("res:/colour-bc7.dds", { textureRole: "colour" });
    assert.equal(colour.GetBitmap().GetFormat(), 98);
    for (const channels of [ "rgb", "rgba" ])
    {
        const pack = await owners.resMan.FetchResource(`dynamic:/texturepack/res:/pack-bc7.dds:${channels}`);
        assert.equal(pack.GetBitmap().GetFormat(), 98, channels);
    }
    assert.deepEqual(jobs.mock.calls.filter(call => call.arguments[0] === "dds.compress").map(call => call.arguments[1].format), [ 100, 100, 100 ]);
});

test("pack encoding isolates failed format proof and retains original output on worker failure", async t => {
    const formatProofs=proofs(); formatProofs["bc4-r-unorm"].sample.status="failed";
    const { owners } = await startup(t,{formatProofs});
    const scalar=await owners.resMan.FetchResource("dynamic:/texturepack/res:/pack.dds:r");
    assert.equal(scalar.GetBitmap().GetFormat(),61);
    assert.equal(scalar.compression.reason,"bc4-r-unorm:not-allowed");
    const pair=await owners.resMan.FetchResource("dynamic:/texturepack/res:/pack.dds:rg");
    assert.equal(pair.GetBitmap().GetFormat(),83,"failed BC4 proof does not remove BC5 support");
    const add=BeCallbackMan.Add__Name;
    t.mock.method(BeCallbackMan,"Add__Name",function(name,payload,...rest){
        return add.call(this,name,name==="dds.compress" ? {...payload,format:99} : payload,...rest);
    });
    const failed=await owners.resMan.FetchResource("dynamic:/texturepack/res:/other.dds:rg");
    assert.equal(failed.GetBitmap().GetFormat(),49);
    assert.match(failed.compression.reason,/^worker-failed:/);
});

for (const cancel of [false,true])
test(`pack worker completion ${cancel ? "cannot publish after cancellation" : "declines changed-backend encoding"}`, async t => {
    const { owners,library }=await startup(t);
    const reached=deferred(),resume=deferred(),add=BeCallbackMan.Add__Name;
    t.mock.method(BeCallbackMan,"Add__Name",async function(...args){
        const result=await add.apply(this,args);
        if(args[0]==="dds.compress") { assert.equal(result.description.format,80); reached.resolve(); await resume.promise; }
        return result;
    });
    const load=TriTextureRes.prototype.LoadPipeline;
    let execution;
    t.mock.method(TriTextureRes.prototype,"LoadPipeline",function(...args){
        execution=load.apply(this,args); return execution;
    });
    const path="dynamic:/texturepack/res:/delayed.dds:r";
    const texture=owners.resMan.GetResource(path),ready=owners.resMan.FetchResource(path);
    await reached.promise;
    if(cancel) {
        const rejected=assert.rejects(ready,/cancel/i);
        texture.CancelPendingLoad(); resume.resolve(); await rejected;
        assert.equal(await execution,false);
        assert.equal(texture.GetBitmap(),null);
        assert.equal(texture.IsPrepared(),false);
    } else {
        await library.Shutdown(); await library.Initialize(); resume.resolve();
        await ready; assert.equal(await execution,true);
        assert.equal(texture.GetBitmap().GetFormat(),61);
        assert.equal(texture.compression.reason,"selected-backend-changed-during-load");
    }
    assert.equal(terminated,0,"late jobs never terminate the shared encoder worker");
});
