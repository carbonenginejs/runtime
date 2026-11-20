import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import assert from "node:assert/strict";
import test from "node:test";

import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2RuntimeGpuBuffer } from "../../npm/dist/trinity/core/device/Tr2RuntimeGpuBuffer.js";
import { StubBuffer, StubTarget } from "../support/stubContext.js";

// Tr2Effect::SetParameter( name, const Tr2BufferAL& ) (Tr2Effect.cpp:2228-2255):
// a buffer lands in a geometry buffer parameter holding a runtime GPU buffer,
// never in a texture slot, and a later set reuses both.
test("SetParameter__BufferAL binds an AL buffer through a geometry buffer parameter", () =>
{
  const effect = new Tr2Effect();
  const first = StubBuffer();
  const second = StubBuffer();

  effect.SetParameter__BufferAL("Exposure", first);

  const parameter = effect.GetResourceByName("Exposure");
  assert.equal(getRegisteredClassName(parameter.constructor), "Tr2GeometryBufferParameter");
  const held = parameter.GetGpuBuffer();
  assert.ok(held instanceof Tr2RuntimeGpuBuffer);
  assert.notEqual(held.GetGpuBuffer(0), first);
  assert.equal(held.GetGpuBuffer(0).Equals(first), true);

  effect.SetParameter__BufferAL("Exposure", second);
  assert.equal(effect.GetResourceByName("Exposure"), parameter, "the slot is reused");
  assert.equal(parameter.GetGpuBuffer(), held, "and so is its runtime buffer");
  assert.notEqual(held.GetGpuBuffer(0), second);
  assert.equal(held.GetGpuBuffer(0).Equals(second), true);

  // TEMP_PARAM's reset (Tr2PostProcessRenderer.cpp:132-150) is a
  // default-constructed buffer; null is that value and clears the SAME slot.
  effect.SetParameter__BufferAL("Exposure", null);
  assert.equal(effect.GetResourceByName("Exposure"), parameter, "no texture slot replaces it");
  assert.equal(held.GetGpuBuffer(0), null);
});

// Tr2Effect::SetParameter( name, const Tr2TextureAL& ) (Tr2Effect.cpp:2191-2226):
// a raw texture is wrapped in a Tr2TextureReference, because the slot binds
// through a provider's GetTexture(). Passing the texture itself left a slot
// whose provider had no GetTexture, and the first GPU draw threw.
test("SetParameter__TextureAL wraps an AL texture in a reused texture reference", () =>
{
  const effect = new Tr2Effect();
  const first = StubTarget();
  const second = StubTarget();

  effect.SetParameter__TextureAL("InputTexture", first);

  const parameter = effect.GetResourceByName("InputTexture");
  const reference = parameter.GetTextureProvider();
  assert.equal(getRegisteredClassName(reference.constructor), "Tr2TextureReference");
  assert.notEqual(reference.GetTexture(), first);
  assert.equal(reference.GetTexture().Equals(first), true);

  effect.SetParameter__TextureAL("InputTexture", second);
  assert.equal(parameter.GetTextureProvider(), reference, "the reference is reused");
  assert.notEqual(reference.GetTexture(), second);
  assert.equal(reference.GetTexture().Equals(second), true);

  effect.SetParameter__TextureAL("InputTexture", null);
  assert.equal(parameter.GetTextureProvider(), reference, "TEMP_PARAM's reset empties it");
  assert.equal(reference.GetTexture().IsValid(), false);
});
