import assert from "node:assert/strict";
import test from "node:test";
import { Tr2RuntimeTextureParameter } from "../../npm/dist/trinity/shader/parameter/Tr2RuntimeTextureParameter.js";

test("Tr2RuntimeTextureParameter.GetHashValue hashes each provider apart", () =>
{
  // Carbon hashes the provider's vtable pointer, so every provider of one class hashes alike and a null provider is
  // dereferenced (Tr2RuntimeTextureParameter.cpp:98); the port fixes Carbon known defect CE-402.
  class Provider
  {
    GetTexture()
    {
      return null;
    }
  }
  const first = new Tr2RuntimeTextureParameter();
  const second = new Tr2RuntimeTextureParameter();
  first.texture = new Provider();
  second.texture = new Provider();

  assert.notEqual(first.GetHashValue(), second.GetHashValue(), "two providers of one class");
  assert.equal(first.GetHashValue(), first.GetHashValue(), "one provider hashes the same each time");

  second.texture = null;
  assert.equal(typeof second.GetHashValue(), "number", "a null provider hashes");
});
