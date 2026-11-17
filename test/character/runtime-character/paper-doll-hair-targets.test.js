import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollHairSource } from "../../../npm/dist/character/index.js";

const channels = [ "DiffuseMap", "NormalMap", "SpecularMap" ];
const row = name => ({ effect: { name }, region: Float32Array.of(.1, .2, .3, .4) });

function fixture()
{
    const calls = [], targets = [], failure = Error("target preparation failed");
    const neutral = Object.fromEntries(channels.map(key => [ key, row("neutral " + key) ]));
    const state = { failTarget: -1, failDraw: -1, failFinish: -1, rejectNeutral: false };
    let draws = 0, finishes = 0;
    const c = {
        TargetTexture(...args)
        {
            calls.push([ "target", ...args ]);
            if (targets.length === state.failTarget) throw failure;
            const value = { target: { index: targets.length }, resource: {}, width: args[0], height: args[1] };
            targets.push(value);
            return value;
        },
        async NeutralLayers()
        {
            calls.push([ "neutral" ]);
            if (state.rejectNeutral) throw failure;
            return neutral;
        },
        Draw(...args)
        {
            calls.push([ "draw", ...args ]);
            if (draws++ === state.failDraw) throw failure;
        },
        Finish(target)
        {
            calls.push([ "finish", target ]);
            if (finishes++ === state.failFinish) throw failure;
        },
        Destruct() { assert.fail("target source must leave cleanup to its caller"); }
    };
    const source = new CjsPaperDollHairSource(c, {});
    const layer = name => ({
        ...Object.fromEntries(channels.map(key => [ key, row(name + " " + key) ])),
        SetColors(colors) { calls.push([ "colors", name, colors ]); }
    });
    return { calls, targets, neutral, state, failure, source, layer };
}

const dimensions = { hair: [ 128, 64 ], scalp: [ 512, 256 ] };

test("hair targets allocate once in channel order with independent dimensions and publish stable resources", async () =>
{
    const f = fixture();
    const published = await f.source.PrepareTargets(dimensions);
    assert.deepEqual(f.calls, [
        [ "target", 128, 64, true ], [ "target", 128, 64, true ], [ "target", 128, 64, true ],
        [ "target", 512, 256, true ], [ "neutral" ]
    ]);
    assert.deepEqual(Object.keys(published).sort(), [ "hair", "scalp" ]);
    assert.deepEqual(Object.keys(published.hair), channels);
    channels.forEach((key, index) => assert.equal(published.hair[key], f.targets[index].resource));
    assert.equal(published.scalp, f.targets[3].resource);
    const resources = [ ...channels.map(key => published.hair[key]), published.scalp ];
    for (const name of [ "first", "second" ])
    {
        f.calls.length = 0;
        const hair = f.layer(name + " hair"), head = f.layer(name + " head"), colors = [ [ 1, 0, 0, 1 ] ];
        assert.equal(f.source.DrawMaps({ hair, head }, colors), undefined);
        assert.deepEqual(f.calls, [
            [ "colors", name + " hair", colors ], [ "colors", name + " head", colors ],
            ...channels.map((key, index) => [ "draw", f.targets[index].target, 128, 64, hair[key].effect, hair[key].region, true, true ]),
            [ "draw", f.targets[3].target, 512, 256, head.DiffuseMap.effect, head.DiffuseMap.region, true, true ],
            ...f.targets.map(value => [ "finish", value.target ])
        ]);
        channels.forEach((key, index) => assert.equal(published.hair[key], resources[index]));
        assert.equal(published.scalp, resources[3]);
        assert.equal(f.targets.length, 4);
    }
});

test("missing hair channels and absent scalp use matching neutral layers", async () =>
{
    const f = fixture();
    await f.source.PrepareTargets(dimensions);
    const hair = f.layer("hair");
    hair.NormalMap = null;
    delete hair.SpecularMap;
    f.calls.length = 0;
    f.source.DrawMaps({ hair, head: null }, []);
    const draws = f.calls.filter(call => call[0] === "draw");
    assert.equal(draws[0][4], hair.DiffuseMap.effect);
    assert.equal(draws[1][4], f.neutral.NormalMap.effect);
    assert.equal(draws[2][4], f.neutral.SpecularMap.effect);
    assert.equal(draws[3][4], f.neutral.DiffuseMap.effect);
    assert.equal(f.calls.filter(call => call[0] === "colors").length, 1);
    f.calls.length = 0;
    f.source.DrawMaps({ hair: null, head: null }, []);
    assert.equal(f.calls.filter(call => call[0] === "colors").length, 0);
    assert.deepEqual(f.calls.filter(call => call[0] === "draw").map(call => call[4]),
        [ ...channels.map(key => f.neutral[key].effect), f.neutral.DiffuseMap.effect ]);
});

test("a present malformed scalp has no neutral fallback or cleanup", async () =>
{
    const f = fixture();
    await f.source.PrepareTargets(dimensions);
    f.calls.length = 0;
    const head = f.layer("head");
    head.DiffuseMap = null;
    assert.throws(() => f.source.DrawMaps({ hair: null, head }, []));
    assert.equal(f.calls.filter(call => call[0] === "draw").length, 3);
    assert.equal(f.calls.filter(call => call[0] === "finish").length, 0);
    assert.equal(f.targets.length, 4);
});

for (const stage of [ "draw", "finish" ])
{
    test(`hair target ${stage} failure propagates and stops subsequent work`, async () =>
    {
        const f = fixture();
        await f.source.PrepareTargets(dimensions);
        f.calls.length = 0;
        f.state[stage === "draw" ? "failDraw" : "failFinish"] = 1;
        assert.throws(() => f.source.DrawMaps({ hair: f.layer("hair"), head: f.layer("head") }, []), error => error === f.failure);
        assert.equal(f.calls.filter(call => call[0] === "draw").length, stage === "draw" ? 2 : 4);
        assert.equal(f.calls.filter(call => call[0] === "finish").length, stage === "draw" ? 0 : 2);
        assert.equal(f.targets.length, 4);
    });
}

test("neutral preparation rejection retains all four caller-owned targets without drawing or cleanup", async () =>
{
    const f = fixture();
    f.state.rejectNeutral = true;
    await assert.rejects(f.source.PrepareTargets(dimensions), error => error === f.failure);
    assert.equal(f.targets.length, 4);
    assert.deepEqual(f.calls.map(call => call[0]), [ "target", "target", "target", "target", "neutral" ]);
});

test("partial target allocation stays owned by the compositor when a later allocation fails", async () =>
{
    const f = fixture();
    f.state.failTarget = 2;
    await assert.rejects(f.source.PrepareTargets(dimensions), error => error === f.failure);
    assert.equal(f.targets.length, 2);
    assert.deepEqual(f.calls.map(call => call[0]), [ "target", "target", "target" ]);
});
