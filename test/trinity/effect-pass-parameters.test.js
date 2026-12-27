import assert from "node:assert/strict";
import { test } from "node:test";

import { Tr2Effect, Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/index.js";
import { ShaderStageType } from "../../npm/dist/resource/shader/index.js";
import { UseMainStubContext } from "../support/stubContext.js";
import { TriStorageFlags } from "../../npm/dist/global/consts/graphics/trinityEnums.js";

const { VERTEX_SHADER, PIXEL_SHADER, GEOMETRY_SHADER } = ShaderStageType;

/** A reflected stage input carrying constants and resources. */
function stage({ constants = [], resources = new Map(), uavs = new Map(), size = null } = {})
{
  const declared = size ?? constants.reduce((total, c) => Math.max(total, c.offset + c.size), 0);
  return {
    exists: true,
    constants,
    resources,
    uavs,
    samplers: new Map(),
    constantValues: new Uint8Array(declared),
    GetConstantBufferSize: () => declared
  };
}

/** A shader-shaped object over one technique of one pass. */
function shaderWith(stages)
{
  // A pass holds every stage, as Tr2Pass reads it; the ones not given do not exist.
  const stageInputs = Array.from({ length: 6 }, () => ({ exists: false }));
  for (const [ stageType, value ] of Object.entries(stages)) stageInputs[Number(stageType)] = value;
  const pass = { stageInputs, renderStateValues: [], stageOrder: [] };
  return { GetEffect: () => ({ techniques: [ { passes: [ pass ] } ] }), ProcessEffect() {} };
}

/** An effect with a resolved shader, bypassing the resource chain. */
function effectWith(shader)
{
  const effect = new Tr2Effect();
  effect.shader = shader;
  effect.RebuildCachedData();
  return effect;
}

test("parametersForPasses is built per technique, then per pass", () =>
{
  const effect = effectWith(shaderWith({ [VERTEX_SHADER]: stage() }));

  assert.equal(effect.parametersForPasses.length, 1);
  assert.equal(effect.parametersForPasses[0].passes.length, 1);
  // The shape Tr2Material's readers already expect.
  assert.equal(effect.parametersForPasses[0].passes[0].staticBindings.IsEmpty(), true);
  assert.equal(effect.parametersForPasses[0].passes[0].stageInput.length, 6);
});

test("a fully static stage takes a shared constant buffer", t =>
{
  // Nothing binds a value, so Carbon takes the deduplicated shared buffer, made on the main-thread context, rather
  // than allocating the stage its own.
  UseMainStubContext(t);
  const effect = effectWith(shaderWith({
    [VERTEX_SHADER]: stage({ constants: [ { name: "Unbound", offset: 0, size: 16 } ] })
  }));

  const stageInput = effect.parametersForPasses[0].passes[0].stageInput[VERTEX_SHADER];

  assert.equal(stageInput.constantBuffer.GetSize(), 16);
  assert.notEqual(stageInput.sharedBufferKey, null);
  assert.equal(stageInput.constantMirror.length, 0, "a shared stage keeps no mirror");
  assert.equal(stageInput.shaderParameters.length, 0);
});

test("a shared stage released by ReleaseResources takes its shared buffer back on the next apply", t =>
{
  // ReleaseResources resets the handle and keeps the key (Tr2Effect.cpp:282-302). A stage left with an invalid handle
  // and an empty mirror bound nothing, so its draw read the constants the previous material left at that register.
  const context = UseMainStubContext(t);
  const effect = effectWith(shaderWith({
    [VERTEX_SHADER]: stage({ constants: [ { name: "DirectionU", offset: 0, size: 16 }, { name: "DirectionV", offset: 16, size: 16 } ] })
  }));
  const stageInput = effect.parametersForPasses[0].passes[0].stageInput[VERTEX_SHADER];
  const key = stageInput.sharedBufferKey;

  effect.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  assert.equal(stageInput.constantBuffer.IsValid(), false);
  assert.equal(stageInput.sharedBufferKey, key, "the key survives the release");

  assert.equal(effect.ApplyConstants(VERTEX_SHADER, stageInput, false, context), true, "bound");
  assert.equal(stageInput.constantBuffer.GetSize(), 32);
  assert.equal(stageInput.sharedBufferKey.size, key.size);
  assert.deepEqual(stageInput.sharedBufferKey.contents, key.contents, "the entry for the same contents");
});

test("a default blob longer than the constants is cut to the buffer", t =>
{
  // Carbon copies every default byte and overruns (Tr2Effect.cpp:1884; Carbon
  // known defect CE-458); the port copies the buffer's 16 bytes.
  UseMainStubContext(t);
  const vertex = stage({ constants: [ { name: "Unbound", offset: 0, size: 16 } ] });
  vertex.constantValues = Uint8Array.from({ length: 64 }, (_, index) => index + 1);
  const effect = effectWith(shaderWith({ [VERTEX_SHADER]: vertex }));

  const shared = effect.parametersForPasses[0].passes[0].stageInput[VERTEX_SHADER].sharedBufferKey.contents;

  assert.deepEqual(Array.from(shared), Array.from({ length: 16 }, (_, index) => index + 1));
});

test("an unbound constant still sizes the buffer", t =>
{
  // Carbon's comment is the rule: the shader may sample an unset constant and
  // expect a default, so every constant counts toward the size.
  UseMainStubContext(t);
  const effect = effectWith(shaderWith({
    [PIXEL_SHADER]: stage({ constants: [ { name: "NeverBound", offset: 32, size: 16 } ] })
  }));

  assert.equal(effect.parametersForPasses[0].passes[0].stageInput[PIXEL_SHADER].constantBuffer.GetSize(), 48);
});

test("a bound parameter records its byte offset and size, not a register", () =>
{
  const effect = new Tr2Effect();
  effect.parameters.push({
    name: "Colour",
    SupportsDirtyNotification: () => false,
    RebuildEffectHandles() {}
  });
  effect.shader = shaderWith({
    [VERTEX_SHADER]: stage({ constants: [ { name: "Colour", offset: 16, size: 16 } ] })
  });
  effect.RebuildCachedData();

  const [ parameter ] = effect.parametersForPasses[0].passes[0].stageInput[VERTEX_SHADER].shaderParameters;

  assert.equal(parameter.sourceName, "Colour");
  // registerIndex/registerCount are Carbon's historical names; for a constant
  // they are a byte offset and a byte size.
  assert.equal(parameter.registerIndex, 16);
  assert.equal(parameter.registerCount, 16);
});

test("a notifying parameter goes in the separate vector", () =>
{
  // MarkConstantBuffersDirty keys off exactly this split.
  // A real ITriEffectParameter that notifies: Carbon asks only a value that
  // casts to the interface (Tr2Effect.cpp:1930-1936).
  class NotifyingVector4 extends Tr2Vector4Parameter
  {
    SupportsDirtyNotification()
    {
      return true;
    }

    // The shader below is a reflection stand-in, not a Tr2Shader, so there
    // are no handles to resolve against it.
    RebuildEffectHandles()
    {
    }
  }
  const effect = new Tr2Effect();
  const animated = new NotifyingVector4();
  animated.name = "Animated";
  effect.parameters.push(animated);
  effect.shader = shaderWith({
    [VERTEX_SHADER]: stage({ constants: [ { name: "Animated", offset: 0, size: 16 } ] })
  });
  effect.RebuildCachedData();

  const stageInput = effect.parametersForPasses[0].passes[0].stageInput[VERTEX_SHADER];

  assert.equal(stageInput.shaderParameters.length, 0);
  assert.equal(stageInput.shaderParametersWithNotification.length, 1);
});

test("a resource records its register and the sRGB flag", () =>
{
  const effect = new Tr2Effect();
  effect.resources.push({ name: "DiffuseMap", RebuildEffectHandles() {} });
  effect.shader = shaderWith({
    [PIXEL_SHADER]: stage({
      resources: new Map([ [ 3, { name: "DiffuseMap", isSRGB: true } ] ])
    })
  });
  effect.RebuildCachedData();

  const [ texture ] = effect.parametersForPasses[0].passes[0].stageInput[PIXEL_SHADER].textures;

  // Here registerIndex really is the register, and registerCount is a flag
  // word carrying only the sRGB bit.
  assert.equal(texture.registerIndex, 3);
  assert.equal(texture.registerCount, 1);
});

test("an unresolved resource name produces no entry", () =>
{
  // Unlike constants, the resource vector is sparse.
  const effect = effectWith(shaderWith({
    [PIXEL_SHADER]: stage({ resources: new Map([ [ 0, { name: "Missing" } ] ]) })
  }));

  assert.equal(effect.parametersForPasses[0].passes[0].stageInput[PIXEL_SHADER].textures.length, 0);
});

test("binding an effect resource clears GDR compatibility", () =>
{
  // A general draw cannot know a per-effect resource, so Carbon marks the pass
  // incompatible and rolls that up to the effect.
  const effect = new Tr2Effect();
  effect.resources.push({ name: "DiffuseMap", RebuildEffectHandles() {} });
  effect.shader = shaderWith({
    [PIXEL_SHADER]: stage({ resources: new Map([ [ 0, { name: "DiffuseMap" } ] ]) })
  });
  effect.RebuildCachedData();

  assert.equal(effect.parametersForPasses[0].passes[0].compatibleWithGdr, false);
  assert.equal(effect.compatibleWithGdr, false);
});

test("a geometry stage clears GDR compatibility", () =>
{
  // Anything but vertex, pixel or compute.
  const effect = effectWith(shaderWith({
    [VERTEX_SHADER]: stage(),
    [GEOMETRY_SHADER]: stage()
  }));

  assert.equal(effect.parametersForPasses[0].passes[0].compatibleWithGdr, false);
});

test("a plain vertex and pixel pass stays GDR compatible", () =>
{
  const effect = effectWith(shaderWith({
    [VERTEX_SHADER]: stage(),
    [PIXEL_SHADER]: stage()
  }));

  assert.equal(effect.parametersForPasses[0].passes[0].compatibleWithGdr, true);
  assert.equal(effect.compatibleWithGdr, true);
});

test("rebuilding replaces rather than appends", () =>
{
  const effect = effectWith(shaderWith({ [VERTEX_SHADER]: stage() }));

  effect.RebuildCachedData();
  effect.RebuildCachedData();

  assert.equal(effect.parametersForPasses.length, 1);
});

test("no shader leaves the mapping empty rather than throwing", () =>
{
  const effect = new Tr2Effect();

  effect.RebuildCachedData();

  assert.deepEqual(effect.parametersForPasses, []);
});
