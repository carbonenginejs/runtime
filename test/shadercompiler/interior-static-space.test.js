// The space entries an Incarna static's areas draw with as EveChildMesh children (custom/interior/incarnadetailed.fx,
// incarnasimple.fx, incarnascreen.fx, incarnadetailedtransparent.fx and incarnasimpletransparent.fx, on
// custom/interior/InteriorStatic.fxh) compile for both targets at every tier, and each container, read back as the
// runtime reads it, keeps the shipped material interface: every constant the shipped high-level shader's first row
// declares, with its size, default and sRGB flag, and every texture with its sRGB flag. The first row is the one
// Carbon's Tr2EffectRes keeps of a library (Tr2EffectRes.cpp:232-234). The expected values are those of
// res:/graphics/shaders/compiled/dx11/incarnadetailed.fxt, incarnasimple.fxt, simple.fxt,
// incarnadetailedtransparent.fxt and incarnasimpletransparent.fxt (build 3857798), read with our own effect reader.
// Each entry also declares the inputs its authored records give it from other rows (the normal-depth row's NormalMap,
// the screen's animated glow), and leaves out the interior scene's prepass maps and the glass's reflection inputs,
// whose lighting ours does not do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readEffectAnalysis } from "../../src/resource/formats/carbonEffect/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

const TARGETS = [
  [ "WebGPU", Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session) ],
  [ "WebGL2", Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session) ]
];
const TIERS = [ [ "sm_lo", 3 ], [ "sm_hi", 4 ], [ "sm_depth", 5 ] ];

// Shipped constants: [ size in bytes, default, sRGB ].
const DIFFUSE = [ 16, [ 0.5, 0.5, 0.5, 1 ], true ];
const GLOW = [ 16, [ 0, 0, 0, 1 ], true ];
const HIGHLIGHT = [ 16, [ 1, 1, 1, 0 ], false ];
const SPECULAR = [ 16, [ 1, 1, 1, 1 ], true ];
const TILE = [ 8, [ 1, 1 ], false ];
const INTENSITY = [ 4, [ 1 ], false ];

/**
 * @typedef {object} StaticEntry
 * @property {string} effect The entry's library path.
 * @property {boolean} glass Whether it is a transparent entry (Main and Picking only).
 * @property {Object<string, [number, number[], boolean]>} constants The shipped first row's constants.
 * @property {Object<string, boolean>} textures The shipped first row's textures and their sRGB flags.
 * @property {string[]} authored Inputs from the authored records that the shipped first row does not declare.
 * @property {string[]} absent Shipped inputs the entry leaves out.
 */

/** @type {StaticEntry[]} */
const ENTRIES = [
  {
    effect: "/custom/interior/incarnadetailed.fx", glass: false,
    constants: { MaterialDiffuseColor: DIFFUSE, MaterialGlowColor: GLOW, DetailDiffuseTile: TILE, MaterialDiffuseIntensity: INTENSITY, MaterialHighlight: HIGHLIGHT },
    textures: { OverlayMap: true, DetailDiffuseMap: true },
    authored: [ "MaterialSpecularColor", "MaterialDetailNormalIntensity", "NormalMap", "DetailNormalMap" ],
    absent: [ "IrradianceMap", "LightAccumulationMap" ]
  },
  {
    effect: "/custom/interior/incarnasimple.fx", glass: false,
    constants: { MaterialDiffuseColor: DIFFUSE, MaterialGlowColor: GLOW, MaterialHighlight: HIGHLIGHT },
    textures: { DiffuseMap: true, ReflectAlphaGlowMap: true },
    authored: [ "MaterialSpecularColor", "NormalMap" ],
    absent: [ "IrradianceMap", "LightAccumulationMap" ]
  },
  {
    effect: "/custom/interior/incarnascreen.fx", glass: false,
    constants: { MaterialDiffuseColor: DIFFUSE, MaterialHighlight: HIGHLIGHT },
    textures: { DiffuseMap: true },
    authored: [ "MaterialSpecularColor", "MaterialGlowColor", "AnimatedGlowSpeed", "AnimatedGlowBlur", "NormalMap", "GlowMap", "GlowMap2", "GlowAnimationMap" ],
    absent: [ "IrradianceMap", "LightAccumulationMap" ]
  },
  {
    effect: "/custom/interior/incarnadetailedtransparent.fx", glass: true,
    constants: { MaterialDiffuseColor: DIFFUSE, MaterialSpecularColor: SPECULAR, DetailDiffuseTile: TILE, MaterialDiffuseIntensity: INTENSITY, MaterialHighlight: HIGHLIGHT },
    textures: { OverlayMap: true, NormalMap: false, DetailDiffuseMap: true, CellReflectionMap: true },
    authored: [],
    absent: [ "MaterialAlbedoSpecularTint", "MaterialReflectionBias", "MaterialReflectionScale", "MaterialReflectanceSaturation", "MaterialDetailSpecularIntensity", "MaterialFresnelID", "FresnelLUT" ]
  },
  {
    effect: "/custom/interior/incarnasimpletransparent.fx", glass: true,
    constants: { MaterialDiffuseColor: DIFFUSE, MaterialSpecularColor: SPECULAR, MaterialHighlight: HIGHLIGHT },
    textures: { DiffuseMap: true, ReflectAlphaGlowMap: true, NormalMap: false, CellReflectionMap: true },
    authored: [],
    absent: [ "MaterialAlbedoSpecularTint", "MaterialReflectionBias", "MaterialReflectionScale", "MaterialReflectanceSaturation", "MaterialFresnelID", "FresnelLUT" ]
  }
];

