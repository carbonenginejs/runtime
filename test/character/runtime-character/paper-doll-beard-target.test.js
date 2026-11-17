import test from "node:test";
import assert from "node:assert/strict";
import { CjsPaperDollBeardSource } from "../../../npm/dist/character/index.js";

function fixture()
{
    const events = [], allocations = [], resource = {}, rawTarget = {};
    const neutral = {DiffuseMap: {effect: {kind: "neutral"}, region: [0, 0, 1, 1]}};
    const compositor = {
        async NeutralLayers() { return neutral; },
        TargetTexture(width, height, mips)
        {
            allocations.push([width, height, mips]);
            return {resource, target: rawTarget, width, height};
        },
        Draw(target, width, height, effect, region, clear, writeRGBA)
        { events.push(["draw", target, width, height, effect, Array.from(region), clear, writeRGBA]); },
        Finish(target) { events.push(["finish", target]); }
    };
    const source = new CjsPaperDollBeardSource(compositor, {async Ready(value) { return await value; }});
    const layer = {DiffuseMap: {effect: {kind: "own"}, region: new Float32Array([0.25, 0, 0.5, 1])},
        SetColors(colors) { events.push(["colors", colors]); }};
    return {source, compositor, resource, rawTarget, neutral, layer, events, allocations};
}

test("length target is mipped and preserves resource identity across preparation and draws", async () =>
{
    const f = fixture(), size = [2048, 1024];
    assert.equal(await f.source.PrepareTarget(size), f.resource);
    await assert.rejects(f.source.PrepareTarget([...size]));
    f.source.DrawLength(f.layer, []);
    f.source.DrawLength(f.layer, [[1, 0, 0, 1]]);
    await assert.rejects(f.source.PrepareTarget([1024, 512]));
    assert.deepEqual(f.allocations, [[2048, 1024, true]]);
});

test("length draw colors own layer, resets neutral RGBA, writes own region RGBA, and finishes once", async () =>
{
    const f = fixture(), colors = [[0.2, 0.3, 0.4, 1]];
    await f.source.PrepareTarget([2048, 1024]);
    f.events.length = 0;
    f.source.DrawLength(f.layer, colors);
    assert.deepEqual(f.events, [
        ["colors", colors],
        ["draw", f.rawTarget, 2048, 1024, f.neutral.DiffuseMap.effect, [0, 0, 1, 1], true, true],
        ["draw", f.rawTarget, 2048, 1024, f.layer.DiffuseMap.effect, [0.25, 0, 0.5, 1], false, true],
        ["finish", f.rawTarget]
    ]);
});

test("a second style redraws the same target with its own colors and region", async () =>
{
    const f = fixture();
    await f.source.PrepareTarget([2048, 1024]);
    f.source.DrawLength(f.layer, []);
    f.events.length = 0;
    const effect = {}, colors = [[1, 1, 1, 1]];
    const next = {DiffuseMap: {effect, region: [0, 0.5, 1, 0.5]}, SetColors(value) { assert.equal(value, colors); }};
    f.source.DrawLength(next, colors);
    assert.deepEqual(f.events[1], ["draw", f.rawTarget, 2048, 1024, effect, [0, 0.5, 1, 0.5], false, true]);
    assert.deepEqual(f.events[2], ["finish", f.rawTarget]);
    assert.equal(f.events.length, 3);
    assert.equal(f.allocations.length, 1);
});

test("failed neutral preparation retains the allocated target without silently replacing it", async () =>
{
    const f = fixture(), failure = Error("neutral failed");
    f.compositor.NeutralLayers = async () => { throw failure; };
    await assert.rejects(f.source.PrepareTarget([2048, 1024]), error => error === failure);
    assert.deepEqual(f.allocations, [[2048, 1024, true]]);
    await assert.rejects(f.source.PrepareTarget([2048, 1024]), /already prepared/);
    assert.throws(() => f.source.DrawLength(f.layer, []), /not prepared/);
});

test("draw and finish failures propagate without target replacement or rollback", async () =>
{
    const f = fixture();
    await f.source.PrepareTarget([2048, 1024]);
    const failure = Error("draw failed");
    f.compositor.Draw = () => { throw failure; };
    assert.throws(() => f.source.DrawLength(f.layer, []), error => error === failure);
    assert.equal(f.allocations.length, 1);
    f.compositor.Draw = () => {};
    f.compositor.Finish = () => { throw failure; };
    assert.throws(() => f.source.DrawLength(f.layer, []), error => error === failure);
    assert.equal(f.allocations.length, 1);
});

test("cancellation during neutral preparation cannot publish a ready length target", async () =>
{
    const f = fixture(), controller = new AbortController();
    let release;
    const waiting = new Promise(resolve => { release = resolve; });
    f.compositor.NeutralLayers = async () =>
    {
        await waiting;
        controller.signal.throwIfAborted();
        return f.neutral;
    };
    const pending = f.source.PrepareTarget([2048, 1024]);
    controller.abort();
    release();
    await assert.rejects(pending, error => error.name === "AbortError");
    assert.deepEqual(f.allocations, [[2048, 1024, true]]);
    assert.throws(() => f.source.DrawLength(f.layer, []), /not prepared/);
});

test("failure in the own-layer draw leaves the first write and skips finish", async () =>
{
    const f = fixture(), failure = Error("own draw failed");
    await f.source.PrepareTarget([2048, 1024]);
    const draw = f.compositor.Draw;
    let count = 0;
    f.compositor.Draw = (...args) =>
    {
        count++;
        if (count === 2) throw failure;
        return draw(...args);
    };
    assert.throws(() => f.source.DrawLength(f.layer, []), error => error === failure);
    assert.equal(count, 2);
    assert.deepEqual(f.events.map(event => event[0]), ["colors", "draw"]);
    assert.equal(f.allocations.length, 1);
});
