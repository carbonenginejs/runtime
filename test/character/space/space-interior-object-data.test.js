// The space per-object data a CjsEveChildInteriorAvatar draws its character with: the V5 character entries'
// 475-register vertex block (joints from register 0, world at 231, last frame's joints from 240 and world at 471) and
// their SH pixel block. The holder advances it once a frame; each area copies its joints of both frames through its
// own joint mapping.
//
// GPU-free: the dynamic, its model and the constant buffers are stand-ins (spaceInteriorFakes.js) holding what the
// renderable asks of them; the per-object and per-area data are the real classes.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsEveChildInteriorAvatar } from "../../../npm/dist/character/space/CjsEveChildInteriorAvatar.js";
import { CjsSpaceInteriorPerObjectData } from "../../../npm/dist/character/space/CjsSpaceInteriorPerObjectData.js";
import { Tr2Renderer } from "../../../npm/dist/trinity/core/Tr2Renderer.js";
import { trinity } from "../../../npm/dist/trinity/CjsTrinity.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { Area, Buffers, Dynamic, Mesh, Palette } from "./spaceInteriorFakes.js";

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT } = TriBatchType;
const { WORLD, JOINTS_LAST, WORLD_LAST, VERTEX_FLOATS } = CjsSpaceInteriorPerObjectData;
const VS = 0, PS = 1, VS_BIT = 1, PS_BIT = 2;
const IDENTITY = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ];

/**
 * A renderable bound to a dynamic.
 * @param {object} dynamic The dynamic.
 * @returns {CjsEveChildInteriorAvatar}
 */
function Renderable(dynamic)
{
    const renderable = new CjsEveChildInteriorAvatar();
    renderable.InitializeRenderable(null, dynamic);
    return renderable;
}

/**
 * The batches the renderable commits for one type, with its own per-object data.
 * @param {CjsEveChildInteriorAvatar} renderable The renderable.
 * @param {string} batchType A TriBatchType.
 * @returns {object[]}
 */
function Collect(renderable, batchType)
{
    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetBatches(accumulator, batchType, renderable.GetPerObjectData(accumulator));
    return accumulator.GetBatches();
}

/**
 * What one batch uploads for a technique with the given stages.
 * @param {object} batch The batch.
 * @param {number} mask Shader-stage bits.
 * @returns {{ uploaded: number, bound: Array<[number, number]>, floats: (stage: number) => Float32Array }}
 */
function Upload(batch, mask)
{
    const { buffers, context, bound, floats } = Buffers();
    const uploaded = batch.objectData.SetPerObjectDataToDevice(buffers, mask, context);
    return { uploaded, bound, floats };
}

test("the world transform is the holder's times the dynamic's skinning transform, and last frame's follows it", () =>
{
    const skinning = mat4.fromTranslation(mat4.create(), [ 0.5, 1.8, 0 ]);
    const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ], { transform: skinning });
    const renderable = Renderable(dynamic);

    const parent = mat4.fromRotationTranslation(mat4.create(), quat.setAxisAngle(quat.create(), [ 0, 1, 0 ], Math.PI / 2), [ 100, 0, -50 ]);
    renderable.UpdateSyncronous(null, { localToWorldTransform: parent });
    const first = mat4.multiply(mat4.create(), parent, skinning);
    const head = vec3.transformMat4(vec3.create(), [ 0, 0, 0 ], first);
    // The quarter turn about y takes the offset's x to -z; with the operands swapped it would stay on x.
    assert.ok(vec3.distance(head, [ 100, 1.8, -50.5 ]) < 1e-5, "the skinning offset under the holder's rotation and translation");

    const { floats } = Upload(Collect(renderable, OPAQUE)[0], VS_BIT);
    assert.deepEqual(Array.from(floats(VS).subarray(WORLD, WORLD + 16)), Array.from(new Float32Array(first)), "world at register 231");
    assert.deepEqual(Array.from(floats(VS).subarray(WORLD_LAST, WORLD_LAST + 16)), Array.from(new Float32Array(first)),
        "the first frame's last world is its own");

    const moved = mat4.fromTranslation(mat4.create(), [ 110, 0, -50 ]);
    renderable.UpdateSyncronous(null, { localToWorldTransform: moved });
    const second = Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS);
    assert.deepEqual(Array.from(second.subarray(WORLD, WORLD + 16)), Array.from(new Float32Array(mat4.multiply(mat4.create(), moved, skinning))));
    assert.deepEqual(Array.from(second.subarray(WORLD_LAST, WORLD_LAST + 16)), Array.from(new Float32Array(first)), "last world at register 471");

    const eye = Tr2Renderer.GetViewPosition();
    const distance = Math.hypot(eye[0] - 110.5, eye[1] - Math.fround(1.8), eye[2] + 50);
    assert.ok(Math.abs(renderable.GetSortValue() - distance) < 1e-9, "sorted by the camera's distance, as ships are");
});

