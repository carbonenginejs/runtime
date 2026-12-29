// Our V5 helper headers (SpaceObjectLighting.fxh, SpaceObjectOutput.fxh, SpaceObjectShadow.fxh) against the shipped
// quadv5 Main pass, on Dawn.
//
// The shipped container is res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth with
// SPACE_OBJECT_PPT_ENABLED=SOPPT_ENABLED and every other option at its default, translated to WGSL by the format
// reader. A test effect is compiled from our helpers and both programs draw the same pixels: the real vertex stage of
// each over a warped grid, or a point per pixel whose varyings come from one storage record, so both sides see the same
// bits. The colour target is compared after the fog, gamma and sRGB chain and the second target after GetVelocity.
// Negative controls change one input of our side and must differ, so a pass is not an empty comparison.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "@carbonenginejs/resources/formats/carbonEffect";
import { CjsWebgpuFormat } from "@carbonenginejs/resources/formats/webgpu";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { mat4, vec3 } from "../../npm/dist/global/math/index.js";
import { getDevice, releaseDevice } from "./support/dawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth";
const PERMUTATION = [ { name: "SPACE_OBJECT_PPT_ENABLED", value: "SOPPT_ENABLED" } ];
const EFFECT = "/custom/interior/interior-v5-helpers-shipped.fx";

// TEST_MODE 0: pre-fog colour is TestLitColor. 1: the SH diffuse lookup along the normal. 2: 0.75 of the SH reflection
// lookup plus 0.25 of the diffuse. 3: the tile's light list through GetQuadV5DynamicLight. 4: the same list through
// Carbon's GetDynamicLight with the fuzz dimming but not the falloff. 5: the sun's colour times GetSunShadow and the
// normal's cosine to the sun. Every mode multiplies by GetAmbientOcclusion before the fog and writes GetVelocity to the
// second target.
const SOURCE = `
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "../../carbon/include/Carbon/SpaceScene/PerObjectData.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
EveSpaceObjectDataVS PerObjectVS;
EveSpaceObjectDataPS PerObjectPS;

float4 TestLitColor;

struct VSOutput
{
    float4 position : SV_Position;
    float3 worldPosition : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float fogDepth : TEXCOORD2;
    float4 lastClipPosition : TEXCOORD3;
};

struct PSOutput
{
    float4 color : SV_Target0;
    float4 velocity : SV_Target1;
};

VSOutput MainVS( float3 position : POSITION, float3 normal : NORMAL )
{
    VSOutput output;
    float4 worldPosition = mul( float4( position, 1.0 ), PerObjectVS.WorldMat );
    output.position = mul( worldPosition, PerFrameVS.ViewProjectionMat );
    output.worldPosition = worldPosition.xyz;
    output.normal = mul( normal, (float3x3)PerObjectVS.WorldMat );
    output.fogDepth = GetFogDepth( worldPosition.xyz, PerFrameVS );
    output.lastClipPosition = mul( mul( float4( position, 1.0 ), PerObjectVS.WorldMatLast ), PerFrameVS.ViewProjectionLast );
    return output;
}

PSOutput MainPS( VSOutput input )
{
    float3 color = TestLitColor.rgb;
    float3 normal = normalize( input.normal );
#if TEST_MODE == 1 || TEST_MODE == 2
    float3 diffuse = EvaluateShLighting( PerObjectPS.ShLighting, float4( normal, 1.0 ) ) * 0.31830987;
#if TEST_MODE == 1
    color = diffuse;
#else
    float3 view = normalize( ExtractEyePosFromViewMatrix( PerFramePS.ViewInverseTransposeMat ) - input.worldPosition );
    float3 reflection = EvaluateShLighting( PerObjectPS.ShLighting, float4( reflect( -view, normal ), 0.0 ) );
    color = reflection * 0.75 + diffuse * 0.25;
#endif
#endif
#if TEST_MODE >= 3
    color = 0.0;
    ShadowData shadowData = GetShadowData( input.position.xy, PerFramePS );
    uint node = GetDynamicLightingListHead( uint2( input.position.xy ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE );
    while( node != 0 )
    {
        ComputedDynamicLight light;
#if TEST_MODE == 3
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], input.worldPosition, PerFramePS, light ) )
#else
        if( GetDynamicLight( shadowData, LightIndexBuffer[node], input.worldPosition, PerFramePS, LIGHT_FLAG_AFFECTS_SURFACE, light ) )
#endif
        {
#if TEST_MODE == 4
            light.lightColor *= 1.0 - clamp( light.innerRadius / light.distance, 0.0, 0.8 );
#endif
            color += light.lightColor * saturate( dot( normal, light.lightDirection ) );
        }
        node = LightIndexBuffer[node + 1];
    }
#endif
#if TEST_MODE == 5
    color = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( input.position.xy ) * saturate( dot( normal, PerFramePS.SunDirection.xyz ) );
#endif

    float fogFactor = GetFogFactor( input.fogDepth, PerFramePS );
    color = ApplyFog( color * GetAmbientOcclusion( input.position.xy ), fogFactor, PerFramePS );

    PSOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
    output.velocity = float4( GetVelocity( input.position.xy, input.lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 MainVS();
        PixelShader = compile ps_5_0 MainPS();
    }
}
`;

const W = 64;
const H = 48;
const SENTINEL = -12345;
const COLOR_TOLERANCE = 1e-6;
const VELOCITY_THRESHOLD = 1 / 256;
const f = Math.fround;
const INV_PI = new Float32Array(new Uint32Array([ 0x3ea2f983 ]).buffer)[0];

// ---------------------------------------------------------------- Carbon row-vector matrices, v * M
// The runtime's gl-matrix math. Carbon's matrices share its flat layout, so a single matrix carries over unchanged and
// every composition swaps its operands: Carbon A * B is mat4.multiply(out, B, A).
const norm = a => vec3.normalize(vec3.create(), a);

/**
 * D3DX's left-handed perspective: Carbon's right-handed PerspectiveFovMatrix with its z row negated, that is Carbon
 * ScalingMatrix(1, 1, -1) * projection.
 *
 * @param {number} fovy The vertical field of view.
 * @param {number} aspect Width over height.
 * @param {number} zn The near plane.
 * @param {number} zf The far plane.
 * @returns {mat4} The matrix.
 */
