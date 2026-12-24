// The V5 entries a garment's cloth area draws with declare the CLOTH_JOINTS permutation (custom/interior/SkinVertex.fxh):
// with CLOTH_JOINTS_CONSTANTS, the default, the skin blend reads JointMat and JointMatLast as before; with
// CLOTH_JOINTS_RING it reads each joint from the bone ring, StructuredBuffer<BoneTransform> BoneTransforms at t0 as
// mesh/Skinning.fxh declares it, at this frame's offset in PerObjectVS._reserved[0].x and last frame's in .y, as
// EveChildMesh's skinned shaders read theirs (Eve/SpaceObject/Children/EveChildMesh.cpp:896-900).
//
// Each entry compiles for WebGPU with both values, and the RING variant binds the ring, 48-byte rows, in each vertex
// stage. A ring joint equals the JointMat joint it stands for: the printed WGSL of both variants, run on the data the
// space renderable uploads (the vertex block and the ring's rows), gives the same matrix for every helper joint. An
// effect resource picks the RING body for the option, and an effect without the permutation ignores it.
//
// GPU-free: the printed WGSL is evaluated here, not compiled by a device.
import test from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readBackendBlock, readGlslBackendBlock } from "../../../npm/dist/resource/format/index.js";
import { Tr2EffectRes } from "../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { Tr2ClothingActor } from "../../../npm/dist/character/index.js";
import { CjsSpaceInteriorDynamicRenderable } from "../../../npm/dist/character/space/CjsSpaceInteriorDynamicRenderable.js";
import { Tr2RingBuffer } from "../../../npm/dist/trinity/core/device/Tr2RingBuffer/Tr2RingBuffer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { readLibraryFile } from "../../../scripts/shadercompiler/compile-library.mjs";
import { readEffectFixture } from "../../support/resourceFixtures.js";
import { Area, Buffers, Dynamic, Mesh } from "./spaceInteriorFakes.js";

/** The V5 entries a garment's cloth area draws with: the garment BRDFs and the skin a garment's doublelinear swaps to. */
const ENTRIES = [
  "/interior/skinnedavatarbrdf.fx",
  "/interior/skinnedavatarbrdf_transparent.fx",
  "/interior/skinnedavatarbrdflinear.fx",
  "/interior/skinnedavatarbrdflinear_transparent.fx",
  "/interior/skinnedavatarbrdfsinglepassskin_double.fx",
  "/interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx"
];

const OPTIONS = [ "CLOTH_JOINTS_CONSTANTS", "CLOTH_JOINTS_RING" ];

/**
 * Compiles a library effect at sm_hi, as compile-library.mjs does, keeping each permutation's compiled data.
 * @param {string} effect The effect, under custom/.
 * @param {number} platform The target.
 * @param {Function} Compiler The target's compiler class.
 * @returns {{ bytes: Uint8Array|null, messages: string[], results: object[] }}
 */
function Compile(effect, platform = Platform.PLATFORM_WEBGPU, Compiler = CjsFxEffectCompilerWebGPU)
{
  const results = [];
  const factory = session =>
  {
    const compiler = new Compiler(session);
    return {
      Create: () => compiler.Create(),
      CompileEffect: (source, defines, result) =>
      {
        const ok = compiler.CompileEffect(source, defines, result);
        results.push(result);
        return ok;
      }
    };
  };
  const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", "4") ];
  return { ...CompileEffectFile(`/custom${effect}`, { read: readLibraryFile, compilers: new Map([ [ platform, factory ] ]), defines }), results };
}

/**
 * Each pass of one permutation, by technique name (pass 0).
 * @param {object} result A permutation's compiled data.
 * @returns {Map<string, object>}
 */
function Passes(result)
{
  return new Map(result.techniques.map(technique => [ technique.name, technique.passes[0] ]));
}

/**
 * The text of a printed WGSL function's body, between its braces.
 * @param {string} wgsl The module.
 * @param {string} name The function.
 * @returns {string}
 */
