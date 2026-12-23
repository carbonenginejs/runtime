import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import assert from "node:assert/strict";
import test from "node:test";

import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2RuntimeGpuBuffer } from "../../npm/dist/trinity/core/device/Tr2RuntimeGpuBuffer.js";
import { StubBuffer, StubTarget } from "../support/stubContext.js";

// Tr2Effect::SetParameter( name, const Tr2BufferAL& ) (Tr2Effect.cpp:2258-2285):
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
  // Carbon's runtime buffer holds its Tr2BufferAL by value and answers its address (Tr2RuntimeGpuBuffer.cpp:6-14):
  // an uncreated buffer, never null.
  assert.equal(held.GetGpuBuffer(0).IsValid(), false);
});

// Tr2Effect::SetParameter( name, const Tr2TextureAL& ) (Tr2Effect.cpp:2221-2256):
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

// Tr2Effect::SetParameter( name, const Tr2TextureAL& ) never rebuilds the effect (Tr2Effect.cpp:2221-2256): a new
// slot rebuilds through its insertion (OnListModified, cpp:918-926), and nothing else does.
test("SetParameter__TextureAL rebuilds the effect only when it adds the slot", t =>
{
  const effect = new Tr2Effect();
  const rebuild = t.mock.method(effect, "RebuildCachedDataInternal");

  effect.SetParameter__TextureAL("InputTexture", StubTarget());
  assert.equal(rebuild.mock.callCount(), 1, "the new slot's insertion");

  effect.SetParameter__TextureAL("InputTexture", StubTarget());
  effect.SetParameter__TextureAL("InputTexture", null);
  assert.equal(rebuild.mock.callCount(), 1, "the held reference takes the texture in place");

  // A slot whose provider is not a reference gets a new one, still without a rebuild (cpp:2241-2248).
  effect.SetParameter__TextureProvider("InputTexture", null);
  effect.SetParameter__TextureAL("InputTexture", StubTarget());
  assert.equal(rebuild.mock.callCount(), 1);
  const reference = effect.GetResourceByName("InputTexture").GetTextureProvider();
  assert.equal(getRegisteredClassName(reference.constructor), "Tr2TextureReference");
});
