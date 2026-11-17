import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollCompositor, CjsPaperDollHeadComposer } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

function fixture(t)
{
    const controller = new AbortController(), calls = [], released = [];
    const inputs = {
        detail: "res:/lash-detail.png", zones: "res:/lash-zones.png", specular: "res:/lash-specular.png",
        width: 128, height: 64, colors: [ [ .2, .3, .4, 1 ], [ .5, .6, .7, 1 ], [ .8, .9, 1, 1 ] ]
    };
    const detail = { cutoutX: .25, cutoutY: .5, cutoutWidth: .5, cutoutHeight: .25 };
    const zone = { cutoutX: .125, cutoutY: .25, cutoutWidth: .25, cutoutHeight: .5 };
    const effect = { effectFilePath: "res:/test-colorized-copy.fx", Destruct() { released.push("effect"); } };
    const texture = {}, context = {}, failure = Object.assign(Error("resource failed"), { resource: {} });
    const state = { failAt: null };
    const build = {
        signal: controller.signal, compositors: [],
        async Ready(value) { calls.push("ready"); const result = await value; this.signal.throwIfAborted(); return result; }
    };
    const previous = blue.characterLibrary;
    blue.characterLibrary = { async FetchEyelashes(sex)
    {
        calls.push([ "library", sex ]);
        if (state.failAt === "library") throw failure;
        return inputs;
    } };
    t.after(() => { blue.characterLibrary = previous; });
    const step = (compositor, name) =>
    {
        assert.equal(build.compositors.at(-1), compositor, "registered before resource preparation");
        assert.equal(compositor._context, context);
        assert.equal(compositor._signal, build.signal);
        calls.push(name);
        compositor._signal.throwIfAborted();
        if (state.failAt === name) throw failure;
    };
    t.mock.method(CjsPaperDollCompositor.prototype, "Texture", async function(path)
    {
        const name = path === inputs.detail ? "detail" : "zone";
        assert.ok(path === inputs.detail || path === inputs.zones);
        // Keep real Destruct; only its low-level blitter is replaced.
        this.blitter.Destruct = () => released.push("blitter");
        step(this, name);
        return name === "detail" ? detail : zone;
    });
    t.mock.method(CjsPaperDollCompositor.prototype, "ColorizedCopy", async function(d, dc, z, zc, colors)
    {
        step(this, "effect");
        assert.equal(d, detail);
        assert.equal(z, zone);
        assert.deepEqual(Array.from(dc), [ .25, .5, .5, .25 ]);
        assert.deepEqual(Array.from(zc), [ .125, .25, .25, .5 ]);
        assert.equal(colors, inputs.colors);
        this.effects.push(effect);
        return effect;
    });
    t.mock.method(CjsPaperDollCompositor.prototype, "TargetTexture", function(...args)
    {
        step(this, "target");
        assert.deepEqual(args, [ inputs.width, inputs.height ], "default unmipped target");
        this.targets.push({ Dispose() { released.push("target"); } });
        return { resource: texture, Draw: (value, region, clear) =>
        {
            step(this, "draw");
            assert.equal(value, effect);
            assert.deepEqual(Array.from(region), [ .25, .5, .5, .25 ]);
            assert.equal(clear, true);
        } };
    });
    t.after(() => { for (const compositor of build.compositors) compositor.Destruct(); });
    return { build, context, calls, inputs, texture, effect, released, failure, state, controller };
}

test("composeLashes applies explicit sex and library inputs in donor order, returning original handles and diagnostics", async t =>
{
    const f = fixture(t);
    const result = await CjsPaperDollHeadComposer.composeLashes(f.context, f.build, "male");
    assert.deepEqual(f.calls, [ [ "library", "male" ], "ready", "detail", "zone", "effect", "target", "draw" ]);
    assert.equal(f.build.compositors.length, 1);
    assert.equal(result.inputs, f.inputs);
    assert.equal(result.texture, f.texture);
    assert.equal(result.specular, f.inputs.specular);
    assert.deepEqual(Array.from(result.detailCutout), [ .25, .5, .5, .25 ]);
    assert.deepEqual(Array.from(result.zoneCutout), [ .125, .25, .25, .5 ]);
    assert.equal(result.shader, f.effect.effectFilePath);
    result.dispose();
    result.dispose();
    f.build.compositors[0].Destruct();
    assert.deepEqual(f.released, [ "target", "effect", "blitter" ], "result and host cleanup share idempotent destruction");
});

for (const stage of [ "library", "detail", "zone", "effect", "draw" ])
{
    test(`composeLashes preserves ${stage} failure and leaves retry and cleanup to its host`, async t =>
    {
        const f = fixture(t);
        f.state.failAt = stage;
        await assert.rejects(CjsPaperDollHeadComposer.composeLashes(f.context, f.build, "female"), error => error === f.failure);
        assert.equal(f.build.compositors.length, stage === "library" ? 0 : 1);
        assert.deepEqual(f.released, [], "failure does not silently dispose host-owned work");
        assert.equal(f.calls.filter(call => Array.isArray(call)).length, 1, "no automatic retry");
        if (stage !== "library")
        {
            assert.equal(f.build.compositors[0]._disposed, false);
            f.build.compositors[0].Destruct();
        }
        f.state.failAt = null;
        const result = await CjsPaperDollHeadComposer.composeLashes(f.context, f.build, "female");
        assert.equal(result.texture, f.texture);
        assert.equal(f.build.compositors.length, stage === "library" ? 1 : 2);
    });
}

test("composeLashes observes build cancellation before allocation and compositor cancellation between loads", async t =>
{
    const f = fixture(t);
    f.controller.abort(f.failure);
    await assert.rejects(CjsPaperDollHeadComposer.composeLashes(f.context, f.build, "female"), error => error === f.failure);
    assert.equal(f.build.compositors.length, 0);
    const controller = new AbortController();
    f.build.signal = controller.signal;
    t.mock.method(CjsPaperDollCompositor.prototype, "Texture", async function()
    {
        assert.equal(f.build.compositors.at(-1), this);
        this.blitter.Destruct = () => f.released.push("blitter");
        controller.abort(f.failure);
        this._signal.throwIfAborted();
    });
    await assert.rejects(CjsPaperDollHeadComposer.composeLashes(f.context, f.build, "female"), error => error === f.failure);
    assert.equal(f.build.compositors.length, 1);
    assert.equal(f.build.compositors[0]._disposed, false);
    assert.equal(f.calls.includes("effect"), false);
});