function perspLH(fovy, aspect, zn, zf)
{
    const projection = mat4.perspectiveFovCarbon(mat4.create(), fovy, aspect, zn, zf);
    return mat4.scale(projection, projection, [ 1, 1, -1 ]);
}

/**
 * Carbon's ScalingMatrix(s) * RotationX(x) * RotationY(y) * RotationZ(z) * TranslationMatrix(t); gl-matrix's chain
 * applies its calls in the reverse order.
 *
 * @param {number[]} s The scale.
 * @param {number} x The rotation about x.
 * @param {number} y The rotation about y.
 * @param {number} z The rotation about z.
 * @param {number[]} t The translation.
 * @returns {mat4} The matrix.
 */
function worldMatrix(s, x, y, z, t)
{
    const m = mat4.fromTranslation(mat4.create(), t);
    mat4.rotateZ(m, m, z);
    mat4.rotateY(m, m, y);
    mat4.rotateX(m, m, x);
    return mat4.scale(m, m, s);
}

/**
 * Writes a matrix as four constant registers; HLSL column_major packing puts column i in register i.
 *
 * @param {number[][]} rows The register rows.
 * @param {number} base The first register.
 * @param {mat4} M The matrix.
 */
function putMatrix(rows, base, M)
{
    for (let i = 0; i < 4; i++) rows[base + i] = [ M[i], M[4 + i], M[8 + i], M[12 + i] ];
}

/**
 * The f16 bits of a number; subnormal results flush to zero, which the test values never reach.
 *
 * @param {number} v The number.
 * @returns {number} The half-float bits.
 */
function toHalf(v)
{
    const ib = new Uint32Array(new Float32Array([ v ]).buffer)[0];
    const s = (ib >>> 16) & 0x8000, e = ((ib >>> 23) & 0xff) - 127 + 15, m = ib & 0x7fffff;
    if (e <= 0) return s;
    if (e >= 31) return s | 0x7c00;
    return (s | (e << 10) | (m >>> 13)) + ((m & 0x1000) ? 1 : 0);
}

/**
 * A deterministic number in [0, 1) from a pixel and a seed.
 *
 * @param {number} x The pixel x.
 * @param {number} y The pixel y.
 * @param {number} s The seed.
 * @returns {number} The number.
 */
function hash(x, y, s)
{
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- compiling both sides
/**
 * Resolves the shipped permutation by option names and translates its Main pass 0 to WGSL.
 *
 * @param {Uint8Array} bytes The shipped container.
 * @returns {{ body: object, vertex: string, pixel: string }} The resolved selection and the two stages.
 */
function translateShipped(bytes)
{
    const { selection } = readEffectAnalysis(bytes, { source: SHIPPED, permutation: PERMUTATION });
    const built = CjsWebgpuFormat.buildEffect(bytes, {
        source: SHIPPED,
        mode: "selected",
        permutation: PERMUTATION,
        selection: { techniqueName: "Main", passIndex: 0, stageNames: [ "vertex", "pixel" ] }
    });
    const stage = name => built.wgsl.shaders.find(shader => shader.stageName === name).code;
    return { selection, vertex: stage("vertex"), pixel: stage("pixel") };
}

/**
 * Compiles the test effect for the WebGPU target at sm_depth (SHADERMODEL 5).
 *
 * @param {number} mode The TEST_MODE.
 * @returns {{ vertex: string, pixel: string }} The two stages.
 */
function compileOurs(mode)
{
    const read = path => (path === EFFECT ? SOURCE : readLibraryFile(path));
    const results = [];
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return {
            Create: () => compiler.Create(),
            CompileEffect: (text, defines, result) =>
            {
                const ok = compiler.CompileEffect(text, defines, result);
                results.push(result);
                return ok;
            }
        };
    };
    const defines = [
        new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)),
        new Macro("SHADERMODEL", "5"),
        new Macro("TEST_MODE", String(mode))
    ];
    const { messages } = CompileEffectFile(EFFECT, { read, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
    assert.deepEqual(messages, []);
    const { stages } = results[0].techniques[0].passes[0];
    const text = type =>
    {
        const { shaderData } = stages.find(stage => stage.type === type);
        return typeof shaderData === "string" ? shaderData : new TextDecoder().decode(shaderData);
    };
    return { vertex: text(0), pixel: text(1) };
}

// ---------------------------------------------------------------- device, textures, pipelines
const resources = await clientResources();
const skip = resources.skip ?? false;

let device;
let VS;
let FS;
let T;
let nearest;
let comparison;
let shipped;
const ours = {};

/**
 * Parses a WGSL module's resource declarations into bind group layout entries.
 *
 * @param {string} code The WGSL.
 * @param {number} visibility The shader stage.
 * @returns {object[]} The group-zero entries, each with its binding, name and layout.
 */
function parseBindings(code, visibility)
{
    const out = [];
    const re = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var(<[^>]+>)?\s+(\w+)\s*:\s*([^;]+);/g;
    for (const [ , group, binding, space, name, type ] of code.matchAll(re))
    {
        if (+group !== 0) continue;
        const entry = { binding: +binding, name, visibility };
        if (space !== undefined && space.includes("uniform")) entry.layout = { buffer: { type: "uniform" } };
        else if (space !== undefined && space.includes("storage")) entry.layout = { buffer: { type: "read-only-storage" } };
        else if (/^sampler_comparison/.test(type)) entry.layout = { sampler: { type: "comparison" } };
        else if (/^sampler/.test(type)) entry.layout = { sampler: { type: "non-filtering" } };
        else if (/^texture_depth_2d/.test(type)) entry.layout = { texture: { sampleType: "depth", viewDimension: "2d" } };
        else
        {
            const viewDimension = /cube/.test(type) ? "cube" : /2d_array/.test(type) ? "2d-array" : "2d";
            const sampleType = /<u32>/.test(type) ? "uint" : /<i32>/.test(type) ? "sint" : "unfilterable-float";
            entry.layout = { texture: { sampleType, viewDimension } };
        }
        out.push(entry);
    }
    return out;
}

/**
 * Merges the two stages' bindings; a binding both stages declare is visible to both.
 *
 * @param {object[]} vertex The vertex stage's entries.
 * @param {object[]} pixel The pixel stage's entries.
 * @returns {object[]} The merged entries.
 */
function mergeBindings(vertex, pixel)
{
    const byBinding = new Map();
    for (const entry of [ ...vertex, ...pixel ])
    {
        const had = byBinding.get(entry.binding);
        if (had) had.visibility |= entry.visibility;
        else byBinding.set(entry.binding, { ...entry });
    }
    return [ ...byBinding.values() ].sort((a, b) => a.binding - b.binding);
}

const uniformBuffer = (rows, count) =>
{
    const data = new Float32Array(count * 4);
    rows.forEach((r, i) => { if (r) data.set(r.map(f), i * 4); });
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
};

const storageBuffer = u32 =>
{
    const data = u32.length ? u32 : new Uint32Array(4);
    const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
};

const texture2d = (format, w, h, data, bytesPerTexel, { layers = 1, dimension = "2d" } = {}) =>
{
    const texture = device.createTexture({ size: [ w, h, layers ], format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture }, data, { bytesPerRow: w * bytesPerTexel, rowsPerImage: h }, [ w, h, layers ]);
    return texture.createView({ dimension });
};

/**
 * Creates a render pipeline for a vertex and pixel pair with explicit layouts.
 *
 * @param {string} vertex The vertex WGSL.
 * @param {string} pixel The pixel WGSL.
 * @param {object[]} vertexBuffers The vertex buffer layouts.
 * @param {boolean} records Whether the vertex stage reads group one's records and draws points.
 * @returns {Promise<{ pipeline: GPURenderPipeline, group0: GPUBindGroupLayout, bindings: object[] }>} The pipeline.
 */
async function pipeline(vertex, pixel, vertexBuffers, records)
{
    const bindings = mergeBindings(parseBindings(vertex, VS), parseBindings(pixel, FS));
    const group0 = device.createBindGroupLayout({ entries: bindings.map(b => ({ binding: b.binding, visibility: b.visibility, ...b.layout })) });
    const layouts = [ group0 ];
    if (records) layouts.push(device.createBindGroupLayout({ entries: [ { binding: 0, visibility: VS, buffer: { type: "read-only-storage" } } ] }));
    device.pushErrorScope("validation");
    const made = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
        vertex: { module: device.createShaderModule({ code: vertex }), entryPoint: "main", buffers: vertexBuffers },
        fragment: { module: device.createShaderModule({ code: pixel }), entryPoint: "main", targets: [ { format: "rgba32float" }, { format: "rgba32float" } ] },
        primitive: { topology: records ? "point-list" : "triangle-list", cullMode: "none" }
    });
    const error = await device.popErrorScope();
    assert.equal(error, null, error === null ? "" : error.message);
    return { pipeline: made, group0, bindings };
}

