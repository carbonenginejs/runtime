import assert from "node:assert/strict";
import test from "node:test";
import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { EveSpaceObject2 } from "../../npm/dist/trinity/eve/spaceObject/EveSpaceObject2.js";
import { EveChildInstancedMeshes } from "../../npm/dist/trinity/eve/child/EveChildInstancedMeshes/EveChildInstancedMeshes.js";
import { ITr2DebugRenderable } from "../../npm/dist/blue/interfaces/ITr2DebugRenderable.js";
import { ITr2ControllerOwner } from "../../npm/dist/trinity/controllers/ITr2ControllerOwner.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
// The Trinity index registers Tr2Renderer with TriDevice, where Tr2EffectRes reads its load switches.
import "../../npm/dist/trinity/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/TriGeometryRes.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { Tr2EffectRes } from "../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { Tr2SkinnedObject } from "../../npm/dist/character/trinity/trinityCore/Tr2SkinnedObject.js";
import { Tr2InteriorPlaceable } from "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";
import { TriBatchType, Tr2PickType } from "../../npm/dist/global/consts/graphics/index.js";

test("container options use native cast eligibility and preserve provider order", () =>
{
    const trace = [], options = new Set();
    const child = Object.create(ITr2DebugRenderable.prototype);
    child.GetDebugOptions = value => { assert.equal(value, options); trace.push("child"); value.add("child"); };
    const unrelated = { GetDebugOptions() { assert.fail("A matching method name is not a dynamic cast"); } };
    const owner = {
        objects: [ null, unrelated, child ],
        observers: [ { GetDebugOptions(value) { trace.push("observer"); value.add("observer"); } } ],
        attachments: [ { GetDebugOptions(value) { trace.push("attachment"); value.add("attachment"); } } ]
    };
    assert.equal(Object.hasOwn(EveChildContainer.prototype, "GetDebugOptions"), true);
    EveChildContainer.prototype.GetDebugOptions.call(owner, options);
    assert.deepEqual(trace, [ "child", "observer", "attachment" ]);
    assert.deepEqual([ ...options ], [ "child", "Lights", "observer", "attachment" ]);
});

test("container debug rendering ignores hidden containers and forwards borrowed attachment bones", () =>
{
    const trace = [], bones = new Float32Array(24), world = new Float32Array(16);
    const renderer = { HasOption(owner, option) { assert.equal(owner, value); return option === "Lights"; } };
    const child = Object.create(ITr2DebugRenderable.prototype);
    child.RenderDebugInfo = argument => { assert.equal(argument, renderer); trace.push("child"); };
    const updater = { IsInitialized: () => true, GetMeshBoneCount: () => 2, GetMeshBoneMatrixList: () => bones };
    const value = {
        display: false, worldTransform: world, objects: [ child ],
        observers: [ { RenderDebugInfo(argument) { assert.equal(argument, renderer); trace.push("observer"); } } ],
        lights: [ { RenderDebugInfo(...args) { assert.deepEqual(args, [ renderer, world ]); trace.push("light"); } } ],
        attachments: [ { RenderDebugInfo(...args) { assert.deepEqual(args, [ renderer, world, bones, 2 ]); assert.equal(args[1], world); assert.equal(args[2], bones); trace.push("attachment"); } } ],
        animationOwner: { GetAnimationController: () => updater }
    };
    EveChildContainer.prototype.RenderDebugInfo.call(value, renderer);
    assert.deepEqual(trace, []);
    value.display = true;
    EveChildContainer.prototype.RenderDebugInfo.call(value, renderer);
    assert.deepEqual(trace, [ "observer", "child", "light", "attachment" ]);
});

test("instanced diagnostics skip empty mesh records and keep sphere order, segmentation and colors", () =>
{
    const bounds = { center: new Float32Array([ 1, 2, 3 ]), radius: 9 };
    const sphere = { center: new Float32Array([ 4, 5, 6 ]), radius: 2 };
    const receiver = { display: false, meshes: [ { instanceSpheres: [] }, { worldBoundingSphere: bounds, instanceSpheres: [ sphere ] } ] };
    const draws = [];
    let enabled = false;
    const renderer = {
        HasOption(owner, option) { assert.equal(owner, receiver); assert.equal(option, "Shared Instanced Mesh Bounds"); return enabled; },
        DrawSphere__CenterRadius(reference, center, radius, segments, effect, color) { draws.push({ reference, center, radius, segments, effect, color }); }
    };
    EveChildInstancedMeshes.prototype.RenderDebugInfo.call(receiver, renderer);
    assert.equal(draws.length, 0);
    enabled = true;
    EveChildInstancedMeshes.prototype.RenderDebugInfo.call(receiver, renderer);
    assert.equal(draws.length, 2);
    assert.equal(draws[0].center, bounds.center);
    assert.equal(draws[1].center, sphere.center);
    assert.deepEqual(draws.map(draw => [ draw.reference.object === receiver, draw.reference.area, draw.radius, draw.segments, draw.effect, draw.color.color, draw.color.zFailColor ]), [
        [ true, 0, 9, 20, 0, 0xffaa8800, 0x22aa8800 ],
        [ true, 0, 2, 10, 0, 0xff008800, 0x22008800 ]
    ]);
});

