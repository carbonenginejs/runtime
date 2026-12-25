// The space interior as the scene's SH receiver, in EveSwarm's shape: the scene asks the interior, one sample for the
// whole interior at its translation, faded in by its size on screen as EveSpaceObject2 fades its own
// (EveSpaceObject2.cpp:1394-1404); the interior hands each renderable the coefficients at its next update, as EveSwarm
// hands each EveSwarmRenderable its pixel data (EveSwarm.cpp:148, :463, :483); leaving the scene clears them. And a
// mirrored placement reverses the renderable's winding, as EveChildMesh's (EveChildMesh.cpp:990).
//
// GPU-free: the dynamics, their models and the constant buffers are stand-ins (spaceInteriorFakes.js); the interior,
// renderable, per-object data, scene and SH manager are the real classes.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior } from "../../../npm/dist/character/index.js";
import { EveSpaceScene, LightData, Tr2PointLight, Tr2ShLightingManager } from "../../../npm/dist/trinity/index.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { Area, Buffers, Dynamic, Mesh } from "./spaceInteriorFakes.js";

const { TRIBATCHTYPE_OPAQUE: OPAQUE } = TriBatchType;
const PS = 1, PS_BIT = 2;

/**
 * A scene whose SH manager is lit by one point light, with the detail thresholds the fade reads.
 * @param {number[]} position The light's position.
 * @returns {EveSpaceScene}
 */
function LitScene(position)
{
    const manager = new Tr2ShLightingManager();
    manager.UpdateWithDirectionalLight(vec3.fromValues(0, 1, 0), vec3.fromValues(1, 1, 1));
    const light = new Tr2PointLight();
    light.SetLightData(Object.assign(new LightData(), { position, radius: 40, brightness: 1, color: [ 1, 1, 1, 1 ] }));
    manager.lights.push(light);
    manager.UpdateSourceData();

    const scene = new EveSpaceScene();
    scene.shLightingManager = manager;
    scene.updateContext.lowDetailThreshold = 10;
    scene.updateContext.mediumDetailThreshold = 50;
    return scene;
}

/**
 * Ends the scene after unbinding the interiors' renderables from their stand-in dynamics, which are not Blue objects.
 * @param {EveSpaceScene} scene The scene.
 * @param {CjsSpaceInterior[]} interiors The interiors.
 * @returns {void}
 */
function End(scene, interiors)
{
    for (const interior of interiors)
    {
        for (const renderable of interior.renderables) renderable.InitializeRenderable(null, null);
    }
    scene.Destruct();
}

/**
 * An interior at a translation holding one stand-in dynamic, sized on screen past the fade. The stand-in is not an
 * ITr2InteriorDynamic, so `dynamics` refuses it, but its renderable is made and bound, which is all these tests read.
 * @param {number[]} translation Its translation.
 * @returns {{ interior: CjsSpaceInterior, dynamic: object }}
 */
function Interior(translation)
{
    const interior = new CjsSpaceInterior();
    vec3.copy(interior.translation, translation);
    const dynamic = Object.assign(Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ]), {
        PrePhysicsUpdate() {},
        PostPhysicsUpdate() {}
    });
    interior.AddDynamic(dynamic);
    interior._estimatedPixelDiameterWithChildren = 100;
    interior._boundingSphereRadius = 2;
    return { interior, dynamic };
}

/**
 * The SH registers of the pixel block the interior's first renderable uploads with its opaque batch, the first seven.
 * @param {CjsSpaceInterior} interior The interior.
 * @returns {number[]}
 */
function UploadedSh(interior)
{
    const renderable = interior.renderables[0];
    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetBatches(accumulator, OPAQUE, renderable.GetPerObjectData(accumulator));
    const { buffers, context, floats } = Buffers();
    accumulator.GetBatches()[0].objectData.SetPerObjectDataToDevice(buffers, PS_BIT, context);
    return Array.from(floats(PS)).slice(0, 7 * 4);
}

