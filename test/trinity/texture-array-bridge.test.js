import { prepareResourceFixture } from "../support/resourceFixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

import { Tr2Effect, Tr2EffectResource, Tr2EffectStageInput, Tr2EffectTechnique, Tr2Pass, Tr2Shader, TriTextureParameter } from "../../npm/dist/trinity/shader/index.js";
import { ShaderStageType } from "@carbonenginejs/resources";
import { composeStubResMan } from "../support/stubResMan.js";

// A browser container merges Detail1Map..Detail3Map into the register of the
// first and records the members on its Tr2EffectResource (arrayLayers). The
// effect keeps the named parameters; the merged register binds the texture
// made from their current paths, with no stand-in while it loads.

const { PIXEL_SHADER } = ShaderStageType;

/** A reflected pass with a merged resource in the pixel stage. */
function shaderWith(resources)
{
  const stage = new Tr2EffectStageInput();
  stage.exists = true;
  stage.stageType = PIXEL_SHADER;
  stage.resources = resources;
  const pass = new Tr2Pass();
  pass.stageInputs = [new Tr2EffectStageInput(), stage];
  const technique = new Tr2EffectTechnique();
  technique.shaderTypeMask = 1 << PIXEL_SHADER;
  technique.passes = [pass];
  const shader = new Tr2Shader();
  shader.effect.techniques = [technique];
  return shader;
}

/** An effect with the three detail maps, merged at t5. */
function detailEffect(paths, packed = false)
{
  const effect = new Tr2Effect();
  paths.forEach((path, index) =>
  {
    const parameter = new TriTextureParameter();
    parameter.name = `Detail${index + 1}Map`;
    if (path) parameter.SetResourcePath(path);
    effect.resources.push(parameter);
  });
  effect.shader = shaderWith(new Map([
    [ 5, Object.assign(new Tr2EffectResource(), { name: "Detail1Map", arrayLayers: [ "Detail1Map", "Detail2Map", "Detail3Map" ], packed }) ]
  ]));
  effect.RebuildCachedData();
  return effect;
}

/** Captures the direct SRV sent by the converted material pass. */
function bind(effect)
{
  const bound = [];
  const context = { SetSrv__TextureAL: (stage, register, resource) => { bound.push({ stage, register, resource }); return 0; } };
  effect.ApplyMaterialDataForPass(0, 0, context);
  assert.equal(bound.length, 1);
  assert.equal(bound[0].stage, PIXEL_SHADER);
  return bound[0];
}

function dynamicRequests(stub)
{
  return stub.requests.filter(request => request.path.startsWith("dynamic:"));
}

test("a merged register binds the array made from its members' paths", () =>
{
  const stub = composeStubResMan();
  try
  {
    const effect = detailEffect([ "res:/a.dds", "res:/b.dds", "res:/c.dds" ]);
    const bound = bind(effect);

    const [ request ] = dynamicRequests(stub);
    assert.equal(request.path, "dynamic:/texturearray/res:/a.dds;res:/b.dds;res:/c.dds");
    assert.equal(request.options, undefined);
    assert.equal(bound.register, 5);
    // Not prepared: an empty AL binding selects the backend fallback.
    assert.equal(bound.resource, null);
    assert.equal(stub.resources.get(request.path).IsPrepared(), false);
  }
  finally { stub.restore(); }
});

test("a packed merge asks for a texture pack", () =>
{
  const stub = composeStubResMan();
  try
  {
    bind(detailEffect([ "res:/a.dds", "res:/b.dds", "res:/c.dds" ], true));
    assert.equal(dynamicRequests(stub)[0].path, "dynamic:/texturepack/res:/a.dds;res:/b.dds;res:/c.dds");
  }
  finally { stub.restore(); }
});

test("a member without a path binds nothing and requests nothing", () =>
{
  const stub = composeStubResMan();
  try
  {
    const bound = bind(detailEffect([ "res:/a.dds", "", "res:/c.dds" ]));
    assert.equal(dynamicRequests(stub).length, 0);
    assert.equal(bound.resource, null);
  }
  finally { stub.restore(); }
});

test("a changed member path is a different array", () =>
{
  const stub = composeStubResMan();
  try
  {
    const effect = detailEffect([ "res:/a.dds", "res:/b.dds", "res:/c.dds" ]);
    bind(effect);
    bind(effect);
    assert.equal(dynamicRequests(stub).length, 1, "an unchanged path is not asked for again");

    effect.GetResourceByName("Detail2Map").SetResourcePath("res:/d.dds");
    bind(effect);
    assert.equal(dynamicRequests(stub).at(-1).path, "dynamic:/texturearray/res:/a.dds;res:/d.dds;res:/c.dds");
  }
  finally { stub.restore(); }
});


test("a pending array completion does not notify a destroyed effect", async () =>
{
  const stub = composeStubResMan();
  try
  {
    const effect = detailEffect([ "res:/a.dds", "res:/b.dds", "res:/c.dds" ]);
    bind(effect);
    const resource = stub.resources.get(dynamicRequests(stub)[0].path);
    effect.Destruct();
    let notifications = 0;
    effect.ResourceChanged = () => { notifications++; };
    prepareResourceFixture(resource);
    await Promise.resolve();
    assert.equal(notifications, 0);
  }
  finally { stub.restore(); }
});
