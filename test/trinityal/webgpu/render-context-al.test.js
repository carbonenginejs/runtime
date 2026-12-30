import assert from "node:assert/strict";
import test from "node:test";

import { CjsWebgpuRenderContextAL } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { Tr2ColorAttachment, Tr2DepthAttachment } from "../../../npm/dist/trinityal/index.js";
import { Tr2RenderContextALStub, Tr2BufferAL, Tr2BufferDescriptionAL, Tr2BitmapDimensions, ALResult } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat, TextureType, Tr2CpuUsage, Tr2GpuUsage, Topology, Tr2LoadAction, Tr2StoreAction } from "../../../npm/dist/trinityal/consts/index.js";
import { Failed } from "../../../npm/dist/trinityal/index.js";
// ClearUav casts through BeClasses, which BlueClasses installs when it loads.
import "../../../npm/dist/blue/index.js";
import { recordContextEvents } from "../../support/webgpuEvents.js";

/** A stand-in `Tr2ShaderProgramAL` value: valid, holding the given implementation. */
const programValue = implementation => ({ IsValid: () => true, TrinityALImpl_GetObject: () => implementation });

/**
 * A complete stand-in for a linked `CjsWebgpuShaderProgramAL`: every query the
 * context makes, answering "no stages, no bindings". With no render states
 * bound the draw is refused at GetMissing, after the encoder opens.
 */
const linkedProgram = id => programValue({
  id,
  IsValid: () => true,
  GetIdentity: () => id,
  GetRegisterMap: () => null,
  GetBindings: () => [],
  GetInputs: () => [],
  GetFragmentOutputs: () => null,
  GetUnormTargetOverrides: () => [],
  HasCoverageDiscardOverride: () => false,
  GetBindGroupLayouts: () => [],
  GetPipelineLayout: () => null,
  GetShaders: () => [],
  GetModuleFor: () => null
});

/** A stand-in `Tr2VertexLayoutAL` value: valid, holding the given implementation (read as a friend). */
const layoutValue = implementation => ({ IsValid: () => true, _layout: { implementation } });


const fixtureAL = new Tr2RenderContextALStub();
fixtureAL.CreateDevice();

function deviceBuffer(handle)
{
  const value = fixtureAL.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 64, Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.WRITE));
  value.TrinityALImpl_GetObject().GetDeviceBuffer = () => handle;
  return value;
}

const ready = () =>
{
  const al = new CjsWebgpuRenderContextAL();

  al.SetAsPrimary();
  al.CreateDevice();
  al.BeginScene();
  al.log = recordContextEvents(al);

  return al;
};

const geometry = al =>
{
  al.SetShaderProgram(programValue({ id: "program" }));
  al.SetVertexLayout(layoutValue({ id: "layout" }));
  al.SetStreamSource(0, deviceBuffer("vertices"), 0, 32);
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
};

test("the batch-to-draw sequence records one pass and one draw", () =>
{
  // Carbon's SubmitGeometry (Tr2RenderContext.cpp:83-103): topology, then the
  // declaration, streams and indices, then the draw.
  const al = ready();

  assert.equal(al.SetTopology(Topology.TOP_TRIANGLES), ALResult.S_OK);
  geometry(al);
  assert.equal(al.DrawIndexedInstanced(36, 1, 0, 0, 0), ALResult.S_OK);

  const events = al.log.drain();

  assert.deepEqual(events.map(event => event.type), [ "open", "draw" ]);
  assert.equal(al.GetWorkQueue().GetPassCount(), 1, "the draw opened the pass");
  assert.equal(events[1].indexCount, 36);
});

test("an indexed draw with nothing to index is refused", () =>
{
  // Metal returns E_INVALIDARG when m_metalIndexBuffer is nil
  // (Tr2RenderContextMetal.mm:419-422). A backend can catch that without a GPU.
  const al = ready();

  al.SetShaderProgram(programValue({ id: "program" }));

  assert.ok(Failed(al.DrawIndexedInstanced(36, 1)), "no index buffer");
  assert.deepEqual(al.log.drain(), [], "and nothing was recorded");

  al.SetIndices__Stride(deviceBuffer("indices"), 2);

  assert.equal(al.DrawIndexedInstanced(36, 1), ALResult.S_OK);
});

test("a declared clear becomes the pass load operation", () =>
{
  // The whole point of consuming RenderPassHint: Trinity DECLARES the load and
  // store actions, where the intent planner infers them by scanning what
  // follows a clear.
  const al = ready();

  al.RenderPassHint(
    new Tr2ColorAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, 0),
    new Tr2DepthAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, 1)
  );

  geometry(al);
  al.DrawIndexedInstanced(3, 1);

  const events = al.log.drain();
  const open = events.find(event => event.type === "open");

  assert.deepEqual(open.attachments.colors, [ { loadOp: "clear", storeOp: "store", clearValue: 0 } ]);
  assert.equal(open.attachments.depth.loadOp, "clear");
});

test("consecutive draws share a pass until a hint cuts one", () =>
{
  const al = ready();

  geometry(al);
  al.DrawIndexedInstanced(3, 1);
  al.DrawIndexedInstanced(6, 1);

  assert.equal(al.GetWorkQueue().GetPassCount(), 1, "two draws, one pass");

  al.RenderPassHint(new Tr2ColorAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE, 0));
  al.DrawIndexedInstanced(9, 1);

  assert.equal(al.GetWorkQueue().GetPassCount(), 2, "the hint cut a new one");
});

test("a primitive count becomes a vertex count at the bound topology", () =>
{
  // Carbon's draw verbs take PRIMITIVES and its backends draw VERTICES, so
  // every backend converts (ComputeVertexCount). The conversion depends on the
  // bound topology, which is why the AL holds it.
  const al = ready();

  al.SetTopology(Topology.TOP_TRIANGLES);
  assert.equal(al.ComputeVertexCount(12), 36);

  al.SetTopology(Topology.TOP_TRIANGLE_STRIP);
  assert.equal(al.ComputeVertexCount(12), 14);

  al.SetTopology(Topology.TOP_LINES);
  assert.equal(al.ComputeVertexCount(12), 24);

  al.SetTopology(Topology.TOP_POINTS);
  assert.equal(al.ComputeVertexCount(12), 12);
});

test("a topology the AL has no name for is refused", () =>
{
  const al = ready();

  assert.ok(Failed(al.SetTopology(Topology.TOP_MAX_TOPOLOGY)));
  assert.ok(Failed(al.SetTopology(99)));
  assert.ok(Failed(al.SetTopology(Topology.TOP_INVALID)), "INVALID is not a topology either");
});

test("ending the scene closes the pass and commits once", () =>
{
  const al = ready();

  geometry(al);
  al.DrawIndexedInstanced(3, 1);
  al.log.drain();

  al.EndScene();

  assert.deepEqual(al.log.drain().map(event => event.type), [ "close", "commit" ]);
});

