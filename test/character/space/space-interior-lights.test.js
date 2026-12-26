// A space interior's room lights: it holds interior lights as Tr2InteriorScene does and hands the space scene's light
// manager each as a V5 light record, in the world by its own transform, its colour the light's linear colour times the
// brightness that equals the interior light at its lightMatchPoint, its cone's cosines and reversed direction, and the
// casting flag on the first shadowCount lights whose cone is under 90 degrees. It is a light owner in its scene's
// registry while it has lights. Its ambient reaches its characters' pixel blocks, decoded.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior, Tr2InteriorLightSource } from "../../../npm/dist/character/index.js";
import { Tr2InteriorPerObjectLightData } from "../../../npm/dist/character/generated/interior/Tr2InteriorPerObjectLightData.js";
import { EveSpaceScene, Tr2Light, Tr2LightManager } from "../../../npm/dist/trinity/index.js";
import { EveComponentType } from "../../../npm/dist/trinity/eve/EntityComponents.js";
import { ITr2InteriorDynamic } from "../../../npm/dist/character/trinity/interior/ITr2InteriorDynamic.js";
import { meta } from "../../../npm/dist/blue/exposure/index.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { Area, Dynamic, Mesh } from "./spaceInteriorFakes.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";

/**
 * An interior light with the given values.
 * @param {object} values Its members.
 * @returns {Tr2InteriorLightSource}
 */
function Light(values)
{
    const light = new Tr2InteriorLightSource();
    Object.assign(light, values);
    return light;
}

/**
 * The records an interior hands a light manager, copied as the manager copies them, with the scale flag it passed.
 * @param {CjsSpaceInterior} interior The interior.
 * @returns {object[]}
 */
function Records(interior)
{
    const records = [];
    interior.GetLights({
        AddLight(record, scaleBrightness)
        {
            records.push({ ...record, position: Array.from(record.position), direction: Array.from(record.direction), color: Array.from(record.color), scaleBrightness });
        }
    });
    return records;
}

/**
 * An interior placed and scaled in the world, its transform made as its update makes it.
 * @returns {CjsSpaceInterior}
 */
function Placed()
{
    const interior = new CjsSpaceInterior();
    vec3.set(interior.translation, 10, -2, 5);
    quat.setAxisAngle(interior.rotation, [ 0, 1, 0 ], Math.PI / 3);
    vec3.set(interior.scaling, 2, 2, 2);
    interior.UpdateSyncronous({ GetTime: () => 0 });
    return interior;
}

const close = (actual, expected, tolerance = 1e-5) =>
{
    assert.equal(actual.length, expected.length);
    for (let i = 0; i < actual.length; i++) assert.ok(Math.abs(actual[i] - expected[i]) <= tolerance, `${actual} != ${expected}`);
};

test("a spot light becomes a V5 spot record in the world, matched to the interior light at lightMatchPoint", () =>
{
    const interior = Placed();
    vec3.set(interior.lightMatchPoint, 0, 1.6, 0.1);
    const light = Light({ position: vec3.fromValues(-0.5, 2.2, 0.9), radius: 3, falloff: 5.5, coneAlphaInner: 24, coneAlphaOuter: 30,
        coneDirection: vec3.fromValues(0.4, -0.7, -0.6), color: new Float32Array([ 0.8, 0.7, 0.6, 1 ]) });
    interior.AddLightSource(light);

    const [ record ] = Records(interior);
    const data = light.PopulateLightData(new Tr2InteriorPerObjectLightData());
    const world = mat4.fromRotationTranslationScale(mat4.create(), interior.rotation, interior.translation, interior.scaling);

    close(record.position, Array.from(vec3.transformMat4(vec3.create(), data.position, world)));
    assert.ok(Math.abs(record.radius - 6) < 1e-6, "the radius by the interior's scale");
    const brightness = CjsSpaceInterior.getLightMatchBrightness(vec3.distance(data.position, interior.lightMatchPoint), 3, 5.5);
    close(record.color, Array.from(data.color, c => c * brightness));
    // V5 takes dot(direction, L), the interior dot(spotDirection, -L): the reverse cone direction, turned into the world.
    const direction = vec3.transformQuat(vec3.create(), vec3.negate(vec3.create(), data.spotDirection), interior.rotation);
    close(record.direction, Array.from(vec3.normalize(direction, direction)));
    assert.ok(Math.abs(record.outerAngle - Math.cos(30 * Math.PI / 180)) < 1e-6);
    assert.ok(Math.abs(record.innerAngle - Math.cos(24 * Math.PI / 180)) < 1e-6);
    assert.ok(Math.abs(record.projectionPlaneDistance - 1 / Math.tan(30 * Math.PI / 180)) < 1e-5);
    assert.equal(record.lightType, Tr2Light.SPOT_LIGHT);
    assert.equal(record.flags, Tr2LightManager.FLAG_AFFECTS_SURFACES | Tr2LightManager.FLAG_CASTS_SHADOWS);
    assert.equal(record.scaleBrightness, false);
    assert.equal(record.owner, interior);
    assert.equal(CjsSpaceInterior._lightRecord.owner, null, "the scratch record is released after the lights");
});