function FunctionBody(wgsl, name)
{
  const start = wgsl.indexOf(`fn ${name}(`);
  assert.ok(start >= 0, `${name} is printed`);
  const open = wgsl.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < wgsl.length; i++)
  {
    if (wgsl[i] === "{") depth++;
    else if (wgsl[i] === "}" && --depth === 0) return wgsl.slice(open + 1, i);
  }
  throw new Error(`${name} has no end`);
}

/** A WGSL vector: the components, with the swizzles the printed code reads. */
class Vector extends Array
{
  get x() { return this[0]; }
  get y() { return this[1]; }
  get z() { return this[2]; }
  get w() { return this[3]; }
  get xyz() { return Vector.from(this.slice(0, 3)); }
  get xyzw() { return Vector.from(this.slice(0, 4)); }
}

/** What the printed joint code calls, by WGSL semantics: a matrix is its columns. */
const WGSL = {
  vec4: (...components) => Vector.from(components),
  mat3x4: (...columns) => columns.map(column => Vector.from(column)),
  mat4x4: (...columns) => columns.map(column => Vector.from(column)),
  transpose: m => Array.from(m[0], (_, row) => Vector.from(m.map(column => column[row]))),
  u32: value => Math.trunc(value) >>> 0,
  i32: value => value | 0
};

/**
 * Turns printed WGSL statements into a JavaScript function body over `WGSL`'s functions and the printed helpers.
 * @param {string} body The printed statements.
 * @returns {string}
 */
function ToJs(body)
{
  return body
    .replace(/var (\w+) : [^=]+=/gu, "const $1 =")
    .replace(/<f32>/gu, "")
    .replace(/\b(\d+)i\b/gu, "$1");
}

/**
 * A printed WGSL helper, `fn name(m : T) -> U { ... }`, as a JavaScript function.
 * @param {string} wgsl The module.
 * @param {string} name The helper.
 * @returns {Function}
 */
function Helper(wgsl, name)
{
  const params = wgsl.slice(wgsl.indexOf(`fn ${name}(`) + name.length + 4).split(")")[0].split(",").map(param => param.split(":")[0].trim());
  return new Function(...Object.keys(WGSL), ...params, ToJs(FunctionBody(wgsl, name))).bind(null, ...Object.values(WGSL));
}

test("each entry a garment's cloth area draws with compiles for WebGPU with both CLOTH_JOINTS values, CONSTANTS the default", () =>
{
  for (const effect of ENTRIES)
  {
    const { bytes, messages, results } = Compile(effect);
    assert.deepEqual(messages, [], effect);
    assert.ok(bytes, effect);
    assert.equal(results.length, 2, `${effect}: one body per value`);

    const resource = readEffectFixture(new Tr2EffectRes(), bytes);
    const [ axis ] = resource.GetPermutationDescription();
    assert.equal(axis.name, "CLOTH_JOINTS");
    assert.deepEqual(axis.options, OPTIONS);
    assert.equal(axis.defaultOption, 0, `${effect}: an area without the option reads its joint registers`);
  }
});

test("the RING variant binds the bone ring, 48-byte rows at t0, in each vertex stage, and the CONSTANTS variant binds none", () =>
{
  for (const effect of ENTRIES)
  {
    const { results } = Compile(effect);
    const [ constants, ring ] = results.map(Passes);
    for (const [ technique, pass ] of constants)
    {
      const bindings = readBackendBlock(pass.backendBlock).bindGroups[0].bindings;
      assert.ok(!bindings.some(binding => binding.generatedSymbol === "BoneTransforms"), `${effect} ${technique}: CONSTANTS reads no ring`);
    }
    for (const [ technique, pass ] of ring)
    {
      const bones = readBackendBlock(pass.backendBlock).bindGroups[0].bindings.filter(binding => binding.generatedSymbol === "BoneTransforms");
      assert.equal(bones.length, 1, `${effect} ${technique}`);
      const [ bone ] = bones;
      assert.equal(bone.resourceKind, "sampled-resource");
      assert.equal(bone.structureStride, 48, `${effect} ${technique}: a joint is three float4 rows`);
      assert.deepEqual(bone.visibility, [ "vertex" ]);
      // The stage's description binds it at the same register, so the effect hands the ring there.
      const vs = pass.stages.find(stage => stage.type === 0);
      assert.ok(vs.registerInputs.some(input => input.registerIndex === bone.registerIndex && (input.registerType & 32) !== 0), `${effect} ${technique}`);
      // A stage that compiles a vertex function again keeps the register too (CE-484).
      assert.equal(bone.registerIndex, 0, `${effect} ${technique}: at its declared t0`);
    }
  }
});