test("the bound state is what a following draw would encode", () =>
{
  const al = ready();

  al.SetTopology(Topology.TOP_LINES);
  geometry(al);

  const bound = al.GetBoundState();

  assert.equal(bound.topology, Topology.TOP_LINES);
  assert.equal(bound.indexStride, 2);
  assert.equal(bound.streams[0].stride, 32);
  assert.equal(bound.shaderProgram.id, "program");
  assert.equal(bound.vertexLayout.id, "layout");
});

test("a scene cannot open before a device exists", () =>
{
  assert.throws(() => new CjsWebgpuRenderContextAL().BeginScene(), /before CreateDevice/);
});

const target = (width, height) => fixtureAL.CreateTexture(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), { gpuUsage: Tr2GpuUsage.RENDER_TARGET });

test("binding a target resets the viewport to it", () =>
{
  // Carbon does this in the backend (Tr2RenderContextMetal.mm:762-766) whenever
  // slot zero changes. Leaving it alone is the defect where a 2048 shadow pass
  // leaves the viewport at 2048 for the rest of the frame.
  const al = ready();

  al.SetRenderTarget(0, target(1920, 1080));
  assert.deepEqual(al.GetViewport(), { x: 0, y: 0, width: 1920, height: 1080 });

  al.SetRenderTarget(0, target(2048, 2048));
  assert.equal(al.GetViewport().width, 2048, "a shadow target takes the viewport");

  al.SetRenderTarget(1, target(64, 64));
  assert.equal(al.GetViewport().width, 2048, "only slot zero moves it");
});

test("rebinding the same target does not cut a pass", () =>
{
  // Carbon returns early when the texture is already attached
  // (MetalWorkQueue.mm:2006-2009). A step re-binding what it inherited is
  // common, and cutting a pass for it would double the pass count for nothing.
  const al = ready();
  const colour = target(512, 512);

  al.SetRenderTarget(0, colour);
  geometry(al);
  al.DrawIndexedInstanced(3, 1);

  assert.equal(al.GetWorkQueue().GetPassCount(), 1);

  al.SetRenderTarget(0, colour);
  al.DrawIndexedInstanced(3, 1);

  assert.equal(al.GetWorkQueue().GetPassCount(), 1, "same texture, same pass");

  al.SetRenderTarget(0, target(512, 512));
  al.DrawIndexedInstanced(3, 1);

  assert.equal(al.GetWorkQueue().GetPassCount(), 2, "a different texture cuts one");
});

test("render-target stacks are per slot", () =>
{
  // A single shared stack pops the most recent push whatever its slot, so
  // pushing slot 0 then slot 1 and popping slot 0 restores the wrong surface.
  const al = ready();
  const first = target(100, 100);
  const second = target(200, 200);

  al.SetRenderTarget(0, first);
  al.SetRenderTarget(1, second);

  al.PushRenderTarget(0);
  al.PushRenderTarget(1);

  assert.equal(al.GetStackSizeRT(0), 1);
  assert.equal(al.GetStackSizeRT(1), 1);

  al.SetRenderTarget(0, target(300, 300));
  al.PopRenderTarget(0);

  assert.equal(al.GetRenderTarget(0).Equals(first), true, "slot zero restored its own");
  assert.equal(al.GetRenderTarget(1).Equals(second), true, "slot one untouched");
  assert.ok(Failed(al.PopRenderTarget(0)), "nothing left");
});

test("a render-target slot past the last is an invalid argument to Push and Pop", () =>
{
  // Tr2RenderContextMetal.mm:1236-1254.
  const al = ready();

  assert.equal(al.PushRenderTarget(8), ALResult.E_INVALIDARG);
  assert.equal(al.PopRenderTarget(8), ALResult.E_INVALIDARG);
});

test("a popped render target is attached at the slice it was pushed with", () =>
{
  // Carbon's stack holds the texture and its slice (Tr2RenderContextMetal.mm:1244, :1264-1267).
  const al = ready();
  const cube = target(256, 256);

  al.SetRenderTarget(0, cube, 3);
  al.PushRenderTarget(0);
  al.SetRenderTarget(0, target(512, 512));
  al.PopRenderTarget(0);

  const [ attached ] = al.GetWorkQueue().GetAttachments().colors;

  assert.equal(attached.texture, cube.TrinityALImpl_GetObject());
  assert.equal(attached.slice, 3);

  al.PushRenderTarget(0);
  al.SetRenderTarget(0, cube, 1);
  al.PopRenderTarget(0);

  assert.equal(al.GetWorkQueue().GetAttachments().colors[0].slice, 3, "a popped slice is saved again by the next push");
});

test("Pop answers what SetRenderTarget answers", () =>
{
  // `return SetRenderTarget( rt.texture, slot, rt.slice )` (Tr2RenderContextMetal.mm:1267).
  const al = ready();

  al.PushRenderTarget(0);
  al.SetRenderTarget = () => ALResult.E_FAIL;

  assert.equal(al.PopRenderTarget(0), ALResult.E_FAIL);
});

test("the depth-stencil target stacks too", () =>
{
  const al = ready();
  const depth = target(512, 512);

  al.SetDepthStencil(depth);
  al.PushDepthStencil();
  al.SetDepthStencil(null);

  assert.equal(al.GetDepthStencil(), null);
  assert.equal(al.GetStackSizeDS(), 1);
  assert.equal(al.PopDepthStencil(), ALResult.S_OK);
  assert.equal(al.GetDepthStencil().Equals(depth), true);
  assert.ok(Failed(al.PopDepthStencil()));
});

test("a clear becomes the next pass's load operation", () =>
{
  // WebGPU has no mid-pass clear, so a clear ends the current pass and declares
  // the next one's load actions - the same thing RenderPassHint does, reached
  // from the other direction.
  const al = ready();

  al.SetRenderTarget(0, target(64, 64));
  al.SetDepthStencil(target(64, 64));
  al.log.drain();

  al.Clear({ color: 0xff00ff00, depth: 1 });

  geometry(al);
  al.DrawIndexedInstanced(3, 1);

  const open = al.log.drain().find(event => event.type === "open");

  assert.equal(open.attachments.colors[0].loadOp, "clear");
  assert.equal(open.attachments.colors[0].clearValue, 0xff00ff00);
  assert.equal(open.attachments.depth.loadOp, "clear");
});

test("compute refuses, because nothing dispatches", () =>
{
  const al = ready();

  geometry(al);
  al.DrawIndexedInstanced(3, 1);
  al.log.drain();

  // THIS USED TO SWITCH THE ENCODER AND RETURN TRUE. Switching an encoder is
  // not a dispatch: there is no dispatchWorkgroups anywhere in this backend, so
  // a caller running a cull pass was told it had happened and then read a buffer
  // the GPU never touched - with no validation error, because no command
  // existed to be rejected. Carbon's stub refuses too
  // (stub/Tr2RenderContextStub.h:171-178).
  assert.ok(Failed(al.RunComputeShader(1, 1, 1)));

  // And nothing is recorded, so the render pass it was in stays open.
  assert.deepEqual(al.log.drain(), []);
});

