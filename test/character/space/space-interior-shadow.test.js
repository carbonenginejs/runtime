// A space interior's characters as sun-cascade shadow casters, in EveSwarm's shape: the interior is an EveEntity the
// scene registers, and it registers each character's renderable as a shadow caster while its castShadow is on, as
// EveSwarm registers its swarmers (EveSwarm.cpp:912-924, :946-963, :1000-1030); a renderable casts when its world
// sphere passes the interior's size threshold in the shadow map, in reflections only while it reflects, as EveSwarmRenderable does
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
import { Area, Dynamic, Mesh, AddAvatar, RemoveAvatar } from "./spaceInteriorFakes.js";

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
        for (const renderable of interior._characters) renderable.InitializeRenderable(null, null);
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

test("a character removed keeps its avatar, and added again is bound and casts again", t =>
{
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    t.after(() => End(scene, [ interior ]));
    assert.equal(scene.objects.Append(interior), true);

    const dynamic = Updatable(), character = AddAvatar(interior, dynamic);
    interior.RemoveFromEffectChildrenList(character);
    assert.equal(character.dynamic, dynamic, "removal clears its owner, not its avatar");
    assert.equal(character._owner, null);
    assert.deepEqual(Casters(scene), []);

    interior.AddToEffectChildrenList(character);
    assert.deepEqual(interior._characters, [ character ]);
    assert.equal(character._owner, interior, "added again, it is bound again");
    assert.equal(character.dynamic, dynamic);
    assert.deepEqual(Casters(scene), [ character ]);
});

test("the scene registers the interior, which registers each renderable as a shadow caster; removal unregisters them", t =>
{
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    t.after(() => End(scene, [ interior ]));
    AddAvatar(interior, Updatable());

    assert.equal(scene.objects.Append(interior), true);
    assert.equal(interior.IsInRegistry(), true, "the scene registers the interior as an EveEntity");
    assert.deepEqual(Casters(scene), [ interior._characters[0] ], "its renderable casts; the interior itself does not");

    const dynamic = Updatable();
    AddAvatar(interior, dynamic);
    assert.equal(interior._characters.length, 2, "the interior holds both characters");
    assert.deepEqual(Casters(scene), [ interior._characters[0], interior._characters[1] ], "a dynamic added later casts too");

    const second = interior._characters[1];
    RemoveAvatar(interior, dynamic);
    assert.equal(second.IsInRegistry(), false, "a removed dynamic's renderable leaves the registry");
    assert.deepEqual(Casters(scene), [ interior._characters[0] ]);

    scene.objects.Remove(scene.objects.FindKey(interior));
    assert.deepEqual(Casters(scene), [], "the interior leaving takes its casters with it");
    assert.equal(interior._characters[0].IsInRegistry(), false);
});

test("a character is one entity and at most one caster through adds, castShadow toggles and removals, and leaves none behind", t =>
{
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    t.after(() => End(scene, [ interior ]));
    scene.objects.Append(interior);
    const registry = scene.componentRegistry;
    const count = (list, item) => list.filter(value => value === item).length;
    const state = characters => characters.map(character => [ count(registry.registeredEntities, character), count(Casters(scene), character) ]);
    const toggle = on =>
    {
        interior.castShadow = on;
        interior._OnNotifyMember("castShadow");
    };

    const a = AddAvatar(interior, Updatable());
    assert.deepEqual(state([ a ]), [ [ 1, 1 ] ], "added while on: one entity, one caster");
    toggle(false);
    assert.deepEqual(state([ a ]), [ [ 1, 0 ] ], "off: still one entity, no caster");
    const b = AddAvatar(interior, Updatable());
    assert.deepEqual(state([ a, b ]), [ [ 1, 0 ], [ 1, 0 ] ], "added while off: one entity, no caster");
    toggle(true);
    toggle(true);
    assert.deepEqual(state([ a, b ]), [ [ 1, 1 ], [ 1, 1 ] ], "on, told twice: each one entity, one caster");
    RemoveAvatar(interior, a.dynamic);
    assert.deepEqual(state([ a, b ]), [ [ 0, 0 ], [ 1, 1 ] ], "removed: nothing left of it");
    assert.equal(a.IsInRegistry(), false);
    RemoveAvatar(interior, b.dynamic);
    assert.deepEqual(state([ a, b ]), [ [ 0, 0 ], [ 0, 0 ] ]);
});

