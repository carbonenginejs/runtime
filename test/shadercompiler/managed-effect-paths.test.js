// The library's managed folder: an effect Carbon's C++ loads by a fixed managed path, which no build ships, compiles
// to that path, and the path Carbon asks for resolves to the compiled file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ResolveEffectPath } from "../../src/trinity/shader/effectPath.js";
import { effectOutputPath } from "../../scripts/shadercompiler/compile-library.mjs";

const BLUR = "res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSBlur.fx";
const RECOMBINE = "res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSRecombine.fx";

test("an effect under managed/ compiles to its managed path; every other keeps cjs/", () =>
{
  assert.equal(effectOutputPath("effect.webgpu", "managed/space/spaceobject/v5/pbr/global/sssssblur.fx", "sm_depth"),
    "graphics/effect.webgpu/managed/space/spaceobject/v5/pbr/global/sssssblur.sm_depth");
  assert.equal(effectOutputPath("effect.webgl", "managed/space/spaceobject/v5/pbr/global/sssssrecombine.fx", "sm_hi"),
    "graphics/effect.webgl/managed/space/spaceobject/v5/pbr/global/sssssrecombine.sm_hi");
  assert.equal(effectOutputPath("effect.webgpu", "interior/skinnedavatarbrdfsinglepassskin_single.fx", "sm_lo"),
    "graphics/effect.webgpu/cjs/interior/skinnedavatarbrdfsinglepassskin_single.sm_lo");
});

test("Tr2SSSSS's mixed-case effect paths (Tr2SSSSS.cpp:122, :176) resolve to the compiled managed files", () =>
{
  for (const [ platformName, tree ] of [ [ "webgpu", "effect.webgpu" ], [ "webgl", "effect.webgl" ] ])
  {
    for (const [ shaderModel, model ] of [ [ "low", "sm_lo" ], [ "medium", "sm_hi" ], [ "high", "sm_depth" ] ])
    {
      assert.equal(ResolveEffectPath(BLUR, { platformName, shaderModel }),
        `res:/${effectOutputPath(tree, "managed/space/spaceobject/v5/pbr/global/sssssblur.fx", model)}`);
      assert.equal(ResolveEffectPath(RECOMBINE, { platformName, shaderModel }),
        `res:/${effectOutputPath(tree, "managed/space/spaceobject/v5/pbr/global/sssssrecombine.fx", model)}`);
    }
  }
});
