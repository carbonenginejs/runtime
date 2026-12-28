// The view modes of the V5 space character entries (custom/interior/AvatarViewMode.fxh): the VIEW_MODE permutation
// (VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT) of the single- and two-material skins
// (custom/interior/skinnedavatarbrdfsinglepassskin_single.fx, skinnedavatarbrdfsinglepassskin_double.fx and its dxt5n
// variant), the eye (custom/interior/eyeshader.fx and its dxt5n and fast variants), the portrait BRDF (portraitbasic.fx
// and its dxt5n variant), the plain hair (skinnedavatarhair.fx and its dxt5n variant), the plain skin (custom/interior/skinnedavatarskin.fx), the legacy avatar effect (skinnedavatar.fx), the gamma
// BRDF entries (custom/interior/skinnedavatarbrdf.fx, its detailed and double-material variants)
// and the linear BRDF entries (custom/interior/
// skinnedavatarbrdflinear.fx, its dxt5n normal-map variant, and the double-material linear BRDF and its dxt5n variant).
// For both targets at the .sm_depth tier:
// - each VIEW_MODE_NORMAL permutation compiles to exactly the stages of the same entry without the permutation, every
//   technique and pass, so a view in its normal mode draws as before;
// - the thermal and night permutations differ from it only in Main, and the skin's in SSSSS too, whose specular the
//   skin scattering pass adds back over Main and which a view mode leaves at 0;
// - the thermal Main carries the received light's heat weight (0.25) and the night Main does not: thermal's holds more
//   0.25 constants than night's, whatever an entry's own stages carry; an additive layer (the eye wetness, the additive
//   portrait) adds nothing, the same in both.
// Permutations are numbered with the first declared option innermost, and VIEW_MODE is declared last, so the entry's
// other permutations come first and each view mode follows as a block.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

const TARGETS = [
    [ "WebGPU", Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session) ],
    [ "WebGL2", Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session) ]
];

// Each entry and the techniques its view modes may change.
const ENTRIES = [
    [ "/custom/interior/skinnedavatarbrdfsinglepassskin_single.fx", [ "Main", "SSSSS" ] ],
    [ "/custom/interior/skinnedavatarbrdfsinglepassskin_double.fx", [ "Main", "SSSSS" ] ],
    [ "/custom/interior/skinnedavatarbrdfsinglepassskin_double_dxt5n.fx", [ "Main", "SSSSS" ] ],
    [ "/custom/interior/skinnedavatarbrdfsinglepassskin_single_dxt5n.fx", [ "Main", "SSSSS" ] ],
    [ "/custom/interior/eyeshader.fx", [ "Main" ] ],
    [ "/custom/interior/eyeshader_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/eyeshader_fast.fx", [ "Main" ] ],
    [ "/custom/interior/eyeshader_fast_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/portraitbasic.fx", [ "Main" ] ],
    [ "/custom/interior/portraitbasic_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarhair.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarhair_detailed.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarhair_detailed_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarhair_detailed_fast.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarfurshells.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarfurshells_fast.fx", [ "Main" ] ],
    [ "/custom/interior/glassshader.fx", [ "Main" ] ],
    [ "/custom/interior/glassshader_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/glassshader_fast.fx", [ "Main" ] ],
    [ "/custom/interior/glassshader_fast_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/glassshadercellcube.fx", [ "Main" ] ],
    [ "/custom/interior/eyewetnessshader.fx", [ "Main" ], true ],
    [ "/custom/interior/eyewetnessshader_dxt5n.fx", [ "Main" ], true ],
    [ "/custom/interior/portraitbasicadditive.fx", [ "Main" ], true ],
    [ "/custom/interior/skinnedavatarhair_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarskin.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatar.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdf.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdf_detailed.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdfdouble.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdflinear_transparent.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdflinear_transparent_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdf_transparent.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdfsinglepassskin_double_transparent_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdflinear.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdflinear_dxt5n.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdfdoublelinear.fx", [ "Main" ] ],
    [ "/custom/interior/skinnedavatarbrdfdoublelinear_dxt5n.fx", [ "Main" ] ]
];

const PRAGMA = /^#pragma permutation\(VIEW_MODE,[^\n]*\n/mu;

/**
 * Compiles an entry for one target at .sm_depth, keeping each permutation's EffectData.
 *
 * @param {string} effect The entry's library path.
 * @param {number} platform The target platform.
 * @param {(session: object) => object} create Makes the target's compiler.
 * @param {boolean} viewModes Whether the entry, and what it includes, keeps its VIEW_MODE permutation.
 * @returns {{ messages: string[], results: object[] }} The messages and each permutation's EffectData.
 */
function compile(effect, platform, create, viewModes)
{
    const read = path =>
    {
        const text = readLibraryFile(path);
        return !viewModes ? text.replace(/\r\n/gu, "\n").replace(PRAGMA, "") : text;
    };
    const results = [];
    const factory = session =>
    {
        const compiler = create(session);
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
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", "5") ];
    const { messages } = CompileEffectFile(effect, { read, compilers: new Map([ [ platform, factory ] ]), defines });
    return { messages, results };
}

/**
 * Each technique's stage code, by technique name.
 *
 * @param {object} result A permutation's EffectData.
 * @returns {Map<string, string>}
 */
function stages(result)
{
    const text = data => (typeof data === "string" ? data : new TextDecoder().decode(data));
    return new Map(result.techniques.map(technique => [
        technique.name,
        technique.passes.map(pass => pass.stages.map(stage => stage.type + ":" + text(stage.shaderData)).join("\n")).join("\n")
    ]));
}

for (const [ effect, changed, additive ] of ENTRIES)
{
    const name = effect.split("/").pop();
    for (const [ target, platform, create ] of TARGETS)
    {
        test(`${name}, ${target}: VIEW_MODE_NORMAL compiles to the entry without view modes; thermal and night change only ${changed.join(" and ")}`, () =>
        {
            const plain = compile(effect, platform, create, false), modes = compile(effect, platform, create, true);
            assert.deepEqual(plain.messages, []);
            assert.deepEqual(modes.messages, []);
            assert.equal(modes.results.length, 3 * plain.results.length);

            const count = plain.results.length;
            for (let index = 0; index < count; index++)
            {
                const before = stages(plain.results[index]), normal = stages(modes.results[index]);
                assert.deepEqual([ ...normal ], [ ...before ], `permutation ${index}: normal is the entry as it was`);

                const weights = [];
                for (const view of [ 1, 2 ])
                {
                    const other = stages(modes.results[index + view * count]);
                    const differing = [ ...other ].filter(([ technique, code ]) => code !== normal.get(technique)).map(([ technique ]) => technique);
                    assert.ok(differing.includes("Main"), `view ${view} changes Main`);
                    assert.deepEqual(differing.filter(technique => !changed.includes(technique)), [], `view ${view} changes nothing else`);
                    weights.push((other.get("Main").match(/\b0\.25\b/gu) ?? []).length);
                }
                // An additive layer adds nothing in either mode. Otherwise thermal and night share all but the received
                // light's heat weight (0.25), so thermal's Main holds more of it, whatever 0.25 constants an entry's own
                // stages carry (the fur shells' alpha scales).
                if (additive) assert.equal(stages(modes.results[index + count]).get("Main"), stages(modes.results[index + 2 * count]).get("Main"), "an additive layer writes the same in both modes");
                else assert.ok(weights[0] > weights[1], `the heat weight is in thermal's Main only: ${weights[0]} against ${weights[1]}`);
            }
        });
    }
}