test("controller lookup silently queries the mapped interface and retains zero as a supplied value", () =>
{
    const trace = [];
    const child = (label, answer) => ({ QueryInterface(type, flags)
    {
        assert.equal(type, ITr2ControllerOwner);
        assert.equal(flags, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        trace.push(label);
        return answer;
    } });
    const absent = { GetControllerValueByName(name) { assert.equal(name, "throttle"); return null; } };
    const zero = { GetControllerValueByName(name) { assert.equal(name, "throttle"); return 0; } };
    const value = { effectChildren: [ null, child("no-interface", null), child("no-value", absent), child("zero", zero), child("later", zero) ] };
    assert.equal(EveSpaceObject2.prototype.GetControllerValueByName.call(value, "throttle"), 0);
    assert.deepEqual(trace, [ "no-interface", "no-value", "zero" ]);
    assert.equal(EveSpaceObject2.prototype.GetControllerValueByName.call({ effectChildren: [] }, "absent"), null);
});

for (const [ Type, readyMethod, kind ] of [ [ TriGeometryRes, "IsPrepared", "geometry" ], [ TriTextureRes, "IsGood", "texture" ], [ Tr2EffectRes, "IsGood", "effect" ] ])
{
    test(`${kind} preparation requests loading only outside its native ready/loading gates`, () =>
    {
        const requests = [];
        let ready = true, loading = false;
        const receiver = {
            path: "res:/fixture", ext: ".fixture", loadedBitmap: null,
            [readyMethod]: () => ready, IsLoading: () => loading,
            Initialize(...args) { requests.push(args); return false; }
        };
        assert.equal(Object.hasOwn(Type.prototype, "_OnPrepareResources"), true);
        assert.equal(Type.prototype._OnPrepareResources.call(receiver), true);
        ready = false; loading = true;
        assert.equal(Type.prototype._OnPrepareResources.call(receiver), true);
        assert.deepEqual(requests, []);
        loading = false;
        assert.equal(Type.prototype._OnPrepareResources.call(receiver), true, "the native callback reports true after requesting Initialize");
        assert.deepEqual(requests, [ [ "res:/fixture", ".fixture" ] ]);
    });
}

test("skinned position is a live transform view while rotation is a separate by-value result", () =>
{
    const transform = new Float32Array([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 4, 5, 1 ]);
    const receiver = { transform };
    const position = Tr2SkinnedObject.prototype.GetPosition.call(receiver);
    assert.deepEqual([ ...position ], [ 3, 4, 5 ]);
    position[0] = 7;
    assert.equal(transform[12], 7);
    const first = Tr2SkinnedObject.prototype.GetRotation.call(receiver);
    const second = Tr2SkinnedObject.prototype.GetRotation.call(receiver);
    assert.deepEqual([ ...first ], [ 0, 0, 0, 1 ]);
    assert.notEqual(first, second);
    first[0] = 0.5;
    assert.equal(second[0], 0);
});

test("placeable picking requests both transparent passes and ignores unrelated pick bits", () =>
{
    const calls = [], batches = {}, data = {};
    const receiver = { GetBatches(destination, kind, perObjectData)
    {
        assert.equal(destination, batches);
        assert.equal(perObjectData, data);
        calls.push(kind);
    } };
    Tr2InteriorPlaceable.prototype.GetPickingBatches.call(receiver, batches, Tr2PickType.PICK_TYPE_ATTACHMENTS, data);
    assert.deepEqual(calls, []);
    const mask = Tr2PickType.PICK_TYPE_PICKING | Tr2PickType.PICK_TYPE_OPAQUE | Tr2PickType.PICK_TYPE_TRANSPARENT;
    Tr2InteriorPlaceable.prototype.GetPickingBatches.call(receiver, batches, mask, data);
    assert.deepEqual(calls, [ TriBatchType.TRIBATCHTYPE_PICKING, TriBatchType.TRIBATCHTYPE_OPAQUE,
        TriBatchType.TRIBATCHTYPE_TRANSPARENT, TriBatchType.TRIBATCHTYPE_ADDITIVE ]);
    assert.equal(Tr2InteriorPlaceable.prototype.GetID.call(receiver, 42), receiver);
});