test("the target size is refused when nothing is bound", () =>
{
  const al = ready();

  assert.equal(al.GetRenderTargetSize(0).result, ALResult.E_INVALIDCALL);

  al.SetRenderTarget(0, target(800, 600));

  assert.deepEqual(al.GetRenderTargetSize(0), { result: ALResult.S_OK, width: 800, height: 600 });
});

// A composed backend: the device half, faked at the seams the AL actually
// touches.
function composed()
{
  const log = [];
  const pass = { end: () => log.push("pass.end") };
  const commandEncoder = {
    beginRenderPass()
    {
      log.push("beginRenderPass");
      return pass;
    },
    pushDebugGroup: label => log.push(`encoder.push:${label}`),
    popDebugGroup: () => log.push("encoder.pop"),
    insertDebugMarker: label => log.push(`encoder.mark:${label}`),
    finish()
    {
      log.push("finish");
      return "command-buffer";
    }
  };

  const al = new CjsWebgpuRenderContextAL({
    webgpu: {
      IsLost: () => false,
      GetGeneration: () => 1,
      GetDevice: () => ({ features: new Set(), createCommandEncoder: () => commandEncoder }),
      Submit(buffers)
      {
        log.push(`submit:${buffers.join(",")}`);
      },
      OnSubmittedWorkDone: () => Promise.resolve()
    },
    renderTarget: {
      AcquireFrame: () => ({ id: "frame" }),
      CreateRenderPassDescriptor: () => ({ label: "descriptor" }),
      // Carbon's texture accessors: the render target IS the bound target at
      // slot zero, which BeginScene now binds as Metal's does.
      GetWidth: () => 1280,
      GetHeight: () => 720,
      GetFormat: () => "bgra8unorm",
      GetDepthFormat: () => "depth24plus",
      GetSampleCount: () => 1
    }
  });

  return { al, log, pass };
}

test("an uncomposed backend is the stub it always was", () =>
{
  const al = ready();

  assert.equal(al.IsComposed(), false);
  assert.equal(typeof al.RenderBatches, "undefined", "a backend is handed verbs, never a batch");
});

test("a composed backend needs its whole device half or none of it", () =>
{
  assert.throws(
    () => new CjsWebgpuRenderContextAL({ webgpu: {} }),
    /needs a render target/u
  );
});

test("the frame ends synchronously: end the pass, finish, submit", () =>
{
  const { al, log } = composed();

  al.CreateDevice();
  al.BeginScene();
  al.SetShaderProgram(linkedProgram("program"));
  al.SetIndices__Stride(deviceBuffer("indices"), 2);

  // With no render states bound the draw is refused with a reason - but Metal
  // opens the encoder BEFORE it asks whether it can draw
  // (MetalWorkQueue.mm:2922-2944), and so does this.
  assert.ok(Failed(al.DrawIndexedInstanced(3, 1, 0, 0, 0)));
  assert.match(al._pipelineFailure, /a render-state setup/);
  assert.equal(al.GetDrawnBatchCount(), 0, "a refused draw is not counted");

  // Carbon's EndScene is a function call; so is this one now that every draw
  // resolves inside its own verb. Nothing is prepared at the end of the frame.
  const ended = al.EndScene();

  assert.equal(ended, ALResult.S_OK);
  assert.deepEqual(log, [ "beginRenderPass", "pass.end", "finish", "submit:command-buffer" ]);
  assert.equal(al.GetWorkQueue().GetRenderPass(), null, "nothing is left open");
});

// The verbs Trinity calls on a render context that this backend did not have
// until 2026-09-09. Every one of them was a TypeError at the call site rather
// than a refusal, because the backend simply lacked the method.

test("the backend answers every render-context verb Trinity calls", () =>
{
  const al = ready();

  // Nine methods, each a live break before they existed: Tr2Material and
  // Tr2RenderUtils reach SetConstants, Tr2RingBuffer both frame numbers,
  // TriStepClearUav / TriStepRunComputeShader / TriStepSetRenderState the
  // next three, and Tr2RenderContext the two UP draws and GetCaps.
  for (const name of [
    "GetCaps", "SetConstants", "GetRecordingFrameNumber", "GetRenderedFrameNumber",
    "ClearUav", "RunComputeShaderIndirect", "SetRenderState", "DrawPrimitiveUP",
    "DrawIndexedPrimitiveUP"
  ])
  {
    assert.equal(typeof al[name], "function", `${name} is missing`);
  }
});

test("caps answer for WebGPU rather than for the stub", () =>
{
  const caps = ready().GetCaps();

  // The three the stub denies and WebGPU has, and the one WebGPU cannot claim:
  // presentation is the browser's, so there is no chain to create.
  assert.equal(caps.SupportsGpuBuffer(), true);
  assert.equal(caps.SupportsVertexShaderTextures(), true);
  assert.equal(caps.SupportsStandaloneSwapChain(), false);

  // shader-f16 is optional in WebGPU, so an uncomposed backend must not promise it.
  assert.equal(caps.SupportsFloat16(), false);

  // The same object each call, as Carbon returns a reference to a member.
  const al = ready();
  assert.equal(al.GetCaps(), al.GetCaps());
});

test("the frame number advances when a frame is presented, the scene number at every EndScene", () =>
{
  const al = ready();
  const numbers = () => [ al.GetRenderedFrameNumber(), al.GetRecordingFrameNumber(), al.GetRecordingSceneNumber() ];
  assert.deepEqual(numbers(), [ 0, 1, 1 ]);

  // A pick between two frames is a scene and not a frame (MetalContext.mm:465-470).
  al.EndScene();
  al.BeginScene();
  al.EndScene();
  assert.deepEqual(numbers(), [ 0, 1, 3 ]);

  al.Present();
  assert.deepEqual(numbers(), [ 1, 2, 3 ]);
});

test("SetConstants binds per stage and register, and rejects what Carbon rejects", () =>
{
  const al = ready();
  const buffer = al.CreateConstantBuffer(16);

  // The bound table holds the implementation, as Metal's work queue does.
  assert.equal(al.SetConstants(buffer, 1, 3), ALResult.S_OK);
  assert.equal(al.GetConstants(1, 3), buffer.TrinityALImpl_GetObject());

  // A different stage at the same register is a different slot.
  assert.equal(al.GetConstants(0, 3), null);

  // Carbon returns E_INVALIDARG past its constant-buffer count, and checks
  // nothing else (Tr2RenderContextMetal.mm:664-672).
  assert.ok(Failed(al.SetConstants(buffer, 1, 20)));
});

test("a single render state is stored and dirties the pipeline, and a redundant one does not", () =>
{
  const al = ready();

  al.SetRenderStates({ id: "setup" });
  assert.equal(al.IsPipelineDirty(), true);

  assert.equal(al.SetRenderState(7, 1), ALResult.S_OK);
  assert.equal(al.GetRenderStateInputs().states.get(7), 1);

  // Carbon's setters compare before dirtying, so a redundant apply costs nothing.
  const inputs = al.GetRenderStateInputs();
  assert.equal(al.SetRenderState(7, 1), ALResult.S_OK);
  assert.equal(inputs.states.size, 1);
});

