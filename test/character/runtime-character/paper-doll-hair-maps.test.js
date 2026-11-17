import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollCompositor, CjsPaperDollHairSource } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

const role = (region, family, suffix, path) => ({ region, family, suffix, path });
const prepare = (c, build, roles, defaultPalette = null) => new CjsPaperDollHairSource(c, build).PrepareMaps({ roles, defaultPalette });

function fixture(t)
{
    const calls = [], layers = [], controller = new AbortController();
    const colors = [ [ .2, .3, .4, 1 ], [ .4, .5, .6, 1 ], [ .6, .7, .8, 1 ] ];
    const palette = { colors, specularColors: [ [ 9, 9, 9, 9 ] ] };
    const previous = blue.characterLibrary;
    blue.characterLibrary = { async FetchPalette(path, options)
    {
        assert.deepEqual(options, {}, "palette options retain the existing defaults");
        calls.push([ "palette", path ]);
        return palette;
    } };
    t.after(() => { blue.characterLibrary = previous; });
    const build = { async Ready(value)
    {
        const result = await value;
        controller.signal.throwIfAborted();
        return result;
    } };
    const c = {
        async Texture(path) { calls.push([ "texture", path ]); controller.signal.throwIfAborted(); return { path }; },
        async CreateMaterialLayer(maps, value, options)
        {
            controller.signal.throwIfAborted();
            const layer = { maps, colors: value, options };
            calls.push([ "layer", maps.detail.path ]);
            layers.push(layer);
            return layer;
        },
        Destruct() { assert.fail("the caller owns compositor cleanup"); }
    };
    return { calls, layers, palette, colors, controller, build, c };
}

test("hair maps launch all region inputs together, use the first exact role, and finish hair before starting head", async t =>
{
    const f = fixture(t), pending = new Map();
    const roles = [ role("body", "colorize", "l", "wrong-region"), role("hair", "comp", "l", "wrong-family") ];
    for (const region of [ "hair", "head" ]) for (const [ family, suffix ] of [ [ "colorize", "l" ], [ "colorize", "z" ], [ "comp", "d" ], [ "comp", "n" ], [ "comp", "s" ] ])
        roles.push(role(region, family, suffix, region + suffix));
    roles.push(role("hair", "colorize", "l", "duplicate"));
    f.c.Texture = path =>
    {
        f.calls.push([ "texture", path ]);
        return path.startsWith("hair") ? new Promise(resolve => pending.set(path, resolve)) : Promise.resolve({ path });
    };
    let releaseHair, startedHair;
    const hairStarted = new Promise(resolve => { startedHair = resolve; });
    const hairReady = new Promise(resolve => { releaseHair = resolve; });
    const createLayer = f.c.CreateMaterialLayer;
    f.c.CreateMaterialLayer = async (...args) =>
    {
        const layer = await createLayer(...args);
        if (args[0].detail.path === "hairl") { startedHair(); await hairReady; }
        return layer;
    };
    const operation = prepare(f.c, f.build, roles, "palette");
    assert.deepEqual(f.calls, [ ...[ "hairl", "hairz", "haird", "hairn", "hairs" ].map(path => [ "texture", path ]), [ "palette", "palette" ] ]);
    for (const [ path, resolve ] of pending) resolve({ path });
    await hairStarted;
    assert.equal(f.calls.some(call => call[1] === "headl"), false, "head waits for the hair layer to finish");
    releaseHair();
    const result = await operation;
    assert.equal(result.hair, f.layers[0]);
    assert.equal(result.head, f.layers[1]);
    assert.ok(f.calls.findIndex(call => call[0] === "layer") < f.calls.findIndex(call => call[1] === "headl"));
    for (const layer of f.layers)
    {
        assert.equal(layer.colors, f.colors, "diffuse colours retain identity; specular colours are unused");
        assert.deepEqual(layer.options, { coverage: true });
        assert.equal(layer.maps.detail.path.endsWith("l"), true);
        assert.equal(layer.maps.zones.path.endsWith("z"), true);
        assert.equal(layer.maps.normal.path.endsWith("n"), true);
        assert.equal(layer.maps.specular.path.endsWith("s"), true);
    }
});

test("baked-only hair ignores its loaded zones; absent sources still finish their optional reads", async t =>
{
    const f = fixture(t);
    const result = await prepare(f.c, f.build, [ role("hair", "comp", "d", "baked"), role("hair", "colorize", "z", "zones"), role("head", "comp", "n", "head-normal") ]);
    assert.equal(result.hair.maps.detail.path, "baked");
    assert.equal(result.hair.maps.zones, null);
    assert.equal(result.hair.colors, null);
    assert.equal(result.head, null);
    assert.deepEqual(f.calls, [ [ "texture", "zones" ], [ "texture", "baked" ], [ "layer", "baked" ], [ "texture", "head-normal" ] ]);
});

