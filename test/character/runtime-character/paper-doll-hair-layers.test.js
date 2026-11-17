import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollHairSource } from "../../../npm/dist/character/index.js";

function source()
{
    const unused = () => assert.fail("ready layer access must not acquire, allocate, draw or wait");
    return new CjsPaperDollHairSource({ Texture: unused, TargetTexture: unused, Draw: unused, Finish: unused }, { Ready: unused });
}

test("head diffuse applies each capture's colours and returns a fresh wrapper retaining effect and region", () =>
{
    const hair = source(), effect = {}, region = Float32Array.of(.25, .5, .5, .25), writes = [];
    const head = { DiffuseMap: { effect, region }, SetColors(colors) { writes.push(colors); } };
    const firstColors = [ [ .1, .2, .3, 1 ] ], nextColors = [ [ .4, .5, .6, 1 ] ];
    const first = hair.GetHeadDiffuse({ head }, firstColors);
    const next = hair.GetHeadDiffuse({ head }, nextColors);
    assert.deepEqual(writes, [ firstColors, nextColors ]);
    assert.equal(writes[0], firstColors);
    assert.equal(writes[1], nextColors);
    assert.notEqual(first, next);
    assert.notEqual(first, head.DiffuseMap);
    assert.deepEqual(Object.keys(first).sort(), [ "effect", "region" ]);
    assert.equal(first.effect, effect);
    assert.equal(next.effect, effect);
    assert.equal(first.region, region);
    assert.equal(next.region, region);
});

test("missing head layers return null diffuse and fresh empty surface arrays", () =>
{
    const hair = source();
    for (const maps of [ {}, { head: null }, { head: false } ])
    {
        assert.equal(hair.GetHeadDiffuse(maps, []), null);
        const first = hair.GetHeadSurface(maps, "NormalMap");
        const next = hair.GetHeadSurface(maps, "NormalMap");
        assert.deepEqual(first, []);
        assert.deepEqual(next, []);
        assert.notEqual(first, next);
    }
});

test("head surface preserves any truthy channel layer without recolouring and wraps it afresh", () =>
{
    const hair = source(), normal = {}, specular = {}, custom = { effect: {} };
    const maps = { head: { NormalMap: normal, SpecularMap: specular, CustomMap: custom, FalsyMap: false,
        SetColors() { assert.fail("surface lookup does not recolour"); } } };
    for (const [ channel, layer ] of [ [ "NormalMap", normal ], [ "SpecularMap", specular ], [ "CustomMap", custom ] ])
    {
        const first = hair.GetHeadSurface(maps, channel), next = hair.GetHeadSurface(maps, channel);
        assert.equal(first.length, 1);
        assert.equal(first[0], layer);
        assert.equal(next[0], layer);
        assert.notEqual(first, next);
        first.length = 0;
        assert.equal(next.length, 1);
    }
    assert.deepEqual(hair.GetHeadSurface(maps, "MissingMap"), []);
    assert.deepEqual(hair.GetHeadSurface(maps, "FalsyMap"), []);
});

test("a present malformed head diffuse still applies colours before reporting the invalid layer", () =>
{
    const hair = source(), colors = [], writes = [];
    for (const DiffuseMap of [ undefined, null ])
    {
        const maps = { head: { DiffuseMap, SetColors(value) { writes.push(value); } } };
        assert.throws(() => hair.GetHeadDiffuse(maps, colors), TypeError);
    }
    assert.equal(writes.length, 2);
    assert.ok(writes.every(value => value === colors));
});