/**
 * Draws into two cleared rgba32float targets and reads them back.
 *
 * @param {object} entry A pipeline() result.
 * @param {object} bound The resources by WGSL name.
 * @param {{ vertexBuffer?: GPUBuffer, vertexCount?: number, records?: Uint32Array }} geometry The vertices, or the records.
 * @returns {Promise<Float32Array[]>} The colour and velocity targets.
 */
async function draw(entry, bound, { vertexBuffer, vertexCount, records })
{
    device.pushErrorScope("validation");
    const group = device.createBindGroup({
        layout: entry.group0,
        entries: entry.bindings.map(b => ({ binding: b.binding, resource: bound[b.name] instanceof GPUBuffer ? { buffer: bound[b.name] } : bound[b.name] }))
    });
    const targets = [ 0, 1 ].map(() => device.createTexture({ size: [ W, H ], format: "rgba32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
        colorAttachments: targets.map(t => ({ view: t.createView(), loadOp: "clear", storeOp: "store", clearValue: [ SENTINEL, SENTINEL, SENTINEL, SENTINEL ] }))
    });
    pass.setPipeline(entry.pipeline);
    pass.setBindGroup(0, group);
    if (records)
    {
        pass.setBindGroup(1, device.createBindGroup({ layout: entry.pipeline.getBindGroupLayout(1), entries: [ { binding: 0, resource: { buffer: storageBuffer(records) } } ] }));
        pass.draw(W * H);
    }
    else
    {
        pass.setVertexBuffer(0, vertexBuffer);
        pass.draw(vertexCount);
    }
    pass.end();
    const reads = targets.map(t =>
    {
        const buffer = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        encoder.copyTextureToBuffer({ texture: t }, { buffer, bytesPerRow: W * 16 }, [ W, H ]);
        return buffer;
    });
    device.queue.submit([ encoder.finish() ]);
    const error = await device.popErrorScope();
    assert.equal(error, null, error === null ? "" : error.message);
    const out = [];
    for (const buffer of reads)
    {
        await buffer.mapAsync(GPUMapMode.READ);
        out.push(new Float32Array(buffer.getMappedRange().slice(0)));
        buffer.destroy();
    }
    targets.forEach(t => t.destroy());
    return out;
}

/**
 * Compares the two sides' targets over the pixels both cover.
 *
 * @param {Float32Array[]} a The shipped side's colour and velocity.
 * @param {Float32Array[]} b Our side's colour and velocity.
 * @returns {object} The pixel count, the coverage mismatches, the largest colour and velocity differences, and the
 *   non-finite and wrong-alpha counts, plus how many pixels have non-zero and zero shipped velocity.
 */
function compare(a, b)
{
    const r = { cases: 0, covOnlyOne: 0, maxColor: 0, maxVel: 0, nonFinite: 0, alphaBad: 0, velNonZero: 0, velZero: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const coveredA = a[0][p * 4] !== SENTINEL, coveredB = b[0][p * 4] !== SENTINEL;
        if (coveredA !== coveredB) { r.covOnlyOne++; continue; }
        if (!coveredA) continue;
        r.cases++;
        for (let c = 0; c < 3; c++)
        {
            const x = a[0][p * 4 + c], y = b[0][p * 4 + c];
            if (Number.isFinite(x) && Number.isFinite(y)) r.maxColor = Math.max(r.maxColor, Math.abs(x - y));
            else r.nonFinite++;
        }
        for (let c = 0; c < 2; c++)
        {
            const x = a[1][p * 4 + c], y = b[1][p * 4 + c];
            if (Number.isFinite(x) && Number.isFinite(y)) r.maxVel = Math.max(r.maxVel, Math.abs(x - y));
            else r.nonFinite++;
        }
        if (a[0][p * 4 + 3] !== 1 || b[0][p * 4 + 3] !== 1 || a[1][p * 4 + 3] !== 1 || b[1][p * 4 + 3] !== 1) r.alphaBad++;
        if (a[1][p * 4] !== 0 || a[1][p * 4 + 1] !== 0) r.velNonZero++; else r.velZero++;
    }
    return r;
}

/**
 * Asserts a comparison is a match: the same pixels, finite, at the proof's tolerances.
 *
 * @param {object} r A compare() result.
 */
function assertMatch(r)
{
    assert.ok(r.cases > 100, `only ${r.cases} pixels drawn`);
    assert.equal(r.covOnlyOne, 0);
    assert.equal(r.nonFinite, 0);
    assert.equal(r.alphaBad, 0);
    assert.ok(r.maxColor <= COLOR_TOLERANCE, `colour differs by ${r.maxColor}`);
    assert.equal(r.maxVel, 0);
}

// ---------------------------------------------------------------- scenes
const zeroSh = Array.from({ length: 7 }, () => [ 0, 0, 0, 0 ]);
const neutral = { gamma: 1, density: 0, fogColor: [ 0, 0, 0 ] };
const fogged = { gamma: 1.29, density: 2200, fogColor: [ 0.04, 0.09, 0.03 ] };
const outputSettings = [
    { gamma: 1.0, density: 1500, fogColor: [ 0.08, 0.05, 0.12 ], c: [ 1.1, 2.7, 0.4 ] },
    { gamma: 0.62, density: 600, fogColor: [ 0.3, 0.12, 0.02 ], c: [ 0.05, 0.6, 3.1 ] },
    { gamma: 1.37, density: 3500, fogColor: [ 0.01, 0.2, 0.25 ], c: [ 3.3, 1.6, 0.9 ] },
    { gamma: 2.2, density: 9000, fogColor: [ 0.5, 0.45, 0.4 ], c: [ 0.7, 0.002, 1.9 ] }
];

/**
 * The camera and object matrices of a frame, the last frame's moved by the given amount.
 *
 * @param {number} motion 0 none, 1 a small move, 2 a large one.
 * @returns {object} The matrices, Carbon's row-vector ones in gl-matrix storage.
 */
function cameraSet(motion)
{
    const proj = perspLH(0.9, W / H, 1, 5000);
    const View = mat4.lookAtD3D(mat4.create(), [ 2, 6, -12 ], [ 0, 0, 40 ], [ 0, 1, 0 ]);
    const World = worldMatrix([ 26, 17, 9 ], -0.95, 0.35, 0, [ 1.5, -2, 42 ]);
    let ViewLast = View, WorldLast = World;
    if (motion === 1)
    {
        ViewLast = mat4.lookAtD3D(mat4.create(), [ 2.4, 5.7, -12.6 ], [ 0.2, 0.1, 40 ], [ 0.02, 1, 0 ]);
        WorldLast = worldMatrix([ 26, 17, 9 ], -0.93, 0.37, 0, [ 1.2, -1.8, 42.4 ]);
    }
    if (motion === 2)
    {
        ViewLast = mat4.lookAtD3D(mat4.create(), [ -1, 8, -20 ], [ 3, -1, 38 ], [ 0.1, 1, 0.05 ]);
        WorldLast = worldMatrix([ 26, 17, 9 ], -0.8, 0.55, 0.12, [ 4, -4.5, 45 ]);
    }
    // Carbon View * proj, and Transpose( Inverse( View ) ).
    const viewProjection = view => mat4.multiply(mat4.create(), proj, view);
    const VIT = mat4.transpose(mat4.create(), mat4.invert(mat4.create(), View));
    return { View, VP: viewProjection(View), VPL: viewProjection(ViewLast), World, WorldLast, VIT };
}

// The eye of the point-per-pixel scenes: an identity camera whose ViewInverseTranspose carries it in its last column.
const EYE = [ 3, -2, -5 ];
const pointCamera = () =>
{
    const VIT = mat4.create();
    EYE.forEach((v, i) => { VIT[i * 4 + 3] = v; });
    return { View: mat4.create(), VP: mat4.create(), VPL: mat4.create(), World: mat4.create(), WorldLast: mat4.create(), VIT };
};

const FORWARD = norm([ 0.05, -0.03, 1 ]);
const RIGHT = norm(vec3.cross(vec3.create(), [ 0, 1, 0 ], FORWARD));
const UP = vec3.cross(vec3.create(), FORWARD, RIGHT);

/**
 * One storage record per pixel: the pixel, its world position and normal, the last-frame clip position and the eye
 * direction and distance. Both vertex stages copy these bits to their own varyings.
 *
 * @param {number} seed The hash seed.
 * @param {number} distMin The nearest distance from the eye.
 * @param {number} distMax The farthest distance from the eye.
 * @returns {{ u32: Uint32Array, meta: object[] }} The records and each pixel's position and normal.
 */
function makeRecords(seed, distMin, distMax)
{
    const data = new Float32Array(W * H * 24);
    for (let y = 0; y < H; y++)
    {
        for (let x = 0; x < W; x++)
        {
            const dir = norm(FORWARD.map((v, k) => v + ((x + 0.5) / W - 0.5) * 1.2 * RIGHT[k] + ((y + 0.5) / H - 0.5) * 0.9 * UP[k]));
            const dist = distMin + (distMax - distMin) * Math.pow(hash(x, y, seed), 1.7);
            const P = EYE.map((v, k) => f(v + dir[k] * dist));
            const rnd = [ 1, 2, 3 ].map(k => hash(x, y, seed + k) * 2 - 1);
            const n = norm(dir.map((v, k) => -v + 1.1 * rnd[k]));
            const toEye = vec3.subtract(vec3.create(), EYE, P), len = f(Math.hypot(...toEye));
            const lastClip = [ (hash(x, y, seed + 4) * 2 - 1) * 1.3, (hash(x, y, seed + 5) * 2 - 1) * 1.3, 0.5, 0.5 + 2.5 * hash(x, y, seed + 6) ];
            data.set([ x + 0.5, y + 0.5, 0, 0, ...P, 1, ...n, 0, ...lastClip, ...toEye.map(v => v / len), len, 0.3 + 0.01 * x, 0.7 - 0.01 * y, 0.25, 0.75 ], (y * W + x) * 24);
        }
    }
    return data;
}

const SUN_DIRECTION = norm([ 0.3, 0.8, -0.5 ]);

const frameRows = scene =>
{
    const vs = [], ps = [];
    putMatrix(vs, 0, scene.VIT); putMatrix(vs, 4, scene.VP); putMatrix(vs, 28, scene.VPL);
    putMatrix(ps, 0, scene.VIT); putMatrix(ps, 4, scene.View); putMatrix(ps, 8, mat4.create());
    ps[12] = [ ...SUN_DIRECTION, 0 ];
    ps[13] = [ ...scene.sun.color, 0.5 ];
    ps[14] = [ 0, 0, 0, 0 ];
    ps[15] = [ ...scene.fogColor, scene.density ];
    ps[16] = [ 0, 0, W, H ];
    ps[17] = [ W, H, 1, 0 ];
    ps[19] = [ 0, 0, 0, 0 ];
    ps[21] = [ 0, 0, 0, scene.gamma ];
    return { vs, ps };
};

const objectRows = scene =>
{
    const vs = [], ps = [];
    putMatrix(vs, 0, scene.World); putMatrix(vs, 4, scene.WorldLast);
    putMatrix(ps, 0, scene.World); putMatrix(ps, 4, scene.WorldLast);
    ps[12] = [ 0, 0, 0, 0 ];
    for (let i = 0; i < 7; i++) ps[15 + i] = scene.sh[i];
    return { vs, ps };
};

/** The shipped side's resources: its constant buffers by cbN, the textures by tN. */
function shippedResources(scene, lights)
{
    const frame = frameRows(scene), object = objectRows(scene);
    const material = [];
    material[1] = [ 0.3, 0.2, 0.1, 0 ];
    material[2] = [ 1, 1, 1, 0 ];
    material[6] = [ scene.F0, scene.F0, scene.F0, 0 ];
    material[10] = [ 0.5, 0, 0, 0 ];
    return {
        cb0: uniformBuffer(material, 24), cb1: uniformBuffer(frame.vs, 32), cb2: uniformBuffer(frame.ps, 22),
        cb3: uniformBuffer(object.vs, 26), cb4: uniformBuffer(object.ps, 27), cjsAddressModes: uniformBuffer([], 3),
        t0: T.cubeZero, t1: scene.ao, t2: scene.sun.shadow, t3: T.half, t4: T.zero, t5: T.zero, t6: T.one, t7: T.zero, t8: T.zero,
        t9: T.zero, t10: T.zero, t11: T.zero, t12: T.zero, t13: lights.index, t14: lights.data, t15: T.profile,
        s0: nearest, s1: nearest, s2: nearest, s3: nearest
    };
}

/** Our side's resources; `variant` overrides scene members, which is how a negative control changes one input. */
function oursResources(scene, lights, variant = {})
{
    const s = { ...scene, ...variant };
    const frame = frameRows(s), object = objectRows(s);
    return {
        cb0: uniformBuffer([ [ ...s.litColor, 0 ] ], 1), cb1: uniformBuffer(frame.vs, 46), cb2: uniformBuffer(frame.ps, 118),
        cb3: uniformBuffer(object.vs, 29), cb4: uniformBuffer(object.ps, 29),
        SSAOMap: s.ao, EveSpaceSceneShadowMap: s.sun.shadow, EveSpaceSceneDynamicShadowMap: T.uintZero, ShadowMapAtlasSampler: comparison, ShadowMapAtlas: T.depth,
        LightProfileSampler: nearest, LightProfileArray: T.profile, LightBuffer: lights.data, LightIndexBuffer: lights.index
    };
}

const lightBuffers = (index, data) => ({ index: storageBuffer(index ?? new Uint32Array(64)), data: storageBuffer(data ?? new Uint32Array(12)) });

// Real vertex stages: a warped grid, in the shipped stage's 44-byte layout and in ours.
let gridVertices;
let shippedBuffer;
let oursBuffer;
const shippedLayout = [ { arrayStride: 44, attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x3" }, { shaderLocation: 2, offset: 12, format: "float32x2" },
    { shaderLocation: 3, offset: 20, format: "float32x4" }, { shaderLocation: 4, offset: 36, format: "float32x2" } ] } ];
