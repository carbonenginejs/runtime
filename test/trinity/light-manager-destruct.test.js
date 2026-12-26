import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { Tr2LightManager, Tr2VariableStore, Tr2RenderContext_GetMainThreadRenderContext, TriDevice } from "../../npm/dist/trinity/index.js";
import { Tr2ConstantBufferAL } from "../../npm/dist/trinityal/index.js";

test("LightManager public destruction resets globals and releases its owned constant-buffer share", () =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  context.GetRenderContextAL().CreateDevice({ mode: { width: 64, height: 64 } });
  const owner = new Tr2LightManager()._InitializeDevice("");
  const store = Tr2VariableStore.globalStore();
  const mainView = owner._views[0];
  assert.equal(store.FindVariable("LightBuffer").GetValue(), mainView._lightBuffer);
  assert.equal(store.FindVariable("LightIndexBuffer").GetValue(), mainView._indexBuffer);
  assert.ok(TriDevice.GetResourcesRegistered().includes(owner));
  assert.equal(owner._perFrameData.IsValid(), true);
  const peer = new Tr2ConstantBufferAL({ copy: owner._perFrameData });
  const shared = peer._buffer;
  const lightBuffer = mainView._lightBuffer;
  try
  {
    for (let repeat = 0; repeat < 2; repeat++)
    {
      blue.desMan.FinalDelete(owner);
      const empty = store.FindVariable("LightBuffer").GetValue();
      assert.equal(empty, store.FindVariable("LightIndexBuffer").GetValue(), "native reset shares one empty buffer");
      assert.notEqual(empty, lightBuffer);
      assert.equal(empty.IsValid(), false);
      assert.equal(owner._perFrameData.IsValid(), false);
      assert.equal(shared.owners, 1);
      assert.equal(peer.IsValid(), true);
      assert.equal(owner._views.length, 0, "delete ends its views (desMan member release)");
      assert.equal(mainView._lightBuffer, null, "an ended view releases its buffers");
      assert.equal(TriDevice.GetResourcesRegistered().includes(owner), false);
    }
  }
  finally { peer.Destroy(); }
  assert.equal(shared.owners, 0);
  assert.equal(shared.implementation.IsValid(), false);
});

test("LightManager singleton deletion delegates reset exactly once to public destruction", t =>
{
  const owner = Tr2LightManager.getOrCreateInstance("");
  const reset = t.mock.method(Tr2LightManager, "ResetVariableStore");
  Tr2LightManager.deleteInstance();
  Tr2LightManager.deleteInstance();
  assert.equal(reset.mock.callCount(), 1);
  assert.equal(Tr2LightManager.getInstance(), null);
  assert.equal(owner._perFrameData.IsValid(), false);
});