test("the brightness makes the quad v5 falloff equal the interior's attenuation at the match distance", () =>
{
    for (const [ distance, radius, falloff ] of [ [ 1.135, 3, 5.59 ], [ 1.533, 2.047, 1 ], [ 0.4, 2, 2 ], [ 2.9, 3, 8 ] ])
    {
        const offset = 0.001, atRadius = 1 / (radius + offset);
        const quadV5 = Math.min(Math.max((1 / (distance + offset) - atRadius) / (1 / offset - atRadius), 0), 1) / offset;
        const interior = 1 - Math.pow(distance / radius, falloff);
        const brightness = CjsSpaceInterior.getLightMatchBrightness(distance, radius, falloff);
        assert.ok(Math.abs(brightness * quadV5 - interior) < 1e-9, `${distance}, ${radius}, ${falloff}`);
    }
    assert.equal(CjsSpaceInterior.getLightMatchBrightness(3, 3, 5), 0, "at the radius");
    assert.equal(CjsSpaceInterior.getLightMatchBrightness(4, 3, 5), 0, "past the radius");
});

test("a light with no cone is a point light, and only the first shadowCount lights with a cone under 90 degrees cast", () =>
{
    const interior = Placed();
    interior.shadowCount = 4;
    const spot = { radius: 3, coneAlphaInner: 20, coneAlphaOuter: 30 };
    interior.AddLightSource(Light({ radius: 3 }));
    interior.AddLightSource(Light({ ...spot, position: vec3.fromValues(1, 2, 0) }));
    interior.AddLightSource(Light({ radius: 3, coneAlphaInner: 80, coneAlphaOuter: 89.5 }));
    interior.AddLightSource(Light({ ...spot, position: vec3.fromValues(-1, 2, 0) }));
    interior.AddLightSource(Light({ ...spot, position: vec3.fromValues(0, 2, 1) }));

    const records = Records(interior);
    assert.equal(records.length, 5);
    assert.equal(records[0].lightType, Tr2Light.POINT_LIGHT);
    assert.equal(records[0].outerAngle, 0);
    assert.equal(records[0].projectionPlaneDistance, 1);
    const casts = records.map(record => (record.flags & Tr2LightManager.FLAG_CASTS_SHADOWS) !== 0);
    // The cone of 89.5 is no spot to the shader data (Tr2InteriorLightSource.IsSpotLight is under 89) but is under 90,
    // so it casts as the interior scene renders its map (Tr2InteriorScene.cpp:752-766).
    assert.deepEqual(casts, [ false, true, true, true, false ]);
    assert.equal(records[2].lightType, Tr2Light.POINT_LIGHT);
});

test("a space interior is a light owner in its scene while it has lights", () =>
{
    const scene = new EveSpaceScene();
    const interior = new CjsSpaceInterior();
    interior.Initialize();
    scene.objects.Append(interior);
    const owners = () => Array.from(scene.componentRegistry.GetComponents(EveComponentType.LightOwner));
    assert.ok(!owners().includes(interior));

    const first = Light({ radius: 2 }), second = Light({ radius: 2 });
    interior.AddLightSource(first);
    interior.AddLightSource(first);
    assert.equal(interior.lights.length, 1, "a light is added once");
    assert.ok(owners().includes(interior));
    interior.AddLightSource(second);
    interior.RemoveLightSource(first);
    assert.ok(owners().includes(interior), "still an owner with a light left");
    interior.RemoveLightSource(second);
    assert.ok(!owners().includes(interior));

    interior.AddLightSource(first);
    scene.objects.Remove(scene.objects.FindKey(interior));
    assert.ok(!owners().includes(interior), "leaving the scene unregisters it");
    scene.Destruct();
});

/** A stand-in dynamic class, so the interior's `dynamics` list admits its instances. */
class StandInDynamic extends ITr2InteriorDynamic {}
meta.define({ name: "SpaceInteriorLightsStandInDynamic", inherit: [ ITr2InteriorDynamic ], interfaces: [ ITr2InteriorDynamic ] })(StandInDynamic);

