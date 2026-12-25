import assert from "node:assert/strict";
import test from "node:test";
import { Tr2MaterialStageInput } from "../../npm/dist/trinity/shader/material/Tr2MaterialStageInput.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { Tr2ConstantBufferAL } from "../../npm/dist/trinityal/index.js";
import { blue } from "../../npm/dist/blue/index.js";

test("stage teardown releases its constant-buffer share once without invalidating a peer", () =>
{
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  const stage = new Tr2MaterialStageInput();
  stage.AllocateConstants(16);
  const mirror = stage.constantMirror;
  stage.constantBuffer.Create__Size(16, context);
  assert.equal(stage.constantBuffer.IsValid(), true);
  const peer = new Tr2ConstantBufferAL({ copy: stage.constantBuffer });
  const shared = peer._buffer;
  try
  {
    assert.equal(blue.desMan.FinalDelete(stage), true);
    assert.equal(blue.desMan.FinalDelete(stage), false, "an ended stage is not ended again");
    assert.equal(stage.constantBuffer.IsValid(), false);
    assert.equal(peer.IsValid(), true);
    assert.equal(shared.owners, 1);
    assert.equal(stage.constantMirror, mirror);
  }
  finally { peer.Destroy(); }
  assert.equal(shared.owners, 0);
  assert.equal(shared.implementation.IsValid(), false);
});
