// A space interior's characters as sun-cascade shadow casters, in EveSwarm's shape: the interior is an EveEntity the
// scene registers, and it registers each character's renderable as a shadow caster while its castShadow is on, as
// EveSwarm registers its swarmers (EveSwarm.cpp:912-924, :946-963, :1000-1030); a renderable casts when its world
// sphere passes the interior's size threshold in the shadow map, never in reflections, as EveSwarmRenderable does
// (EveSwarm.cpp:242-267); it casts its opaque areas as Carbon's swarmer does, and also its decal areas and the
// transparent areas that write depth.
//
// GPU-free: the dynamics, their models and the shadow frustum are stand-ins (spaceInteriorFakes.js; the dynamics are
// ITr2InteriorDynamic instances, so the interior's dynamics list admits them); the interior, renderables, scene and
// component registry are the real classes.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior } from "../../../npm/dist/character/index.js";
import { ITr2InteriorDynamic } from "../../../npm/dist/character/trinity/interior/ITr2InteriorDynamic.js";
import { meta } from "../../../npm/dist/blue/exposure/index.js";
import { EveSpaceScene } from "../../../npm/dist/trinity/index.js";
import { EveComponentType } from "../../../npm/dist/trinity/eve/EntityComponents.js";
import { Tr2RenderReason } from "../../../npm/dist/trinity/generated/trinityCore/enums.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { Area, Dynamic, Mesh } from "./spaceInteriorFakes.js";

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_DECAL: DECAL, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT } = TriBatchType;

/** A stand-in dynamic class, so the interior's `dynamics` list admits its instances. */
class StandInDynamic extends ITr2InteriorDynamic {}
meta.define({ name: "SpaceInteriorShadowStandInDynamic", inherit: [ ITr2InteriorDynamic ], interfaces: [ ITr2InteriorDynamic ] })(StandInDynamic);

/**
 * A stand-in dynamic the interior can hold and update.
 * @param {object[]} [meshes] Its model's meshes.
 * @returns {StandInDynamic}
 */
function Updatable(meshes = [ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ])
{
    return Object.assign(new StandInDynamic(), Dynamic(meshes), { PrePhysicsUpdate() {}, PostPhysicsUpdate() {} });
}

/**
 * The shadow casters a scene's registry holds.
 * @param {EveSpaceScene} scene The scene.
 * @returns {object[]}
 */
function Casters(scene)
{
    return Array.from(scene.componentRegistry.GetComponents(EveComponentType.ShadowCaster));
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
 * A shadow frustum that sees everything and reports a fixed size, keeping the sphere it was asked about.
 * @param {number} size The size in the shadow map.
 * @returns {{ IsVisible: Function, GetSizeInShadow: Function, asked: number[]|null }}
 */
function ShadowFrustum(size)
{
    const frustum = {
        asked: null,
        IsVisible: () => true,
        GetSizeInShadow: sphere =>
        {
            frustum.asked = Array.from(sphere);
            return size;
        }
    };
    return frustum;
}

test("the scene registers the interior, which registers each renderable as a shadow caster; removal unregisters them", t =>
{
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    t.after(() => End(scene, [ interior ]));
    interior.AddDynamic(Updatable());

    assert.equal(scene.objects.Append(interior), true);
    assert.equal(interior.IsInRegistry(), true, "the scene registers the interior as an EveEntity");
    assert.deepEqual(Casters(scene), [ interior.renderables[0] ], "its renderable casts; the interior itself does not");

    const dynamic = Updatable();
    interior.AddDynamic(dynamic);
    assert.equal(interior.dynamics.length, 2, "the interior holds both dynamics");
    assert.deepEqual(Casters(scene), [ interior.renderables[0], interior.renderables[1] ], "a dynamic added later casts too");

    const second = interior.renderables[1];
    interior.RemoveDynamic(dynamic);
    assert.equal(second.IsInRegistry(), false, "a removed dynamic's renderable leaves the registry");
    assert.deepEqual(Casters(scene), [ interior.renderables[0] ]);

    scene.objects.Remove(scene.objects.FindKey(interior));
    assert.deepEqual(Casters(scene), [], "the interior leaving takes its casters with it");
    assert.equal(interior.renderables[0].IsInRegistry(), false);
});

test("castShadow off keeps the renderables out of the casters, and on brings them back", t =>
{
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    t.after(() => End(scene, [ interior ]));
    interior.AddDynamic(Updatable());
    scene.objects.Append(interior);
    assert.equal(Casters(scene).length, 1);

    interior.castShadow = false;
    interior._OnNotifyMember("castShadow");
    assert.deepEqual(Casters(scene), [], "the interior keeps its characters' shadows");
    interior.AddDynamic(Updatable());
    assert.deepEqual(Casters(scene), [], "a dynamic added while off does not cast");

    interior.castShadow = true;
    interior._OnNotifyMember("castShadow");
    assert.deepEqual(Casters(scene), Array.from(interior.renderables), "both cast again");
});

test("a renderable casts past its interior's size threshold, at its world sphere, and never in reflections", () =>
{
    const interior = new CjsSpaceInterior();
    interior.AddDynamic(Updatable());
    vec3.set(interior.translation, 10, 0, 0);
    vec3.set(interior.scaling, 2, 2, 2);
    interior.UpdateSyncronous({ GetTime: () => 0 });
    const renderable = interior.renderables[0];
    const size = [ 0 ];

    assert.equal(interior.shadowSizeThreshold, 15, "Carbon's swarmer threshold by default");
    const past = ShadowFrustum(16);
    assert.equal(renderable.IsCastingShadow__ShadowFrustum(null, past, Tr2RenderReason.TR2RENDERREASON_NORMAL, size), true);
    assert.equal(size[0], 16, "it writes its size in the shadow");
    // The stand-in's 2 m cube about the origin, under the interior's scaling and translation.
    const expected = [ 10, 0, 0, 2 * Math.sqrt(3) ];
    past.asked.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-5, `sphere ${i}: ${value}`));

    assert.equal(renderable.IsCastingShadow__ShadowFrustum(null, ShadowFrustum(15), Tr2RenderReason.TR2RENDERREASON_NORMAL, size), false, "15 pixels is not past 15");
    interior.shadowSizeThreshold = 4;
    assert.equal(renderable.IsCastingShadow__ShadowFrustum(null, ShadowFrustum(5), Tr2RenderReason.TR2RENDERREASON_NORMAL, size), true, "each interior tunes its threshold");
    assert.equal(renderable.IsCastingShadow__ShadowFrustum(null, ShadowFrustum(50), Tr2RenderReason.TR2RENDERREASON_REFLECTION, size), false, "no shadow in reflections");

    renderable.InitializeRenderable(null, null);
    assert.equal(renderable.IsCastingShadow__ShadowFrustum(null, ShadowFrustum(50), Tr2RenderReason.TR2RENDERREASON_NORMAL, size), false, "an unbound renderable casts nothing");
});

