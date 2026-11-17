import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollBeardSource } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

function fixture(t)
{
    const calls = [], layers = [], controller = new AbortController();
    const palette = { colors: [ [ .2, .3, .4, 1 ] ], specularColors: [ [ 9, 9, 9, 9 ] ] };
    const previous = blue.characterLibrary;
    blue.characterLibrary = { FetchPalette: async (path, options) =>
    {
        calls.push([ "palette", path ]);
        assert.deepEqual(options, {});
        return palette;
    } };
    t.after(() => { blue.characterLibrary = previous; });
    const build = { async Ready(value)
    {
        const result = await value;
        controller.signal.throwIfAborted();
        return result;
    } };
    const compositor = {
        async Texture(path) { calls.push([ "texture", path ]); controller.signal.throwIfAborted(); return { path }; },
        async CreateMaterialLayer(maps, colors, options)
        {
            controller.signal.throwIfAborted();
            const layer = { maps, colors, options };
            calls.push([ "layer", maps.detail?.path ?? null ]);
            layers.push(layer);
            return layer;
        },
        Destruct() { assert.fail("the caller owns the compositor"); }
    };
    return { calls, layers, controller, palette, build, compositor,
        source: new CjsPaperDollBeardSource(compositor, build) };
}

test("beard material prepares all optional inputs together, prefers detail and preserves zones", async t =>
{
    const f = fixture(t), style = { detail: "detail", zones: "zones", diffuse: "baked", normal: "normal",
        specular: "specular", palette: "default.color" };
    const layer = await f.source.PrepareMaps(style);
    assert.equal(layer, f.layers[0]);
    assert.deepEqual(f.calls, [ ...[ "detail", "zones", "baked", "normal", "specular" ].map(path => [ "texture", path ]),
        [ "palette", "default.color" ], [ "layer", "detail" ] ]);
    assert.equal(layer.maps.detail.path, "detail");
    assert.equal(layer.maps.zones.path, "zones");
    assert.equal(layer.maps.normal.path, "normal");
    assert.equal(layer.maps.specular.path, "specular");
    assert.equal(layer.colors, f.palette.colors);
    assert.deepEqual(layer.options, { coverage: true });
});

test("baked-only beard passes its zones unchanged and makes no palette or absent-channel reads", async t =>
{
    const f = fixture(t);
    const layer = await f.source.PrepareMaps({ detail: null, zones: "zones", diffuse: "baked", normal: null,
        specular: null, palette: null });
    assert.equal(layer.maps.detail.path, "baked");
    assert.equal(layer.maps.zones.path, "zones", "the existing beard path still passes zones with a baked fallback");
    assert.equal(layer.maps.normal, null);
    assert.equal(layer.maps.specular, null);
    assert.equal(layer.colors, null);
    assert.deepEqual(f.calls, [ [ "texture", "zones" ], [ "texture", "baked" ], [ "layer", "baked" ] ]);
});

test("a palette failure or cancelled wait publishes no beard layer", async t =>
{
    const f = fixture(t), failure = Error("palette failed");
    blue.characterLibrary.FetchPalette = async () => { throw failure; };
    const style = { detail: "detail", zones: null, diffuse: null, normal: null, specular: null, palette: "default.color" };
    await assert.rejects(f.source.PrepareMaps(style), error => error === failure);
    assert.deepEqual(f.layers, []);
    let release;
    blue.characterLibrary.FetchPalette = () => new Promise(resolve => { release = resolve; });
    const pending = f.source.PrepareMaps(style);
    f.controller.abort();
    release(f.palette);
    await assert.rejects(pending, error => error.name === "AbortError");
    assert.deepEqual(f.layers, []);
});

test("a texture failure propagates without disposing the caller's compositor", async t =>
{
    const f = fixture(t), failure = Error("texture failed");
    f.compositor.Texture = async () => { throw failure; };
    await assert.rejects(f.source.PrepareMaps({ detail: "detail", zones: null, diffuse: null, normal: null,
        specular: null, palette: null }), error => error === failure);
    assert.deepEqual(f.layers, []);
});

test("baked beard dependencies prepare ordered diffuse layers without palette or coverage", async t =>
{
    const f = fixture(t), paths = [ "first", "second" ];
    f.compositor.CreateMaterialLayer = async (maps, colors) =>
    {
        f.calls.push([ "layer", maps.detail.path ]);
        assert.equal(colors, null);
        return { DiffuseMap: { path: maps.detail.path } };
    };
    assert.deepEqual(await f.source.PrepareDependencies(paths), [ { path: "first" }, { path: "second" } ]);
    assert.deepEqual(f.calls, [ [ "texture", "first" ], [ "layer", "first" ],
        [ "texture", "second" ], [ "layer", "second" ] ]);
});