test("a skipped palette remains null and palette reads still occur for a region without diffuse", async t =>
{
    const f = fixture(t);
    t.mock.method(blue.characterLibrary, "FetchPalette", async path => { f.calls.push([ "palette", path ]); return null; });
    const result = await prepare(f.c, f.build, [ role("hair", "colorize", "l", "detail"), role("hair", "colorize", "z", "zones") ], "palette");
    assert.equal(result.hair.colors, null);
    assert.equal(result.head, null);
    assert.equal(f.calls.filter(call => call[0] === "palette").length, 2);
});

for (const stage of [ "texture", "palette", "layer" ])
{
    test(`hair map ${stage} failure preserves identity, starts no head work, and retries only on another call`, async t =>
    {
        const f = fixture(t), failure = Object.assign(Error("failed prerequisite"), { resource: {} });
        const object = stage === "palette" ? blue.characterLibrary : f.c;
        const method = { texture: "Texture", palette: "FetchPalette", layer: "CreateMaterialLayer" }[stage];
        const original = object[method];
        object[method] = async () => { throw failure; };
        const roles = [ role("hair", "comp", stage === "texture" ? "n" : "d", "hair-input"), role("head", "comp", "d", "head-input") ];
        const source = new CjsPaperDollHairSource(f.c, f.build);
        await assert.rejects(source.PrepareMaps({ roles, defaultPalette: "palette" }), error => error === failure);
        assert.equal(f.calls.some(call => call[1] === "head-input"), false);
        object[method] = original;
        const result = await source.PrepareMaps({ roles, defaultPalette: "palette" });
        assert.ok(result.head, "an explicit second call performs fresh preparation");
    });
}

test("cancellation observed by Ready rejects before material creation or head preparation", async t =>
{
    const f = fixture(t), reason = Error("replaced");
    t.mock.method(blue.characterLibrary, "FetchPalette", async () => { f.controller.abort(reason); return f.palette; });
    await assert.rejects(prepare(f.c, f.build, [ role("hair", "comp", "d", "hair"), role("head", "comp", "d", "head") ], "palette"), error => error === reason);
    assert.deepEqual(f.layers, []);
    assert.equal(f.calls.some(call => call[1] === "head"), false);
});

test("hair preparation through CreateMaterialLayer keeps each map crop and masks normal/specular with detail coverage", async t =>
{
    const f = fixture(t), calls = [];
    const resources = Object.fromEntries([ "detail", "zones", "normal", "specular" ].map((path, index) => [ path, {
        cutoutX: index / 8, cutoutY: 0, cutoutWidth: .5, cutoutHeight: .25
    } ]));
    const c = new CjsPaperDollCompositor(null, f.controller.signal);
    c.blitter.Destruct = () => {};
    t.after(() => c.Destruct());
    t.mock.method(c, "Texture", async path => resources[path]);
    t.mock.method(c, "Colorized", async (...args) => { calls.push([ "colorized", ...args ]); return {}; });
    t.mock.method(c, "Simple", async (...args) => { calls.push([ "simple", ...args ]); return {}; });
    const result = await prepare(c, f.build, [ role("hair", "colorize", "l", "detail"), role("hair", "colorize", "z", "zones"), role("hair", "comp", "n", "normal"), role("hair", "comp", "s", "specular") ], "palette");
    assert.equal(result.hair.colourised, true);
    assert.equal(result.head, null);
    assert.deepEqual(calls.map(call => call[0]), [ "colorized", "simple", "simple" ]);
    assert.equal(calls[0][1], resources.detail);
    assert.equal(calls[0][3], resources.zones);
    assert.deepEqual(Array.from(calls[0][4]), [ .125, 0, .5, .25 ]);
    for (const [ index, name ] of [ [ 1, "normal" ], [ 2, "specular" ] ])
    {
        assert.equal(calls[index][1], resources[name]);
        assert.deepEqual(Array.from(calls[index][2]), [ resources[name].cutoutX, 0, .5, .25 ]);
        assert.equal(calls[index][3], resources.detail);
        assert.deepEqual(Array.from(calls[index][4]), [ 0, 0, .5, .25 ]);
        assert.deepEqual(Array.from(result.hair[name === "normal" ? "NormalMap" : "SpecularMap"].region), Array.from(calls[index][2]));
    }
});
