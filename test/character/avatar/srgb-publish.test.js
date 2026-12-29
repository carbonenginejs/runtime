// The doll's sRGB copies of its composed outputs (CjsAvatarDollPublisher.Update). Carbon samples a composed target
// through an sRGB view of it (Tr2TextureALDx11.cpp:650-660), as WebGPU does; WebGL2 has no views, so a doll made with
// `characterPublishSrgb` on (the library turns it on for WebGL2) reads each composed output back through the texture
// pipeline (CjsTexturePipelineStepPublishSrgb) and a later update binds the same bytes, uploaded as sRGB, to each
// parameter whose shader reflects it as sRGB. On Carbon's stub backend this proves the flow, not pixels: the switch,
// which outputs are copied, the swap, the commit gate, a stale copy dropped, and the owner contract.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarDataGeneric, CjsAvatarDataOutput, CjsAvatarDoll, CjsAvatarDollPublisher } from "../../../npm/dist/character/index.js";
import { BlueResMan, MotherLode, blue } from "../../../npm/dist/blue/index.js";
import {
    Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriTextureParameter, trinity
} from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat } from "../../../npm/dist/trinityal/consts/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import "../../support/frameLoop.js";

const SECOND = 10000000;

/**
 * Carbon's stub backend on the main-thread context, a device holding one `Tr2RenderJobs` as `trinity.device`, and a
 * fresh resource manager as `blue.resMan`.
 */
function Setup(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device, previousResMan = blue.resMan;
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

    t.after(() =>
    {
        blue.resMan = previousResMan;
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return { context, jobs };
}

/** A shader effect resource whose reflection samples the named parameters as sRGB; `loading` holds it back. */
function EffectRes(srgb)
{
    const res = { loading: false };
    res.IsGood = () => !res.loading;
    res.IsLoading = () => res.loading;
    res.GetShader = () => ({ GetResource: name => ({ isSRGB: srgb.includes(name) }) });
    return res;
}

/** A texture parameter of a name, bound to a texture. */
function Parameter(name, texture)
{
    const parameter = new TriTextureParameter();
    parameter.name = name;
    parameter.SetResource(texture);
    return parameter;
}

/** A consumer effect of parameters, read from a path, with its effect resource. */
function Effect(resources, effectResource)
{
    return { resources, effectResource, effectFilePath: "res:/graphics/effect/managed/interior/avatar/skin.fx", options: [] };
}

/**
 * A doll with two composed outputs, "colour" (mipped) and "normal", each with no layers, and one consumer
 * effect whose DiffuseMap binds colour and whose NormalMap binds normal; the reflection samples DiffuseMap as sRGB only.
 * The doll is made with `characterPublishSrgb` as `publish` says (on by default), which it reads when it is made.
 */
function Doll(publish = true)
{
    const previous = CjsAvatarDollPublisher.characterPublishSrgb;
    CjsAvatarDollPublisher.characterPublishSrgb = publish;
    const doll = new CjsAvatarDoll();
    CjsAvatarDollPublisher.characterPublishSrgb = previous;
    // Edited: the doll keeps what composes it again, so its outputs compose again on a mark.
    doll.SetEditorMode(true);

    const rows = new Map();
    for (const [ name, mips ] of [ [ "colour", true ], [ "normal", false ] ])
    {
        doll.SetTarget(name, CjsAvatarCompositor.createTarget(8, 8, mips));
        const output = new CjsAvatarDataOutput();
        output.name = name;
        output.mips = mips;
        output.size[0] = output.size[1] = 8;
        rows.set(name, output);
    }
    doll.SetComposition(new CjsAvatarDataGeneric(), rows);
    for (const name of rows.keys()) doll.MarkOutput(name);

    const diffuse = Parameter("DiffuseMap", doll.GetTarget("colour")), normal = Parameter("NormalMap", doll.GetTarget("normal"));
    const effectRes = EffectRes([ "DiffuseMap" ]), effect = Effect([ diffuse, normal ], effectRes);
    doll.consumers.set("areas", [ effect ]);
    return { doll, diffuse, normal, effectRes, effect };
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

/** Lets the readbacks settle. */
async function Settle()
{
    for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 1));
}

/** Composes, copies and applies: two frames, the readback settling, a frame. */
async function Publish(doll, context, jobs)
{
    Frame(doll, context, jobs);
    Frame(doll, context, jobs);
    await Settle();
    Frame(doll, context, jobs);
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

test("the switch is off by default; a doll made with it off copies, scans and links nothing, and composes without waiting", async t =>
{
    assert.equal(CjsAvatarDollPublisher.characterPublishSrgb, false);
    const { context, jobs } = Setup(t);
    const { doll, diffuse, normal } = Doll(false);
    const scans = t.mock.method(doll._publisher, "_GetSrgbParameters");

    Frame(doll, context, jobs);
    assert.equal(doll.IsComposed(), true, "composed once its jobs ran");
    await Publish(doll, context, jobs);
    doll.MarkOutput("colour");
    await Publish(doll, context, jobs);

    assert.equal(scans.mock.callCount(), 0, "no reflection scan");
    assert.equal(doll._publisher.publishedTargets.length, 0);
    assert.equal(doll._publisher._publishing.size, 0);
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll), [], "no link");
    assert.equal(diffuse.resource, doll.GetTarget("colour"));
    assert.equal(normal.resource, doll.GetTarget("normal"));
    assert.equal(doll.IsComposed(), true);
});

