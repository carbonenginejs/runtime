import assert from "node:assert/strict";
import test from "node:test";

import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { Tr2ColorAttachment, Tr2DepthAttachment } from "../../npm/dist/trinityal/index.js";
import { Tr2BitmapDimensions, Tr2RenderContextALStub, Tr2TextureAL } from "../../npm/dist/trinityal/index.js";
import {
  PixelFormat,
  ShaderType,
  Topology,
  Tr2GpuUsage,
  Tr2LoadAction,
  Tr2StoreAction
} from "../../npm/dist/trinityal/consts/index.js";
import { StubContext, StubTarget } from "../support/stubContext.js";
import { ALResult, Failed } from "../../npm/dist/trinityal/index.js";

const ready = () =>
{
  const al = new Tr2RenderContextALStub();

  al.CreateDevice();

  return al;
};

test("a context is invalid until a device is created", () =>
{
  // Carbon gates every resource Create on this, so it is the first thing a
  // headless caller depends on.
  const al = new Tr2RenderContextALStub();

  assert.equal(al.IsValid(), false);
  assert.equal(al.CreateDevice(), ALResult.S_OK);
  assert.equal(al.IsValid(), true);
});

test("state survives, which is the whole point of the backend", () =>
{
  // A no-op backend would run headless and hold nothing. The requirement is a
  // headless Trinity carrying CORRECT DATA, so what is bound must read back.
  const al = ready();
  const target = StubTarget();
  const depth = StubTarget();

  al.SetRenderTarget(0, target);
  al.SetDepthStencil(depth);
  al.SetViewport({ x: 0, y: 0, width: 512, height: 512 });

  assert.equal(al.GetRenderTarget(0).Equals(target), true);
  assert.equal(al.GetDepthStencil().Equals(depth), true);
  assert.deepEqual(al.GetViewport(), { x: 0, y: 0, width: 512, height: 512 });
});

test("the render target stack restores what it replaced", () =>
{
  const al = ready();
  const first = StubTarget();
  const second = StubTarget();

  al.SetRenderTarget(0, first);
  al.PushRenderTarget(0);
  al.SetRenderTarget(0, second);

  assert.equal(al.GetRenderTarget(0).Equals(second), true);
  assert.equal(al.GetStackSizeRT(), 1);

  al.PopRenderTarget(0);

  assert.equal(al.GetRenderTarget(0).Equals(first), true);
  assert.equal(al.GetStackSizeRT(), 0);
});

test("a render-target slot past the last is an invalid argument to Push and Pop", () =>
{
  // Tr2RenderContextStub.cpp:370-390.
  const al = ready();

  assert.equal(al.PushRenderTarget(8), ALResult.E_INVALIDARG);
  assert.equal(al.PopRenderTarget(8), ALResult.E_INVALIDARG);
});

test("a popped render target is bound at the slice it was pushed with", () =>
{
  const al = ready();
  const slices = [];

  al.SetRenderTarget(0, StubTarget(), 3);
  al.PushRenderTarget(0);
  al.SetRenderTarget(0, StubTarget());

  const SetRenderTarget = al.SetRenderTarget;
  al.SetRenderTarget = function(slot, renderTarget, slice)
  {
    slices.push(slice);
    return SetRenderTarget.call(this, slot, renderTarget, slice);
  };

  assert.equal(al.PopRenderTarget(0), ALResult.S_OK);
  assert.deepEqual(slices, [ 3 ]);
});

test("Pop answers what SetRenderTarget answers", () =>
{
  const al = ready();

  al.PushRenderTarget(0);
  al.SetRenderTarget = () => ALResult.E_FAIL;

  assert.equal(al.PopRenderTarget(0), ALResult.E_FAIL);
});

