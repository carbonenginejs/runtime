import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Effect, Tr2Material } from "../../npm/dist/trinity/index.js";

/** A render context whose effect state manager holds program 3 only. */
const context = { GetEffectStateManager: () => ({ GetShaderProgram: handle => handle === 3 ? {} : null }) };

test("ApplyMaterialDataForPassWithOverride applies the pass only when the override program exists (Tr2Material.cpp:229-256)", t =>
{
  const material = new Tr2Material();
  const apply = t.mock.method(material, "ApplyMaterialDataForPass", () => {});
  material.ApplyMaterialDataForPassWithOverride(0, 0, 3, context);
  assert.equal(apply.mock.callCount(), 0, "no shader: nothing is applied");

  material.shader = {};
  material.ApplyMaterialDataForPassWithOverride(0, 1, 2, context);
  assert.equal(apply.mock.callCount(), 0, "a program the manager does not hold: nothing is applied");
  material.ApplyMaterialDataForPassWithOverride(0, 1, 3, context);
  assert.deepEqual(apply.mock.calls[0].arguments, [ 0, 1, context ]);
});

test("SetOption does nothing on a material and is Tr2Effect's on an effect (Tr2Material.h:214-216)", () =>
{
  assert.equal(new Tr2Material().SetOption("A", "B"), undefined);
  assert.notEqual(Tr2Effect.prototype.SetOption, Tr2Material.prototype.SetOption);
});

test("ray tracing, bindless textures and indirect draws refuse", () =>
{
  const material = new Tr2Material();
  assert.throws(() => material.ApplyMaterialDataForRtState(0, context), /ray-tracing/);
  assert.throws(() => material.ApplyMaterialDataForRtMaterial(0, {}, context), /ray-tracing/);
  assert.throws(() => material.GetUsedBindlessTextures(0, {}), /bindless/);
  assert.throws(() => material.ApplyConstantBuffers(0, 0, {}, context), /indirect draw/);
});