test("a composed output a parameter samples as sRGB is copied and swapped in; one sampled linear is not", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, diffuse, normal } = Doll();
    const colour = doll.GetTarget("colour");

    Frame(doll, context, jobs);
    assert.equal(diffuse.resource, colour, "nothing is copied before the output is composed");

    Frame(doll, context, jobs);
    assert.equal(diffuse.resource, colour, "the readback's result is only recorded");
    await Settle();
    Frame(doll, context, jobs);

    const published = doll._publisher.GetPublishedTarget("colour");
    assert.notEqual(published, null);
    assert.equal(diffuse.resource, published);
    assert.equal(published.GetPath(), "");
    assert.equal(published.format, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB);
    assert.equal(published.GetMipLevelCount(), colour.wrappedRenderTarget.GetMipCount());
    assert.equal(published.GetWidth(), 8);
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll).map(link => link.resource), [ published ], "the copy is linked to the doll");

    assert.equal(normal.resource, doll.GetTarget("normal"));
    assert.equal((doll._publisher.GetPublishedTarget("normal") !== null), false);

    // Settled: later frames copy nothing again.
    Frame(doll, context, jobs);
    await Settle();
    Frame(doll, context, jobs);
    assert.equal(doll._publisher.GetPublishedTarget("colour"), published);

    // A recompose makes a new copy, which the parameter takes; the old one is released.
    doll.MarkOutput("colour");
    await Publish(doll, context, jobs);
    const next = doll._publisher.GetPublishedTarget("colour");
    assert.notEqual(next, published);
    assert.equal(diffuse.resource, next);
    assert.equal(published.GetBitmap(), null, "the replaced copy is shut down");
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll).map(link => link.resource), [ next ]);
});

test("the doll is composed only once each output's copy has settled at its current revision, which is what an update waits on", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, diffuse } = Doll();

    Frame(doll, context, jobs);
    assert.equal(doll.IsComposed(), false, "the jobs ran; the copy has not settled");
    Frame(doll, context, jobs);
    assert.equal(doll.IsComposed(), false, "the copy is being made");
    await Settle();
    Frame(doll, context, jobs);
    assert.equal(doll.IsComposed(), true, "copied, and the linear output settled with nothing to copy");
    const first = doll._publisher.GetPublishedTarget("colour");

    // An edit recomposes: until the new revision's copy is in, the doll is not composed, so `SetLOD` does not commit
    // the edit with the previous revision's copy.
    doll.MarkOutput("colour");
    Frame(doll, context, jobs);
    assert.equal(doll.IsComposed(), false);
    assert.equal(diffuse.resource, first, "the drawn areas keep the previous copy meanwhile");
    Frame(doll, context, jobs);
    await Settle();
    assert.equal(doll.IsComposed(), false, "settled but not applied yet");
    Frame(doll, context, jobs);
    assert.equal(doll.IsComposed(), true);
    assert.notEqual(doll._publisher.GetPublishedTarget("colour"), first);

    // New consumers may sample an output settled with nothing to copy: the doll looks again before it is composed.
    const linear = Parameter("NormalMap", doll.GetTarget("normal"));
    doll.AddConsumers(new Map([ [ "update", [ Effect([ linear ], EffectRes([ "NormalMap" ])) ] ] ]));
    assert.equal(doll.IsComposed(), false);
    Frame(doll, context, jobs);
    await Settle();
    Frame(doll, context, jobs);
    assert.equal(doll.IsComposed(), true);
    assert.equal(linear.resource, doll._publisher.GetPublishedTarget("normal"));
});