test("the depth stencil stack behaves the same way", () =>
{
  const al = ready();
  const first = StubTarget();

  al.SetDepthStencil(first);
  al.PushDepthStencil();
  al.SetDepthStencil(StubTarget());

  assert.equal(al.GetStackSizeDS(), 1);

  al.PopDepthStencil();

  assert.equal(al.GetDepthStencil().Equals(first), true);
  assert.equal(al.GetStackSizeDS(), 0);
});

test("an unbalanced pop reports failure rather than throwing", () =>
{
  // THIS TEST ASSERTED AN INVENTED BEHAVIOUR, under a comment claiming Carbon
  // "reports stack depth instead of guarding". Carbon does guard: it asserts in
  // debug and returns E_FAIL in a shipping build, on the line straight after
  // the assert (Tr2RenderContextStub.cpp:349-352 for the target stack,
  // :365-374 for the depth stencil). A stray pop is reported, not fatal.
  const al = ready();

  assert.ok(Failed(al.PopRenderTarget(0)));
  assert.ok(Failed(al.PopDepthStencil()));

  // And nothing was rebound by the refusal.
  assert.equal(al.GetStackSizeRT(0), 0);
  assert.equal(al.GetStackSizeDS(), 0);
});

test("a slot outside the fixed array is refused", () =>
{
  // Carbon's bound-target array is MAX_RENDER_TARGET wide and indexed without
  // a bounds check, so an out-of-range slot corrupts adjacent memory there.
  const al = ready();

  assert.throws(() => al.SetRenderTarget(99, {}), /outside 0\.\./);
  assert.throws(() => al.SetRenderTarget(-1, {}), /outside 0\.\./);
});

test("ClearUav and buffer copies refuse, as Carbon's stub does", () =>
{
  // Deliberate: a caller needing these needs a real backend, and silently
  // succeeding would hide that.
  const al = ready();

  assert.ok(Failed(al.ClearUav()));
});

test("draws are counted, so a headless frame can be asserted", () =>
{
  // The one thing that genuinely needs a GPU is the draw. Counting it is how a
  // test says "the frame got as far as drawing" without one.
  const al = ready();

  assert.equal(al.GetDrawCount(), 0);

  al.DrawIndexedInstanced();
  al.DrawInstanced();

  assert.equal(al.GetDrawCount(), 2);
});

test("Destroy clears the bindings and drops validity", () =>
{
  const al = ready();

  al.SetRenderTarget(0, StubTarget());
  al.PushRenderTarget(0);
  al.Destroy();

  assert.equal(al.IsValid(), false);
  assert.equal(al.GetRenderTarget(0), null);
  assert.equal(al.GetStackSizeRT(), 0);
});

test("a context driven by the stub keeps real state and records no intents", () =>
{
  // The point of the port: with a backend installed the context CALLS it, as
  // Carbon's does, instead of writing the call down for someone to replay.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice();
  context.SetRenderContextAL(al);

  // Real textures, because a render target IS one: the backend reads a bound
  // target's extent to reset the viewport, so a plain object is not a stand-in.
  const target = renderTarget(128, 128);

  context.GetEffectStateManager().SetRenderTarget(0, target);
  context.SetViewport({ x: 0, y: 0, width: 64, height: 64 });
  context.Clear({ clearColor: true, color: [ 0, 0, 0, 1 ] });
  const offscreen = renderTarget(32, 32);

  context.GetEffectStateManager().PushRenderTarget__TextureAL(offscreen, 0);

  assert.equal(al.GetRenderTarget(0).Equals(offscreen), true, "a pushed target is BOUND, not just saved");

  context.GetEffectStateManager().PopRenderTarget(0);

  assert.equal(al.GetRenderTarget(0).Equals(target), true, "the backend holds the state");
  assert.equal(context.GetEffectStateManager().GetDeviceViewport().width, 128, "and the restored target's viewport with it");
});

