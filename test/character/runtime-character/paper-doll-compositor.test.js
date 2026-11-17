import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollCompositor, CjsPaperDollCompositionTarget, CjsPaperDollMaterialLayer } from "../../../npm/dist/character/index.js";
import { Tr2Effect, Tr2HostBitmap, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext } from "../../../npm/dist/trinity/index.js";
import { RealizeTexture } from "../../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat } from "../../../npm/dist/global/consts/renderContext/index.js";

const signal = new AbortController().signal;

function materialParameterFixture(t)
{
    const controller = new AbortController(), compositor = new CjsPaperDollCompositor(null, controller.signal);
    t.mock.method(compositor.blitter, "Destruct", () => {});
    t.after(() => compositor.Destruct());
    return { compositor, controller };
}

test("material parameters read and bind sequentially, including repeated parameters and their current resources", { timeout: 5000 }, async t =>
{
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    t.after(() => release());
    const { compositor } = materialParameterFixture(t), calls = [], initial = {}, first = {}, second = {};
    let current = initial;
    const parameter = { GetResource() { calls.push("read"); return current; }, SetResource(value) { calls.push("bind"); current = value; } };
    const inputs = [];
    t.mock.method(compositor, "Material", async source =>
    {
        inputs.push(source);
        if (inputs.length === 1) { await gate; return first; }
        return second;
    });
    const operation = compositor.PrepareMaterialParameters([ parameter, parameter ]);
    assert.equal(inputs.length, 1);
    assert.ok(!calls.includes("bind"));
    release();
    await operation;
    assert.deepEqual(inputs, [ initial, first ]);
    assert.equal(current, second);
    const firstBind = calls.indexOf("bind");
    assert.ok(firstBind > 0);
    assert.ok(calls.slice(firstBind + 1).includes("read"), "the repeated parameter is read after the first binding");
});

test("material parameter skips and failure retain completed bindings and stop later resource reads", async t =>
{
    const { compositor } = materialParameterFixture(t), initial = {}, converted = {}, failure = Error("material failed");
    let current = initial, reads = 0, conversions = 0;
    const first = { GetResource: () => current, SetResource: value => { current = value; } };
    const failing = { GetResource: () => ({}), SetResource: () => assert.fail("failed conversion bound") };
    const later = { GetResource() { reads++; return {}; }, SetResource() {} };
    t.mock.method(compositor, "Material", async () => { if (++conversions === 1) return converted; throw failure; });
    await assert.rejects(compositor.PrepareMaterialParameters([ null, { GetResource: () => null }, first, failing, later ]), error => error === failure);
    assert.equal(current, converted);
    assert.equal(conversions, 2);
    assert.equal(reads, 0);
});

test("cancellation during material conversion prevents binding and leaves allocated targets for normal destruction", async t =>
{
    const { compositor, controller } = materialParameterFixture(t), reason = Error("cancelled"), initial = {};
    let current = initial, releases = 0;
    const target = { Dispose() { releases++; } };
    t.mock.method(compositor, "Material", async () =>
    {
        compositor.targets.push(target);
        controller.abort(reason);
        return {};
    });
    await assert.rejects(compositor.PrepareMaterialParameters([ { GetResource: () => current, SetResource: value => { current = value; } } ]), error => error === reason);
    assert.equal(current, initial);
    assert.deepEqual(compositor.targets, [ target ]);
    assert.equal(releases, 0);
    compositor.Destruct();
    compositor.Destruct();
    assert.equal(releases, 1);
});

test("parameter preparation retains Material's full-colour passthrough and compact full-space expansion", async t =>
{
    const { compositor } = materialParameterFixture(t), calls = [], outputs = [];
    const full = format => ({ format, width: 16, height: 8, cutoutX: 0, cutoutY: 0, cutoutWidth: 1, cutoutHeight: 1 });
    const sources = [ full(PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM), full(PixelFormat.PIXEL_FORMAT_R8_UNORM), full(PixelFormat.PIXEL_FORMAT_R8G8_UNORM) ];
    const parameters = sources.map(resource => ({ resource, GetResource() { return this.resource; }, SetResource(value) { this.resource = value; } }));
    t.mock.method(compositor, "Copy", async source => { calls.push([ "copy", source ]); return source; });
    t.mock.method(compositor, "TargetTexture", (...args) =>
    {
        calls.push([ "target", ...args ]);
        const resource = {};
        outputs.push(resource);
        return { resource, Draw: (...draw) => calls.push([ "draw", ...draw ]) };
    });
    await compositor.PrepareMaterialParameters(parameters);
    assert.equal(parameters[0].resource, sources[0]);
    assert.equal(parameters[1].resource, outputs[0]);
    assert.equal(parameters[2].resource, outputs[1]);
    assert.deepEqual(calls, [
        [ "target", 16, 8 ], [ "copy", sources[1] ], [ "draw", sources[1], CjsPaperDollCompositor.full, true, true ],
        [ "target", 16, 8 ], [ "copy", sources[2] ], [ "draw", sources[2], CjsPaperDollCompositor.full, true, true ]
    ]);
});

