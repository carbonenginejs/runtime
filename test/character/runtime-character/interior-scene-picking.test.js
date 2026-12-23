import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { ITr2PickableScene } from "../../../npm/dist/trinity/index.js";

const { PICK_OBJECT, PICK_AREA, PICK_POSITION, PICK_UV } = ITr2PickableScene.PickComponent;

/** One picked pixel's 16 bytes: blue, green, red and alpha floats, as the float pick target stores them. */
function Pixel(b, g, r, a)
{
    return new Uint8Array(Float32Array.of(b, g, r, a).buffer);
}

test("the interior scene is a pickable scene with its own float pick target", () =>
{
    const scene = new Tr2InteriorScene();
    assert.equal(BeClasses.DynamicCast(scene, ITr2PickableScene), scene);
    assert.equal(scene.RenderPickingAreasForComponents(PICK_OBJECT), true);
    assert.ok(scene.GetPickBuffer());
    assert.notEqual(scene.GetOpaquePickingBatchAccumulator(), scene.GetPickingBatchAccumulator());
});

test("all four components take two passes, UV second; anything else takes one (Tr2InteriorScene.cpp:1342-1355)", () =>
{
    const scene = new Tr2InteriorScene();
    assert.deepEqual(scene.GetRequiredPasses(PICK_OBJECT | PICK_AREA | PICK_POSITION | PICK_UV), [ PICK_OBJECT | PICK_AREA | PICK_POSITION, PICK_UV ]);
    assert.deepEqual(scene.GetRequiredPasses(PICK_OBJECT), [ PICK_OBJECT ]);
    assert.deepEqual(scene.GetRequiredPasses(PICK_UV), [ PICK_UV ]);
});

test("a pick pixel decodes as Carbon's DecodeBufferPixel (Tr2InteriorScene.cpp:1357-1386)", () =>
{
    const scene = new Tr2InteriorScene();
    const object = {};
    scene.DecodeBufferPixel(Pixel(3, 2, 0.25, 0), PICK_OBJECT | PICK_AREA | PICK_POSITION, object);
    assert.deepEqual(object, { objectId: 2, areaId: 2, depth: 0.25 }, "blue + 0.5 - 1 is the object, green the area, red the depth");

    const empty = {};
    scene.DecodeBufferPixel(Pixel(0, 0, 0, 0), PICK_OBJECT, empty);
    assert.equal(empty.objectId, 0xffff, "a cleared pixel decrements to no object");

    const uv = {};
    scene.DecodeBufferPixel(Pixel(1, 4, 0.5, 0.75), PICK_UV, uv);
    assert.deepEqual(uv, { objectId: 0, uv: [ 0.5, 0.75 ], areaId: 4 }, "a UV pass reads u from red, v from alpha, the area from green");

    const uvDepth = {};
    scene.DecodeBufferPixel(Pixel(1, 0.4, 0.5, 0.75), PICK_UV | PICK_POSITION, uvDepth);
    assert.equal(Math.fround(uvDepth.depth), Math.fround(0.4), "with position too, green is the depth");
});

test("Pick answers each produced component as PyPick does (Tr2InteriorScene_Blue.cpp:119-212)", async t =>
{
    const scene = new Tr2InteriorScene();
    const object = { name: "head" };
    const requested = [];
    t.mock.method(ITr2PickableScene.prototype, "PickObject", async (_context, _x, _y, _projection, _view, _viewport, results) =>
    {
        requested.push(results.components);
        Object.assign(results, { components: PICK_OBJECT | PICK_AREA | PICK_UV, object, area: (3 << 8) | 2, uv: [ 0.25, 0.5 ] });
    });
    const picked = await scene.Pick(1, 2, null, null, null, PICK_OBJECT | PICK_AREA | PICK_UV);
    assert.deepEqual(requested, [ PICK_OBJECT | PICK_AREA | PICK_UV ]);
    assert.equal(picked.get(PICK_OBJECT), object);
    assert.deepEqual(picked.get(PICK_AREA), [ 3, 1 ], "mesh from the high bits, area rebased from 1");
    assert.deepEqual(picked.get(PICK_UV), [ 0.25, 0.5 ]);
    assert.equal(picked.has(PICK_POSITION), false, "a component the pick did not produce has no entry");
});