test("a bare context is headless, not backendless", () =>
{
  // THIS TEST ONCE ASSERTED THE OPPOSITE - that a context with no backend
  // recorded into an intent queue, and that removing the fallback would stop
  // the engine drawing. Both halves were wrong: nothing ever consumed the
  // queue, and Carbon cannot reach the state at all, because its context
  // INHERITS Tr2RenderContextAL (Tr2RenderContext.h:85-87), a compile-time
  // platform typedef. Ours defaults the field to the stub for the same
  // guarantee.
  const context = new Tr2RenderContext();
  const al = context.GetRenderContextAL();

  assert.ok(al instanceof Tr2RenderContextALStub, "a backend is always installed");
  assert.equal(al.IsValid(), false, "and it is invalid until CreateDevice, as Carbon's is");

  al.CreateDevice({ mode: { width: 64, height: 64 } });
  assert.equal(context.Clear({ clearColor: true }), ALResult.S_OK);
  assert.equal(al.GetClearCount(), 1, "the clear reached a real backend");
});

test("with a backend installed the context's getters report the backend", () =>
{
  // THE SPLIT CARBON DOES NOT HAVE. Carbon's Tr2RenderContext IS the base plus
  // the AL, so there is one piece of state. Ours composes them, and a getter
  // answering from the recording path while the backend holds the real binding
  // would name a target nothing is drawing to.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 800, height: 600 } });
  context.SetRenderContextAL(al);

  const target = StubTarget();
  const depth = StubTarget();

  context.GetEffectStateManager().SetRenderTarget(1, target);
  context.GetEffectStateManager().SetDepthStencilBuffer(depth);
  context.SetViewport({ x: 0, y: 0, width: 32, height: 32 });

  assert.equal(context.GetRenderTarget(1).Equals(target), true);
  assert.equal(context.GetDepthStencil().Equals(depth), true);
  assert.deepEqual(context.GetViewport(), { x: 0, y: 0, width: 32, height: 32 });
});

test("a full-screen viewport resolves through the backend rather than deferring", () =>
{
  // With a backend there is nothing to defer - it knows the bound target's
  // extent - so "full screen" becomes an ordinary viewport here.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 1280, height: 720 } });
  context.SetRenderContextAL(al);

  assert.equal(context.SetFullScreenViewport(), true);
  assert.deepEqual(
    context.GetViewport(),
    { x: 0, y: 0, width: 1280, height: 720, minZ: 0, maxZ: 1 }
  );
});

test("a full-screen viewport with nothing bound fails rather than guessing", () =>
{
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice();
  context.SetRenderContextAL(al);

  assert.equal(context.SetFullScreenViewport(), false);
});

test("the viewport stack lives on the state manager, and restores through it", () =>
{
  // Carbon's steps push and pop through renderContext.m_esm
  // (TriStepPushViewport.cpp:9), because the manager owns the AUTHORED viewport
  // while the context's own SetViewport takes an already-clipped device one.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 256, height: 256 } });
  context.SetRenderContextAL(al);

  const states = context.GetEffectStateManager();

  states.SetViewport({ x: 0, y: 0, width: 64, height: 64, minZ: 0, maxZ: 1 });
  states.PushViewport();
  states.SetViewport({ x: 0, y: 0, width: 16, height: 16, minZ: 0, maxZ: 1 });

  states.PopViewport();
  assert.equal(states.GetViewport().width, 64, "the authored viewport came back");
  assert.equal(al.GetViewport().width, 64, "and reached the backend");
});

test("a full-screen viewport resolves against the bound target, not later", () =>
{
  // The recording path deferred this as its own intent because without a
  // backend the target extent was unknown until realization - which is the one
  // job the queue actually did. A backend knows the extent now, so it resolves
  // here.
  const context = StubContext({ width: 800, height: 600 });

  assert.equal(context.SetFullScreenViewport(), true);
  assert.equal(context.GetEffectStateManager().GetViewport().width, 800);
  assert.equal(context.GetEffectStateManager().GetViewport().height, 600);
});

