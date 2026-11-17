import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollBeardSource } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

function fixture(t)
{
    const calls = [], lengthResource = {}, effectResource = { id: "effect" }, first = { id: "first" }, second = { id: "second" };
    const resources = [first, null, second].map(resource => ({ GetResource() { calls.push(["get", resource?.id ?? null]); return resource; } }));
    const effect = {
        effectFilePath: "res:/graphics/effect/managed/interior/avatar/skinnedavatarfurshells.fx",
        effectResource, resources,
        GetResourceByName(name) { assert.equal(name, "LengthTexture"); return { SetResource(value) { calls.push(["bind", value]); } }; },
        SetResourceTexture2D(name, path) { calls.push(["textureSetup", name, path]); },
        SetParameter__Vector4(name, value) { calls.push(["parameterSetup", name, value]); },
        IsGood() { calls.push(["effectGood"]); return true; }
    };
    const previous = { resMan: blue.resMan, characterLibrary: blue.characterLibrary };
    blue.resMan = {
        async LoadObject(path) { calls.push(["load", path]); return effect; },
        async Ready(resource) { calls.push(["ready", resource.id]); return resource; }
    };
    blue.characterLibrary = { GetEffectSetup(value, category, batch)
    {
        assert.equal(value, effect);
        assert.equal(category, "beard");
        assert.equal(typeof batch, "number");
        calls.push(["setup"]);
        return { setup: { textures: { Noise: "res:/noise.png" }, parameters: { Tint: [1, 2, 3, 4] } } };
    } };
    t.after(() => { blue.resMan = previous.resMan; blue.characterLibrary = previous.characterLibrary; });
    const build = { async Ready(value) { const result = await value; calls.push(["buildReady", result?.id ?? "effect"]); return result; } };
    const compositor = {
        TargetTexture() { calls.push(["target"]); return { resource: lengthResource }; },
        async NeutralLayers() { calls.push(["neutral"]); return { DiffuseMap: { effect: {} } }; }
    };
    const source = new CjsPaperDollBeardSource(compositor, build);
    return { calls, source, effect, lengthResource, effectResource, first, second };
}

test("fur effect preparation waits, applies library setup, then binds stable length resource", async t =>
{
    const f = fixture(t), path = "res:/beard/stubble.black";
    assert.equal(await f.source.PrepareEffect(null, "beard"), null);
    await f.source.PrepareTarget([2048, 1024]);
    assert.equal(await f.source.PrepareEffect(path, "beard"), f.effect);
    assert.deepEqual(f.calls, [ ["target"], ["neutral"], ["load", path], ["buildReady", "effect"],
        ["ready", "effect"], ["buildReady", "effect"], ["get", "first"], ["ready", "first"],
        ["buildReady", "first"], ["get", null], ["get", "second"], ["ready", "second"],
        ["buildReady", "second"], ["setup"], ["textureSetup", "Noise", "res:/noise.png"],
        ["parameterSetup", "Tint", [1, 2, 3, 4]], ["bind", f.lengthResource] ]);
});

test("fur effect rejects failed load and wrong shader before setup or binding", async t =>
{
    const f = fixture(t);
    await f.source.PrepareTarget([2048, 1024]);
    blue.resMan.LoadObject = async () => null;
    await assert.rejects(f.source.PrepareEffect("res:/beard/missing.black", "beard"), /Cannot load beard effect/);
    blue.resMan.LoadObject = async () => f.effect;
    f.effect.effectFilePath = "res:/other.fx";
    await assert.rejects(f.source.PrepareEffect("res:/beard/wrong.black", "beard"), /Unqualified beard effect/);
    assert.equal(f.calls.some(([kind]) => kind === "setup" || kind === "bind"), false);
});

test("fur effect propagates cancelled resource wait without setup or binding", async t =>
{
    const f = fixture(t), cancelled = new DOMException("cancelled", "AbortError");
    await f.source.PrepareTarget([2048, 1024]);
    blue.resMan.Ready = async () => { throw cancelled; };
    await assert.rejects(f.source.PrepareEffect("res:/beard/stubble.black", "beard"), error => error === cancelled);
    assert.equal(f.calls.some(([kind]) => kind === "setup" || kind === "bind"), false);
});

test("fur readiness polls every resource independently, including after an unready effect", t =>
{
    const f = fixture(t);
    assert.equal(f.source.IsEffectReady(null), true);
    f.effect.IsGood = () => { f.calls.push(["effectGood"]); return false; };
    f.first.IsGood = () => { f.calls.push(["firstGood"]); return false; };
    f.second.IsGood = () => { f.calls.push(["secondGood"]); return true; };
    assert.equal(f.source.IsEffectReady(f.effect), false);
    assert.deepEqual(f.calls, [ ["effectGood"], ["get", "first"], ["firstGood"],
        ["get", null], ["get", "second"], ["secondGood"] ]);
});

test("fur effect requires a prepared length target before loading", async t =>
{
    const f = fixture(t);
    await assert.rejects(f.source.PrepareEffect("res:/beard/stubble.black", "beard"), /target is not prepared/);
    assert.deepEqual(f.calls, []);
});

test("fur effect propagates a later texture wait failure before setup or binding", async t =>
{
    const f = fixture(t), failure = new DOMException("cancelled", "AbortError");
    await f.source.PrepareTarget([2048, 1024]);
    let waits = 0;
    blue.resMan.Ready = async resource => { if (++waits === 2) throw failure; return resource; };
    await assert.rejects(f.source.PrepareEffect("res:/beard/stubble.black", "beard"), error => error === failure);
    assert.equal(waits, 2);
    assert.equal(f.calls.some(([kind]) => kind === "setup" || kind === "bind"), false);
});

test("fur readiness propagates a resource polling failure", t =>
{
    const f = fixture(t), failure = Error("resource unavailable");
    f.first.IsGood = () => { throw failure; };
    assert.throws(() => f.source.IsEffectReady(f.effect), error => error === failure);
});