test("the verbs this backend cannot encode refuse rather than report success", () =>
{
  const al = ready();

  // Reporting success here would leave a caller reading stale contents it
  // believes are zero, or missing geometry it believes it drew.
  assert.ok(Failed(al.ClearUav({ IsValid: () => true }, [ 0, 0, 0, 0 ])));
  assert.ok(Failed(al.DrawPrimitiveUP(2, new Float32Array(12), 16)));
  assert.ok(Failed(al.DrawIndexedPrimitiveUP(4, 2, new Uint16Array(6), new Float32Array(12), 16)));

  // Indirect compute refuses an invalid argument buffer, as every Carbon
  // backend does (Tr2RenderContextDx11.cpp:1162-1165), and a valid one with no
  // compute program bound.
  assert.equal(al.RunComputeShaderIndirect({ IsValid: () => false }, 0), ALResult.E_FAIL);
  assert.equal(al.RunComputeShaderIndirect(deviceBuffer("args"), 0), ALResult.E_FAIL);
});

// The rest of Carbon's render-context surface, added 2026-09-09. Trinity does
// not call these yet, but a backend is only interchangeable if the whole
// surface answers - "swap the backend; nothing in Trinity changes".

test("debug groups go on the command encoder, ending the open pass, as Metal's (MetalWorkQueue.mm:3262-3281)", () =>
{
  const { al, log } = composed();

  al.CreateDevice();
  al.BeginScene();
  al.SetShaderProgram(linkedProgram("program"));
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);
  assert.equal(log.includes("beginRenderPass"), true);
  log.length = 0;

  // AddGpuMarker goes to the open pass, else the command encoder, which the push has left current.
  al.PushGpuMarker("hull");
  al.AddGpuMarker("pass0");
  al.PopGpuMarker();

  assert.deepEqual(log, [ "pass.end", "encoder.push:hull", "encoder.mark:pass0", "encoder.pop" ]);
});

test("the back buffer is the render target, and its format is Carbon's", () =>
{
  const al = ready();

  // Uncomposed there is no surface, and UNKNOWN is the honest answer.
  assert.equal(al.GetDefaultBackBuffer(), null);
  assert.equal(al.GetBackBufferFormat(), 0);

  const composedAl = new CjsWebgpuRenderContextAL({
    webgpu: { IsLost: () => false, GetGeneration: () => 1, GetDevice: () => ({ features: new Set(), createCommandEncoder: () => ({}) }) },
    renderTarget: { GetFormat: () => "bgra8unorm", Configure: () => {}, GetWidth: () => 8, GetHeight: () => 8 }
  });

  // PIXEL_FORMAT_B8G8R8A8_UNORM. A canvas can only be one of four formats, so
  // the table is the whole domain rather than a partial one.
  assert.equal(composedAl.GetBackBufferFormat(), 87);
});

test("present parameters reconfigure the canvas rather than allocating a buffer", () =>
{
  const sizes = [];
  const al = new CjsWebgpuRenderContextAL({
    webgpu: { IsLost: () => false, GetGeneration: () => 1, GetDevice: () => ({ features: new Set(), createCommandEncoder: () => ({}) }) },
    renderTarget: { GetFormat: () => "bgra8unorm", Configure: options => sizes.push(options) }
  });

  assert.equal(al.SetPresentParameters(0, { mode: { width: 1280, height: 720 } }), ALResult.S_OK);
  assert.deepEqual(sizes, [ { width: 1280, height: 720 } ]);

  assert.equal(al.SetPresentParameters(0, {}), ALResult.E_INVALIDARG);
  assert.equal(ready().SetPresentParameters(0, { mode: { width: 1, height: 1 } }), ALResult.E_INVALIDCALL);
});

test("CopySubBuffer submits a real copy at once on its own encoder, between frames and in one, and copies the shadow range with it", () =>
{
  const copies = [];
  const order = [];
  const submitted = [];
  const frameEncoder = {
    beginRenderPass: () => { order.push("begin"); return { end() { order.push("end"); } }; },
    finish: () => "frame-buffer"
  };
  const copyEncoder = {
    copyBufferToBuffer(...args) { copies.push(args); order.push("copy"); },
    finish: () => "copy-buffer"
  };
  const device = {
    features: new Set(),
    createCommandEncoder: descriptor => descriptor && descriptor.label === "Tr2BufferAL copy" ? copyEncoder : frameEncoder,
    queue: { submit: buffers => submitted.push(...buffers) }
  };
  const al = new CjsWebgpuRenderContextAL({
    webgpu: { IsLost: () => false, GetGeneration: () => 1, GetDevice: () => device, Submit() {} },
    renderTarget: {
      GetFormat: () => "bgra8unorm",
      Configure: () => {},
      GetWidth: () => 8,
      GetHeight: () => 8,
      AcquireFrame: () => ({ id: "frame" }),
      CreateRenderPassDescriptor: () => ({ label: "descriptor" })
    }
  });
  const shadowCopies = [];
  const buffer = (handle) =>
  {
    const value = deviceBuffer(handle);
    value.TrinityALImpl_GetObject().CopyShadowRange = (offset, source, sourceOffset, size) => shadowCopies.push([ handle, offset, sourceOffset, size ]);
    return value;
  };

  // Between frames there is no frame encoder; the copy goes to the queue all the same.
  assert.equal(al.CopySubBuffer(buffer("dst"), 0, buffer("src"), 0, 64), ALResult.S_OK);
  assert.deepEqual(copies, [ [ "src", 0, "dst", 0, 64 ] ]);
  assert.deepEqual(submitted, [ "copy-buffer" ]);
  // The destination's shadow takes the same range.
  assert.deepEqual(shadowCopies, [ [ "dst", 0, 0, 64 ] ]);

  al.CreateDevice();
  al.BeginScene();

  // In a frame it is submitted at once too, so it lands between the queue writes before and after it.
  assert.equal(al.CopySubBuffer(buffer("dst"), 16, buffer("src"), 4, 64), ALResult.S_OK);
  assert.deepEqual(copies.at(-1), [ "src", 4, "dst", 16, 64 ]);
  assert.deepEqual(shadowCopies.at(-1), [ "dst", 16, 4, 64 ]);
  assert.deepEqual(submitted, [ "copy-buffer", "copy-buffer" ]);

  // An invalid buffer is refused and an empty range goes through, as Metal's (Tr2RenderContextMetal.mm:281-294).
  assert.equal(al.CopySubBuffer(buffer("dst"), 0, new Tr2BufferAL(), 0, 64), ALResult.E_INVALIDARG);
  assert.equal(al.CopySubBuffer(buffer("dst"), 0, buffer("src"), 0, 0), ALResult.S_OK);
  assert.equal(copies.length, 3);

  // The copy is on its own encoder, so the frame's open render pass stays open.
  order.length = 0;
  al.GetWorkQueue().RequireRenderPass();
  assert.equal(al.CopySubBuffer(buffer("dst"), 0, buffer("src"), 0, 64), ALResult.S_OK);
  assert.deepEqual(order, [ "begin", "copy" ]);
  assert.notEqual(al.GetWorkQueue().GetRenderPass(), null, "the frame's pass is left open");
});