function stubContext(t)
{
    const context = Tr2RenderContext_GetMainThreadRenderContext(), oldAL = context.GetRenderContextAL();
    const al = new Tr2RenderContextALStub();
    al.CreateDevice();
    context.SetRenderContextAL(al);
    t.after(() => { context.SetRenderContextAL(oldAL); al.Destroy(); });
    return context;
}

test("the compositor's region statics: cutout, bounds and a rounded viewport", () =>
{
    assert.deepEqual(Array.from(CjsPaperDollCompositor.full), [ 0, 0, 1, 1 ]);
    assert.deepEqual(Array.from(CjsPaperDollCompositor.clear), [ 0, 0, 0, 0 ]);
    assert.deepEqual(Array.from(CjsPaperDollCompositor.crop({ cutoutX: .25, cutoutY: .5, cutoutWidth: .5, cutoutHeight: .25 })), [ .25, .5, .5, .25 ]);
    assert.deepEqual(Array.from(CjsPaperDollCompositor.bounds([ .25, .5, .5, .25 ])), [ .25, .5, .75, .75 ]);
    // Both edges round, so two adjacent regions meet without a gap or overlap.
    const left = CjsPaperDollCompositor.viewport(1000, 100, [ 0, 0, .3333, 1 ]);
    const right = CjsPaperDollCompositor.viewport(1000, 100, [ .3333, 0, .6667, 1 ]);
    assert.equal(left.x + left.width, right.x);
    assert.deepEqual(right, { x: 333, y: 0, width: 667, height: 100, minZ: 0, maxZ: 1 });
});

test("a material layer draws its pattern for a patterned palette, else its diffuse with the selection's colours", () =>
{
    const writes = [];
    const diffuse = { SetParameter__Vector4: (name, value) => writes.push([ name, Array.from(value) ]) };
    const pattern = {};
    const layer = new CjsPaperDollMaterialLayer();
    layer.DiffuseMap = { effect: diffuse, region: CjsPaperDollCompositor.full };
    layer.patterns.set("res:/patterned.color", pattern);
    const colors = [ [ 1, 0, 0, 1 ], [ 0, 1, 0, 1 ], [ 0, 0, 1, 1 ] ];
    assert.equal(layer.DiffuseFor({ palette: "res:/patterned.color", colors }), pattern);
    assert.equal(layer.DiffuseFor({ palette: "res:/plain.color", colors }), diffuse);
    assert.deepEqual(writes, [], "a plain (not colourised) diffuse keeps its own colours");
    layer.colourised = true;
    layer.DiffuseFor({ palette: "res:/plain.color", colors });
    assert.deepEqual(writes, [ [ "Color1", [ 1, 0, 0, 1 ] ], [ "Color2", [ 0, 1, 0, 1 ] ], [ "Color3", [ 0, 0, 1, 1 ] ] ]);
});