test("a renderable casts its opaque and decal areas and its transparent areas that have Depth and Shadow; lashes, wetness and glass cast nothing", () =>
{
    const interior = new CjsSpaceInterior();
    interior.AddDynamic(Updatable([ Mesh({
        [OPAQUE]: [ Area("body", { techniques: [ "Main", "Depth", "Picking", "Shadow" ] }) ],
        [DECAL]: [ Area("head", { techniques: [ "Main", "Depth", "Picking", "Shadow" ] }) ],
        [TRANSPARENT]: [
            Area("hair", { techniques: [ "Main", "Depth", "Picking", "Shadow" ] }),
            Area("lashes", { techniques: [ "Main", "Picking", "Shadow" ] }),
            Area("wetness", { techniques: [ "Main", "Picking" ] }),
            Area("glass", { techniques: [ "Main", "Picking", "Shadow" ] })
        ]
    }) ]));
    interior.UpdateSyncronous({ GetTime: () => 0 });
    const renderable = interior.renderables[0];

    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetShadowBatches(accumulator, renderable.GetShadowPerObjectData(accumulator), 100);
    assert.deepEqual(accumulator.GetBatches().map(batch => batch.shader.label), [ "body", "head", "hair" ]);
});

test("a cascade asks a transparent area's effect before filling the area: one that does not cast is asked, never filled", () =>
{
    const hair = Area("hair", { techniques: [ "Main", "Depth", "Shadow" ], mapping: Uint32Array.of(0) });
    const lashes = Area("lashes", { techniques: [ "Main", "Shadow" ], mapping: Uint32Array.of(0) });
    const interior = new CjsSpaceInterior();
    interior.AddDynamic(Updatable([ Mesh({ [TRANSPARENT]: [ hair, lashes ] }) ]));
    interior.UpdateSyncronous({ GetTime: () => 0 });
    const renderable = interior.renderables[0], asked = lashes.GetMaterialInterface().asked;

    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetShadowBatches(accumulator, renderable.GetShadowPerObjectData(accumulator), 100);
    assert.deepEqual(accumulator.GetBatches().map(batch => batch.shader.label), [ "hair" ]);
    assert.equal(renderable._areaData.has(lashes), false, "no joints are copied for an area the cascade leaves out");
    assert.equal(renderable._areaData.has(hair), true);
    assert.equal(lashes.GetMaterialInterface().asked, asked + 1, "its effect is still asked, so it renews");
});