const oursLayout = [ { arrayStride: 24, attributes: [ { shaderLocation: 0, offset: 0, format: "float32x3" }, { shaderLocation: 1, offset: 12, format: "float32x3" } ] } ];

/**
 * A vertex buffer of the grid's triangles.
 *
 * @param {(g: { p: number[], uv: number[] }) => number[]} perVertex One vertex's floats.
 * @param {number} floats The floats per vertex.
 * @returns {GPUBuffer} The buffer.
 */
function gridBuffer(perVertex, floats)
{
    const data = new Float32Array(gridVertices.length * floats);
    gridVertices.forEach((g, k) => data.set(perVertex(g), k * floats));
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
}

// Custom vertex stages: one point per pixel, every varying from a record, identical bits to both sides.
const RECORD = `struct Rec { pixel: vec4<f32>, world: vec4<f32>, normal: vec4<f32>, lastClip: vec4<f32>, toEye: vec4<f32>, uv: vec4<f32> };
@group(1) @binding(0) var<storage, read> recs: array<Rec>;
fn clipOf(p: vec4<f32>) -> vec4<f32> { return vec4<f32>(p.x / ${W}.0 * 2.0 - 1.0, 1.0 - p.y / ${H}.0 * 2.0, 0.5, 1.0); }`;

// The shipped stage's output locations, which its pixel stage reads; the ones this test does not feed stay zero.
const recordShippedVS = `${RECORD}
struct Out { @builtin(position) pos: vec4<f32>, @location(1) o1: vec4<f32>, @location(2) o2: vec3<f32>, @location(3) o3: vec3<f32>, @location(4) o4: vec3<f32>, @location(5) o5: vec4<f32>, @location(7) o7: vec4<f32>, @location(9) o9: vec4<f32>, @location(10) o10: vec3<f32> };
@vertex fn main(@builtin(vertex_index) i: u32) -> Out
{
    let r = recs[i];
    var o: Out;
    o.pos = clipOf(r.pixel);
    o.o1 = r.uv;
    o.o2 = r.normal.xyz;
    o.o3 = vec3<f32>(0.0);
    o.o4 = vec3<f32>(0.0);
    o.o5 = r.toEye;
    o.o7 = r.uv.zwxy;
    o.o9 = r.lastClip;
    o.o10 = r.world.xyz;
    return o;
}`;
const recordOursVS = `${RECORD}
struct Out { @builtin(position) pos: vec4<f32>, @location(0) world: vec3<f32>, @location(1) normal: vec3<f32>, @location(2) fogDepth: f32, @location(3) lastClip: vec4<f32> };
@vertex fn main(@builtin(vertex_index) i: u32) -> Out
{
    let r = recs[i];
    var o: Out;
    o.pos = clipOf(r.pixel);
    o.world = r.world.xyz;
    o.normal = r.normal.xyz;
    o.fogDepth = r.toEye.w;
    o.lastClip = r.lastClip;
    return o;
}`;