test("the scene samples SH once per interior at its translation, and each renderable takes it at the next update", t =>
{
    const scene = LitScene([ 0, 0, 8 ]);
    const near = Interior([ 0, 0, 0 ]), far = Interior([ 0, 0, 60 ]);
    t.after(() => End(scene, [ near.interior, far.interior ]));
    near.interior.AddDynamic(Object.assign(Dynamic([ Mesh({ [OPAQUE]: [ Area("second", { mapping: Uint32Array.of(0) }) ] }) ]), {
        PrePhysicsUpdate() {},
        PostPhysicsUpdate() {}
    }));
    assert.equal(scene.objects.Append(near.interior), true);
    assert.equal(scene.objects.Append(far.interior), true);

    assert.equal(scene.UpdateShLighting([ near.interior, far.interior ]), 2, "both interiors are receivers");
    const nearSh = Array.from(near.interior._shLightingCoefficients), farSh = Array.from(far.interior._shLightingCoefficients);
    assert.ok(Math.abs(nearSh[3]) > 0, "the light reaches the near interior");
    assert.notDeepEqual(nearSh, farSh, "each interior samples at its own translation");
    const expected = new Float32Array(28);
    scene.shLightingManager.GetLighting(vec3.fromValues(0, 0, 0), 1, 2 * 0.3, expected);
    assert.deepEqual(nearSh, Array.from(expected), "one sample at the translation, at full intensity past the fade");

    for (const renderable of near.interior.renderables)
    {
        assert.deepEqual(Array.from(renderable._perObjectData.shLighting), new Array(28).fill(0), "a renderable has nothing before its holder's update");
    }
    near.interior.UpdateSyncronous(scene.updateContext);
    far.interior.UpdateSyncronous(scene.updateContext);
    for (const renderable of near.interior.renderables)
    {
        assert.deepEqual(Array.from(renderable._perObjectData.shLighting), nearSh, "every renderable of the interior takes its sample");
    }
    assert.deepEqual(UploadedSh(near.interior), nearSh, "and uploads it as CharacterObjectDataPS.ShLighting");
    assert.deepEqual(UploadedSh(far.interior), farSh);
});

test("its SH gain scales what it hands its characters, per interior and per character; its own sample is not scaled", t =>
{
    const scene = LitScene([ 0, 0, 8 ]);
    const { interior } = Interior([ 0, 0, 0 ]);
    t.after(() => End(scene, [ interior ]));
    assert.equal(interior.shLightingScale, 1, "as sampled by default");
    assert.equal(scene.objects.Append(interior), true);
    scene.UpdateShLighting([ interior ]);
    const sampled = Array.from(interior._shLightingCoefficients);
    assert.ok(Math.abs(sampled[3]) > 0, "the light reaches it");

    interior.shLightingScale = 0.5;
    interior.UpdateSyncronous(scene.updateContext);
    assert.deepEqual(Array.from(interior.renderables[0]._perObjectData.shLighting), sampled.map(v => Math.fround(v * 0.5)), "per interior, half");
    assert.deepEqual(Array.from(interior._shLightingCoefficients), sampled, "its own sample, which its statics take, is not scaled");

    interior.shLightingSampling = CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_CHARACTER;
    interior.UpdateShLighting(scene.shLightingManager, {
        GetFrustum: () => ({ GetPixelSizeAccrossEst: () => 100 }),
        GetLowDetailThreshold: () => 10,
        GetMediumDetailThreshold: () => 50
    });
    const expected = new Float32Array(28);
    scene.shLightingManager.GetLighting(vec3.fromValues(0, 0, 0), 0.5, Math.sqrt(3) * 0.3, expected);
    assert.deepEqual(Array.from(interior.renderables[0]._perObjectData.shLighting), Array.from(expected), "per character, its sample at half");

    interior.shLightingScale = 0;
    interior.UpdateShLighting(scene.shLightingManager, {
        GetFrustum: () => ({ GetPixelSizeAccrossEst: () => 100 }),
        GetLowDetailThreshold: () => 10,
        GetMediumDetailThreshold: () => 50
    });
    scene.shLightingManager.GetLighting(vec3.fromValues(0, 0, 0), 0, Math.sqrt(3) * 0.3, expected);
    assert.deepEqual(Array.from(interior.renderables[0]._perObjectData.shLighting), Array.from(expected), "at 0, the sample at no intensity");
});

