import assert from "node:assert/strict";
import test from "node:test";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { Tr2BufferAL, Tr2BufferDescriptionAL } from "../../npm/dist/trinityal/index.js";
import { Tr2GpuUsage, Tr2CpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { blue } from "../../npm/dist/blue/index.js";

// Carbon's order: ~Tr2RenderContext is implicit (trinity/trinity/Tr2RenderContext.h:84-109), then C++ destroys the
// bases in reverse, Tr2RenderContextAL (h:86) before Tr2RenderContextBase (h:85), whose implicit ~Tr2RenderContextBase
// ends m_perObjectConstantBuffers (h:60) and then m_esm (h:35). So the backend ends before the state manager.
test("context teardown ends the backend before the base's state, preserving a borrowed buffer", t =>
{
  const context = new Tr2RenderContext(), al = context.GetRenderContextAL();
  al.CreateDevice();
  const buffer = al.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 16, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE));
  const peer = new Tr2BufferAL({ copy: buffer });
  const states = context.GetEffectStateManager();
  states.BeginManagedRendering();
  states.ApplyStreamSource(0, buffer, 0, 4);
  buffer.Destroy();
  // The stub's destructor is empty (Tr2RenderContextStub.cpp:42-44), so the order is read where the state manager
  // ends: by then the embedded backend has ended, and FinalDelete answers false for it.
  let backendEnded = null;
  t.mock.method(states, "OnDestruct", function()
  {
    backendEnded = blue.desMan.FinalDelete(al) === false;
    assert.equal(states.GetCurrentValues().streams[0].vertexBuffer.IsValid(), true, "the state manager has not ended yet");
  });
  assert.equal(context.Destruct(), true);
  assert.equal(backendEnded, true, "the backend ended before the base's state manager");
  assert.equal(states.GetCurrentValues().streams[0].vertexBuffer.IsValid(), false, "the base's state manager ended after it");
  assert.equal(context.Destruct(), false, "Destruct runs once; the second call answers false");
  assert.equal(peer.IsValid(), true);
  peer.Destroy();
});
