// A space interior's character lighting: its ambient and its character lighting settings reach its characters'
// pixel blocks.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior } from "../../../npm/dist/character/index.js";
import { ITr2InteriorDynamic } from "../../../npm/dist/character/trinity/interior/ITr2InteriorDynamic.js";
import { meta } from "../../../npm/dist/blue/exposure/index.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { Area, Dynamic, Mesh, AddAvatar } from "./spaceInteriorFakes.js";


/** A stand-in dynamic class, so the interior's `dynamics` list admits its instances. */
class StandInDynamic extends ITr2InteriorDynamic {}
meta.define({ name: "SpaceInteriorLightsStandInDynamic", inherit: [ ITr2InteriorDynamic ], interfaces: [ ITr2InteriorDynamic ] })(StandInDynamic);

test("its ambient reaches each character's pixel block after the SH as it is, each update, for its shaders to decode", () =>
{
    const interior = new CjsSpaceInterior();
    const meshes = [ Mesh({ [TriBatchType.TRIBATCHTYPE_OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ];
    const dynamic = Object.assign(new StandInDynamic(), Dynamic(meshes), { PrePhysicsUpdate() {}, PostPhysicsUpdate() {} });
    AddAvatar(interior, dynamic);
    interior.ambientColor.set([ 0.5, 0.25, 1, 1 ]);
    interior.UpdateSyncronous({ GetTime: () => 0 });

    const block = interior._characters[0].GetPerObjectData(null).pixelData;
    assert.equal(block.length, 96, "seven SH registers, the ambient and the sixteen of the character lighting settings");
    assert.deepEqual(Array.from(block.subarray(28, 32)), [ 0.5, 0.25, 1, 1 ], "as authored, with no notification");
    for (const renderable of interior._characters) renderable.InitializeRenderable(null, null);
});

test("its character lighting settings reach each character's pixel block when it is added and when they change, not per frame", () =>
{
    const interior = new CjsSpaceInterior();
    const { INCOMING_COLOR_SPACE_LINEAR, INCOMING_COLOR_SPACE_SRGB } = CjsSpaceInterior.IncomingColorSpace;
    assert.deepEqual(Array.from(interior.characterLighting), [ INCOMING_COLOR_SPACE_LINEAR, Math.fround(2.2), 0, 0 ], "linear, 2.2, no adjust");

    const meshes = [ Mesh({ [TriBatchType.TRIBATCHTYPE_OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ];
    const dynamic = Object.assign(new StandInDynamic(), Dynamic(meshes), { PrePhysicsUpdate() {}, PostPhysicsUpdate() {} });
    AddAvatar(interior, dynamic);
    const block = interior._characters[0].GetPerObjectData(null).pixelData;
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
    for (const renderable of interior._characters) renderable.InitializeRenderable(null, null);
});