test("below the low-detail threshold the interior takes no SH, and the fade scales it in", t =>
{
    const scene = LitScene([ 0, 0, 8 ]);
    const { interior } = Interior([ 0, 0, 0 ]);
    t.after(() => End(scene, [ interior ]));

    interior._estimatedPixelDiameterWithChildren = 5;
    interior.UpdateShLighting(scene.shLightingManager, scene.updateContext);
    assert.deepEqual(Array.from(interior._shLightingCoefficients), new Array(28).fill(0), "too small on screen");

    // (15 - 10) / ((50 - 10) * 0.25): half way through the fade.
    interior._estimatedPixelDiameterWithChildren = 15;
    interior.UpdateShLighting(scene.shLightingManager, scene.updateContext);
    const half = new Float32Array(28);
    scene.shLightingManager.GetLighting(vec3.fromValues(0, 0, 0), 0.5, 2 * 0.3, half);
    assert.deepEqual(Array.from(interior._shLightingCoefficients), Array.from(half));
});

test("its size on screen is estimated from its members' sphere under its placement", () =>
{
    const { interior } = Interior([ 0, 0, 0 ]);
    // Its members' box in its own space, as a dynamic's world box gives it.
    interior.GetLocalBoundingBox = (min, max) =>
    {
        min.set([ 1, 1, 1 ]);
        max.set([ 3, 3, 3 ]);
        return true;
    };
    vec3.set(interior.translation, 10, 0, 0);
    vec3.set(interior.scaling, 2, 2, 2);
    let asked = null;
    const frustum = {
        GetPixelSizeAccrossEst: sphere => { asked = Array.from(sphere); return 77; },
        IsBoxVisible: () => true
    };
    interior.UpdateSyncronous({ GetTime: () => 0 });
    interior.UpdateVisibility({ GetFrustum: () => frustum }, null);

    assert.equal(interior._estimatedPixelDiameterWithChildren, 77);
    assert.ok(Math.abs(interior._boundingSphereRadius - Math.sqrt(3)) < 1e-6, "the radius in its own space");
    const expected = [ 14, 4, 4, 2 * Math.sqrt(3) ];
    asked.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-5, `sphere ${i}: ${value}`));
});

test("leaving the scene clears the interior's SH, and its renderables' at their next update", t =>
{
    const scene = LitScene([ 0, 0, 8 ]);
    const { interior } = Interior([ 0, 0, 0 ]);
    t.after(() => End(scene, [ interior ]));
    scene.objects.Append(interior);
    scene.UpdateShLighting([ interior ]);
    interior.UpdateSyncronous(scene.updateContext);
    assert.ok(Math.abs(UploadedSh(interior)[3]) > 0);

    scene.objects.Remove(scene.objects.FindKey(interior));
    assert.deepEqual(Array.from(interior._shLightingCoefficients), new Array(28).fill(0), "ClearShLighting on removal");
    interior.UpdateSyncronous(scene.updateContext);
    assert.deepEqual(UploadedSh(interior), new Array(28).fill(0), "the renderable follows");
});

test("a scene without an SH manager leaves the interior's SH at zero", t =>
{
    const scene = new EveSpaceScene();
    const { interior } = Interior([ 0, 0, 0 ]);
    t.after(() => End(scene, [ interior ]));
    scene.objects.Append(interior);
    assert.equal(scene.UpdateShLighting([ interior ]), 0);
    interior.UpdateSyncronous(scene.updateContext);
    assert.deepEqual(UploadedSh(interior), new Array(28).fill(0));
});