test("capabilities are reached through the context, and only with a backend", () =>
{
  // Carbon reads renderContext.GetCaps().SupportsX() and never touches a caps
  // object directly (TriDevice.cpp:1295-1300, 1399-1403), so the context is the
  // only door. There is always something behind it: the stub owns real caps.
  const context = new Tr2RenderContext();

  assert.equal(context.GetCaps(), context.GetRenderContextAL().GetCaps());

  const al = new Tr2RenderContextALStub();

  al.CreateDevice();
  context.SetRenderContextAL(al);

  const caps = context.GetCaps();

  assert.equal(caps, al.GetCaps(), "the context owns one caps object, as Carbon's does");
  assert.equal(caps.SupportsRaytracing(), false);
  assert.equal(caps.SupportsVertexShaderTextures(), true, "not everything is a no");
});

test("pushing a target BINDS it, and popping restores the one beneath", () =>
{
  // THE DEFECT THIS REPLACES. Push used to save the SUPPLIED target and bind
  // nothing, so a render job that pushed an offscreen target went on drawing
  // into the previous one. Carbon's state manager pushes then sets
  // (Tr2EffectStateManager.cpp:1048-1052), and its pop rebinds.
  const context = StubContext();
  const main = StubTarget();
  const offscreen = StubTarget(256, 256);

  context.GetEffectStateManager().SetRenderTarget(0, main);
  context.GetEffectStateManager().PushRenderTarget__TextureAL(offscreen, 0);

  assert.equal(context.GetRenderTarget(0).Equals(offscreen), true);
  assert.equal(context.GetStackSizeRT(), 1);

  assert.equal(context.GetEffectStateManager().PopRenderTarget(0), true);
  assert.equal(context.GetRenderTarget(0).Equals(main), true, "the target beneath is bound again");
  assert.equal(context.GetStackSizeRT(), 0);
  assert.equal(context.GetEffectStateManager().PopRenderTarget(0), false, "an empty stack says so");
});

test("pushing with no target saves the bound one and changes nothing", () =>
{
  // Carbon's one-argument state-manager form: save the slot, bind nothing, and
  // leave whatever was bound in place. That is `undefined` here - NULL is the
  // other thing, Carbon's default-constructed Tr2TextureAL, which binds an
  // empty texture and clears the slot.
  const context = StubContext();
  const main = StubTarget();

  context.GetEffectStateManager().SetRenderTarget(0, main);
  context.GetEffectStateManager().PushRenderTarget__Current(0);

  assert.equal(context.GetRenderTarget(0).Equals(main), true);
  assert.equal(context.GetStackSizeRT(), 1);

  context.GetEffectStateManager().PopRenderTarget(0);

  assert.equal(context.GetRenderTarget(0).Equals(main), true);
});

test("the depth stencil pushes and pops the same way", () =>
{
  const context = StubContext();
  const main = StubTarget();
  const shadow = StubTarget();

  context.GetEffectStateManager().SetDepthStencilBuffer(main);
  context.GetEffectStateManager().PushDepthStencilBuffer__TextureAL(shadow);

  assert.equal(context.GetDepthStencil().Equals(shadow), true);

  assert.equal(context.GetEffectStateManager().PopDepthStencilBuffer(), true);
  assert.equal(context.GetDepthStencil().Equals(main), true);
  assert.equal(context.GetEffectStateManager().PopDepthStencilBuffer(), false);
});

test("each slot has its own stack, so interleaved pushes unwind correctly", () =>
{
  // Carbon's stacks are m_stackRT[MAX_RENDER_TARGET]. One shared stack pops the
  // most recent push whatever slot it names, so pushing slot 0 then slot 1 and
  // popping slot 0 restores the wrong surface into the wrong slot.
  const al = ready();
  const zero = StubTarget();
  const one = StubTarget();

  al.SetRenderTarget(0, zero);
  al.SetRenderTarget(1, one);

  al.PushRenderTarget(0);
  al.PushRenderTarget(1);

  al.SetRenderTarget(0, StubTarget());
  const offscreenOne = StubTarget();
  al.SetRenderTarget(1, offscreenOne);

  assert.equal(al.GetStackSizeRT(0), 1);
  assert.equal(al.GetStackSizeRT(1), 1);

  al.PopRenderTarget(0);

  assert.equal(al.GetRenderTarget(0).Equals(zero), true, "slot 0 restored its own target");
  assert.equal(al.GetRenderTarget(1).Equals(offscreenOne), true, "slot 1 is untouched");
  assert.equal(al.GetStackSizeRT(0), 0);
  assert.equal(al.GetStackSizeRT(1), 1);

  al.PopRenderTarget(1);

  assert.equal(al.GetRenderTarget(1).Equals(one), true);
});

