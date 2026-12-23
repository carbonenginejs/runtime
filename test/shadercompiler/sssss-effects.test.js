// Tr2SSSSS's blur and recombine (custom/managed/space/spaceobject/v5/pbr/global/), reconstructed from EVE Frontier's
// shipped effects, compile for both targets at every tier in both SCENE_COLOR_SPACE options, and each container, read
// back as the runtime reads it, has one Main pass with no render states, as shipped, and the parameters Tr2SSSSS sets
// (cpp:112-184). Our skin scatter filter (custom/postprocess/skinscatter.fx), which CjsSkinScatter draws in the blur's
// place, is held to the same with the parameters it sets.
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

// Carbon's build.py SHADERMODEL for .sm_lo, .sm_hi and .sm_depth, as compile-library.mjs passes it.
const TIERS = [ [ "sm_lo", 3 ], [ "sm_hi", 4 ], [ "sm_depth", 5 ] ];

// The shipped passes set no render states.
const SCREEN_STATES = [];
const SPACES = [ "SCENE_COLOR_SPACE_SRGB", "SCENE_COLOR_SPACE_LINEAR" ];

const EFFECTS = [
  {
    name: "SSSSSBlur",
    effect: "/custom/managed/space/spaceobject/v5/pbr/global/sssssblur.fx",
    // SetParameter( "SSSWidth" ), ( "SSSDirection" ) (cpp:133-134, 152-153).
    constants: [ "SSSWidth", "SSSDirection" ],
    // BlitCurrent, DepthMap, SeprableSpecularMap (cpp:135-137, 154-156) and the kernel buffer (cpp:123).
    resources: [ "BlitCurrent", "DepthMap", "SeprableSpecularMap", "SubSurfaceFrontScatterColorBuffer" ]
  },
  {
    name: "SSSSSRecombine",
    effect: "/custom/managed/space/spaceobject/v5/pbr/global/sssssrecombine.fx",
    constants: [],
    // BlitCurrent and SeprableSpecularMap (cpp:180-181).
    resources: [ "BlitCurrent", "SeprableSpecularMap" ]
  },
  {
    name: "SkinScatter",
    effect: "/custom/postprocess/skinscatter.fx",
    // CjsSkinScatter's SetParameter calls.
    constants: [ "ScatterDirection", "ScatterWidth", "ScatterStrength" ],
    resources: [ "BlitCurrent", "DepthMap", "SeprableSpecularMap" ]
  }
];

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

for (const { name, effect, constants, resources } of EFFECTS)
{
  for (const [ target, platform, create ] of TARGETS)
  {
    for (const [ tier, shaderModel ] of TIERS)
    {
      test(`${name} compiles for ${target} at ${tier}, one screen pass with its pass's parameters`, () =>
      {
        const { bytes, messages } = compile(effect, platform, create, shaderModel);
        assert.deepEqual(messages, []);

        for (const value of SPACES)
        {
          const { effectDescription } = readEffectAnalysis(bytes, { source: effect, permutation: [ { name: "SCENE_COLOR_SPACE", value } ] });
          assert.deepEqual(effectDescription.techniques.map(t => t.name), [ "Main" ]);
          const [ pass ] = effectDescription.techniques[0].passes;
          assert.deepEqual(pass.renderStateValues.map(s => [ s.state, s.value ]), SCREEN_STATES);

          const pixel = pass.stageInputs.find(s => s.stageType === 1);
          assert.deepEqual(pixel.constants.map(c => c.name).filter(n => constants.includes(n)).sort(), [ ...constants ].sort());
          assert.deepEqual([ ...pixel.resources.values() ].map(r => r.name).sort(), [ ...resources ].sort());
        }
      });
    }
  }
}