test("a ring joint is the JointMat joint it stands for: both variants' printed joints, on the uploaded data, are the same matrix", t =>
{
  // The space renderable's upload: a garment of 60 helper joints, two frames, so the offsets differ from 0 and each other.
  const joints = Float32Array.from({ length: 60 * 12 }, (_, i) => Math.sin(i * 0.7) * 3 + i * 0.01);
  const actor = new Tr2ClothingActor();
  const garment = { mesh: Mesh({ [TriBatchType.TRIBATCHTYPE_OPAQUE]: [ Area("skirt") ] }), joints };
  t.mock.method(actor, "GetApexRenderable", () => garment);
  const dynamic = Dynamic([ Mesh({}) ]);
  dynamic.clothMeshes = [ actor ];
  const renderable = new CjsSpaceInteriorDynamicRenderable();
  renderable.InitializeRenderable(null, dynamic);
  renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
  const last = Float32Array.from(joints);
  joints.set(joints.map(value => value * 2 - 1));
  renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });

  const accumulator = new TriRenderBatchAccumulator();
  renderable.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_DECAL, renderable.GetPerObjectData(accumulator));
  const [ skirt ] = accumulator.GetBatches();
  const { buffers, context, floats } = Buffers();
  skirt.objectData.SetPerObjectDataToDevice(buffers, 1, context);
  const block = floats(0);
  const cb3 = Array.from({ length: block.length / 4 }, (_, r) => Vector.from(block.subarray(4 * r, 4 * r + 4)));
  const ring = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
  const rows = new Float32Array(ring._mirror.buffer, ring._mirror.byteOffset, ring._mirror.byteLength / 4);
  const BoneTransforms = Array.from({ length: rows.length / 12 }, (_, b) => ({
    row0: Vector.from(rows.subarray(12 * b, 12 * b + 4)),
    row1: Vector.from(rows.subarray(12 * b + 4, 12 * b + 8)),
    row2: Vector.from(rows.subarray(12 * b + 8, 12 * b + 12))
  }));

  const { results } = Compile("/interior/skinnedavatarbrdflinear.fx");
  const [ constants, ringed ] = results.map(result => Passes(result).get("Main").stages.find(stage => stage.type === 0).shaderData);
  assert.equal(FunctionBody(constants, "SkinBlend"), FunctionBody(ringed, "SkinBlend"), "the blend of the joints is the same code");

  // CONSTANTS: the first joint SkinBlendJoints reads, mat3x4(cb3[...], cb3[...], cb3[...]) at indices.x; last frame's likewise.
  const ConstantJoint = name =>
  {
    const [ read ] = FunctionBody(constants, name).match(/mat3x4<f32>\(cb3\[[^\]]+\], cb3\[[^\]]+\], cb3\[[^\]]+\]\)/u);
    return new Function(...Object.keys(WGSL), "cb3", "indices", `return ${ToJs(read)};`).bind(null, ...Object.values(WGSL), cb3);
  };

  // RING: the offset SkinBlendJoints reads from register 211, then GetRingJoint at that offset.
  const truncations = [ ...ringed.matchAll(/fn (cjs_truncate_\w+)\(/gu) ].map(([ , name ]) => name);
  const helpers = Object.fromEntries(truncations.map(name => [ name, Helper(ringed, name) ]));
  const RingOffset = name =>
  {
    const [ , offset ] = FunctionBody(ringed, name).match(/var offset : u32 = (.+);/u);
    return new Function(...Object.keys(WGSL), "cb3", `return ${ToJs(offset)};`)(...Object.values(WGSL), cb3);
  };
  const GetRingJoint = new Function(...Object.keys(WGSL), ...truncations, "BoneTransforms", "offset", "index", ToJs(FunctionBody(ringed, "GetRingJoint")))
    .bind(null, ...Object.values(WGSL), ...truncations.map(name => helpers[name]), BoneTransforms);

  const current = RingOffset("SkinBlendJoints"), previous = RingOffset("SkinBlendJointsLast");
  assert.notEqual(current, previous, "two frames, two offsets");
  const jointNow = ConstantJoint("SkinBlendJoints"), jointLast = ConstantJoint("SkinBlendJointsLast");
  const Flat = m => m.flatMap(column => Array.from(column));
  for (let j = 0; j < 60; j++)
  {
    const index = Vector.of(j, 0, 0, 0);
    assert.deepEqual(Flat(GetRingJoint(current, j)), Flat(jointNow(index)), `joint ${j}, this frame`);
    // The joint registers hold this frame's joints for both frames, so last frame's ring joint is checked against them.
    assert.deepEqual(Flat(GetRingJoint(previous, j)), Array.from(last.subarray(12 * j, 12 * j + 12)), `joint ${j}, last frame's rows`);
  }
  assert.deepEqual(Flat(jointLast(Vector.of(5, 0, 0, 0))), Flat(jointNow(Vector.of(5, 0, 0, 0))), "a cloth area's JointMatLast holds this frame's joints");
});