test("Destroy drops every piece of bound state", () =>
{
  const al = ready();

  al.SetConstants(al.CreateConstantBuffer(16), 1, 0);
  assert.notEqual(al.GetConstants(1, 0), null);
  al.SetRenderState(7, 1);
  al.SetReadOnlyDepth(true);

  assert.equal(al.Destroy(), true);
  assert.equal(al.IsValid(), false);
  assert.equal(al.GetConstants(1, 0), null);
  assert.equal(al.GetRenderStateInputs().states.size, 0);

  // ReleaseDeviceResources is the softer half: the context survives a reset.
  assert.equal(al.ReleaseDeviceResources(), true);
});

test("the primary render context is one per process, as Carbon's static is", () =>
{
  const al = ready();

  CjsWebgpuRenderContextAL.SetPrimaryRenderContext(null);
  assert.equal(CjsWebgpuRenderContextAL.GetPrimaryRenderContextPointer(), null);
  assert.throws(() => CjsWebgpuRenderContextAL.GetPrimaryRenderContext(), /no primary render context/u);

  CjsWebgpuRenderContextAL.SetPrimaryRenderContext(al);
  assert.equal(CjsWebgpuRenderContextAL.GetPrimaryRenderContext(), al);

  CjsWebgpuRenderContextAL.SetPrimaryRenderContext(null);
});

test("read-only depth reads back, and the rest report what WebGPU can honestly say", () =>
{
  const al = ready();

  assert.equal(al.GetReadOnlyDepth(), false);
  al.SetReadOnlyDepth(true);
  assert.equal(al.GetReadOnlyDepth(), true);

  // WebGPU has no bindless path, exposes no memory size (it is a fingerprinting
  // surface), has no ray-tracing pipeline, and reports device loss as a promise
  // rather than a breadcrumb. None of these is a gap a later browser fills.
  assert.equal(al.SupportsBindlessTextures(), false);
  assert.equal(al.GetTotalVideoMemory(), 0);
  assert.ok(Failed(al.DispatchRays()));
  assert.ok(Failed(al.GetGpuStateMarker()));

  // Residency and barriers are the browser's job, so honouring these is
  // nothing rather than unimplemented.
  assert.equal(al.UseResources(null, 0, []), ALResult.S_OK);
  assert.equal(al.UseAccelerationStructure(null), ALResult.S_OK);

  // The indirect draws refuse an invalid argument buffer with Metal's
  // E_INVALIDARG (Tr2RenderContextMetal.mm:489-492, :510-513).
  assert.equal(al.DrawInstancedIndirect(), ALResult.E_INVALIDARG);
  assert.equal(al.DrawIndexedInstancedIndirect({ IsValid: () => false }, 0), ALResult.E_INVALIDARG);
});

test("the upscaling family follows Carbon's primary context: only the render-scale technique, no context at scale 1", () =>
{
  const al = ready();
  const params = { displayWidth: 64, displayHeight: 64, sourceFormat: 0, depthFormat: 0, allowFramegen: false, renderContext: al };

  // NONE enables nothing; a technique the backend lacks is refused (Tr2PrimaryRenderContextDx11.cpp:720-747).
  assert.equal(al.EnableUpscaling(0, 1, false), 0);
  assert.equal(al.CreateUpscalingContext(params, 0xffffffff), null);
  assert.equal(al.EnableUpscaling(1, 4, false), 1);
  assert.deepEqual(al.GetSupportedUpscalingTechniques(), []);

  // The render-scale technique (7) is enabled, and at the default scale of 1 makes no context.
  assert.equal(al.EnableUpscaling(7, 1, false), 0);
  assert.equal(al.GetUpscalingSetup().technique, 7);
  assert.equal(al.CreateUpscalingContext(params, 0xffffffff), null);

  const info = al.GetUpscalingInfo(0xffffffff);
  assert.equal(info.upscalingAmount, 1, "not zero, and neither is setting");
  assert.equal(info.frameGeneration, false);
});

test("BeginScene resets the render targets, as Carbon's does", () =>
{
  const { al } = composed();

  al.CreateDevice();
  al.SetRenderTarget(3, target(64, 64));
  assert.notEqual(al.GetRenderTarget(3), null);

  // Carbon's BeginScene is BeginFrame + ResetRenderTargets
  // (Tr2RenderContextMetal.mm:860-864). Without the reset a frame inherits
  // whatever the last pass of the previous frame left bound.
  al.BeginScene();

  assert.equal(al.GetRenderTarget(3), null);
  assert.equal(al.GetDepthStencil(), null);

  // Slot zero is the default back buffer, which is the render target itself.
  assert.equal(al.GetRenderTarget(0), al.GetDefaultBackBuffer());
});

test("SetAsPrimary registers this context, and present parameters read back", () =>
{
  const al = new CjsWebgpuRenderContextAL({
    webgpu: { IsLost: () => false, GetGeneration: () => 1, GetDevice: () => ({ features: new Set(), createCommandEncoder: () => ({}) }) },
    renderTarget: { GetFormat: () => "bgra8unorm", Configure: () => {}, GetWidth: () => 8, GetHeight: () => 8 }
  });

  al.SetAsPrimary();
  assert.equal(CjsWebgpuRenderContextAL.GetPrimaryRenderContext(), al);
  CjsWebgpuRenderContextAL.SetPrimaryRenderContext(null);

  // Carbon's misspelling is the contract's name, so it is kept.
  assert.equal(al.GetPresentParamaters(), null);

  const parameters = { mode: { width: 640, height: 480 } };
  al.SetPresentParameters(0, parameters);
  assert.equal(al.GetPresentParamaters(), parameters);
});

test("the setters accumulate a pipeline description, as Carbon's do", () =>
{
  const al = ready();
  const description = al.GetPsoDescription();

  // Carbon's setters write into m_psoDescription and mark it dirty; every draw
  // entry then calls SetAllState, which resolves a pipeline from a cache keyed
  // on the description's hash (Tr2RenderContextDx12.cpp:763-806, :810-880).
  // The class existed and was wired to nothing until 2026-09-09.
  assert.equal(description.topology, Topology.TOP_TRIANGLES, "BeginScene left the default bound");

  al.SetTopology(Topology.TOP_LINES);
  al.SetShaderProgram(programValue({ id: "program", IsValid: () => true }));
  al.SetRenderStates({ id: "setup" }, { invertedCullMode: true });

  const filled = al.GetPsoDescription();

  assert.equal(filled.topology, Topology.TOP_LINES);
  assert.equal(filled.shaderProgram.id, "program");
  assert.equal(filled.renderStateSetup.id, "setup");
  assert.equal(filled.renderStateOverrides.invertedCullMode, true);

  // The same object each time - Carbon's is a member, not a fresh struct.
  assert.equal(al.GetPsoDescription(), description);
});

