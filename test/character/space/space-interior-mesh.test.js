// An interior mesh carried by a character in a space scene: the character's holder hands its children the dynamic's
// skinning palette as their bones and its world transform as theirs, as EveSpaceObject2 hands its effect children its
// updater's bones (EveSpaceObject2.cpp:594), so an EveChildModifierAttachToBone puts the mesh on one of the dynamic's
// bones: Carbon's row-vector bone * world (EveChildModifierAttachToBone.cpp:14-24), the holder's world after the bone.
// The holder also hands the mesh its interior's lighting inputs.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsEveChildInteriorAvatar } from "../../../npm/dist/character/space/CjsEveChildInteriorAvatar.js";
import { CjsEveChildInteriorMesh } from "../../../npm/dist/character/space/CjsEveChildInteriorMesh.js";
import { EveChildModifierAttachToBone } from "../../../npm/dist/trinity/eve/child/modifiers/EveChildModifierAttachToBone.js";
import { EveChildUpdateParams } from "../../../npm/dist/trinity/eve/EveChildUpdateParams.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { Dynamic } from "./spaceInteriorFakes.js";

/**
 * Packs a matrix as one joint of a skinning palette, twelve floats: each row of the matrix as Carbon's Float4x3 holds it,
 * as Tr2GrannyAnimation packs its mesh palette.
 * @param {Float32Array} palette The palette.
 * @param {number} joint The joint.
 * @param {mat4} m The matrix.
 * @returns {void}
 */
function PackJoint(palette, joint, m)
{
    const at = joint * 12;
    for (let row = 0; row < 3; row++) for (let column = 0; column < 4; column++) palette[at + row * 4 + column] = m[column * 4 + row];
}

/**
 * A holder for a dynamic whose palette holds `joints` joints, with an interior mesh on joint `bone`.
 * @param {number} joints The palette's joints.
 * @param {number} bone The joint the mesh rides.
 * @returns {{ holder: CjsEveChildInteriorAvatar, mesh: CjsEveChildInteriorMesh, dynamic: object }}
 */
function Carried(joints, bone)
{
    const dynamic = Dynamic([], { palette: new Float32Array(joints * 12) });
    dynamic.skinningMatrixCount = joints;
    const holder = new CjsEveChildInteriorAvatar();
    holder.InitializeRenderable(null, dynamic);

    const mesh = new CjsEveChildInteriorMesh();
    const attach = new EveChildModifierAttachToBone();
    attach.boneIndex = bone;
    mesh.transformModifiers.push(attach);
    holder.objects.push(mesh);
    return { holder, mesh, dynamic };
}

test("an interior mesh rides its character's bone under a rotated, non-uniformly scaled holder", () =>
{
    const { holder, mesh, dynamic } = Carried(4, 2);

    // The bone: a turn, a stretch and a move, as a skin matrix (bone now times inverse bind) can be.
    const bone = mat4.fromRotationTranslationScale(mat4.create(), quat.setAxisAngle(quat.create(), [ 0.3, 1, 0.2 ], 0.9), [ 0.1, 1.4, -0.12 ], [ 1, 1.2, 0.8 ]);
    PackJoint(dynamic.palette, 2, bone);
    PackJoint(dynamic.palette, 1, mat4.fromTranslation(mat4.create(), [ 50, 50, 50 ]));
    mat4.fromRotationTranslationScale(dynamic.transform, quat.setAxisAngle(quat.create(), [ 0, 1, 0 ], 0.4), [ 0, 0.2, 0 ], [ 1.1, 1.1, 1.1 ]);

    const params = new EveChildUpdateParams();
    mat4.fromRotationTranslationScale(params.localToWorldTransform, quat.setAxisAngle(quat.create(), [ 1, 0.5, 0 ], 1.1), [ 5, -3, 12 ], [ 2, 0.5, 1.5 ]);
    holder.UpdateSyncronous(null, params);
    holder.UpdateAsyncronous(null, params);

    // Carbon (row-vector): bone * skinning * parent; gl: parent . skinning . bone.
    const expected = mat4.multiply(mat4.create(), mat4.multiply(mat4.create(), params.localToWorldTransform, dynamic.transform), bone);
    for (let i = 0; i < 16; i++) assert.ok(Math.abs(mesh.worldTransform[i] - expected[i]) < 1e-5, `element ${i}: ${mesh.worldTransform[i]} against ${expected[i]}`);

    // A basis element, not only the translation, so a transposed or swapped composition fails.
    assert.ok(Math.abs(expected[1]) > 0.05);
});