test("stack depth is reported by the backend when one is installed", () =>
{
  // The same seam bug the getters had: the context's own stacks stay empty
  // while the backend holds the real ones, so an unbalance guard reading zero
  // would never fire.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice();
  context.SetRenderContextAL(al);

  context.GetEffectStateManager().PushRenderTarget__TextureAL(null, 0);
  context.GetEffectStateManager().PushDepthStencilBuffer__TextureAL(null);

  assert.equal(context.GetStackSizeRT(0), 1);
  assert.equal(context.GetStackSizeDS(), 1);

  context.GetEffectStateManager().PopRenderTarget(0);
  context.GetEffectStateManager().PopDepthStencilBuffer();

  assert.equal(context.GetStackSizeRT(0), 0);
  assert.equal(context.GetStackSizeDS(), 0);
});

/** A render target of a given size, valid enough to report its extent. */
function renderTarget(width, height)
{
  const texture = new Tr2TextureAL();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice();
  texture.Create__GpuUsage(
    Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM),
    Tr2GpuUsage.RENDER_TARGET,
    al
  );

  return texture;
}

test("binding a target to slot zero resets the viewport to its size", () =>
{
  // CARBON DOES THIS ON EVERY BIND (Tr2EffectStateManager.cpp:1133-1149), and
  // forgetting it is the bug where a pass renders into a corner: a 2048-wide
  // shadow pass would leave the viewport at 2048 for the frame that follows.
  // The manager updates its viewports; the backend applies the viewport as part
  // of the bind, which Carbon's stub, like ours, does not model.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice();
  context.SetRenderContextAL(al);
  const states = context.GetEffectStateManager();

  states.SetRenderTarget(0, renderTarget(512, 512));

  assert.deepEqual(states.GetDeviceViewport(), { x: 0, y: 0, width: 512, height: 512, minZ: 0, maxZ: 1 });

  states.PushRenderTarget__TextureAL(renderTarget(2048, 2048), 0);

  assert.equal(states.GetDeviceViewport().width, 2048, "the offscreen pass gets its own viewport");

  states.PopRenderTarget(0);

  assert.equal(states.GetDeviceViewport().width, 512, "and the main target gets its own back");
});

test("only slot zero moves the viewport, and a caller can decline", () =>
{
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice();
  context.SetRenderContextAL(al);

  const states = context.GetEffectStateManager();
  states.SetRenderTarget(0, renderTarget(512, 512));
  states.SetRenderTarget(1, renderTarget(64, 64));

  assert.equal(states.GetDeviceViewport().width, 512, "a second colour attachment is not the viewport");

  states.SetRenderTarget(0, renderTarget(256, 256), false);

  assert.equal(states.GetDeviceViewport().width, 512, "updateViewport: false leaves it alone");
});

