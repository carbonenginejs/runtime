// CjsSpaceInterior placed as EveEffectRoot2 is: its scaling, rotation and translation make its local-to-world transform
// each update; its characters' draws, its culling and its model centre follow it. The same update registers the scene
// values its characters' V5 entries read, the sun scale among them.
//
// GPU-free. The dynamic is a real Tr2IntSkinnedObject, so the interior's list admits it, with its update, LOD, box,
// skinning transform and palette replaced by fixed values: a two-metre box at its origin.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior, Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";
import { Tr2VariableStore, TriFrustum, TriViewport } from "../../../npm/dist/trinity/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";

/**
 * A dynamic with a box from (-0.5, 0, -0.5) to (0.5, 2, 0.5) in the interior's space, standing 0.25 above its origin.
 * @returns {Tr2IntSkinnedObject}
 */
function Dynamic()
{
    const dynamic = new Tr2IntSkinnedObject();
    const skinning = mat4.fromTranslation(mat4.create(), [ 0, 0.25, 0 ]), palette = new Float32Array(12);
    Object.assign(dynamic, {
        PrePhysicsUpdate() {},
        PostPhysicsUpdate() {},
        SetLOD() {},
        GetWorldBoundingBox(min, max)
        {
            vec3.set(min, -0.5, 0, -0.5);
            vec3.set(max, 0.5, 2, 0.5);
            return true;
        },
        GetSkinningTransform: () => skinning,
        GetSkinningMatrices: () => palette
    });
    return dynamic;
}

/**
 * An update context: the time, and a frustum from a camera at `eye` looking at `target`.
 * @param {number[]} eye The eye.
 * @param {number[]} target The point looked at.
 * @returns {{ GetTime: () => number, GetFrustum: () => TriFrustum }}
 */
function Context(eye, target)
{
    const view = mat4.lookAt(mat4.create(), eye, target, [ 0, 1, 0 ]);
    const projection = mat4.perspectiveZO(mat4.create(), 0.9, 1, 0.1, 100);
    const viewport = TriViewport.from({ x: 0, y: 0, width: 64, height: 64 });
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(view, vec3.fromValues(eye[0], eye[1], eye[2]), projection, viewport);
    return { GetTime: () => 0, GetFrustum: () => frustum };
}

/**
 * An interior holding one dynamic, placed at (100, 0, -50), turned a quarter about y and scaled 2.
 * @returns {{ interior: CjsSpaceInterior, dynamic: Tr2IntSkinnedObject, placement: mat4 }}
 */
function Placed()
{
    const interior = new CjsSpaceInterior(), dynamic = Dynamic();
    interior.AddDynamic(dynamic);
    vec3.set(interior.translation, 100, 0, -50);
    quat.setAxisAngle(interior.rotation, [ 0, 1, 0 ], Math.PI / 2);
    vec3.set(interior.scaling, 2, 2, 2);
    const placement = mat4.fromRotationTranslationScale(mat4.create(), interior.rotation, interior.translation, interior.scaling);
    return { interior, dynamic, placement };
}

test("the update makes the local-to-world transform from scaling, rotation and translation", () =>
{
    const { interior, placement } = Placed();
    const before = mat4.create();
    interior.GetLocalToWorldTransform(before);
    assert.deepEqual(Array.from(before), Array.from(mat4.create()), "the identity until the first update");

    interior.UpdateSyncronous(Context([ 0, 0, 10 ], [ 0, 0, 0 ]));
    const after = mat4.create();
    interior.GetLocalToWorldTransform(after);
    assert.deepEqual(Array.from(after), Array.from(placement));

    const centre = vec3.create();
    interior.GetModelCenterWorldPosition(centre);
    assert.deepEqual(Array.from(centre), Array.from(vec3.transformMat4(vec3.create(), [ 0, 1, 0 ], placement)),
        "the members' box centre through the placement");
});

test("a character draws at the placement times its own skinning transform", () =>
{
    const { interior, dynamic, placement } = Placed();
    interior.UpdateSyncronous(Context([ 0, 0, 10 ], [ 0, 0, 0 ]));
    // The stand-in shows no model, so GetPerObjectData answers null; the data it would hand out is read directly.
    const world = interior.renderables[0]._perObjectData.worldTransform;
    assert.deepEqual(Array.from(world), Array.from(mat4.multiply(mat4.create(), placement, dynamic.GetSkinningTransform())));
});

test("culling tests the character's box at the placement", () =>
{
    const { interior } = Placed();
    const atPlacement = Context([ 100, 2, -40 ], [ 100, 2, -50 ]);
    interior.UpdateSyncronous(atPlacement);
    interior.UpdateVisibility(atPlacement, mat4.create());
    assert.deepEqual(interior.GetRenderables__Impostors([], null), [ interior.renderables[0] ], "seen where it was placed");

    const atOrigin = Context([ 0, 2, 10 ], [ 0, 2, 0 ]);
    interior.UpdateVisibility(atOrigin, mat4.create());
    assert.deepEqual(interior.GetRenderables__Impostors([], null), [], "not where its unplaced box would be");

    vec3.set(interior.translation, 0, 0, 0);
    interior.UpdateSyncronous(atOrigin);
    interior.UpdateVisibility(atOrigin, mat4.create());
    assert.deepEqual(interior.GetRenderables__Impostors([], null), [ interior.renderables[0] ], "moved back, seen at the origin");
});

test("the update registers CharacterSpaceSceneData on the global store, the hair shadow dither in y and its sun scale in z", () =>
{
    const { interior } = Placed();
    const value = () => Array.from(Tr2VariableStore.globalStore().FindLocalVariable("CharacterSpaceSceneData").GetValue());

    assert.equal(interior.sunScale, 1, "the full sun by default");
    interior.UpdateSyncronous(Context([ 0, 0, 10 ], [ 0, 0, 0 ]));
    assert.deepEqual(value(), [ 1, 0, 1, 0 ], "unmirrored, the shipped hair shadow, full sun");

    interior.sunScale = 0;
    interior.UpdateSyncronous(Context([ 0, 0, 10 ], [ 0, 0, 0 ]));
    assert.deepEqual(value(), [ 1, 0, 0, 0 ], "the sun kept from its characters");

    CjsSpaceInterior.characterHairShadowDither = true;
    try
    {
        interior.UpdateSyncronous(Context([ 0, 0, 10 ], [ 0, 0, 0 ]));
        assert.deepEqual(value(), [ 1, 1, 0, 0 ], "the hair shadow dither on");
    }
    finally { CjsSpaceInterior.characterHairShadowDither = false; }
});

test("the update registers its reflection scale on the global store as CharacterSpaceReflection", () =>
{
    const { interior } = Placed();
    const value = () => Array.from(Tr2VariableStore.globalStore().FindLocalVariable("CharacterSpaceReflection").GetValue());

    interior.UpdateSyncronous(Context([ 0, 0, 10 ], [ 0, 0, 0 ]));
    assert.deepEqual(value(), [ 1, 1, 1, 0 ], "skin and garment reflection at full gain by default");

    interior.reflectionScale[0] = 0;
    interior.reflectionScale[1] = 0.5;
    interior.UpdateSyncronous(Context([ 0, 0, 10 ], [ 0, 0, 0 ]));
    assert.deepEqual(value(), [ 0, 0.5, 1, 0 ], "the skin's off, the garment's at half");
});