test("the compositor makes, finishes and releases its targets; a composition target draws through it", t =>
{
    const context = stubContext(t);
    const compositor = new CjsPaperDollCompositor(context, signal);
    const plain = compositor.MakeTarget(64, 32);
    const mipped = compositor.MakeTarget(64, 32, true);
    assert.deepEqual(compositor.targets, [ plain, mipped ]);
    // A mipped target is RGBA (Carbon generates no mips for BGR formats); the others BGRA.
    assert.equal(plain.GetFormat(), PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
    assert.equal(mipped.GetFormat(), PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);
    assert.equal(mipped.GetMipCount(), 7);

    const target = compositor.TargetTexture(16, 8);
    assert.equal(target.constructor, CjsPaperDollCompositionTarget);
    assert.equal(compositor.targets.at(-1), target.target);
    assert.equal(target.width, 16);
    const draws = [];
    compositor.Draw = (...args) => draws.push(args);
    target.Draw("effect", CjsPaperDollCompositor.full, true);
    assert.deepEqual(draws, [ [ target.target, 16, 8, "effect", CjsPaperDollCompositor.full, true, true ] ]);

    compositor.Destruct();
    assert.deepEqual(compositor.targets, []);
    assert.deepEqual(compositor.effects, []);
    compositor.Destruct();
});

test("the compositor's encoding flags follow the source's channel count", t =>
{
    const compositor = new CjsPaperDollCompositor(stubContext(t), signal);
    assert.deepEqual(compositor._Flags({ format: PixelFormat.PIXEL_FORMAT_R8_UNORM }, "texture"), { texture_L8: 1, texture_L8A8: 0 });
    assert.deepEqual(compositor._Flags({ format: PixelFormat.PIXEL_FORMAT_R8G8_UNORM }, "zonemap"), { zonemap_L8: 0, zonemap_L8A8: 1 });
    assert.deepEqual(compositor._Flags({ format: PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM }, "detailmap"), { detailmap_L8: 0, detailmap_L8A8: 0 });
    compositor.Destruct();
});

/** A material with selected reflection and the same resource parameter interface as Tr2Effect. */
function material(resources, srgb = [ "DiffuseMap", "SpecularMap" ])
{
    const parameters = Object.fromEntries(Object.entries(resources).map(([ name, resource ]) => [ name, {
        resource, GetResource() { return this.resource; }, SetResource(value) { this.resource = value; }
    } ]));
    const options = { QUALITY: "selected" };
    return {
        options, resources: Object.values(parameters), GetResourceByName: name => parameters[name] || null,
        effectResource: { GetShader(selected)
        {
            assert.equal(selected, options);
            return { GetResource: name => ({ isSRGB: srgb.includes(name) }) };
        } }
    };
}

test("publication uses selected reflection only for owned diffuse/specular and shares one readback per target", async t =>
{
    const compositor = new CjsPaperDollCompositor(stubContext(t), signal);
    t.after(() => compositor.Destruct());
    const colour = compositor.TargetTexture(4, 2, true);
    const normal = compositor.TargetTexture(4, 2);
    const external = {};
    const first = material({ DiffuseMap: colour.resource, SpecularMap: colour.resource, NormalMap: normal.resource }, [ "DiffuseMap", "SpecularMap", "NormalMap" ]);
    const second = material({ DiffuseMap: colour.resource, SpecularMap: external }, []);
    let reads = 0;
    const copy = Tr2HostBitmap.prototype.CopyFromRenderTarget;
    Tr2HostBitmap.prototype.CopyFromRenderTarget = function (...args) { ++reads; return copy.apply(this, args); };
    t.after(() => { Tr2HostBitmap.prototype.CopyFromRenderTarget = copy; });

    const prepared = await compositor.PublishMaterials([ first, second ]);
    assert.equal(reads, 1);
    assert.equal(prepared.bindings.size, 2);
    const diffuse = first.GetResourceByName("DiffuseMap"), specular = first.GetResourceByName("SpecularMap");
    const published = prepared.bindings.get(diffuse);
    assert.equal(published, prepared.bindings.get(specular));
    assert.equal(published.format, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB);
    assert.equal(published.GetBitmap().GetMipCount(), 3);
    assert.equal(RealizeTexture(published, compositor._context).GetFormat(), PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB);
    assert.equal(diffuse.GetResource(), colour.resource, "preparation cannot change a bound material");
    for (const [ parameter, resource ] of prepared.bindings) parameter.SetResource(resource);
    prepared.complete(true);
    assert.equal(normal.resource.GetTexture().GetFormat(), PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
    assert.equal(colour.target.GetFormat(), PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);

    const reused = await compositor.PublishMaterials([ first, second ]);
    assert.equal(reused.bindings.get(diffuse), published);
    assert.equal(reads, 1, "unchanged publication needs no repeated readback");
    reused.complete(true);

    compositor.blitter.Draw__Effect = () => true;
    for (const name of [ "BeginFrame", "BeginRenderContext", "EndRenderContext", "EndFrame" ])
    {
        const original = Tr2Renderer[name];
        Tr2Renderer[name] = () => {};
        t.after(() => { Tr2Renderer[name] = original; });
    }
    colour.Draw({}, CjsPaperDollCompositor.full, true);
    const replacement = await compositor.PublishMaterials([ first ]);
    assert.equal(reads, 2);
    assert.notEqual(replacement.bindings.get(diffuse), published);
    assert.ok(published.GetBitmap().IsValid(), "the previous generation survives pending publication");
    const discarded = replacement.bindings.get(diffuse);
    replacement.complete(false);
    assert.equal(discarded.GetBitmap(), null);
    assert.ok(published.GetBitmap().IsValid(), "discard keeps the completed generation");

    const accepted = await compositor.PublishMaterials([ first ]);
    for (const [ parameter, resource ] of accepted.bindings) parameter.SetResource(resource);
    accepted.complete(true);
    accepted.complete(true);
    assert.equal(published.GetBitmap(), null, "accepted replacement releases the previous bytes");
});

test("publication rejects missing reflection and disposes retained readback handles on failure or closure", async t =>
{
    const compositor = new CjsPaperDollCompositor(stubContext(t), signal);
    t.after(() => compositor.Destruct());
    const target = compositor.TargetTexture(2, 2);
    const effect = material({ DiffuseMap: target.resource });
    const resource = effect.effectResource;
    effect.effectResource = null;
    await assert.rejects(compositor.PublishMaterials([ effect ]), /reflection is not ready/);
    effect.effectResource = resource;
    let retained = null;
    const copy = Tr2HostBitmap.prototype.CopyFromRenderTarget;
    Tr2HostBitmap.prototype.CopyFromRenderTarget = async function (source)
    {
        retained = source;
        compositor.Destruct();
        assert.equal(source.IsValid(), true, "readback retains the AL value after the target is closed");
        return true;
    };
    t.after(() => { Tr2HostBitmap.prototype.CopyFromRenderTarget = copy; });
    await assert.rejects(compositor.PublishMaterials([ effect ]), /changed during sRGB publication/);
    assert.equal(retained.IsValid(), false, "the retained value is released even when the build closes");
    assert.equal(compositor._publications.size, 0);
});

test("a prepared publication cannot be adopted after its character is cancelled", async t =>
{
    const controller = new AbortController();
    const compositor = new CjsPaperDollCompositor(stubContext(t), controller.signal);
    t.after(() => compositor.Destruct());
    const target = compositor.TargetTexture(2, 2);
    const effect = material({ DiffuseMap: target.resource });
    const prepared = await compositor.PublishMaterials([ effect ]);
    const resource = prepared.bindings.get(effect.GetResourceByName("DiffuseMap"));
    controller.abort(new Error("character replaced"));
    prepared.complete(true);
    assert.equal(compositor._publications.size, 0);
    assert.equal(resource.GetBitmap(), null, "cancelled preparation releases its unpublished bytes");
    assert.equal(effect.GetResourceByName("DiffuseMap").GetResource(), target.resource);
});


test("texture and shader preparation preserve the exact failed prerequisite for explicit retry", async t =>
{
    const { BlueResMan } = await import("../../../npm/dist/blue/index.js");
    const { installBlueServices } = await import("../../../npm/dist/blue/blue.js");
    const resMan = new BlueResMan(), previous = installBlueServices({ resMan }, false);
    t.after(() => installBlueServices(previous, previous.running));
    const failure = Error("preparation failed");
    const resource = { failed: true, Reload() { this.failed = false; } };
    t.mock.method(resMan, "GetResource", () => resource);
    t.mock.method(resMan, "Ready", async value => { if (value.failed) throw failure; return value; });
    t.mock.method(Tr2Effect.prototype, "SetEffectPathName", function() { this.effectResource = resource; });
    const compositor = new CjsPaperDollCompositor(null, signal);
    const check = error => error.cause === failure && error.resource === resource;
    await assert.rejects(compositor.Texture("res:/nested.png"), check);
    await assert.rejects(compositor.Effect("nested", {}), check);
    assert.equal(Object.hasOwn(failure, "resource"), false, "shared resMan error is not mutated");
    resource.Reload();
    assert.equal(await compositor.Texture("res:/nested.png"), resource);
    assert.equal((await compositor.Effect("nested", {})).effectResource, resource);
});
