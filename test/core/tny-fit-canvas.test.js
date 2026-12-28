import assert from "node:assert/strict";
import test from "node:test";
import { Tny } from "../../npm/dist/wrap/services/Tny.js";

// A Tny on a stub canvas whose layout reads are counted, and a stub device that records the sizes it is given.
function harness()
{
    const reads = { count: 0 };
    const layout = { width: 800, height: 450 };
    const canvas = {
        width: 300, height: 150,
        get clientWidth() { reads.count++; return layout.width; },
        get clientHeight() { reads.count++; return layout.height; }
    };
    const applied = [];
    const tny = new Tny();
    tny.canvas = canvas;
    tny.pixelRatio = 2;
    tny._engine = { trinity: { device: {
        adapter: null,
        GetPresentParameters: () => ({}),
        SetPresentation() {},
        SetPresentParameters: (adapter, parameters) => { applied.push(parameters.mode); return true; }
    } } };
    return { tny, canvas, layout, reads, applied };
}

test("Tny sizes the back buffer from the size it last read, without reading layout in the frame", () =>
{
    const { tny, reads, applied } = harness();
    tny._OnResize();
    reads.count = 0;
    tny._FitCanvas();
    assert.equal(reads.count, 0);
    assert.deepEqual(applied, [ { width: 1600, height: 900 } ]);
});

test("Tny reads the canvas size again on a resize, and the next frame applies it", () =>
{
    const { tny, canvas, layout, applied } = harness();
    tny._OnResize();
    tny._FitCanvas();
    canvas.width = 1600;
    canvas.height = 900;
    layout.width = 640;
    layout.height = 360;
    tny._FitCanvas();
    assert.equal(applied.length, 1);
    tny._OnResize();
    tny._FitCanvas();
    assert.deepEqual(applied[1], { width: 1280, height: 720 });
});