test("Pick rebases area 0 as Carbon's unsigned int (Tr2InteriorScene_Blue.cpp:179-188)", async t =>
{
    const scene = new Tr2InteriorScene();
    t.mock.method(ITr2PickableScene.prototype, "PickObject", async (_context, _x, _y, _projection, _view, _viewport, results) =>
    {
        Object.assign(results, { object: {}, area: 4 << 8 });
    });
    const picked = await scene.Pick(1, 2, null, null, null, PICK_OBJECT | PICK_AREA);
    assert.deepEqual(picked.get(PICK_AREA), [ 4, 0xffffffff ]);
});

test("PickObjectAndArea answers the object, its mesh and its area, or null (Tr2InteriorScene_Blue.cpp:214-272)", async t =>
{
    const scene = new Tr2InteriorScene();
    const object = { name: "head" };
    const requested = [];
    const answers = [ { object, area: (3 << 8) | 2 }, { object, area: 5 << 8 }, { object: null, area: 0 } ];
    t.mock.method(ITr2PickableScene.prototype, "PickObject", async (_context, x, y, _projection, _view, _viewport, results) =>
    {
        requested.push([ x, y, results.components ]);
        Object.assign(results, answers.shift());
    });
    assert.deepEqual(await scene.PickObjectAndArea(1, 2, null, null, null), [ object, [ 3, 1 ] ], "mesh from the high bits, area rebased from 1");
    assert.deepEqual(await scene.PickObjectAndArea(1, 2, null, null, null), [ object, [ 5, 0xffffffff ] ], "area 0 rebases as Carbon's unsigned int");
    assert.equal(await scene.PickObjectAndArea(1, 2, null, null, null), null, "a miss answers null");
    assert.deepEqual(requested, [ [ 1, 2, PICK_OBJECT | PICK_AREA ], [ 1, 2, PICK_OBJECT | PICK_AREA ], [ 1, 2, PICK_OBJECT | PICK_AREA ] ]);
});

test("PickPointAndObject answers the object and the world point, or null (Tr2InteriorScene_Blue.cpp:274-323)", async t =>
{
    const scene = new Tr2InteriorScene();
    const object = { name: "head" };
    const position = [ 1, 2, 3 ];
    const requested = [];
    const answers = [ { object, position }, { object: null } ];
    t.mock.method(ITr2PickableScene.prototype, "PickObject", async (_context, _x, _y, _projection, _view, _viewport, results) =>
    {
        requested.push(results.components);
        Object.assign(results, answers.shift());
    });
    assert.deepEqual(await scene.PickPointAndObject(4, 5, null, null, null), [ object, [ 1, 2, 3 ] ]);
    assert.equal(await scene.PickPointAndObject(4, 5, null, null, null), null, "a miss answers null");
    assert.deepEqual(requested, [ PICK_OBJECT | PICK_POSITION, PICK_OBJECT | PICK_POSITION ]);
});

test("every pick re-runs the candidate query (CE-227, adapted: Carbon reuses the first pick's list)", t =>
{
    const scene = new Tr2InteriorScene();
    const first = { name: "first" }, later = { name: "later" };
    const found = [ [ first ], [ first, later ] ];
    let queries = 0;
    t.mock.method(scene, "_ResolveVisibility", function ()
    {
        for (const object of found[queries]) this._visibleObjects.push(object);
        queries++;
    });
    assert.deepEqual(scene.GetPickingObjectsToRender([ 0, 0, 1 ]), [ first ]);
    // An object added after the first pick is a candidate of the next one.
    assert.deepEqual(scene.GetPickingObjectsToRender([ 0, 0, 1 ]), [ first, later ]);
    assert.equal(queries, 2);
});
