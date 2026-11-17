import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollComposition, PaperDollTarget } from "../../../npm/dist/character/index.js";

function fixture(t)
{
    const composition = new CjsPaperDollComposition(null, new AbortController().signal), draws = [], bindings = [];
    const c = composition.compositor;
    t.mock.method(c, "TargetTexture", () => ({ target: {}, resource: {} }));
    t.mock.method(c, "Draw", (...args) => draws.push(args));
    t.mock.method(c, "Finish", () => {});
    t.mock.method(c.blitter, "Destruct", () => {});
    t.after(() => composition.Destruct());
    const row = composition.AddOutput({ target: PaperDollTarget.HEAD, region: "head", channel: "DiffuseMap",
        width: 16, height: 8, base: () => "base", consumers: [ value => bindings.push(value) ] });
    return { composition, draws, bindings, row };
}

test("part-layer handlers preserve duplicate registration, order, arguments and layer identities through composition", t =>
{
    const f = fixture(t), value = {}, calls = [], region = Float32Array.of(.25, .5, .5, .25);
    const first = { effect: {}, region, writeRGBA: true }, second = { effect: {}, region };
    const handler = (...args) => { calls.push(args); return [ first, second ]; };
    f.composition.AddPartLayers("hair", handler);
    f.composition.AddPartLayers("hair", () => []);
    f.composition.AddPartLayers("hair", handler);
    assert.equal(f.composition.HasSource("hair"), true);
    assert.equal(f.composition.HasRuntimeSource("hair"), false);
    const layers = f.composition._sources.get("hair").GetLayers(value, "head", "DiffuseMap");
    assert.deepEqual(layers, [ first, second, first, second ]);
    assert.equal(layers[0], first);
    assert.equal(layers[2], first);
    calls.length = 0;
    f.composition.Apply(PaperDollTarget.HEAD, { hair: value, lists: { order: [ "hair" ] } });
    assert.deepEqual(calls, [ [ value, "head", "DiffuseMap" ], [ value, "head", "DiffuseMap" ] ]);
    assert.equal(calls[0][0], value);
    assert.deepEqual(f.draws.slice(1).map(args => args[3]), [ first.effect, second.effect, first.effect, second.effect ]);
    assert.ok(f.draws.slice(1).every(args => args[4] === region));
    assert.deepEqual(f.draws.slice(1).map(args => args[6]), [ true, false, true, false ]);
    assert.equal(f.bindings[0], f.row.buffers[f.row.active].resource);
});

test("part handlers remain independent between compositions and conflict with direct runtime sources", t =>
{
    const a = fixture(t), b = fixture(t), layer = { effect: {}, region: [] };
    a.composition.AddPartLayers("hair", () => [ layer ]);
    assert.equal(b.composition.HasSource("hair"), false);
    assert.equal(b.composition.HasRuntimeSource("hair"), false);
    const direct = { GetLayers: () => [] };
    b.composition.SetSource("hair", direct);
    assert.equal(b.composition.HasRuntimeSource("hair"), true);
    assert.throws(() => b.composition.AddPartLayers("hair", () => []), error => error.message === "hair has a runtime source");
    assert.equal(b.composition._sources.get("hair"), direct);
    assert.deepEqual(a.composition._sources.get("hair").GetLayers({}, "head", "DiffuseMap"), [ layer ]);
});

test("a handler failure stops later handlers before any part layers draw or output binds", t =>
{
    const f = fixture(t), failure = Error("layers failed"), calls = [];
    f.composition.AddPartLayers("hair", () => { calls.push("first"); return [ { effect: {}, region: [] } ]; });
    f.composition.AddPartLayers("hair", () => { calls.push("failure"); throw failure; });
    f.composition.AddPartLayers("hair", () => assert.fail("later handler ran"));
    assert.throws(() => f.composition.Apply(PaperDollTarget.HEAD, { hair: {}, lists: { order: [ "hair" ] } }), error => error === failure);
    assert.deepEqual(calls, [ "first", "failure" ]);
    assert.deepEqual(f.draws.map(args => args[3]), [ "base" ]);
    assert.deepEqual(f.bindings, []);
    assert.equal(f.row.active, 0);
});

test("replacing a handler source retains its marker and later registration does not reinstall it", t =>
{
    const f = fixture(t), effect = {}, replacement = { GetLayers: () => [ { effect, region: [] } ] };
    f.composition.AddPartLayers("hair", () => assert.fail("replaced handler called"));
    f.composition.SetSource("hair", replacement);
    f.composition.AddPartLayers("hair", () => assert.fail("later handler reinstalled source"));
    assert.equal(f.composition.HasRuntimeSource("hair"), false);
    assert.equal(f.composition._sources.get("hair"), replacement);
    f.composition.Render(PaperDollTarget.HEAD, { hair: {}, lists: { order: [ "hair" ] } });
    assert.equal(f.draws[1][3], effect);
});

test("failed source installation retains its empty handler marker and the next registration does not retry", t =>
{
    const f = fixture(t), failure = Error("source install failed");
    const install = t.mock.method(f.composition, "SetSource", () => { throw failure; });
    assert.throws(() => f.composition.AddPartLayers("hair", () => assert.fail("failed handler retained")), error => error === failure);
    assert.deepEqual(f.composition._partLayerHandlers.get("hair"), []);
    const later = () => [];
    f.composition.AddPartLayers("hair", later);
    assert.equal(install.mock.callCount(), 1);
    assert.deepEqual(f.composition._partLayerHandlers.get("hair"), [ later ]);
    assert.equal(f.composition.HasSource("hair"), false);
    assert.equal(f.composition.HasRuntimeSource("hair"), false);
});