test("an incomplete description says what is missing rather than building on a guess", () =>
{
  const al = ready();

  // Uncomposed there is no render target, so no attachment formats. Carbon
  // returns null from GetPipelineState and fails SetAllState rather than
  // creating a partial pipeline (cpp:847-851).
  assert.notEqual(al.GetPsoDescription().GetMissing(), null);

  const { al: composedAl } = composed();

  composedAl.CreateDevice();
  composedAl.BeginScene();
  composedAl.SetShaderProgram(programValue({ id: "program", IsValid: () => true }));
  composedAl.SetRenderStates({ id: "setup" });

  // BeginScene binds the render target at slot zero, and only the render target
  // answers GetFormat - a colour target in any other slot is a Tr2TextureAL
  // this backend does not have yet, so its format is unknown rather than
  // assumed.
  assert.deepEqual(composedAl.GetPsoDescription().colorFormats, [ "bgra8unorm" ]);
  assert.equal(composedAl.GetPsoDescription().GetMissing(), null);
});

// A texture bound as a render target: the device format it was created in,
// and a view per slice, as CjsWebgpuTextureAL answers.
function boundTexture(name, format, unormSubstitute = false)
{
  const value = target(64, 64);
  Object.assign(value.TrinityALImpl_GetObject(), {
    GetDeviceFormat: () => format,
    GetDeviceRenderTargetView: slice => `${name}:${slice}`,
    EncodeDepthShadowCopy: () => false,
    IsUnormSubstitute: () => unormSubstitute
  });
  return value;
}

function composedWithPasses()
{
  const passes = [];
  const al = new CjsWebgpuRenderContextAL({
    webgpu: {
      IsLost: () => false,
      GetGeneration: () => 1,
      GetDevice: () => ({ features: new Set(),
        createCommandEncoder: () => ({
          beginRenderPass(descriptor)
          {
            passes.push(descriptor);
            return { end() {} };
          },
          finish: () => "command-buffer"
        })
      }),
      Submit() {}
    },
    renderTarget: {
      AcquireFrame: () => ({ id: "frame" }),
      CreateRenderPassDescriptor: () => ({ label: "canvas" }),
      GetWidth: () => 1280,
      GetHeight: () => 720,
      GetFormat: () => "bgra8unorm",
      GetDepthFormat: () => "depth24plus",
      GetSampleCount: () => 1
    }
  });

  al.CreateDevice();
  al.BeginScene();

  // No render states: the draw is refused, but Metal opens the pass first.
  al.SetShaderProgram(linkedProgram("program"));

  return { al, passes };
}

test("a texture target's pass attaches the texture and the bound depth stencil", () =>
{
  const { al, passes } = composedWithPasses();
  const colour = boundTexture("customBackBuffer", "rgba16float");
  const depth = boundTexture("depthBuffer", "depth32float");

  // EveSpaceSceneRenderDriver's off-screen begin: colour, depth, then a clear.
  al.SetRenderTarget(0, colour);
  al.SetDepthStencil(depth);
  al.Clear({ color: [ 0, 0, 0, 1 ], depth: 1 });
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);

  // Until 2026-09-26 every pass was the canvas's, whatever was bound, so the
  // scene drew into the canvas and the post process then sampled an empty
  // texture: a black frame with no error.
  assert.equal(passes.length, 1);
  assert.deepEqual(passes[0].colorAttachments, [
    { view: "customBackBuffer:0", loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }
  ]);
  assert.deepEqual(passes[0].depthStencilAttachment, {
    view: "depthBuffer:0",
    depthLoadOp: "clear",
    depthStoreOp: "store",
    depthClearValue: 1
  });
});

test("the pipeline description takes device formats from the bound textures", () =>
{
  const { al } = composedWithPasses();

  al.SetRenderTarget(0, boundTexture("customBackBuffer", "rgba16float"));
  al.SetDepthStencil(boundTexture("depthBuffer", "depth32float"));

  // GetFormat is Carbon's PixelFormat number (10 here); a pipeline needs the
  // GPUTextureFormat the texture was created in.
  const description = al.GetPsoDescription();

  assert.deepEqual(description.colorFormats, [ "rgba16float" ]);
  assert.equal(description.depthFormat, "depth32float");
  assert.equal(description.sampleCount, 1);

  // A texture target with no depth stencil has no depth in the pipeline.
  al.SetDepthStencil(null);
  assert.equal(al.GetPsoDescription().depthFormat, null);
});

test("an unbound slot between bound ones is a null attachment and a null target", () =>
{
  const { al, passes } = composedWithPasses();

  al.SetRenderTarget(0, boundTexture("first", "rgba8unorm"));
  al.SetRenderTarget(2, boundTexture("third", "r32float"));

  assert.deepEqual(al.GetPsoDescription().colorFormats, [ "rgba8unorm", null, "r32float" ]);

  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);

  // Unhinted: every attachment loads and stores.
  assert.deepEqual(passes[0].colorAttachments.map(attachment => attachment?.view ?? null), [ "first:0", null, "third:0" ]);
  assert.equal(passes[0].colorAttachments[0].loadOp, "load");
  assert.equal("depthStencilAttachment" in passes[0], false);
});

test("the canvas pass is unchanged, and rebinding it after a texture pass returns to it", () =>
{
  const { al, passes } = composedWithPasses();

  al.SetRenderTarget(0, boundTexture("customBackBuffer", "rgba16float"));
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);

  // The post chain's final blit: the canvas, no depth stencil.
  al.SetRenderTarget(0, al.GetDefaultBackBuffer());
  al.SetDepthStencil(null);

  assert.deepEqual(al.GetPsoDescription().colorFormats, [ "bgra8unorm" ]);
  assert.equal(al.GetPsoDescription().depthFormat, "depth24plus");

  al.DrawIndexedInstanced(3, 1, 0, 0, 0);

  assert.equal(passes.length, 2);
  assert.equal(passes[1].label, "canvas");
});

test("a packed clear colour is Carbon's ARGB word", () =>
{
  const { al, passes } = composedWithPasses();

  al.SetRenderTarget(0, boundTexture("target", "rgba8unorm"));
  al.RenderPassHint(new Tr2ColorAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, 0x80ff0000), null);
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);

  const clear = passes[0].colorAttachments[0].clearValue;

  assert.equal(clear.r, 1);
  assert.equal(clear.g, 0);
  assert.equal(clear.a, 128 / 255);
});

