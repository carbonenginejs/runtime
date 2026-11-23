import test from "node:test";
import assert from "node:assert/strict";

import { CjsWebglFormat } from "../../../../../src/resource/formats/webgl/index.js";
import { clientResources } from "../../../../support/clientResources.js";

/**
 * `LightProfileArray` on WebGL2: kept by default, dropped only by the budget walk.
 *
 * Tr2LightManager writes each light's biased profile slot into its flags, and
 * DynamicLighting.fxh samples the array when the slot is non-zero, so a dropped
 * array loses every profiled light's shape. The walk tries the family merges in
 * table order, then the profile drop, then the PMDG pack, and stops at the first selection that fits the stage's budget.
 *
 * Measured at build 3724492, SPACE_OBJECT_PPT_ENABLED=SOPPT_ENABLED, with the
 * engine's options (packed lights): the quaddetailv5 forms are 16 pixel units
 * after the detail merge and keep the profile; the quadheatdetailv5 forms are
 * 17 after it and reach the profile drop, never PMDG.
 */

const QUAD = "res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad";
const PERMUTATION = [ { name: "SPACE_OBJECT_PPT_ENABLED", value: "SOPPT_ENABLED" } ];
const EMITTER = { lightPackedTexture: { dataTexelBase: 2097152 }, packedLightProfiles: false, depthRange: "forward", clipYFlip: true };
const SAMPLER_DECLARATION = /^\s*uniform\s+(?:\w+\s+)?u?sampler\w+\s+\w+\s*;/gmu;

const client = await clientResources();

/**
 * The Main pass's pixel stage, translated with the engine's WebGL2 options.
 *
 * @param {Uint8Array} bytes The shipped container.
 * @param {string} name Source name.
 * @param {object} [options] Packager options over the engine's.
 * @returns {{units: number, merges: string[], profile: string, source: string}} The stage.
 */
function pixelStage(bytes, name, options = {})
{
    const built = CjsWebglFormat.toJSON(CjsWebglFormat.buildEffect(bytes, {
        source: name, permutation: PERMUTATION, localLights: "packed-texture", emitterOptions: EMITTER, ...options
    }));
    const shader = built.glsl.shaders.find((entry) => entry.key.endsWith("Main.pass0.pixel"));
    const register = shader.localLights.profileRegister;
    const kept = shader.bindings.find((binding) => binding.kind === "resource" && binding.registerIndex === register);
    const packed = shader.bindings.find((binding) => binding.cjsSemantic === "packedLocalLights");

    assert.equal(shader.hlsl2webgl.ok, true, `${name} translates`);
    assert.ok(Number.isInteger(register), `${name} samples LightProfileArray`);
    if (kept) assert.equal(kept.samplerType, "sampler2DArray");
    else assert.equal(packed.lightProfileRegister, register, "a dropped profile is accounted for by the packed record");

    return {
        units: (shader.source.match(SAMPLER_DECLARATION) ?? []).length,
        merges: (shader.textureArrays ?? []).map((plan) => plan.family),
        profile: kept ? "kept" : "dropped",
        source: shader.source
    };
}

test("quadv5 keeps LightProfileArray at sixteen units, and \"drop\" still drops it", { skip: client.skip ?? false }, async () =>
{
    const bytes = await client.Read(`${QUAD}/quadv5.sm_depth`);

    assert.equal(pixelStage(bytes, "quadv5", { textureUnitBudget: 16 }).units, 15);
    assert.equal(pixelStage(bytes, "quadv5", { textureUnitBudget: 16 }).profile, "kept");

    const dropped = pixelStage(bytes, "quadv5", { textureUnitBudget: 16, lightProfile: "drop" });
    assert.deepEqual([ dropped.units, dropped.profile ], [ 14, "dropped" ]);
    assert.match(dropped.source, /vec4\(1\.0\)/u, "a dropped profile samples the no-profile value");
});

for (const prefix of [ "", "skinned_", "unpacked_", "unpackedskinned_" ])
{
    test(`${prefix}quaddetailv5 keeps LightProfileArray at sixteen after the detail merge`, { skip: client.skip ?? false }, async () =>
    {
        const bytes = await client.Read(`${QUAD}/${prefix}quaddetailv5.sm_depth`);
        const stage = pixelStage(bytes, `${prefix}quaddetailv5`, { textureUnitBudget: 16 });

        assert.deepEqual([ stage.units, stage.merges, stage.profile ], [ 16, [ "detail-map-array" ], "kept" ]);
    });

    test(`${prefix}quadheatdetailv5 drops LightProfileArray before PMDG at sixteen, and keeps everything at thirty-two`, { skip: client.skip ?? false }, async () =>
    {
        const bytes = await client.Read(`${QUAD}/${prefix}quadheatdetailv5.sm_depth`);
        const name = `${prefix}quadheatdetailv5`;

        const tight = pixelStage(bytes, name, { textureUnitBudget: 16 });
        assert.deepEqual([ tight.units, tight.merges, tight.profile ], [ 16, [ "detail-map-array" ], "dropped" ]);

        const roomy = pixelStage(bytes, name, { textureUnitBudget: { vertex: 32, pixel: 32 } });
        assert.deepEqual([ roomy.units, roomy.merges, roomy.profile ], [ 18, [], "kept" ], "a device reporting more lowers nothing");

        const unbounded = pixelStage(bytes, name, { textureUnitBudget: null });
        assert.equal(unbounded.profile, "kept", "a null budget merges every family and keeps the profile");
    });
}

test("the pixel stage is lowered against the pixel limit, not the vertex limit", { skip: client.skip ?? false }, async () =>
{
    const bytes = await client.Read(`${QUAD}/quadheatdetailv5.sm_depth`);

    // These quad vertex stages sample no textures, so only the pixel side can show the split.
    const smallVertex = pixelStage(bytes, "quadheatdetailv5", { textureUnitBudget: { vertex: 4, pixel: 32 } });
    assert.deepEqual([ smallVertex.units, smallVertex.merges, smallVertex.profile ], [ 18, [], "kept" ]);

    const largeVertex = pixelStage(bytes, "quadheatdetailv5", { textureUnitBudget: { vertex: 32, pixel: 16 } });
    assert.deepEqual([ largeVertex.units, largeVertex.merges, largeVertex.profile ], [ 16, [ "detail-map-array" ], "dropped" ]);
});

test("the texture-unit budget takes one number or the device's per-stage limits", () =>
{
    const bytes = new Uint8Array(4);

    assert.throws(() => CjsWebglFormat.buildEffect(bytes, { textureUnitBudget: { vertex: 16 } }), /textureUnitBudget must be/u);
    assert.throws(() => CjsWebglFormat.buildEffect(bytes, { textureUnitBudget: 0 }), /textureUnitBudget must be/u);
    assert.throws(() => CjsWebglFormat.buildEffect(bytes, { lightProfile: "packed" }), /lightProfile must be one of drop, keep/u);
});
