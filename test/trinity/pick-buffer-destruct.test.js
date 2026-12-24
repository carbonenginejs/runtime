import assert from "node:assert/strict";
import test from "node:test";
import { Tr2PickBuffer, Tr2Renderer, TriDevice, Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/index.js";
import { ALResult, Tr2TextureAL, Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { PixelFormat } from "../../npm/dist/trinityal/consts/index.js";

test("picker destruction after resize releases only its attachment shares and registration", t =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previous = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  context.SetRenderContextAL(al);
  t.after(() => context.SetRenderContextAL(previous));
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  const picker = new Tr2PickBuffer(PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT, 1);
  t.after(() => TriDevice.UnregisterResource(picker));
  // Use registers it with the device (use-driven residency); preparing alone does not.
  assert.equal(picker.IsGood(), false);
  assert.equal(picker.PrepareResources(), true);
  const holders = [picker._pickTarget, picker._depthBuffer];
  const oldCopies = holders.map(texture => new Tr2TextureAL({ copy: texture }));
  t.after(() => oldCopies.forEach(texture => texture.Destroy()));
  picker.SetSize(2);
  assert.ok(holders.every(texture => !texture.IsValid()));
  assert.ok(oldCopies.every(texture => texture.IsValid()));
  assert.equal(picker.PrepareResources(), true);
  const copies = holders.map(texture => new Tr2TextureAL({ copy: texture }));
  const implementations = copies.map(texture => texture.TrinityALImpl_GetObject());
  t.after(() => copies.forEach(texture => texture.Destroy()));
  assert.ok(TriDevice.GetResourcesRegistered().includes(picker));
  for (let repeat = 0; repeat < 2; repeat++)
  {
    TriDevice.UnregisterResource(picker);
    assert.equal(TriDevice.GetResourcesRegistered().includes(picker), false);
    assert.ok(holders.every(texture => !texture.IsValid()));
    assert.ok(copies.every(texture => texture.IsValid()));
    assert.ok(oldCopies.every(texture => texture.IsValid()));
  }
  copies.forEach(texture => texture.Destroy());
  assert.ok(implementations.every(texture => !texture.IsValid()));
});

test("a pick target that is not valid maps to failure without a readback (Tr2PickBuffer.cpp:79-92)", async t =>
{
  const picker = new Tr2PickBuffer(PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT, 1);
  t.after(() => TriDevice.UnregisterResource(picker));
  // Carbon answers false when m_pickTarget is not valid, "if device is lost" (cpp:83-87), before mapping anything.
  t.mock.method(picker, "CreateReadback", () => { throw new Error("no readback for a target that is not valid"); });
  assert.equal(picker._pickTarget.IsValid(), false);
  const mapped = await picker.MapForReading(Tr2RenderContext_GetMainThreadRenderContext());
  assert.equal(mapped.result, ALResult.E_INVALIDCALL);
  assert.equal(mapped.data, null);
});