test("ClearUav zeroes a buffer with clearBuffer, outside any pass, and refuses what it cannot encode", () =>
{
  const log = [];
  const al = new CjsWebgpuRenderContextAL({
    webgpu: {
      IsLost: () => false,
      GetGeneration: () => 1,
      GetDevice: () => ({ features: new Set(),
        createCommandEncoder: () => ({
          beginRenderPass()
          {
            log.push("beginRenderPass");
            return { end: () => log.push("pass.end") };
          },
          clearBuffer: buffer => log.push(`clearBuffer:${buffer}`),
          finish: () => "command-buffer"
        })
      }),
      Submit() {}
    },
    renderTarget: {
      AcquireFrame: () => ({ id: "frame" }),
      CreateRenderPassDescriptor: () => ({ label: "canvas" }),
      GetWidth: () => 8,
      GetHeight: () => 8,
      GetFormat: () => "bgra8unorm",
      GetDepthFormat: () => null,
      GetSampleCount: () => 1
    }
  });
  const histogram = deviceBuffer("histogram");

  al.CreateDevice();
  al.BeginScene();
  al.SetShaderProgram(linkedProgram("program"));
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);

  // Tr2PostProcessRenderer's histogram clears (cpp:1210-1215): uint zeros.
  assert.equal(al.ClearUav(histogram, new Uint32Array(4)), ALResult.S_OK);
  assert.equal(al.ClearUav(histogram, [ 0, 0, 0, 0 ], true), ALResult.S_OK, "float zero is the same bits");

  // The open pass ends first: clearBuffer is a command-encoder verb.
  assert.deepEqual(log, [ "beginRenderPass", "pass.end", "clearBuffer:histogram", "clearBuffer:histogram" ]);

  // Metal clears these through a compute shader or ClearTexture, which this has not.
  assert.ok(Failed(al.ClearUav(histogram, [ 1, 0, 0, 0 ])), "a non-zero value");
  assert.ok(Failed(al.ClearUav(histogram, [ -0, 0, 0, 0 ], true)), "negative zero has other bits");
  assert.ok(Failed(al.ClearUav({ GetDeviceTextureView: () => null }, [ 0, 0, 0, 0 ])), "not a resource");
  assert.equal(log.length, 4);
});

test("ClearUav fills every layer of a UAV texture with the value in its storage format, in order", () =>
{
  const log = [];
  const written = [];
  const al = new CjsWebgpuRenderContextAL({
    webgpu: {
      IsLost: () => false,
      GetGeneration: () => 1,
      GetBufferUsage: () => ({ COPY_SRC: 4, COPY_DST: 8 }),
      GetDevice: () => ({ features: new Set(),
        createBuffer: descriptor => ({ id: "fill", size: descriptor.size, destroy: () => log.push("destroy") }),
        queue: { writeBuffer: (buffer, offset, bytes) => written.push(bytes.slice()) },
        createCommandEncoder: () => ({
          beginRenderPass: () => ({ end() {} }),
          copyBufferToTexture: (source, destination, size) =>
            log.push(`copy z${destination.origin.z} ${size.width}x${size.height}x${size.depthOrArrayLayers} row ${source.bytesPerRow}`),
          finish: () => "command-buffer"
        })
      }),
      Submit() {}
    },
    renderTarget: {
      AcquireFrame: () => ({ id: "frame" }),
      CreateRenderPassDescriptor: () => ({ label: "canvas" }),
      GetWidth: () => 8,
      GetHeight: () => 8,
      GetFormat: () => "bgra8unorm",
      GetDepthFormat: () => null,
      GetSampleCount: () => 1
    }
  });
  // The temporal froxel volumes' clear (Tr2VolumetricsRenderer.cpp:775-776, :784-785): (0, 0, 0, 1) as floats.
  const volume = fixtureAL.CreateTexture(Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_3D,
    PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, 4, 2, 3, 1, 1), { gpuUsage: Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE });
  Object.assign(volume.TrinityALImpl_GetObject(), { GetDeviceFormat: () => "rgba16float", GetDeviceTexture: () => "volume" });

  al.CreateDevice();
  al.BeginScene();
  assert.equal(al.ClearUav(volume, [ 0, 0, 0, 1 ], true), ALResult.S_OK);

  assert.deepEqual(log, [ "copy z0 4x2x1 row 256", "copy z1 4x2x1 row 256", "copy z2 4x2x1 row 256" ]);
  // Every texel is the half-float (0, 0, 0, 1): 0x3c00 in w.
  const texel = Array.from(written[0].subarray(0, 8));
  assert.deepEqual(texel, [ 0, 0, 0, 0, 0, 0, 0x00, 0x3c ]);
  assert.deepEqual(Array.from(written[0].subarray(256 + 24, 256 + 32)), texel, "the last texel of the second row");
  assert.ok(Failed(al.ClearUav(volume, new Uint32Array(4))), "integers into a float format");
});

test("unbinding a sampled depth stencil copies nothing: a read refreshes its float shadow", () =>
{
  const { al, passes } = composedWithPasses();
  al.log = recordContextEvents(al);
  const log = [];
  const depth = boundTexture("depthBuffer", "depth32float");
  Object.assign(depth.TrinityALImpl_GetObject(), {
    EncodeDepthShadowCopy: encoder =>
    {
      log.push(`copy after ${passes.length} pass(es)`);
      return encoder !== null;
    }
  });

  // EveSpaceSceneRenderDriver: the scene draws with depth, then the post
  // process pushes a null depth stencil (Tr2PostProcessRenderer.cpp:676).
  al.SetRenderTarget(0, boundTexture("customBackBuffer", "rgba16float"));
  al.SetDepthStencil(depth);
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);
  al.SetDepthStencil(null);

  // CjsWebgpuWorkQueue._RefreshDepthShadows copies before the draw that binds it.
  assert.deepEqual(log, []);
  assert.equal(al.log.drain().some(event => event.type === "copy-depth-shadow"), false);
  assert.equal(passes.length, 1);
});

test("turning read-only depth on copies nothing: a read refreshes the float shadow", () =>
{
  const { al, passes } = composedWithPasses();
  al.log = recordContextEvents(al);
  const log = [];
  const depth = boundTexture("depthBuffer", "depth32float");
  Object.assign(depth.TrinityALImpl_GetObject(), {
    EncodeDepthShadowCopy: encoder =>
    {
      log.push(`copy after ${passes.length} pass(es)`);
      return encoder !== null;
    }
  });

  // EveSpaceSceneRenderDriver.RenderSSAO (cpp:365-372): the depth pass has
  // drawn, and SSAO reads the depth with it still bound, read-only.
  al.SetRenderTarget(0, boundTexture("normalMap", "rgb10a2unorm"));
  al.SetDepthStencil(depth);
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);
  al.SetReadOnlyDepth(true);

  assert.deepEqual(log, []);
  assert.equal(al.GetReadOnlyDepth(), true);
  assert.equal(passes.length, 1, "the open pass is not ended");
});