/**
 * Compiles a library effect for one target at one SHADERMODEL.
 *
 * @param {string} effect The effect's library path.
 * @param {number} platform The target platform.
 * @param {(session: object) => object} create Makes the target's compiler.
 * @param {number} shaderModel The SHADERMODEL value.
 * @returns {{ bytes: Uint8Array|null, messages: string[] }} The container and messages.
 */
function compile(effect, platform, create, shaderModel)
{
  const factory = session =>
  {
    const compiler = create(session);
    return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
  };
  const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", String(shaderModel)) ];
  return CompileEffectFile(effect, { read: readLibraryFile, compilers: new Map([ [ platform, factory ] ]), defines });
}

/**
 * A program's text with its generated symbol numbers renumbered in order of first use, so two compiles of the same
 * stages compare equal.
 *
 * @param {Uint8Array|string} program The program.
 * @returns {string} The canonical text.
 */
function canonicalProgram(program)
{
  const symbols = new Map();
  const text = typeof program === "string" ? program : new TextDecoder().decode(program);
  return text.replace(/\bcjs__\w+_\d+\b/g, id =>
  {
    if (!symbols.has(id)) symbols.set(id, symbols.size);
    return id.replace(/\d+$/, String(symbols.get(id)));
  });
}

for (const entry of ENTRIES)
{
  for (const [ target, platform, create ] of TARGETS)
  {
    for (const [ tier, shaderModel ] of TIERS)
    {
      test(`${entry.effect} keeps the shipped material interface for ${target} at ${tier}`, () =>
      {
        const { bytes, messages } = compile(entry.effect, platform, create, shaderModel);
        assert.ok(bytes, messages.join("\n"));
        const description = readEffectAnalysis(bytes, { source: entry.effect }).effectDescription;

        const techniques = description.techniques.map(technique => technique.name);
        assert.deepEqual(techniques, entry.glass ? [ "Main", "Picking" ] : [ "Main", "Depth", "Shadow", "DynamicLightShadow", "Picking" ]);
        if (!entry.glass)
        {
            // The local lights' caster: Shadow's programs with the shipped quad v5 DynamicLightShadow states
            // (CullMode CW, ColorWriteEnable 0, SlopeScaleDepthBias -6, DepthBias -1).
            const pass = name => description.techniques.find(technique => technique.name === name).passes[0];
            const local = pass("DynamicLightShadow"), sun = pass("Shadow");
            assert.deepEqual(local.renderStateValues.map(s => [ s.state, s.value ]), [ [ 22, 3 ], [ 168, 0 ], [ 175, 0xc0c00000 ], [ 195, 0xbf800000 ] ]);
            for (const type of [ 0, 1 ])
            {
                const program = p => p.stageInputs.find(stage => stage.stageType === type).sourceProgram.bytes;
                assert.ok(program(sun).length > 0);
                assert.equal(canonicalProgram(program(local)), canonicalProgram(program(sun)), type ? "pixel" : "vertex");
            }
        }

        const pixel = description.techniques.find(technique => technique.name === "Main").passes[0].stageInputs.find(stage => stage.stageType === 1);
        const view = new DataView(pixel.constantValues.buffer, pixel.constantValues.byteOffset, pixel.constantValues.byteLength);
        const constants = new Map(pixel.constants.map(constant => [ constant.name, constant ]));
        const textures = new Map([ ...pixel.resources.values() ].map(resource => [ resource.name, resource ]));

        for (const [ name, [ size, defaultValue, sRGB ] ] of Object.entries(entry.constants))
        {
          const constant = constants.get(name);
          assert.ok(constant, `${name} is declared`);
          assert.equal(constant.size, size, `${name}'s size`);
          assert.deepEqual(Array.from({ length: size / 4 }, (_, i) => view.getFloat32(constant.offset + i * 4, true)), defaultValue, `${name}'s default`);
          assert.equal(constant.isSRGB, sRGB, `${name}'s sRGB flag`);
        }
        for (const [ name, sRGB ] of Object.entries(entry.textures))
        {
          assert.ok(textures.has(name), `${name} is bound`);
          assert.equal(textures.get(name).isSRGB, sRGB, `${name}'s sRGB flag`);
        }
        for (const name of entry.authored) assert.ok(constants.has(name) || textures.has(name), `${name}, from the authored records, is declared`);
        for (const name of entry.absent) assert.ok(!constants.has(name) && !textures.has(name), `${name} is not taken`);
      });
    }
  }
}

// Ours: the glass reflects its cell's map, which the cell's variable store holds; the opaque entries reflect nothing.
for (const [ target, platform, create ] of TARGETS)
{
  test(`the glass entries read their cell's reflection map and the opaque entries none, for ${target}`, () =>
  {
    for (const entry of ENTRIES)
    {
      const { bytes, messages } = compile(entry.effect, platform, create, TIERS[0][1]);
      assert.ok(bytes, messages.join("\n"));
      const description = readEffectAnalysis(bytes, { source: entry.effect }).effectDescription;
      const pixel = description.techniques.find(technique => technique.name === "Main").passes[0].stageInputs.find(stage => stage.stageType === 1);
      const reflection = [ ...pixel.resources.values() ].find(resource => resource.name === "CellReflectionMap");
      if (entry.glass)
      {
        assert.ok(reflection, `${entry.effect} binds CellReflectionMap`);
        assert.equal(reflection.isSRGB, true, `${entry.effect}'s CellReflectionMap is sRGB`);
        assert.equal(reflection.isAutoregister, false, `${entry.effect}'s CellReflectionMap comes from its store, not the global one`);
      }
      else assert.equal(reflection, undefined, `${entry.effect} reflects nothing`);
    }
  });
}
