import test from "node:test";
import assert from "node:assert/strict";

import { CjsDxbcFormat } from "../../../../../npm/dist/resource/formats/dxbc/index.js";
import { CjsWebglFormat } from "../../../../../npm/dist/resource/formats/webgl/index.js";
import { clientResources } from "../../../../support/clientResources.js";
import {
    buildComparisonSamplePixelDxbc,
    buildMinimalGeometryDxbc,
    buildMinimalVertexDxbc,
    buildStructuredBufferPixelDxbc,
    buildStructuredLoadPixelDxbc,
    buildResourcePixelDxbc,
    buildConstantBufferVertexDxbc
} from "./synthetic.js";

test("sample_c_lz emits a 2D shadow comparison at explicit LOD zero", () =>
{
    const result = CjsWebglFormat.emitGlsl(buildComparisonSamplePixelDxbc(3), { source: "synthetic" });

    assert.match(result.source, /uniform mediump sampler2DShadow s1;/);
    assert.match(result.source, /r0\.x = textureLod\(s1, vec3\(vec2\(r0\.xy\), r0\.w\), 0\.0\);/);
    assert.deepEqual(
        result.bindings.find((binding) => binding.kind === "resource"),
        {
            kind: "resource",
            registerIndex: 1,
            name: "s1",
            samplerType: "sampler2DShadow",
            dimensionName: "texture2d",
            comparison: true,
            // The general pairing and the comparison-specific one agree here,
            // and must: a comparison sample is still a sample site.
            pairedSamplerRegisters: [ 2 ],
            samplerRegisterIndices: [ 2 ]
        }
    );
});

test("sample_c uses implicit-LOD shadow comparison sampling", () =>
{
    const result = CjsWebglFormat.emitGlsl(
        buildComparisonSamplePixelDxbc(3, "sample_c"),
        { source: "synthetic" }
    );

    assert.match(result.source, /r0\.x = texture\(s1, vec3\(vec2\(r0\.xy\), r0\.w\)\);/);
    assert.doesNotMatch(result.source, /textureLod/);
});

test("sample_c_lz emits WebGL2 zero-gradient fallbacks for cube and 2D-array shadows", () =>
{
    const cube = CjsWebglFormat.emitGlsl(buildComparisonSamplePixelDxbc(6), { source: "synthetic-cube" });
    assert.match(cube.source, /uniform mediump samplerCubeShadow s1;/);
    assert.match(cube.source, /textureGrad\(s1, vec4\(vec3\(r0\.xyz\), r0\.w\), vec3\(0\.0\), vec3\(0\.0\)\)/);

    const array = CjsWebglFormat.emitGlsl(buildComparisonSamplePixelDxbc(8), { source: "synthetic-array" });
    assert.match(array.source, /uniform mediump sampler2DArrayShadow s1;/);
    assert.match(array.source, /textureGrad\(s1, vec4\(vec3\(r0\.xyz\), r0\.w\), vec2\(0\.0\), vec2\(0\.0\)\)/);
});