test("Clear honours Carbon's flags and clears one colour slot", () =>
{
  const { al, passes } = composedWithPasses();

  // The main pass's velocity scope: scene colour at 0, velocity at 1, depth.
  al.SetRenderTarget(0, boundTexture("customBackBuffer", "rgba16float"));
  al.SetRenderTarget(1, boundTexture("velocity", "rg16float"));
  al.SetDepthStencil(boundTexture("depthBuffer", "depth32float"));

  // CLEARFLAGS_TARGET at slot 1 only (EveSpaceScene.cpp:2057 clears velocity to 0).
  assert.equal(al.Clear({ clearColor: true, color: 0, slot: 1 }), ALResult.S_OK);
  al.SetIndices__Stride(deviceBuffer("indices"), 2);
  al.DrawIndexedInstanced(3, 1, 0, 0, 0);

  const [ colour, velocity ] = passes[0].colorAttachments;
  assert.equal(colour.loadOp, "load", "slot 0 is left alone");
  assert.equal(velocity.loadOp, "clear");
  assert.deepEqual(velocity.clearValue, { r: 0, g: 0, b: 0, a: 0 });
  assert.equal(passes[0].depthStencilAttachment.depthLoadOp, "load", "depth was not flagged");

  // Metal refuses a flagged clear of something unbound (Tr2RenderContextMetal.mm:311-331).
  assert.ok(Failed(al.Clear({ clearColor: true, slot: 3 })));
  al.SetDepthStencil(null);
  assert.ok(Failed(al.Clear({ clearDepth: true, depth: 0 })));
});

test("Present does not end the frame: it resets the targets, as Metal's does (Tr2RenderContextMetal.mm:879-886)", () =>
{
  const al = ready();

  // TriDevice::HandleRenderTick presents before Render opens the next scene;
  // a Present that ended the scene closed whatever frame was open.
  assert.equal(al.Present(), ALResult.S_OK);
  assert.equal(al.GetWorkQueue()._inFrame, true);

  al.EndScene();
  assert.equal(al.GetWorkQueue()._inFrame, false);
});


for (const inFlight of [false, true])
{
  test("dummy reset releases owned storage and recreates every kind (in flight: " + inFlight + ")", () =>
  {
    const resources = [];
    const events = [];
    const make = () => {
      const resource = { destroyed: 0, destroy() { this.destroyed++; events.push("destroy"); }, createView() { return { resource: this }; } };
      resources.push(resource);
      return resource;
    };
    const device = {
      features: new Set(),
      createTexture: make, createBuffer: make, createSampler: () => ({}),
      createCommandEncoder: () => ({ finish: () => ({}), beginRenderPass: () => ({ end() {} }) })
    };
    const al = new CjsWebgpuRenderContextAL({ webgpu: {
      IsLost: () => false,
      GetGeneration: () => 1,
      GetDevice: () => device, GetTextureUsage: () => ({ TEXTURE_BINDING: 1, COPY_DST: 2, STORAGE_BINDING: 4 }),
      GetBufferUsage: () => ({ VERTEX: 1, COPY_DST: 2, STORAGE: 4 }), Submit() { events.push("submit"); }, OnSubmittedWorkDone: () => Promise.resolve()
    }, renderTarget: { GetFormat: () => "bgra8unorm", GetWidth: () => 1, GetHeight: () => 1 } });
    al.CreateDevice();
    if (inFlight) al.BeginScene();
    const allocate = () => [al.GetDummyTexture("2d"), al.GetDummyStorageTexture("rgba8unorm", "2d", 0),
      al.GetDummyStorageTexture("rgba8unorm", "2d", 1), al.GetNullBuffer(16, "STORAGE"), al._DummyVertexBuffer()];
    const old = allocate();
    assert.deepEqual(allocate(), old, "cached values are stable");
    assert.equal(resources.length, 5);
    al.ReleaseDeviceResources();
    assert.deepEqual(resources.map(r => r.destroyed), Array(5).fill(inFlight ? 0 : 1));
    const fresh = allocate();
    fresh.forEach((value, index) => assert.notEqual(value, old[index]));
    if (inFlight) {
      al.EndScene();
      assert.equal(events[0], "submit");
      assert.deepEqual(resources.slice(0, 5).map(r => r.destroyed), Array(5).fill(1));
    }
    al.Destroy();
    al.Destroy();
    assert.deepEqual(resources.map(r => r.destroyed), Array(10).fill(1));
  });
}

test("an unfilled slot gets a dummy of its binding's sample type and sampler type", () =>
{
  const textures = [];
  const samplers = [];
  const device = {
    features: new Set(),
    createTexture: descriptor => {
      const texture = { descriptor, destroy() {}, createView: view => ({ texture, view }) };
      textures.push(texture);
      return texture;
    },
    createSampler: descriptor => { const sampler = { descriptor }; samplers.push(sampler); return sampler; },
    createBuffer: () => ({ destroy() {} }),
    createCommandEncoder: () => ({ finish: () => ({}), beginRenderPass: () => ({ end() {} }) })
  };
  const al = new CjsWebgpuRenderContextAL({ webgpu: {
    IsLost: () => false,
    GetGeneration: () => 1,
    GetDevice: () => device, GetTextureUsage: () => ({ TEXTURE_BINDING: 1, COPY_DST: 2, STORAGE_BINDING: 4 }),
    GetBufferUsage: () => ({ VERTEX: 1, COPY_DST: 2, STORAGE: 4 }), Submit() {}
  }, renderTarget: { GetFormat: () => "bgra8unorm", GetWidth: () => 1, GetHeight: () => 1 } });
  al.CreateDevice();

  // Frontier's EveSpaceSceneDynamicShadowMap (uint) and ShadowMapAtlas (depth, comparison sampler).
  const uint = al._DummyFor({ texture: { sampleType: "uint", viewDimension: "2d" } });
  const depth = al._DummyFor({ texture: { sampleType: "depth", viewDimension: "2d" } });
  const sint = al._DummyFor({ texture: { sampleType: "sint", viewDimension: "2d" } });
  const float = al._DummyFor({ texture: { sampleType: "float", viewDimension: "2d" } });
  const comparison = al._DummyFor({ sampler: { type: "comparison" } });
  const filtering = al._DummyFor({ sampler: { type: "filtering" } });

  assert.deepEqual([ uint, sint, depth, float ].map(view => view.texture.descriptor.format), [ "r8uint", "r8sint", "depth32float", "rgba8unorm" ]);
  assert.equal(depth.texture.descriptor.usage, 1, "a depth dummy is never a copy destination");
  assert.equal(comparison.descriptor.compare, "less");
  assert.equal(filtering.descriptor.compare, undefined);
  assert.notEqual(comparison, filtering);

  // One of each, cached by dimension and sample type.
  assert.equal(al.GetDummyTexture("2d", "uint"), uint);
  assert.equal(al.GetDummyTexture("2d"), float);
  assert.equal(al.GetDummySampler("non-filtering"), filtering);
  assert.equal(textures.length, 4);
  assert.equal(samplers.length, 2);
  al.Destroy();
});
