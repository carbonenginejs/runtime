import assert from "node:assert/strict";
import test from "node:test";

const packageRoot = process.env.CJS_NPM_STAGING || "npm";
const { EveSpaceScene, EveSpaceObject2, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext } =
  await import(new URL(`../../${packageRoot}/dist/trinity/index.js`, import.meta.url));
const { Tr2RenderContextALStub } = await import(new URL(`../../${packageRoot}/dist/trinityal/index.js`, import.meta.url));

test("a scene prepares its picking attachments during construction", t =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const previous = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  context.SetRenderContextAL(al);
  t.after(() => context.SetRenderContextAL(previous));
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  const scene = new EveSpaceScene();
  t.after(() => scene.Destruct());
  assert.equal(scene._pickBuffer.IsValid(), true);
  assert.equal(scene._pickDepthBuffer.IsValid(), true);
});

test("overlay batching with a null mesh returns before touching geometry or cached blocks", () =>
{
  const object = {
    impactOverlay: null,
    overlayEffects: [{}],
    _EnsureCachedAreaBlocks() { assert.fail("a missing mesh has no blocks to prepare"); }
  };
  assert.equal(EveSpaceObject2.prototype.GetBatchesFromOverlayVector.call(object, null, null, 0, null), false);
});