test("comparison samples replicate their scalar PCF result across multi-lane destinations", () =>
{
    const result = CjsWebglFormat.emitGlsl(
        buildComparisonSamplePixelDxbc(3, "sample_c_lz", 0xF),
        { source: "synthetic" }
    );

    assert.match(result.source, /r0\.xyzw = vec4\(textureLod\(/);
});

test("static emitGlsl and instance EmitGlsl share one code path", () =>
{
    const bytes = buildMinimalVertexDxbc();
    const fromStatic = CjsWebglFormat.emitGlsl(bytes, { source: "synthetic" });
    const fromInstance = new CjsWebglFormat().EmitGlsl(bytes, { source: "synthetic" });
    assert.deepEqual(fromStatic, fromInstance);
});

test("emits a minimal dcl_temps+ret vertex shader as valid-looking GLSL ES 3.00", () =>
{
    const result = CjsWebglFormat.emitGlsl(buildMinimalVertexDxbc(), { source: "synthetic" });

    assert.equal(result.stageName, "vertex");
    assert.match(result.source, /^#version 300 es\n/);
    assert.match(result.source, /void main\(\) \{/);
    const opens = (result.source.match(/\{/g) || []).length;
    const closes = (result.source.match(/\}/g) || []).length;
    assert.equal(opens, closes, "braces must balance");
});

test("rejects non-vertex/pixel/compute stages with the documented error", () =>
{
    assert.throws(
        () => CjsWebglFormat.emitGlsl(buildMinimalGeometryDxbc(), { source: "synthetic" }),
        /Only vertex, pixel, and compute stages target WebGL2/
    );
});

test("rejects unknown emitGlsl options", () =>
{
    assert.throws(
        () => CjsWebglFormat.emitGlsl(buildMinimalVertexDxbc(), { bogus: true }),
        /unknown emitGlsl option/
    );
});

test("emitGlsl defaults are preserved when no profile options are given", () =>
{
    // constantBufferStyle defaults to "array": a vertex shader with no
    // constant buffers won't exercise this directly, but the call must not
    // throw when profile options are entirely omitted.
    assert.doesNotThrow(() => CjsWebglFormat.emitGlsl(buildMinimalVertexDxbc()));
});

test("stubResourceRegisters is an accepted option and defaults to no stubbing", () =>
{
    // Accepted (not an unknown-option throw), and with no list a pixel
    // structured buffer is declared as usual.
    const bytes = buildStructuredBufferPixelDxbc(5, 4);
    assert.doesNotThrow(() => CjsWebglFormat.emitGlsl(bytes, { stubResourceRegisters: [] }));
    const dflt = CjsWebglFormat.emitGlsl(bytes, { source: "synthetic" });
    assert.match(dflt.source, /uniform highp usampler2D sb5;/);
    assert.ok(dflt.bindings.some((b) => b.kind === "structuredTexture" && b.registerIndex === 5));
});

test("stubResourceRegisters drops a pixel structured buffer declaration and binding", () =>
{
    const bytes = buildStructuredBufferPixelDxbc(5, 4);

    const off = CjsWebglFormat.emitGlsl(bytes, { source: "synthetic" });
    assert.match(off.source, /uniform highp usampler2D sb5;/);
    assert.ok(off.bindings.some((b) => b.registerIndex === 5));

    const on = CjsWebglFormat.emitGlsl(bytes, { source: "synthetic", stubResourceRegisters: [ 5 ] });
    assert.doesNotMatch(on.source, /usampler2D sb5;/);
    assert.ok(!on.bindings.some((b) => b.registerIndex === 5), "stubbed register keeps no binding");
});

test("stubResourceRegisters drops a pixel sampler declaration and binding", () =>
{
    const bytes = buildResourcePixelDxbc(6, 8); // texture2darray, like LightProfileArray

    const off = CjsWebglFormat.emitGlsl(bytes, { source: "synthetic" });
    assert.match(off.source, /uniform mediump sampler2DArray s6;/);
    assert.ok(off.bindings.some((b) => b.kind === "resource" && b.registerIndex === 6));

    const on = CjsWebglFormat.emitGlsl(bytes, { source: "synthetic", stubResourceRegisters: [ 6 ] });
    assert.doesNotMatch(on.source, /sampler2DArray s6;/);
    assert.ok(!on.bindings.some((b) => b.registerIndex === 6), "stubbed register keeps no binding");
});

test("stubResourceRegisters drops only the listed registers", () =>
{
    // t5 not listed -> the structured buffer survives.
    const structured = CjsWebglFormat.emitGlsl(buildStructuredBufferPixelDxbc(5, 4), { source: "synthetic", stubResourceRegisters: [ 6 ] });
    assert.match(structured.source, /uniform highp usampler2D sb5;/);

    // t6 not listed -> the sampler survives.
    const sampler = CjsWebglFormat.emitGlsl(buildResourcePixelDxbc(6, 8), { source: "synthetic", stubResourceRegisters: [ 5 ] });
    assert.match(sampler.source, /uniform mediump sampler2DArray s6;/);
});

test("lightConstantBuffer lowers light data structured loads to cb6 rows", () =>
{
    const bytes = buildStructuredLoadPixelDxbc(12, 48, 1);
    const result = CjsWebglFormat.emitGlsl(bytes, {
        source: "synthetic",
        lightConstantBuffer: {
            indexRegister: 11,
            dataRegister: 12,
            profileRegister: 13,
            capacity: 40
        }
    });

    assert.match(result.source, /uniform vec4 cb6\[121\];/);
    assert.match(result.source, /vec4 cjsLocalLightRow/);
    assert.match(result.source, /r0\.x = cjsLocalLightRow\(1, 0\)\.x;/);
    assert.doesNotMatch(result.source, /usampler2D sb12/);
    assert.ok(result.bindings.some((b) =>
        b.kind === "constantBuffer" &&
        b.registerIndex === 6 &&
        b.cjsSemantic === "localLights" &&
        b.capacityLights === 40
    ));
    assert.ok(!result.bindings.some((b) => b.kind === "structuredTexture" && b.registerIndex === 12));
});

test("lightConstantBuffer lowers light index structured loads to a cb-backed linked list helper", () =>
{
    const bytes = buildStructuredLoadPixelDxbc(11, 4, 7);
    const result = CjsWebglFormat.emitGlsl(bytes, {
        source: "synthetic",
        lightConstantBuffer: {
            indexRegister: 11,
            dataRegister: 12,
            capacity: 4
        }
    });

    assert.match(result.source, /uniform vec4 cb6\[13\];/);
    assert.match(result.source, /uint cjsLocalLightIndexLoad\(int element\)/);
    // The index word goes into the temporary's integer companion, and the
    // float register is its bit pattern.
    assert.match(result.source, /cjsBitsR0\.x = cjsLocalLightIndexLoad\(7\);/);
    assert.match(result.source, /r0\.x = uintBitsToFloat\(cjsBitsR0\.x\);/);
    assert.doesNotMatch(result.source, /usampler2D sb11/);
    assert.ok(result.bindings.some((b) =>
        b.kind === "constantBuffer" &&
        b.registerIndex === 6 &&
        b.lightIndexRegister === 11 &&
        b.lightDataRegister === 12
    ));
});

test("lightPackedTexture lowers light data structured loads to one packed texture", () =>
{
    const bytes = buildStructuredLoadPixelDxbc(14, 48, 1);
    const result = CjsWebglFormat.emitGlsl(bytes, {
        source: "synthetic",
        lightPackedTexture: {
            indexRegister: 13,
            dataRegister: 14,
            profileRegister: 15,
            dataTexelBase: 8192
        }
    });

    assert.match(result.source, /uniform highp usampler2D cjsLocalLightTexture;/);
    assert.match(result.source, /8192 \+ \(\(\(1\) \* 12 \+ 0\) >> 2\)/);
    assert.doesNotMatch(result.source, /usampler2D sb14/);
    assert.ok(result.bindings.some((b) =>
        b.kind === "structuredTexture" &&
        b.name === "cjsLocalLightTexture" &&
        b.cjsSemantic === "packedLocalLights" &&
        b.lightIndexRegister === 13 &&
        b.lightDataRegister === 14 &&
        b.dataTexelBase === 8192
    ));
});

test("lightPackedTexture drops the light profile sampler declaration", () =>
{
    const bytes = buildResourcePixelDxbc(15, 8);
    const result = CjsWebglFormat.emitGlsl(bytes, {
        source: "synthetic",
        lightPackedTexture: {
            indexRegister: 13,
            dataRegister: 14,
            profileRegister: 15
        }
    });

    assert.match(result.source, /uniform highp usampler2D cjsLocalLightTexture;/);
    assert.doesNotMatch(result.source, /sampler2DArray s15/);
    assert.ok(result.bindings.some((b) => b.cjsSemantic === "packedLocalLights"));
    assert.ok(!result.bindings.some((b) => b.kind === "resource" && b.registerIndex === 15));
});

// The CPU-owned per-object contract in runtime-trinity rests on ONE fact: a
// constant buffer is emitted as a FLAT array of vec4, never a struct with named
// members. That is what makes std140 and tight C++ packing agree - std140's
// stride for an array of vec4 is 16 bytes, identical to the C++ struct Carbon
// memcpys - and so what lets Trinity ship ONE layout for every backend. The
// moment a uniform becomes a struct, std140 member padding returns (vec3 padded
// to 16, scalar array stride) and the backend identity breaks silently, in a
// render rather than in CI. Both declaration styles are pinned because the
// profile chooses between them.
// See runtime-trinity/agents/PER-OBJECT-DATA-CPU-OWNED-2026-07-28.md.
test("constant buffers emit as a flat vec4 array in both declaration styles", () =>
{
    for (const sizeInVec4 of [ 1, 3, 27, 59 ])
    {
        const dxbc = buildConstantBufferVertexDxbc(4, sizeInVec4);

        const array = CjsWebglFormat.emitGlsl(dxbc, { source: "synthetic" });
        assert.ok(
            array.source.includes(`uniform vec4 cb4[${sizeInVec4}];`),
            "the uniform4fv style is a flat vec4 array"
        );

        const std140 = CjsWebglFormat.emitGlsl(dxbc, { source: "synthetic", constantBufferStyle: "std140" });
        assert.ok(
            std140.source.includes("layout(std140) uniform ConstantBuffer4 {")
            && std140.source.includes(`vec4 data[${sizeInVec4}];`),
            "the std140 style wraps a flat vec4 array, with no named members to pad"
        );
        assert.doesNotMatch(std140.source, /vec3 \w+;/u, "no vec3 member can appear inside the block");

        for (const result of [ array, std140 ])
        {
            const binding = result.bindings.find((entry) => entry.kind === "constantBuffer");
            assert.equal(binding.sizeInVec4, sizeInVec4, "the reported size is the vec4 count");
        }
    }
});


const REVERSED_FIXUP = "gl_Position.z = gl_Position.w - 2.0 * gl_Position.z;";
const FORWARD_FIXUP = "gl_Position.z = 2.0 * gl_Position.z - gl_Position.w;";

test("a non-boolean clipYFlip is rejected rather than silently defaulted", () =>
{
    assert.throws(
        () => CjsWebglFormat.emitGlsl(buildMinimalVertexDxbc(), { source: "s", clipYFlip: "yes" }),
        /clipYFlip must be a boolean/u
    );
});

const CLIP_Y_FLIP_DECLARATION = "uniform vec3 ssyf;";
const CLIP_Y_FLIP_LINES = [
    "gl_Position.xy += ssyf.xy * gl_Position.w;",
    "gl_Position.y *= ssyf.z;"
];

// A real compiled effect, at the testing tier, from the client through
// clientResources; any effect with a vertex stage writing SV_Position serves.
const REAL_EFFECT = "res:/graphics/effect.dx11/managed/space/turret/v5/quadv5.sm_depth";
const REAL_EFFECT_NAME = "quadv5.sm_depth";
const realEffect = await clientResources();

test(
    "clipYFlip appends CCP's ssyf tail ahead of the depth fixup, and only when asked",
    { skip: realEffect.skip ?? false },
    async () =>
    {
        const names = [REAL_EFFECT_NAME];
        const bytes = await realEffect.Read(REAL_EFFECT);

        const vertexOf = (emitterOptions) =>
        {
            const opts = { source: names[0], localLights: "packed-texture" };
            if (emitterOptions) opts.emitterOptions = emitterOptions;
            const doc = CjsWebglFormat.read(CjsWebglFormat.buildEffect(bytes, opts).bytes, { source: names[0] });
            const vertex = doc.shaders.find(shader => shader.stageName === "vertex" && shader.source);
            assert.ok(vertex, "no translated vertex stage");
            return vertex.source;
        };
        const count = (source, needle) => source.split(needle).length - 1;

        // Off by default: existing output is byte-for-byte what it was.
        const plain = vertexOf(null);
        assert.equal(count(plain, CLIP_Y_FLIP_DECLARATION), 0);
        for (const line of CLIP_Y_FLIP_LINES) assert.equal(count(plain, line), 0);
        assert.equal(vertexOf({ clipYFlip: false }), plain, "clipYFlip false must not change the output");

        const flipped = vertexOf({ clipYFlip: true });
        assert.equal(count(flipped, CLIP_Y_FLIP_DECLARATION), 1, "exactly one ssyf declaration");
        for (const line of CLIP_Y_FLIP_LINES) assert.equal(count(flipped, line), 1, `exactly one "${line}"`);

        // Inside main, after dxbc_main, before the depth fixup - CCP's order.
        const main = flipped.slice(flipped.lastIndexOf("void main() {"));
        const call = main.indexOf("dxbc_main();");
        const xy = main.indexOf(CLIP_Y_FLIP_LINES[0]);
        const y = main.indexOf(CLIP_Y_FLIP_LINES[1]);
        const depth = main.indexOf(REVERSED_FIXUP);
        assert.ok(call >= 0 && xy > call && y > xy && depth > y, "tail order must be dxbc_main, xy offset, y flip, depth fixup");

        // Independent of the depth range it sits beside.
        const forward = vertexOf({ clipYFlip: true, depthRange: "forward" });
        assert.equal(count(forward, CLIP_Y_FLIP_LINES[1]), 1);
        assert.equal(count(forward, FORWARD_FIXUP), 1);
    }
);

test("an unknown depthRange is rejected rather than silently defaulted", () =>
{
    // Rejected at construction, so it fails whether or not the stage happens to
    // write a position. A silently ignored depth range is the worst outcome
    // available: the output still compiles and still draws.
    assert.throws(
        () => CjsWebglFormat.emitGlsl(buildMinimalVertexDxbc(), { source: "s", depthRange: "sideways" }),
        /depthRange must be/u
    );
});

// The fixup is only emitted by a stage that writes SV_Position, which the
// synthetic DXBC builders do not - they exist to exercise instruction
// lowering. So the round trip is asserted against a real compiled effect.

test(
    "depthRange none emits no depth fixup, for a consumer that maps clip z itself",
    { skip: realEffect.skip ?? false },
    async () =>
    {
        const names = [REAL_EFFECT_NAME];
        const bytes = await realEffect.Read(REAL_EFFECT);
        const opts = { source: names[0], localLights: "packed-texture", emitterOptions: { depthRange: "none", clipYFlip: true } };
        const doc = CjsWebglFormat.read(CjsWebglFormat.buildEffect(bytes, opts).bytes, { source: names[0] });
        const vertex = doc.shaders.find(shader => shader.stageName === "vertex" && shader.source);
        assert.ok(vertex, "no translated vertex stage");
        assert.ok(!vertex.source.includes(REVERSED_FIXUP), "none must not emit the reversed fixup");
        assert.ok(!vertex.source.includes(FORWARD_FIXUP), "none must not emit the forward fixup");
        // The wrapper and the clip Y flip tail are unaffected.
        assert.ok(vertex.source.includes("dxbc_main();"));
        assert.ok(vertex.source.includes("gl_Position.y *= ssyf.z;"));
    }
);

test(
    "the vertex depth fixup follows depthRange, defaulting to reversed",
    { skip: realEffect.skip ?? false },
    async () =>
    {
        const names = [REAL_EFFECT_NAME];
        const bytes = await realEffect.Read(REAL_EFFECT);

        const tailOf = (depthRange) =>
        {
            const opts = { source: names[0], localLights: "packed-texture" };
            if (depthRange) opts.emitterOptions = { depthRange };
            const doc = CjsWebglFormat.read(CjsWebglFormat.buildEffect(bytes, opts).bytes, { source: names[0] });
            const vertex = doc.shaders.find(shader => shader.stageName === "vertex" && shader.source);
            assert.ok(vertex, "no translated vertex stage");
            return vertex.source;
        };

        const byDefault = tailOf(null);
        assert.ok(byDefault.includes(REVERSED_FIXUP), "the default must be the reversed fixup");
        assert.ok(!byDefault.includes(FORWARD_FIXUP));

        assert.ok(tailOf("reversed").includes(REVERSED_FIXUP));

        const forward = tailOf("forward");
        assert.ok(forward.includes(FORWARD_FIXUP), "depthRange forward must emit the forward fixup");
        assert.ok(!forward.includes(REVERSED_FIXUP));

        // Exactly one FIXUP, whichever it is: a stage carrying both would be
        // depth-neutral and would satisfy every range assertion.
        //
        // Counting `gl_Position.z =` outright would be wrong. A surface decal
        // assigns it twice - once for the lift it authors itself, once for the
        // fixup - so the count must be of the fixup strings, not of writes.
        const occurrences = (source, needle) => source.split(needle).length - 1;
        assert.equal(occurrences(byDefault, REVERSED_FIXUP), 1);
        assert.equal(occurrences(byDefault, FORWARD_FIXUP), 0);
        assert.equal(occurrences(forward, FORWARD_FIXUP), 1);
        assert.equal(occurrences(forward, REVERSED_FIXUP), 0);
    }
);


test("packed profiles preserve sample_l red-channel swizzles without a second sampler", () =>
{
    // Same destination/source swizzle as quadV5.sm_depth's profile lookup:
    // sample_l r6.w, r8.xyzx, t13.yzwx, s1, l(0).
    const bytes = buildComparisonSamplePixelDxbc(8, "sample_l", 8, 0x39);
    const options = { lightPackedTexture: { indexRegister: 11, dataRegister: 12, profileRegister: 1 } };
    const neutral = CjsWebglFormat.emitGlsl(bytes, options);
    assert.match(neutral.source, /vec4\(1.0\).x/);
    const sampled = CjsWebglFormat.emitGlsl(bytes, { ...options, packedLightProfiles: true });
    assert.match(CjsDxbcFormat.disassemble(bytes), /sample_l[^\n]+l\(0\.0\)/);
    assert.match(sampled.source, /r0\.w = cjsProfileSample\(r0\.x, r0\.z, 0\.0\)\.x;/);
    const oneDimensional = CjsWebglFormat.emitGlsl(buildComparisonSamplePixelDxbc(7, "sample_l", 8, 0x39), { ...options, packedLightProfiles: true });
    assert.match(oneDimensional.source, /cjsProfileSample\(r0\.x, r0\.y, 0\.0\)\.x;/);
    assert.match(sampled.source, /return vec4\(1\.0\)/);
    assert.match(sampled.source, /cjsProfileTexel\(layer, 2047\) != 1\.0/);
    assert.match(sampled.source, /texel & 2047, texel >> 11/);
    assert.throws(() => CjsWebglFormat.emitGlsl(bytes, { ...options, packedLightProfiles: 1 }), /must be a boolean/);
    assert.throws(() => CjsWebglFormat.emitGlsl(buildComparisonSamplePixelDxbc(8), { ...options, packedLightProfiles: true }), /comparison sampling/);
    assert.match(sampled.source, /unpackHalf2x16/);
    assert.doesNotMatch(sampled.source, /sampler2DArray/);
    assert.equal(sampled.bindings.filter(binding => binding.kind === "structuredTexture").length, 1);
});

test("packed local-light translation preserves the native-capacity caller layout", { skip: realEffect.skip ?? false }, async () =>
{
    const bytes = await realEffect.Read(REAL_EFFECT);
    const built = CjsWebglFormat.buildEffect(bytes, {
        localLights: "packed-texture",
        emitterOptions: { lightPackedTexture: { dataTexelBase: 2097152 }, packedLightProfiles: false }
    });
    const doc = CjsWebglFormat.read(built.bytes);
    const packed = doc.shaders.flatMap(shader => shader.bindings).filter(binding => binding.localLightRole === "packed-texture");
    assert.ok(packed.length > 0, "real local-light shader must carry the packed binding");
    for (const binding of packed) assert.equal(binding.dataTexelBase, 2097152);
    assert.ok(doc.shaders.some(shader => shader.source == null ? undefined : shader.source.includes("2097152 +")), "shader address and binding metadata agree");
});