test("a copy waits while the reflection it needs loads, or while an expired effect resource is requested again", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, diffuse, effectRes, effect } = Doll();
    effectRes.loading = true;

    await Publish(doll, context, jobs);
    assert.equal(diffuse.resource, doll.GetTarget("colour"));
    assert.equal(doll._publisher.publishedTargets.length, 0);
    assert.equal(doll.IsComposed(), false);

    effectRes.loading = false;
    await Publish(doll, context, jobs);
    const first = doll._publisher.GetPublishedTarget("colour");
    assert.equal(diffuse.resource, first);

    // Expiry lets go of the effect resource (`Tr2Effect.RemoveCachedData`): not ready, not failed, so the output is not
    // settled without a copy, and is copied once use has requested the resource again.
    effect.effectResource = null;
    doll.MarkOutput("colour");
    await Publish(doll, context, jobs);
    assert.equal(doll._publisher._publishedRevisions.get("colour") === doll._publisher._revisions.get("colour"), false, "not settled");
    assert.equal(doll.IsComposed(), false);
    assert.equal(diffuse.resource, first, "the previous copy stays bound");

    effect.effectResource = effectRes;
    await Publish(doll, context, jobs);
    assert.equal(doll.IsComposed(), true);
    assert.notEqual(doll._publisher.GetPublishedTarget("colour"), first);
    assert.equal(diffuse.resource, doll._publisher.GetPublishedTarget("colour"));

    // An effect with no path has no effect resource to wait for: it samples nothing.
    effect.effectResource = null;
    effect.effectFilePath = "";
    doll.MarkOutput("colour");
    await Publish(doll, context, jobs);
    assert.equal(doll.IsComposed(), true);
});

test("a mark while a copy is made drops its result, and the output is copied again once composed", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, diffuse } = Doll();
    const colour = doll.GetTarget("colour");

    Frame(doll, context, jobs);
    Frame(doll, context, jobs);
    doll.MarkOutput("colour");
    await Settle();

    Frame(doll, context, jobs);
    assert.equal(diffuse.resource, colour, "the stale copy is dropped");
    assert.equal(doll._publisher.publishedTargets.length, 0);
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll), []);

    Frame(doll, context, jobs);
    await Settle();
    Frame(doll, context, jobs);
    assert.equal(diffuse.resource, doll._publisher.GetPublishedTarget("colour"));
});

test("a failed copy is logged once for its revision, settles the output, and is tried again only when it composes again", async t =>
{
    const { context, jobs } = Setup(t);
    const errors = CaptureErrors(t);
    const previous = CjsAvatarDollPublisher.publishPipeline;
    let calls = 0;
    CjsAvatarDollPublisher.publishPipeline = { Execute: () => { calls++; return Promise.reject(new Error("no readback")); } };
    t.after(() => { CjsAvatarDollPublisher.publishPipeline = previous; });
    const { doll, diffuse } = Doll();

    await Publish(doll, context, jobs);
    assert.equal(calls, 1);
    assert.equal(doll.IsComposed(), true, "a failure settles the output");
    assert.equal(diffuse.resource, doll.GetTarget("colour"));
    const logged = () => errors.filter(line => line.includes("sRGB copy of the colour output failed")).length;
    assert.equal(logged(), 1);

    // An update's consumers look again only at outputs settled with nothing to copy, not at a failed one.
    doll.AddConsumers(new Map());
    await Publish(doll, context, jobs);
    assert.equal(calls, 1);
    assert.equal(logged(), 1);

    doll.MarkOutput("colour");
    await Publish(doll, context, jobs);
    assert.equal(calls, 2);
    assert.equal(logged(), 2);
});