test("the palette is copied each frame; a new rig starts both frames from its own pose", () =>
{
    const palette = Palette(2, 0);
    const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0, 1) }) ] }) ], { palette });
    const renderable = Renderable(dynamic);
    const joints = floats => [ Array.from(floats.subarray(0, 24)), Array.from(floats.subarray(JOINTS_LAST, JOINTS_LAST + 24)) ];

    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    assert.deepEqual(joints(Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS)), [ Array.from(Palette(2, 0)), Array.from(Palette(2, 0)) ],
        "the first frame is its own last frame");

    palette.set(Palette(2, 100)); // the animator rewrites its palette in place
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    assert.deepEqual(joints(Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS)), [ Array.from(Palette(2, 100)), Array.from(Palette(2, 0)) ],
        "this frame's joints from register 0, last frame's from 240");

    dynamic.palette = Palette(2, 500); // a rig swap mid-motion replaces the palette
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    assert.deepEqual(joints(Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS)), [ Array.from(Palette(2, 500)), Array.from(Palette(2, 500)) ],
        "the new rig has no last frame of the old one");

    renderable.InitializeRenderable(null, dynamic);
    dynamic.palette.set(Palette(2, 900));
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    assert.deepEqual(joints(Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS)), [ Array.from(Palette(2, 900)), Array.from(Palette(2, 900)) ],
        "rebinding starts afresh too");
});

test("an area's joints are filled at its first commit of a device frame and kept for the frame's other lists", () =>
{
    const palette = Palette(2, 0);
    const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0, 1) }) ] }) ], { palette });
    const renderable = Renderable(dynamic);
    const joints = floats => [ Array.from(floats.subarray(0, 24)), Array.from(floats.subarray(JOINTS_LAST, JOINTS_LAST + 24)) ];
    const saved = trinity.device;
    let frame = 7;
    trinity.device = { GetCurrentFrameCounter: () => frame }; // the frame counter is all the renderable asks of it
    try
    {
        renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
        const first = joints(Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS));
        assert.deepEqual(first, [ Array.from(Palette(2, 0)), Array.from(Palette(2, 0)) ]);

        palette.set(Palette(2, 100));
        renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
        assert.deepEqual(joints(Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS)), first,
            "a later list of the same frame keeps the joints its first commit filled");

        frame = 8;
        assert.deepEqual(joints(Upload(Collect(renderable, OPAQUE)[0], VS_BIT).floats(VS)), [ Array.from(Palette(2, 100)), Array.from(Palette(2, 0)) ],
            "the next frame fills them again");
    }
    finally
    {
        trinity.device = saved;
    }
});

test("each area copies its own joints through its own mapping, both frames; an unbound joint is the identity", () =>
{
    const palette = Palette(3, 0);
    const sleeve = Area("sleeve", { mapping: Uint32Array.of(2, 0) });
    const collar = Area("collar", { mapping: Uint32Array.of(1, 2, 0xffffffff) });
    const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ sleeve, collar ] }) ], { palette });
    const renderable = Renderable(dynamic);
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    palette.set(Palette(3, 1000));
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });

    const joint = (base, ix) => ix === 0xffffffff ? IDENTITY : Array.from(Palette(3, base).subarray(ix * 12, ix * 12 + 12));
    const batches = Collect(renderable, OPAQUE);
    assert.deepEqual(batches.map(batch => batch.shader.label), [ "sleeve", "collar" ]);
    for (const [ batch, mapping ] of [ [ batches[0], [ 2, 0 ] ], [ batches[1], [ 1, 2, 0xffffffff ] ] ])
    {
        const floats = Upload(batch, VS_BIT).floats(VS);
        assert.equal(floats.length, VERTEX_FLOATS, "475 registers");
        mapping.forEach((ix, j) =>
        {
            assert.deepEqual(Array.from(floats.subarray(j * 12, j * 12 + 12)), joint(1000, ix), `${batch.shader.label} joint ${j}, this frame`);
            assert.deepEqual(Array.from(floats.subarray(JOINTS_LAST + j * 12, JOINTS_LAST + j * 12 + 12)), joint(0, ix), `${batch.shader.label} joint ${j}, last frame`);
        });
    }
});