test("an authored viewport is clipped to the render target, never to nothing", () =>
{
  // Carbon's SetupViewport (cpp:1221-1245) clips to the bound target and floors
  // each edge at one, because a zero edge is refused. Ours adds one refusal of
  // its own: with no extent recorded it does NOT clip, since clipping to zero
  // would floor a real viewport to a single pixel and draw silently.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 256, height: 256 } });
  context.SetRenderContextAL(al);

  const states = context.GetEffectStateManager();

  states.SetViewport({ x: 0, y: 0, width: 1024, height: 1024 });

  assert.equal(states.GetViewport().width, 1024, "the authored viewport is kept as authored");
  assert.equal(states.GetDeviceViewport().width, 1024, "and unclipped while no extent is known");

  context.GetEffectStateManager().SetRenderTarget(0, al.GetDefaultBackBuffer());
  states.SetViewport({ x: 0, y: 0, width: 1024, height: 1024 });

  assert.equal(states.GetViewport().width, 1024);
  assert.equal(states.GetDeviceViewport().width, 256, "clipped to the target once it is known");
  assert.equal(al.GetViewport().width, 256, "and only the clipped one reaches the backend");
});

test("a viewport starting outside the target still has a legal extent", () =>
{
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 256, height: 256 } });
  context.SetRenderContextAL(al);
  context.GetEffectStateManager().SetRenderTarget(0, al.GetDefaultBackBuffer());

  const states = context.GetEffectStateManager();

  states.SetViewport({ x: 300, y: 300, width: 64, height: 64 });

  assert.equal(states.GetDeviceViewport().width, 1, "floored at one, not zero or negative");
  assert.equal(states.GetDeviceViewport().height, 1);
});

test("the manager reports the viewport and target sizes shaders read", () =>
{
  // Carbon sets m_viewportSizeVar to (viewport, renderTarget) on every setup
  // (cpp:1242), so a pass reading it sees both.
  const context = StubContext();
  const al = new Tr2RenderContextALStub();

  al.CreateDevice({ mode: { width: 256, height: 128 } });
  context.SetRenderContextAL(al);
  context.GetEffectStateManager().SetRenderTarget(0, al.GetDefaultBackBuffer());

  const states = context.GetEffectStateManager();

  states.SetViewport({ x: 0, y: 0, width: 64, height: 32 });

  assert.deepEqual(Array.from(states.viewportSizeVar.GetValue()), [ 64, 32, 256, 128 ]);
});

test("the binding family accepts what a draw needs bound", () =>
{
  // These are the verbs a real backend implements and our port was missing:
  // Carbon's SubmitGeometry (`Tr2RenderContext.cpp:83-103`) reaches every one
  // of them between picking a batch and drawing it.
  const al = ready();

  assert.equal(al.BeginScene(), ALResult.S_OK);
  assert.equal(al.SetVertexLayout({ id: "layout" }), ALResult.S_OK);
  assert.equal(al.SetStreamSource(0, { id: "vertices" }, 0, 32), ALResult.S_OK);
  assert.equal(al.SetIndices__Stride({ id: "indices" }, 2), ALResult.S_OK);
  assert.equal(al.SetShaderProgram({ id: "program" }), ALResult.S_OK);
  assert.equal(al.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 0, null), ALResult.S_OK);
  assert.equal(al.SetSampler(ShaderType.PIXEL_SHADER, 0, null), ALResult.S_OK);
  assert.equal(al.SetConstants({ id: "perObject" }, ShaderType.PIXEL_SHADER, 4), ALResult.S_OK);
  assert.equal(al.SetRenderStates([ 1, 2 ], 1), ALResult.S_OK);
  assert.equal(al.EndScene(), ALResult.S_OK);
});

test("topology is the one bound argument the stub checks", () =>
{
  // Carbon validates exactly this and nothing else in the binding family
  // (`Tr2RenderContextStub.cpp:112-119`), so a topology the AL has no name for
  // fails rather than reaching a backend that would guess.
  const al = ready();

  assert.equal(al.SetTopology(Topology.TOP_TRIANGLES), ALResult.S_OK);
  assert.equal(al.SetTopology(Topology.TOP_POINTS), ALResult.S_OK);
  assert.ok(Failed(al.SetTopology(Topology.TOP_MAX_TOPOLOGY)));
  assert.ok(Failed(al.SetTopology(99)));
});