test("an interior mesh follows its bone from frame to frame", () =>
{
    const { holder, mesh, dynamic } = Carried(3, 1);
    const params = new EveChildUpdateParams();

    PackJoint(dynamic.palette, 1, mat4.fromTranslation(mat4.create(), [ 0, 1, 0 ]));
    holder.UpdateSyncronous(null, params);
    holder.UpdateAsyncronous(null, params);
    assert.deepEqual(Array.from(mesh.worldTransform.subarray(12, 15)), [ 0, 1, 0 ]);

    PackJoint(dynamic.palette, 1, mat4.fromTranslation(mat4.create(), [ 0, 2, 0.5 ]));
    holder.UpdateSyncronous(null, params);
    holder.UpdateAsyncronous(null, params);
    assert.deepEqual(Array.from(mesh.worldTransform.subarray(12, 15)), [ 0, 2, 0.5 ]);
});

test("the holder hands its interior meshes its lighting inputs", () =>
{
    const { holder, mesh } = Carried(1, 0);

    const lighting = Float32Array.from({ length: 64 }, (_, i) => i / 64);
    holder.SetCharacterLighting(lighting);
    assert.deepEqual(Array.from(mesh._interiorData.characterLighting), Array.from(lighting));

    const sh = Float32Array.from({ length: 28 }, (_, i) => i + 1);
    holder.SetShaderData(sh);
    assert.deepEqual(Array.from(mesh._interiorData.shLighting), Array.from(sh));

    holder.SetAmbientColor([ 0.1, 0.2, 0.3, 1 ]);
    assert.deepEqual(Array.from(mesh._interiorData.ambientColor), [ 0.1, 0.2, 0.3, 1 ].map(Math.fround));
});

test("an interior mesh with no mesh draws nothing", () =>
{
    const { mesh } = Carried(1, 0);
    assert.equal(mesh.GetPerObjectData(null), null);
    assert.equal(mesh.GetBatches(null, 0, null), false);
});

test("a hidden character is not collected, nor are its interior meshes; shown again, it is", () =>
{
    const { holder, mesh } = Carried(1, 0);
    holder._isVisible = true;
    mesh.GetRenderables = renderables => renderables.push(mesh);

    holder.display = false;
    holder.UpdateVisibility(null, null, 0);
    const hidden = [];
    holder.GetRenderables(hidden);
    assert.deepEqual(hidden, []);

    holder.display = true;
    holder._isVisible = true;
    const shown = [];
    holder.GetRenderables(shown);
    assert.deepEqual(shown, [ holder, mesh ]);
});

test("a character's interior meshes leave its registry with it, as EveChildContainer's objects do", async () =>
{
    // EveChildContainer::RegisterComponents and UnRegisterComponents (EveChildContainer.cpp:262-310): the children join and
    // leave with their holder. Before UnRegisterComponents was ported, a removed character's meshes stayed registered.
    const { EveSpaceScene } = await import("../../../npm/dist/trinity/index.js");
    const registry = new EveSpaceScene().componentRegistry;
    const { holder, mesh } = Carried(2, 1);

    holder.Register(registry);
    assert.equal(holder.GetComponentRegistry(), registry);
    assert.equal(mesh.GetComponentRegistry(), registry);

    holder.UnRegister(registry);
    assert.equal(holder.GetComponentRegistry(), null);
    assert.equal(mesh.GetComponentRegistry(), null);
});

test("a character's interior meshes that arrive by load take it as parent at Initialize, as EveChildContainer's objects do", () =>
{
    // A load or `from` fills `objects` with no insert event (EveChildContainer.cpp:65-76 registers them at Initialize).
    const holder = new CjsEveChildInteriorAvatar();
    const mesh = new CjsEveChildInteriorMesh();
    holder.objects.SetNotify(null);
    holder.objects.push(mesh);
    holder.objects.SetNotify(holder);
    assert.equal(mesh.GetParent(), null);

    holder.Initialize();
    assert.equal(mesh.GetParent(), holder);
});