test("a mirrored placement reverses the renderable's winding; an unmirrored one does not", () =>
{
    const { interior } = Interior([ 0, 0, 0 ]);
    const winding = () =>
    {
        const renderable = interior.renderables[0];
        const accumulator = new TriRenderBatchAccumulator();
        renderable.GetBatches(accumulator, OPAQUE, renderable.GetPerObjectData(accumulator));
        return accumulator.GetBatches()[0].shader.reverseWinding;
    };

    interior.UpdateSyncronous({ GetTime: () => 0 });
    assert.equal(winding(), false, "the identity placement");

    vec3.set(interior.scaling, -1, 1, 1);
    interior.UpdateSyncronous({ GetTime: () => 0 });
    assert.equal(winding(), true, "one negative axis mirrors");

    vec3.set(interior.scaling, -1, -1, 1);
    interior.UpdateSyncronous({ GetTime: () => 0 });
    assert.equal(winding(), false, "two negative axes are a rotation");
});

test("per character, each renderable samples at its character's world sphere; the interior keeps none and its update leaves them", t =>
{
    const scene = LitScene([ 0, 0, 8 ]);
    const { interior } = Interior([ 0, 0, 0 ]);
    interior.AddDynamic(Object.assign(Dynamic([ Mesh({ [OPAQUE]: [ Area("second", { mapping: Uint32Array.of(0) }) ] }) ]), {
        PrePhysicsUpdate() {},
        PostPhysicsUpdate() {},
        GetWorldBoundingBox(min, max)
        {
            min.set([ 5, -1, 1 ]);
            max.set([ 7, 1, 3 ]);
            return true;
        }
    }));
    t.after(() => End(scene, [ interior ]));
    assert.equal(interior.shLightingSampling, CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_INTERIOR, "once per interior by default");

    interior.shLightingSampling = CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_CHARACTER;
    interior.UpdateSyncronous(scene.updateContext);
    const context = {
        GetFrustum: () => ({ GetPixelSizeAccrossEst: () => 100 }),
        GetLowDetailThreshold: () => 10,
        GetMediumDetailThreshold: () => 50
    };
    interior.UpdateShLighting(scene.shLightingManager, context);

    const samples = Array.from(interior.renderables, renderable => Array.from(renderable._perObjectData.shLighting));
    const expected = centre =>
    {
        const out = new Float32Array(28);
        scene.shLightingManager.GetLighting(vec3.fromValues(...centre), 1, Math.sqrt(3) * 0.3, out);
        return Array.from(out);
    };
    assert.deepEqual(samples[0], expected([ 0, 0, 0 ]), "the first at its sphere's centre");
    assert.deepEqual(samples[1], expected([ 6, 0, 2 ]), "the second at its own");
    assert.notDeepEqual(samples[0], samples[1]);
    assert.deepEqual(Array.from(interior._shLightingCoefficients), new Array(28).fill(0), "the interior keeps no sample of its own");

    interior.UpdateSyncronous(scene.updateContext);
    assert.deepEqual(Array.from(interior.renderables, renderable => Array.from(renderable._perObjectData.shLighting)), samples,
        "the interior's update leaves the characters' samples");
    assert.deepEqual(UploadedSh(interior), samples[0], "and the first uploads its own");

    interior.ClearShLighting();
    for (const renderable of interior.renderables)
    {
        assert.deepEqual(Array.from(renderable._perObjectData.shLighting), new Array(28).fill(0), "ClearShLighting clears each character's");
    }
});

test("per character, a character too small on screen takes no SH", t =>
{
    const scene = LitScene([ 0, 0, 8 ]);
    const { interior } = Interior([ 0, 0, 0 ]);
    t.after(() => End(scene, [ interior ]));
    interior.shLightingSampling = CjsSpaceInterior.ShLightingSampling.SH_LIGHTING_PER_CHARACTER;
    interior.UpdateSyncronous(scene.updateContext);
    interior.UpdateShLighting(scene.shLightingManager, {
        GetFrustum: () => ({ GetPixelSizeAccrossEst: () => 5 }),
        GetLowDetailThreshold: () => 10,
        GetMediumDetailThreshold: () => 50
    });
    assert.deepEqual(Array.from(interior.renderables[0]._perObjectData.shLighting), new Array(28).fill(0));
});