/**
 * Builds everything the draws share: the shipped translation, our five compiles, the device, the pipelines.
 *
 * @returns {Promise<object>} The shipped selection.
 */
async function setup()
{
    const translated = translateShipped(await resources.Read(SHIPPED));
    device = await getDevice();
    VS = GPUShaderStage.VERTEX;
    FS = GPUShaderStage.FRAGMENT;
    nearest = device.createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    comparison = device.createSampler({ compare: "greater" });
    const profile = new Float32Array([ 0.9, 0.35, 1.0, 0.6, 0.15, 0.8, 0.45, 0.7, 0.25, 1.0, 0.55, 0.05, 0.95, 0.4, 0.65, 0.3 ]);
    T = {
        cubeZero: texture2d("rgba32float", 1, 1, new Float32Array(24), 16, { layers: 6, dimension: "cube" }),
        one: texture2d("rgba32float", 1, 1, new Float32Array([ 1, 1, 1, 1 ]), 16),
        zero: texture2d("rgba32float", 1, 1, new Float32Array(4), 16),
        half: texture2d("rgba32float", 1, 1, new Float32Array([ 0.5, 0.5, 0.5, 1 ]), 16),
        shadowOne: texture2d("r32float", 1, 1, new Float32Array([ 1 ]), 4),
        depth: device.createTexture({ size: [ 1, 1 ], format: "depth32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT }).createView(),
        uintZero: texture2d("r32uint", 1, 1, new Uint32Array([ 0 ]), 4),
        profile: texture2d("r32float", 8, 1, profile, 4, { layers: 2, dimension: "2d-array" })
    };

    const GN = 10;
    const local = [];
    for (let j = 0; j <= GN; j++)
    {
        for (let i = 0; i <= GN; i++)
        {
            const u = i / GN, v = j / GN, x = u * 2 - 1, y = v * 2 - 1;
            local.push({ p: [ x, y, 0.22 * Math.sin(2.3 * x + 0.4) * Math.cos(1.7 * y - 0.2) ], uv: [ u, v ] });
        }
    }
    gridVertices = [];
    for (let j = 0; j < GN; j++)
    {
        for (let i = 0; i < GN; i++)
        {
            const a = j * (GN + 1) + i, b = a + 1, c = a + GN + 1, d = c + 1;
            for (const k of [ a, b, d, a, d, c ]) gridVertices.push(local[k]);
        }
    }
    shippedBuffer = gridBuffer(g => [ ...g.p, ...g.uv, 0.5, 0.5, 0.5, 0.5, g.uv[1], g.uv[0] ], 11);
    oursBuffer = gridBuffer(g => [ ...g.p, 0, 0, -1 ], 6);

    shipped = {
        real: await pipeline(translated.vertex, translated.pixel, shippedLayout, false),
        records: await pipeline(recordShippedVS, translated.pixel, [], true)
    };
    for (const mode of [ 0, 1, 2, 3, 4, 5 ])
    {
        const compiled = compileOurs(mode);
        ours[mode] = { records: await pipeline(recordOursVS, compiled.pixel, [], true) };
        if (mode === 0) ours[0].real = await pipeline(compiled.vertex, compiled.pixel, oursLayout, false);
    }
    return translated.selection;
}

const selection = skip ? null : await setup();
const aoPattern = skip ? null : (() =>
{
    const values = [ 0, 0.0007, 0.002, 0.013, 0.05, 0.11, 0.24, 0.37, 0.5, 0.63, 0.77, 0.86, 0.93, 1.0, 1.13, 1.27 ];
    const data = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[y * W + x] = values[(x * 7 + y * 13 + ((x * y) % 5)) % 16];
    return texture2d("r32float", W, H, data, 4);
})();
const noLights = skip ? null : lightBuffers();
// No sun: the scenes before the shadow test light by TestLitColor, the SH and the local lights alone.
const noSun = skip ? null : { color: [ 0, 0, 0 ], shadow: T.shadowOne };

/**
 * A patterned r32float mask of the given size.
 *
 * @param {number} w The width.
 * @param {number} h The height.
 * @param {number[]} values The values the pattern cycles through.
 * @returns {GPUTextureView} The texture.
 */
function maskPattern(w, h, values)
{
    const data = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = values[(x * 5 + y * 11 + ((x * y) % 3)) % values.length];
    return texture2d("r32float", w, h, data, 4);
}

/** A scene's litColor is the colour the shipped side takes in its material register; ours takes it times 1/pi. */
const lit = c => c.map(v => f(f(v) * INV_PI));

/**
 * Draws a scene with the shipped real vertex stage and ours.
 *
 * @param {object} scene The scene.
 * @param {object} [variant] Overrides for our side.
 * @returns {Promise<object>} The comparison.
 */
async function drawReal(scene, variant)
{
    const a = await draw(shipped.real, shippedResources(scene, noLights), { vertexBuffer: shippedBuffer, vertexCount: gridVertices.length });
    const b = await draw(ours[0].real, oursResources(scene, noLights, variant), { vertexBuffer: oursBuffer, vertexCount: gridVertices.length });
    return compare(a, b);
}

/**
 * Draws a scene with one record per pixel through the shipped pixel stage and our mode's.
 *
 * @param {number} mode The TEST_MODE.
 * @param {object} scene The scene.
 * @param {Uint32Array} records The records.
 * @param {object} lights The light buffers.
 * @param {object} [variant] Overrides for our side.
 * @returns {Promise<object>} The comparison.
 */
async function drawRecords(mode, scene, records, lights, variant)
{
    const a = await draw(shipped.records, shippedResources(scene, lights), { records });
    const b = await draw(ours[mode].records, oursResources(scene, lights, variant), { records });
    return compare(a, b);
}

const outputScene = (camera, s) => ({
    ...camera, ...s, sh: zeroSh.map((r, i) => (i < 3 ? [ 0, 0, 0, s.c[i] ] : r)), F0: 0, ao: aoPattern, sun: noSun, litColor: lit(s.c)
});

// ---------------------------------------------------------------- the lights
const AFFECTS = 1 << 16;
const PARTICLES = 1 << 17;
const SPOT = norm([ -0.08, 0.05, -1 ]);
const LIGHTS = [
    { color: [ 1.2, 0.6, 0.3 ], radius: 100, inner: 0, flags: AFFECTS },
    { color: [ 0.2, 0.9, 1.5 ], radius: 35, inner: 6, flags: AFFECTS },
    { color: [ 2.0, 1.7, 0.5 ], radius: 80, inner: 2, flags: AFFECTS, spot: [ 0.93, 0.985 ] },
    { color: [ 0.7, 0.3, 0.9 ], radius: 90, inner: 0, flags: AFFECTS, profile: 1 },
    { color: [ 50, 50, 50 ], radius: 100, inner: 0, flags: PARTICLES },
    { color: [ 0.4, 1.1, 0.25 ], radius: 60, inner: 9, flags: AFFECTS, spot: [ 0.9, 0.96 ], profile: 2 },
    { color: [ 3.5, 0.15, 0.6 ], radius: 18, inner: 1, flags: AFFECTS }
];
// Each 16x16 tile's list of light indices; the last three are the tile heads and a node is a light and the next node.
const TILE_LISTS = [ [ 0 ], [ 1, 2 ], [ 3, 4, 0 ], [ 5 ], [ 6, 1, 3 ], [], [ 2, 5, 6, 0 ], [ 4 ], [ 1, 3, 5 ], [ 0, 6 ], [ 2, 4, 1, 5, 3 ], [ 6, 0, 2 ] ];

/**
 * Packs the lights, all at the eye, and the per-tile linked lists of the opaque light list.
 *
 * @returns {{ index: GPUBuffer, data: GPUBuffer }} The buffers.
 */
function packLights()
{
    const tiles = Math.ceil(W / 16) * Math.ceil(H / 16);
    const data = new Uint32Array(LIGHTS.length * 12);
    const floats = new Float32Array(data.buffer);
    LIGHTS.forEach((L, i) =>
    {
        floats.set([ ...EYE, L.radius ], i * 12);
        floats.set(L.color, i * 12 + 4);
        data[i * 12 + 7] = ((L.flags | ((L.profile ?? 0) << 20)) | toHalf(L.inner)) >>> 0;
        data[i * 12 + 8] = (toHalf(SPOT[0]) | (toHalf(SPOT[1]) << 16)) >>> 0;
        data[i * 12 + 9] = toHalf(SPOT[2]) >>> 0;
        data[i * 12 + 10] = L.spot ? (toHalf(L.spot[0]) | (toHalf(L.spot[1]) << 16)) >>> 0 : 0;
    });
    const index = new Array(tiles * 3).fill(0);
    for (let t = 0; t < tiles; t++)
    {
        let previous = -1;
        for (const light of TILE_LISTS[t % TILE_LISTS.length])
        {
            const node = index.length;
            index.push(light, 0);
            if (previous < 0) index[t * 3] = node; else index[previous + 1] = node;
            previous = node;
        }
    }
    return lightBuffers(new Uint32Array(index), data);
}

// ---------------------------------------------------------------- tests
test("the shipped permutation resolves by option name to the requested option and defaults elsewhere", { skip }, () =>
{
    const byName = Object.fromEntries(selection.selectedOptions.map(option => [ option.name, option ]));
    assert.equal(byName.SPACE_OBJECT_PPT_ENABLED.value, "SOPPT_ENABLED");
    assert.equal(byName.SPACE_OBJECT_PPT_ENABLED.source, "local");
    for (const option of selection.selectedOptions)
    {
        if (option.name !== "SPACE_OBJECT_PPT_ENABLED") assert.equal(option.source, "default", option.name);
    }
});

test("GetVelocity matches the shipped velocity with object and camera motion, exactly", { skip }, async () =>
{
    for (const motion of [ 0, 1, 2 ])
    {
        const r = await drawReal(outputScene(cameraSet(motion), outputSettings[0]));
        assertMatch(r);
        if (motion > 0) assert.ok(r.velNonZero > 100, `motion ${motion} drew no velocity`);
    }
});

test("GetVelocity zeroes the same sub-1/256-pixel moves as the shipped stage", { skip }, async () =>
{
    const data = new Float32Array(makeRecords(53, 5, 50).buffer.slice(0));
    let designedBelow = 0;
    for (let y = 0; y < H; y++)
    {
        for (let x = 0; x < W; x++)
        {
            // The last-frame position lies up to 0.008 pixels from the current one, around the threshold.
            const mag = 0.008 * hash(x, y, 60), ang = 6.2831853 * hash(x, y, 61), w = 0.4 + 2.2 * hash(x, y, 62);
            const lu = (x + 0.5 + mag * Math.cos(ang)) / W, lv = (y + 0.5 + mag * Math.sin(ang)) / H;
            data.set([ (lu * 2 - 1) * w, ((1 - lv) * 2 - 1) * w, 0.5, w ], (y * W + x) * 24 + 12);
            if (mag < VELOCITY_THRESHOLD) designedBelow++;
        }
    }
    const scene = { ...pointCamera(), ...neutral, sh: zeroSh, F0: 0, ao: aoPattern, sun: noSun, litColor: [ 0, 0, 0 ] };
    const r = await drawRecords(0, scene, new Uint32Array(data.buffer), noLights);
    assertMatch(r);
    assert.ok(r.velZero > 100 && r.velNonZero > 100, `${r.velZero} zero and ${r.velNonZero} non-zero velocities`);
    assert.ok(designedBelow > 100);
});

test("fog, gamma and sRGB match the shipped output chain over a depth sweep and a real vertex stage", { skip }, async () =>
{
    const records = makeRecords(11, 0.5, 3000);
    for (const s of outputSettings)
    {
        assertMatch(await drawRecords(0, outputScene(pointCamera(), { ...s, density: s.density / 4 }), new Uint32Array(records.buffer), noLights));
        assertMatch(await drawReal(outputScene(cameraSet(1), s)));
    }
});

test("EvaluateShLighting matches the shipped SH diffuse lookup", { skip }, async () =>
{
    const records = new Uint32Array(makeRecords(23, 2, 80).buffer);
    for (const sh of SH_SETS)
    {
        for (const o of [ neutral, fogged ])
        {
            assertMatch(await drawRecords(1, { ...pointCamera(), ...o, sh, F0: 0, ao: aoPattern, sun: noSun, litColor: [ 0, 0, 0 ] }, records, noLights));
        }
    }
});

test("EvaluateShLighting matches the shipped SH reflection lookup beside the diffuse one", { skip }, async () =>
{
    const records = new Uint32Array(makeRecords(23, 2, 80).buffer);
    for (const sh of SH_SETS)
    {
        for (const o of [ neutral, fogged ])
        {
            assertMatch(await drawRecords(2, { ...pointCamera(), ...o, sh, F0: 1, ao: aoPattern, sun: noSun, litColor: [ 0, 0, 0 ] }, records, noLights));
        }
    }
});

test("GetQuadV5DynamicLight matches the shipped local light colour, with spots, profiles, fuzz and flags", { skip }, async () =>
{
    const records = new Uint32Array(makeRecords(37, 3, 95).buffer);
    const lights = packLights();
    for (const o of [ neutral, fogged ])
    {
        const r = await drawRecords(3, { ...pointCamera(), ...o, sh: zeroSh, F0: 0, ao: aoPattern, sun: noSun, litColor: [ 0, 0, 0 ] }, records, lights);
        assertMatch(r);
    }
});

test("GetSunShadow and GetAmbientOcclusion match the shipped sun shadow and SSAO, clamped to smaller and larger maps", { skip }, async t =>
{
    // The eye along the sun for every pixel, so the shipped sun term's Fresnel is its F0 of 0 and the sun reaches the
    // colour as SunDiffuseColor times the shadow times the normal's cosine to the sun.
    const data = makeRecords(41, 3, 120);
    for (let p = 0; p < W * H; p++) data.set(SUN_DIRECTION, p * 24 + 16);
    const records = new Uint32Array(data.buffer);
    // Both masks are neither the target's size nor 1, so the load clamps to their last texel in one axis or both.
    const sun = { color: [ 1.7, 0.9, 0.35 ], shadow: maskPattern(40, 56, [ 0, 0.06, 0.21, 0.35, 0.5, 0.64, 0.8, 0.93, 1 ]) };
    const ao = maskPattern(52, 36, [ 0.12, 0.3, 0.47, 0.66, 0.81, 0.95, 1, 0.02 ]);
    let worst = 0;
    for (const o of [ neutral, fogged ])
    {
        const scene = { ...pointCamera(), ...o, sh: zeroSh, F0: 0, ao, sun, litColor: [ 0, 0, 0 ] };
        const r = await drawRecords(5, scene, records, noLights);
        assertMatch(r);
        worst = Math.max(worst, r.maxColor);

        // Our side with a white shadow map, or with the target-sized SSAO pattern, must differ.
        assert.ok((await drawRecords(5, scene, records, noLights, { sun: { ...sun, shadow: T.shadowOne } })).maxColor > 1e-3);
        assert.ok((await drawRecords(5, scene, records, noLights, { ao: aoPattern })).maxColor > 1e-3);
    }
    t.diagnostic(`largest colour difference ${worst}`);
});

test("negative controls: changing one input of our side makes it differ from the shipped output", { skip }, async () =>
{
    const scene = outputScene(cameraSet(1), outputSettings[2]);
    assertMatch(await drawReal(scene));

    // The gamma brightness, off by 2 percent.
    assert.ok((await drawReal(scene, { gamma: scene.gamma * 1.02 })).maxColor > 1e-3);
    // The fog density, off by 5 percent.
    assert.ok((await drawReal(scene, { density: scene.density * 1.05 })).maxColor > 1e-3);
    // The last-frame world matrix as this frame's, and the last-frame view-projection as this frame's.
    assert.ok((await drawReal(scene, { WorldLast: scene.World })).maxVel > 1e-3);
    assert.ok((await drawReal(scene, { VPL: scene.VP })).maxVel > 1e-3);

    // The SH rows of the two quadratic bands swapped.
    const swapped = SH_SETS[1].map(row => row.slice());
    [ swapped[3], swapped[4] ] = [ swapped[4], swapped[3] ];
    const shScene = { ...pointCamera(), ...neutral, sh: SH_SETS[1], F0: 0, ao: aoPattern, sun: noSun, litColor: [ 0, 0, 0 ] };
    const shRecords = new Uint32Array(makeRecords(23, 2, 80).buffer);
    assert.ok((await drawRecords(1, shScene, shRecords, noLights, { sh: swapped })).maxColor > 1e-3);

    // Carbon's light without the falloff the shipped stage applies: only the fuzz dimming, so the lights are too bright.
    const lights = packLights();
    const lightScene = { ...pointCamera(), ...neutral, sh: zeroSh, F0: 0, ao: aoPattern, sun: noSun, litColor: [ 0, 0, 0 ] };
    const lightRecords = new Uint32Array(makeRecords(37, 3, 95).buffer);
    assert.ok((await drawRecords(4, lightScene, lightRecords, lights)).maxColor > 1e-3);
});

const SH_SETS = skip ? null : [
    [ [ 0.31, -0.22, 0.48, 0.9 ], [ 0.12, 0.35, -0.18, 0.7 ], [ -0.27, 0.08, 0.21, 0.55 ], [ 0.11, -0.07, 0.15, -0.09 ], [ -0.05, 0.13, 0.04, 0.08 ], [ 0.09, 0.02, -0.12, 0.06 ], [ 0.07, -0.04, 0.1, 0 ] ],
    [ [ -0.6, 0.15, 0.05, 0.4 ], [ 0.42, -0.3, 0.27, 1.3 ], [ 0.02, 0.5, -0.44, 0.2 ], [ -0.2, 0.18, -0.05, 0.12 ], [ 0.25, -0.1, 0.3, -0.15 ], [ -0.08, 0.22, 0.1, 0.05 ], [ -0.13, 0.2, 0.06, 0 ] ]
];
