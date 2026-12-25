import test from "node:test";
import assert from "node:assert/strict";
import { Tr2SSAO } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { assertOwnedConstantBufferDestruct } from "../support/ownedConstantBufferDestruct.js";

test("Tr2SSAO public teardown releases owned constant-buffer shares once", () =>
{
  assertOwnedConstantBufferDestruct(new Tr2SSAO(), ["_cortaoConstantBuffer"]);
});

test("Tr2SSAO teardown releases CACAO's five constant buffers (m_constBuffers, Tr2SSAO.h:53)", () =>
{
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  const ssao = new Tr2SSAO();

  assert.equal(ssao._constBuffers.length, 5);
  for (const buffer of ssao._constBuffers) buffer.Create__Size(384, context);
  ssao.Destruct();

  assert.equal(ssao._constBuffers.some((buffer) => buffer.IsValid()), false);
});