test("a full-colour copy's expansion binds the current sRGB copy, never the linear target over it", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, diffuse } = Doll();
    await Publish(doll, context, jobs);
    const published = doll._publisher.GetPublishedTarget("colour");
    assert.equal(diffuse.resource, published);

    // "colour" stands for the full-colour copy of a texture of that path: the doll has its job, so expanding binds it.
    const texture = { format: PixelFormat.PIXEL_FORMAT_R8_UNORM, GetPath: () => "colour" };
    const expansion = { parameters: [ diffuse ], generic: { textureEncodings: [ { value: "PIXEL_FORMAT_R8_UNORM" } ] } };
    doll._ExpandMaterial(texture, expansion);
    assert.equal(diffuse.resource, published);
});

test("RemoveCachedData releases a copy and puts its parameters back; the next update copies again", async t =>
{
    const { context, jobs } = Setup(t);
    blue.resMan.linkExpirySeconds = 1;
    const { doll, diffuse } = Doll();
    const colour = doll.GetTarget("colour");

    await Publish(doll, context, jobs);
    const published = doll._publisher.GetPublishedTarget("colour");
    assert.equal(diffuse.resource, published);

    // resMan expires the unrenewed link and hands the doll RemoveCachedData.
    const [ link ] = blue.resMan.notify.GetByOwner(doll);
    blue.resMan.notify.Update(link.lastUsed + blue.resMan.GetLinkExpirySeconds() * 1000 + 1);
    assert.equal(diffuse.resource, colour);
    assert.equal(doll._publisher.publishedTargets.length, 0);
    assert.equal(published.GetBitmap(), null);
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll), []);

    Frame(doll, context, jobs);
    await Settle();
    Frame(doll, context, jobs);
    assert.notEqual(doll._publisher.GetPublishedTarget("colour"), null);
    assert.equal(diffuse.resource, doll._publisher.GetPublishedTarget("colour"));
});

test("releasing an output moves its copy's parameters back first, and destroys a copy still being made as it settles", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, diffuse } = Doll();
    const colour = doll.GetTarget("colour");

    await Publish(doll, context, jobs);
    const published = doll._publisher.GetPublishedTarget("colour");
    doll.ReleaseOutput("colour");
    assert.equal(diffuse.resource, colour, "no parameter holds the shut-down copy");
    assert.equal(published.GetBitmap(), null);
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll), []);

    // A copy in flight when its output is released: its bitmap is destroyed when the readback settles.
    const { doll: other } = Doll();
    Frame(other, context, jobs);
    Frame(other, context, jobs);
    const publishing = other._publisher._publishing.get("colour");
    assert.notEqual(publishing, undefined);
    const destroyed = t.mock.method(publishing.bitmap, "Destroy");
    other.ReleaseOutput("colour");
    assert.equal(destroyed.mock.callCount(), 0, "the readback still writes into it");
    await Settle();
    assert.equal(destroyed.mock.callCount(), 1);
    Frame(other, context, jobs);
    assert.equal(other._publisher.publishedTargets.length, 0);
});

test("IsGood renews a copy's link, and the debug draw keeps the copy to put back", async t =>
{
    const { context, jobs } = Setup(t);
    const { doll, diffuse } = Doll();

    await Publish(doll, context, jobs);
    const published = doll._publisher.GetPublishedTarget("colour");

    const before = blue.resMan.notify.GetByOwner(doll)[0].lastUsed;
    blue.resMan.activityTime = before + 5000;
    doll.IsGood();
    assert.equal(blue.resMan.notify.GetByOwner(doll)[0].lastUsed, before + 5000);

    // A parameter the debug draw binds to a flat texture keeps it; the next copy is what it puts back.
    doll._debugParameters.push(diffuse);
    doll._debugSaved.push({ original: published, flat: doll.GetTarget("normal") });
    diffuse.SetResource(doll.GetTarget("normal"));
    doll.MarkOutput("colour");
    await Publish(doll, context, jobs);
    const next = doll._publisher.GetPublishedTarget("colour");
    assert.equal(diffuse.resource, doll.GetTarget("normal"));
    assert.equal(doll._debugSaved[0].original, next);

    // resMan let go of the flat texture (the parameter holds nothing), then of the copy: what is kept to put back is the
    // output's target again, never the released copy.
    doll._debugSaved[0].flat = null;
    diffuse.SetResource(null);
    doll.RemoveCachedData(next);
    assert.equal(diffuse.resource, null);
    assert.equal(doll._debugSaved[0].original, doll.GetTarget("colour"));
});