test("a vertex-only technique uploads the vertex block alone; one with a pixel stage adds the zero SH block", () =>
{
    const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ]);
    const renderable = Renderable(dynamic);
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    const batch = Collect(renderable, OPAQUE)[0];

    const depth = Upload(batch, VS_BIT);
    assert.equal(depth.uploaded, 1);
    assert.deepEqual(depth.bound, [ [ VS, 3 ] ], "the vertex block at the per-object vertex register only");

    const main = Upload(batch, VS_BIT | PS_BIT);
    assert.equal(main.uploaded, 2);
    assert.deepEqual(main.bound, [ [ VS, 3 ], [ PS, 4 ] ]);
    assert.deepEqual(Array.from(main.floats(PS)), new Array(96).fill(0), "seven SH coefficients, the interior's ambient and its character lighting settings, zero until the holder hands them");
});

test("areas carry the pick identity the scene sets on the per-object data, and the pick reports the dynamic", () =>
{
    const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ], [TRANSPARENT]: [ Area("hair", { mapping: Uint32Array.of(0) }) ] }) ]);
    const renderable = Renderable(dynamic);
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });

    const accumulator = new TriRenderBatchAccumulator();
    const data = renderable.GetPerObjectData(accumulator);
    data.SetPickingPointer(7n);
    data.SetUserData(3);
    renderable.GetPickingBatches(accumulator, 0xff, data);
    const batches = accumulator.GetBatches();
    assert.deepEqual(batches.map(batch => batch.shader.label), [ "body", "hair" ]);
    for (const batch of batches)
    {
        assert.equal(batch.objectData.GetPickingPointer(), 7n);
        assert.equal(batch.objectData.GetUserData(), 3);
    }
    assert.equal(renderable.GetID(0), dynamic);
});

test("no per-object data while the dynamic shows no model or is hidden", () =>
{
    const dynamic = Dynamic([]);
    const renderable = Renderable(dynamic);
    assert.notEqual(renderable.GetPerObjectData(null), null);
    dynamic.DoDisplay = () => false;
    assert.equal(renderable.GetPerObjectData(null), null);
    dynamic.DoDisplay = () => true;
    dynamic.visualModel = null;
    assert.equal(renderable.GetPerObjectData(null), null);
});

test("the custom area admits 77 joints in both frames and refuses the 78th", () =>
{
    assert.equal(CjsSpaceInteriorPerObjectData.MAX_JOINTS, 77);
    assert.deepEqual([ WORLD, CjsSpaceInteriorPerObjectData.BONE_OFFSETS, JOINTS_LAST, WORLD_LAST, VERTEX_FLOATS ],
        [ 231 * 4, 235 * 4, 240 * 4, 471 * 4, 475 * 4 ]);
    const mapping = Uint32Array.from({ length: 78 }, (_, i) => i);
    const areas = [ 69, 70, 73, 77, 78 ].map(n => Area(String(n), { mapping: mapping.slice(0, n) }));
    const palette = Palette(78, 0);
    const renderable = Renderable(Dynamic([ Mesh({ [OPAQUE]: areas }) ], { palette }));
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    palette.set(Palette(78, 1000));
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    const batches = Collect(renderable, OPAQUE);
    assert.deepEqual(batches.map(batch => batch.shader.label), [ "69", "70", "73", "77" ]);
    const floats = Upload(batches[3], VS_BIT).floats(VS);
    assert.equal(floats.byteLength, 7600);
    assert.deepEqual(floats.slice(0, WORLD), Palette(77, 1000));
    assert.deepEqual(floats.slice(JOINTS_LAST, WORLD_LAST), Palette(77, 0));
    assert.deepEqual(floats.slice(WORLD, WORLD + 16), mat4.create());
    assert.deepEqual(floats.slice(WORLD_LAST), mat4.create());
});
