import assert from "node:assert/strict";
import test from "node:test";
import { EveSprite2dBracketRenderer, EveSprite2dBracket, Tr2Sprite2dClipRect, Tr2Sprite2dScene, Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/index.js";

function buffer()
{
  return {
    creates: 0, unmaps: 0, data: null,
    Create(desc) { this.creates++; this.data = new Uint8Array(desc.count * desc.stride); return 0; },
    MapForWriting() { return { result: 0, data: this.data }; },
    UnmapForWriting() { this.unmaps++; },
    Destroy() { this.data = null; }
  };
}

function fixture()
{
  const batch = new EveSprite2dBracketRenderer();
  batch._vertexBuffer = buffer(); batch._indexBuffer = buffer();
  batch.displayX = 3; batch.displayY = 4;
  const calls = [];
  const renderer = {
    GetTranslation: () => [10, 20],
    GetClipRectangle: () => Tr2Sprite2dClipRect.create__AllFields(1, 2, 300, 400),
    SetTexture(...args) { calls.push(["texture", ...args]); },
    RenderTriangleVerts__Tr2BufferAL(...args) { calls.push(["draw", ...args]); }
  };
  const atlas = {};
  function bracket({ display = true, loading = false, texture = atlas } = {})
  {
    const item = new EveSprite2dBracket();
    item.display = display;
    item.translation.set([5, 6]);
    item.color.set([1, 0.5, 0.25, 0.75]);
    item.icon = {
      IsLoading: () => loading, GetTexture: () => texture,
      GetTextureWindow: out => out.set([0.25, 0.5, 0.125, 0.25]),
      GetWidth: () => 16, GetHeight: () => 32
    };
    return item;
  }
  return { batch, renderer, calls, bracket };
}

test("brackets compact visible loaded icons, preserving native UVs, colour, clip and topology", () =>
{
  const { batch, renderer, calls, bracket } = fixture();
  batch.brackets.push(bracket({ display: false }), bracket(), bracket({ loading: true }), bracket());
  batch.GatherSprites(renderer);
  assert.equal(calls[1][2], 8); assert.equal(calls[1][4], 12);
  const data = new DataView(batch._vertexBuffer.data.buffer);
  assert.equal(data.getFloat32(0, true), 18);
  assert.equal(data.getFloat32(4, true), 30);
  assert.equal(data.getFloat32(88, true), 34);
  assert.equal(data.getFloat32(180, true), 62);
  assert.equal(data.getFloat32(24, true), 0.75);
  assert.equal(data.getFloat32(28, true), 0.25);
  assert.equal(data.getFloat32(88 + 28, true), 0.375);
  assert.equal(data.getFloat32(44, true), 1);
  assert.equal(data.getFloat32(60, true), 1);
  assert.equal(data.getUint8(65), 9);
  assert.deepEqual(Array.from(new Uint16Array(batch._indexBuffer.data.buffer).slice(0, 12)), [0, 1, 3, 3, 1, 2, 4, 5, 7, 7, 5, 6]);
  batch.GatherSprites(renderer);
  assert.equal(batch._vertexBuffer.creates, 1);
  assert.equal(batch._indexBuffer.unmaps, 1);
  batch.brackets.pop(); batch.GatherSprites(renderer);
  assert.equal(batch._vertexBuffer.creates, 2);
  batch.ReleaseResources(0);
  assert.equal(batch._bracketCountInBuffers, 0);
  assert.equal(batch._vertexBuffer.data, null);
});

test("hidden/loading batches do not draw; an icon from another atlas is left out, CE-456 fixed", () =>
{
  const { batch, renderer, calls, bracket } = fixture();
  batch.brackets.push(bracket({ loading: true }));
  batch.GatherSprites(renderer);
  assert.equal(calls.length, 0);
  // Carbon only asserts that the icons share one atlas (EveSprite2dBracketRenderer.cpp:152) and draws the other with
  // the first atlas; ours leaves it out, so one bracket's four vertices draw.
  const first = bracket();
  batch.brackets.push(first, bracket({ texture: {} }));
  batch.GatherSprites(renderer);
  assert.deepEqual(calls.map(call => call[0]), [ "texture", "draw" ]);
  assert.equal(calls[0][2], first.icon);
  assert.equal(calls[1][2], 4);
  assert.equal(batch._vertexBuffer.unmaps, 2);
  batch.display = false;
  batch.GatherSprites(renderer);
  assert.equal(batch._vertexBuffer.unmaps, 2);
  assert.equal(batch.PickPoint(0, 0, renderer), null);
});

test("a batch past 16384 brackets holds the first 16384, CE-425 fixed", () =>
{
  // EveSprite2dBracketRenderer.cpp:97-103: Carbon's unsigned short indices would wrap from bracket 16384 onto
  // earlier brackets' vertices; ours sizes the buffers for 16384 brackets and leaves the rest out.
  const { batch, renderer } = fixture();
  const hidden = { IsDisplay: () => false };
  for (let i = 0; i < 16385; i++) Array.prototype.push.call(batch.brackets, hidden);
  batch.GatherSprites(renderer);
  assert.equal(batch._bracketCountInBuffers, 16384);
  const indices = new Uint16Array(batch._indexBuffer.data.buffer);
  assert.deepEqual(Array.from(indices.slice(16383 * 6, 16384 * 6)), [ 65532, 65533, 65535, 65535, 65533, 65534 ]);
});

test("buffer submission follows Carbon order: flush, bind buffers, draw, restore the ring index buffer", t =>
{
  // Carbon Tr2Sprite2dScene::RenderTriangleVerts( Tr2BufferAL&, ... ) (Tr2Sprite2dScene.cpp:1021-1045):
  // SelectEffect, IssueDrawCall, ApplyIndexBuffer(indices), ApplyStreamSource(0, vertices, 0, 88),
  // m_indexCount = indexCount, effect Render, m_vertexCount = 0, ApplyIndexBuffer(ring).
  // Textures now bind in SubmitGeometry after effect application (CE-124); this buffer-order fixture does not submit geometry.
  // The retained CE-123 difference starts at index 0 and clears the index count afterwards.
  const scene = new Tr2Sprite2dScene(), calls = [];
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const saved = context.GetEffectStateManager;
  context.GetEffectStateManager = () => ({
    ApplyIndexBuffer: value => calls.push(["index", value]), ApplyStreamSource: (...args) => calls.push(["stream", ...args])
  });
  t.after(() => { context.GetEffectStateManager = saved; });

  scene._IssueDrawCall = () => calls.push("flush");
  scene._SelectEffect = () => true;
  scene._indexBuffer = { GetBuffer: () => "ring" };
  scene._drawCallStartIndex = 96;
  scene._texture[0] = { GetTexture: () => "atlas" };
  scene._effect = {
    Render: renderer => { calls.push(["render", renderer._indexCount, renderer._drawCallStartIndex]); }
  };

  scene.RenderTriangleVerts__Tr2BufferAL("vb", 4, "ib", 6);

  assert.deepEqual(calls, ["flush", ["index", "ib"], ["stream", 0, "vb", 0, 88], ["render", 6, 0], ["index", "ring"]]);
  assert.equal(scene._vertexCount, 0);
  assert.equal(scene._indexCount, 0);
});
