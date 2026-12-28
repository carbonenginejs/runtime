import assert from "node:assert/strict";
import test from "node:test";
import { Tny } from "../../npm/dist/wrap/services/Tny.js";

// A Tny whose loop runs on stub engine parts: rAF callbacks are queued for the test to run, the main context's
// frame limit is a flag, and WaitForFrame hands back a promise the test settles.
function harness()
{
    const frames = [];
    globalThis.requestAnimationFrame = callback => frames.push(callback);
    globalThis.cancelAnimationFrame = () => {};
    const state = { limit: false, ticks: 0, waits: 0, retire: null };
    const tny = new Tny();
    tny._engine = {
        Tr2RenderJobs: class { recurring = []; },
        TriRenderJob: class { steps = []; },
        TriStepPythonCB: class { SetCallback() {} },
        Tr2RenderContext_GetMainThreadRenderContext: () => ({ IsFrameLimitReached: () => state.limit }),
        trinity: { device: { GetRenderJobs: () => null, SetRenderJobs() {} } }
    };
    tny.backend = { al: { WaitForFrame: () => { state.waits++; return new Promise(resolve => { state.retire = resolve; }); } } };
    tny.library = { Tick: () => { state.ticks++; } };
    tny.input = { Update() {} };
    tny._FitCanvas = () => {};
    tny._Start();
    return { tny, frames, state };
}

test("Tny ticks the library and asks for the next frame first while the GPU is under its frame limit", () =>
{
    const { frames, state } = harness();
    assert.equal(frames.length, 1);
    frames.shift()(16);
    assert.equal(state.ticks, 1);
    assert.equal(state.waits, 0);
    assert.equal(frames.length, 1);
});

test("Tny pumps nothing at the frame limit and asks for the next frame once the oldest frame is done", async () =>
{
    const { frames, state } = harness();
    state.limit = true;
    frames.shift()(16);
    assert.equal(state.ticks, 0);
    assert.equal(state.waits, 1);
    assert.equal(frames.length, 0);

    state.limit = false;
    state.retire();
    await Promise.resolve();
    assert.equal(frames.length, 1);
    frames.shift()(33);
    assert.equal(state.ticks, 1);
});

test("Tny asks for no frame when the oldest frame is done after the loop stopped", async () =>
{
    const { tny, frames, state } = harness();
    state.limit = true;
    frames.shift()(16);
    tny.library = null;
    state.retire();
    await Promise.resolve();
    assert.equal(frames.length, 0);
});