test("castShadow off keeps the renderables out of the casters, and on brings them back", t =>
{
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    t.after(() => End(scene, [ interior ]));
    AddAvatar(interior, Updatable());
    scene.objects.Append(interior);
    assert.equal(Casters(scene).length, 1);

    interior.castShadow = false;
    interior._OnNotifyMember("castShadow");
    assert.deepEqual(Casters(scene), [], "the interior keeps its characters' shadows");
    AddAvatar(interior, Updatable());
    assert.deepEqual(Casters(scene), [], "a dynamic added while off does not cast");

    interior.castShadow = true;
    interior._OnNotifyMember("castShadow");
    assert.deepEqual(Casters(scene), Array.from(interior._characters), "both cast again");
});

test("a renderable casts past its interior's size threshold, at its world sphere, and never in reflections", () =>
{
    const interior = new CjsSpaceInterior();
    AddAvatar(interior, Updatable());
    vec3.set(interior.translation, 10, 0, 0);
    vec3.set(interior.scaling, 2, 2, 2);
    interior.UpdateSyncronous({ GetTime: () => 0 });
    const renderable = interior._characters[0];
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
    AddAvatar(interior, Updatable([ Mesh({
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
    const renderable = interior._characters[0];

    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetShadowBatches(accumulator, renderable.GetShadowPerObjectData(accumulator), 100);
    assert.deepEqual(accumulator.GetBatches().map(batch => batch.shader.label), [ "body", "head", "hair" ]);
});

test("a cascade asks a transparent area's effect before filling the area: one that does not cast is asked, never filled", () =>
{
    const hair = Area("hair", { techniques: [ "Main", "Depth", "Shadow" ], mapping: Uint32Array.of(0) });
    const lashes = Area("lashes", { techniques: [ "Main", "Shadow" ], mapping: Uint32Array.of(0) });
    const interior = new CjsSpaceInterior();
    AddAvatar(interior, Updatable([ Mesh({ [TRANSPARENT]: [ hair, lashes ] }) ]));
    interior.UpdateSyncronous({ GetTime: () => 0 });
    const renderable = interior._characters[0], asked = lashes.GetMaterialInterface().asked;

    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetShadowBatches(accumulator, renderable.GetShadowPerObjectData(accumulator), 100);
    assert.deepEqual(accumulator.GetBatches().map(batch => batch.shader.label), [ "hair" ]);
    assert.equal(renderable._areaData.has(lashes), false, "no joints are copied for an area the cascade leaves out");
    assert.equal(renderable._areaData.has(hair), true);
    assert.equal(lashes.GetMaterialInterface().asked, asked + 1, "its effect is still asked, so it renews");
});

// EveChildMesh's reflection mode (EveChildMesh.cpp:189-194, :244-247, :296): a character registers as a reflection
// renderable while its mode reflects at the scene's reflection setting, re-registers when the mode changes, and casts
// in a reflection pass only then. Carbon's default, REFLECT_NEVER, keeps it out.
test("a character's reflection mode decides its reflection registration and its shadow in reflections", async t =>
{
    const { blue } = await import("../../../npm/dist/blue/index.js");
    const { EntityComponents } = await import("../../../npm/dist/trinity/eve/EntityComponents.js");
    const setting = blue.settings.eveReflectionSetting;
    blue.settings.eveReflectionSetting = EntityComponents.ReflectionSetting.REFLECTION_SETTING_HIGH;
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    t.after(() =>
    {
        End(scene, [ interior ]);
        blue.settings.eveReflectionSetting = setting;
    });
    scene.objects.Append(interior);
    const character = AddAvatar(interior, Updatable());
    const reflected = () => Array.from(scene.componentRegistry.GetComponents(EveComponentType.ReflectionRenderable));
    const mode = value =>
    {
        character.reflectionMode = value;
        character._OnNotifyMember("reflectionMode");
    };

    assert.equal(character.reflectionMode, 3, "REFLECT_NEVER by default");
    assert.deepEqual(reflected(), []);
    mode(2);
    assert.deepEqual(reflected(), [ character ], "REFLECT_LOW_MEDIUM_HIGH at the high setting: registered");
    assert.deepEqual(Casters(scene), [ character ], "still one shadow caster");
    interior.UpdateSyncronous({ GetTime: () => 0 });
    assert.equal(character.IsCastingShadow__ShadowFrustum(null, ShadowFrustum(50), Tr2RenderReason.TR2RENDERREASON_REFLECTION, [ 0 ]), true, "casts in reflections while it reflects");
    mode(3);
    assert.deepEqual(reflected(), [], "back to REFLECT_NEVER: unregistered");
    assert.equal(character.IsCastingShadow__ShadowFrustum(null, ShadowFrustum(50), Tr2RenderReason.TR2RENDERREASON_REFLECTION, [ 0 ]), false);
});