test("a user-pointer draw with nothing behind the pointer fails", () =>
{
  // The asymmetry is Carbon's: the INDEXED user-pointer draw validates and the
  // non-indexed one does not (`cpp:165-199`). Transcribed rather than tidied,
  // because tidying it would change which calls a backend sees.
  const al = ready();
  const indices = new Uint16Array([ 0, 1, 2 ]);
  const vertices = new Float32Array(9);

  assert.equal(al.DrawIndexedPrimitiveUP(3, 1, indices, vertices, 12), ALResult.S_OK);
  assert.ok(Failed(al.DrawIndexedPrimitiveUP(3, 1, null, vertices, 12)));
  assert.ok(Failed(al.DrawIndexedPrimitiveUP(3, 1, indices, null, 12)));
  assert.equal(al.DrawPrimitiveUP(1, null, 12), ALResult.S_OK, "Carbon does not check this one");

  assert.equal(al.GetDrawCount(), 2, "a refused draw is not a draw");
});

test("the draws that need a GPU to read their arguments are refused", () =>
{
  // Carbon refuses both indirect draws in the stub header itself
  // (`Tr2RenderContextStub.h:161-169`), because the argument buffer only exists
  // on a device.
  const al = ready();

  assert.ok(Failed(al.DrawIndexedInstancedIndirect({ id: "args" }, 0)));
  assert.ok(Failed(al.DrawInstancedIndirect({ id: "args" }, 0)));
  assert.ok(Failed(al.CopySubBuffer({}, 0, {}, 0, 16)));
  assert.equal(al.GetDrawCount(), 0);
});

test("the pass hint is accepted and read-only depth is refused", () =>
{
  // RenderPassHint is CARBON'S, not an extension: empty on DX11 and DX12, and
  // the pass descriptor on Metal. A WebGPU backend consumes it the Metal way,
  // so the verb has to exist on the contract even where it does nothing.
  const al = ready();

  assert.equal(
    al.RenderPassHint(
      new Tr2ColorAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE),
      new Tr2DepthAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, 1)
    ),
    undefined
  );
  assert.equal(al.EndRenderPassHint(), undefined);

  al.SetReadOnlyDepth(true);
  assert.equal(al.GetReadOnlyDepth(), false, "the stub has no read-only depth path");
  assert.equal(al.SupportsBindlessTextures(), false);
  assert.equal(al.UseResources(), ALResult.S_OK, "a residency hint, not a bind");
});

test("an attachment says nothing until it is told to", () =>
{
  // Carbon's defaults are DONT_CARE/DONT_CARE, which is why an empty `{}` reads
  // as "this attachment is not part of the hint" at every EveSpaceScene call.
  const colour = new Tr2ColorAttachment();
  const depth = new Tr2DepthAttachment();

  assert.equal(colour.load, Tr2LoadAction.DONT_CARE);
  assert.equal(colour.store, Tr2StoreAction.DONT_CARE);
  assert.equal(colour.clearColor, 0);
  assert.equal(depth.load, Tr2LoadAction.DONT_CARE);
  assert.equal(depth.clearValue, 0);
});

test("an explicitly empty render target clears the slot, which is what a shadow pass needs", () =>
{
  // Carbon pushes a default-constructed Tr2TextureAL here and comments it
  // "empty texture" (Tr2ShadowMap.cpp:238). It is a real argument that goes
  // through SetRenderTarget and UNBINDS the slot, so the scene colour target
  // does not stay bound underneath a depth-only pass. Null is that argument.
  const context = StubContext();
  const main = StubTarget();

  context.GetEffectStateManager().SetRenderTarget(0, main);
  context.GetEffectStateManager().PushRenderTarget__TextureAL(null, 0);

  assert.equal(context.GetRenderTarget(0), null);
  assert.equal(context.GetStackSizeRT(), 1);

  // And the saved target comes back, so the pass is still bracketed.
  context.GetEffectStateManager().PopRenderTarget(0);

  assert.equal(context.GetRenderTarget(0).Equals(main), true);
});
