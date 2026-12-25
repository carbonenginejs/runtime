import assert from "node:assert/strict";
import test from "node:test";
import { TriTextureParameter } from "../../npm/dist/trinity/index.js";

test("CacheTexture is listed unused: the slot keeps no copy of the GPU texture (TriTextureParameter.cpp:369-382)", () =>
{
  assert.throws(() => new TriTextureParameter().CacheTexture(), /CacheTexture/);
});