test("an effect resource picks the RING body for the option, and an effect without the permutation ignores it", () =>
{
  const option = [ { name: "CLOTH_JOINTS", value: "CLOTH_JOINTS_RING" } ];
  // Whether Main's vertex stage has the ring at register 0.
  const binds = shader =>
  {
    const resource = shader.effect.techniques[0].passes[0].stageInputs.find(stage => stage.stageType === 0).resources.get(0);
    return resource !== undefined && resource.name === "BoneTransforms";
  };

  const linear = readEffectFixture(new Tr2EffectRes(), Compile("/interior/skinnedavatarbrdflinear.fx").bytes);
  assert.notEqual(linear.GetShader(option), linear.GetShader([]));
  assert.equal(binds(linear.GetShader(option)), true, "RING reads the ring");
  assert.equal(binds(linear.GetShader([])), false, "the default reads its joint registers");

  const eye = readEffectFixture(new Tr2EffectRes(), Compile("/interior/eyeshader.fx").bytes);
  assert.deepEqual(eye.GetPermutationDescription(), []);
  assert.equal(eye.GetShader(option), eye.GetShader([]), "no CLOTH_JOINTS axis: the option selects nothing");
});

test("on WebGL2 the transparent entries' RING vertex stages read the ring as the draw's bone block, 48-byte rows", () =>
{
  for (const effect of ENTRIES.filter(name => name.endsWith("_transparent.fx")))
  {
    const { bytes, messages, results } = Compile(effect, Platform.PLATFORM_WEBGL2, CjsFxEffectCompilerWebGL2);
    assert.deepEqual(messages, [], effect);
    assert.ok(bytes, effect);
    const [ constants, ring ] = results.map(Passes);
    for (const [ technique, pass ] of ring)
    {
      const blocks = readGlslBackendBlock(pass.backendBlock).stages.vertex.bindings.filter(binding => binding.kind === "structuredUbo");
      assert.deepEqual(blocks.map(binding => [ binding.registerIndex, binding.strideBytes, binding.capacityElements ]), [ [ 0, 48, 69 ] ], `${effect} ${technique}`);
    }
    for (const [ technique, pass ] of constants)
    {
      assert.ok(!readGlslBackendBlock(pass.backendBlock).stages.vertex.bindings.some(binding => binding.kind === "structuredUbo"), `${effect} ${technique}`);
    }
  }
});