test("its ambient reaches each character's pixel block after the SH, decoded as the interior skins decode it when it is set", () =>
{
    const interior = new CjsSpaceInterior();
    const meshes = [ Mesh({ [TriBatchType.TRIBATCHTYPE_OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ];
    const dynamic = Object.assign(new StandInDynamic(), Dynamic(meshes), { PrePhysicsUpdate() {}, PostPhysicsUpdate() {} });
    interior.AddDynamic(dynamic);
    interior.ambientColor.set([ 0.5, 0.25, 1, 1 ]);
    interior.UpdateSyncronous({ GetTime: () => 0 });

    const block = interior.renderables[0].GetPerObjectData(null).pixelData;
    assert.equal(block.length, 96, "seven SH registers, the ambient and the sixteen of the character lighting settings");
    // A write the interior is not told of makes no linear copy.
    close(Array.from(block.subarray(28, 31)), [ 0, 0, 0 ]);

    interior.OnModified("ambientColor");
    interior.UpdateSyncronous({ GetTime: () => 0 });
    // Set, it is decoded once.
    close(Array.from(block.subarray(28, 31)), [ Math.pow(0.5, 2.2), Math.pow(0.25, 2.2), 1 ]);
    for (const renderable of interior.renderables) renderable.InitializeRenderable(null, null);
});

test("its character lighting settings reach each character's pixel block when it is added and when they change, not per frame", () =>
{
    const interior = new CjsSpaceInterior();
    const { INCOMING_COLOR_SPACE_LINEAR, INCOMING_COLOR_SPACE_SRGB } = CjsSpaceInterior.IncomingColorSpace;
    assert.deepEqual(Array.from(interior.characterLighting), [ INCOMING_COLOR_SPACE_LINEAR, Math.fround(2.2), 0, 0 ], "linear, 2.2, no adjust");

    const meshes = [ Mesh({ [TriBatchType.TRIBATCHTYPE_OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ];
    const dynamic = Object.assign(new StandInDynamic(), Dynamic(meshes), { PrePhysicsUpdate() {}, PostPhysicsUpdate() {} });
    interior.AddDynamic(dynamic);
    const block = interior.renderables[0].GetPerObjectData(null).pixelData;
    const white = [ 1, 1, 1, 1 ];
    assert.deepEqual(Array.from(block.subarray(32, 96)), [ ...interior.characterLighting, ...white, ...white, ...white, ...white, 1, 0, 0, 0, 1, 1, 0, 0, ...new Array(36).fill(0) ],
        "handed whole when added: the settings, then the sun, local lights, skin and garment reflection, each white at 1, the settings on, the glass clamp on at gain 1");

    interior.SetCharacterLighting([ INCOMING_COLOR_SPACE_SRGB, 2.4, 0, 0 ]);
    assert.deepEqual(Array.from(block.subarray(32, 36)), [ INCOMING_COLOR_SPACE_SRGB, Math.fround(2.4), 0, 0 ], "handed when changed");

    interior.sunScale = 0;
    interior.reflectionScale[1] = 0.5;
    interior.OnModified([ "sunScale", "reflectionScale" ]);
    assert.deepEqual(Array.from(block.subarray(36, 52)), [ 1, 1, 1, 0, ...white, ...white, 1, 1, 1, 0.5 ], "a changed sun scale or reflection gain is handed");

    interior.sunTint.set([ 0.5, 0.25, 0.125, 1 ]);
    interior.localLightTint.set([ 0.25, 0.5, 1, 1 ]);
    interior.localLightScale = 2;
    interior.skinReflectionTint.set([ 1, 0.5, 0.5, 1 ]);
    interior.garmentReflectionTint.set([ 0.5, 1, 0.5, 1 ]);
    interior.OnModified([ "sunTint", "localLightTint", "localLightScale", "skinReflectionTint", "garmentReflectionTint" ]);
    assert.deepEqual(Array.from(block.subarray(36, 52)), [ 0.5, 0.25, 0.125, 0, 0.25, 0.5, 1, 2, 1, 0.5, 0.5, 1, 0.5, 1, 0.5, 0.5 ],
        "a changed tint or local-light gain is handed, each tint in rgb beside its strength");

    interior.characterLightingOn = false;
    interior.glassClamp = false;
    interior.glassHighlightGain = 2;
    interior.OnModified([ "characterLightingOn", "glassClamp", "glassHighlightGain" ]);
    assert.deepEqual(Array.from(block.subarray(52, 60)), [ 0, 0, 0, 0, 0, 2, 0, 0 ], "the switch, the clamp and the highlight gain are handed");

    // A write the interior is not told of is not handed: its update hands nothing.
    interior.characterLighting[0] = INCOMING_COLOR_SPACE_LINEAR;
    interior.UpdateSyncronous({ GetTime: () => 0 });
    assert.equal(block[32], INCOMING_COLOR_SPACE_SRGB);
    for (const renderable of interior.renderables) renderable.InitializeRenderable(null, null);
});
