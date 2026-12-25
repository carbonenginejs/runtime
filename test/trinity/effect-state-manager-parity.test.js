import assert from "node:assert/strict";
import { test } from "node:test";

import { StubContext } from "../support/stubContext.js";
import { Tr2EffectStateManager } from "../../npm/dist/trinity/shader/index.js";
import { Tr2VertexLayoutAL } from "../../npm/dist/trinityal/index.js";
import { RenderState } from "../../npm/dist/trinityal/consts/index.js";

test("the render-target size getters read the manager's fields (Tr2EffectStateManager.cpp:1081-1089)", () =>
{
  const states = StubContext().GetEffectStateManager();
  states.renderTargetWidth = 320;
  states.renderTargetHeight = 200;
  assert.deepEqual([ states.GetRenderTargetWidth(), states.GetRenderTargetHeight() ], [ 320, 200 ]);
});

test("SetRenderStateOverride ignores an unchanged override and the setters go through it (cpp:639-650, :801-856)", () =>
{
  const states = StubContext().GetEffectStateManager();
  const snapshot = {};
  states._overridesSnapshot = snapshot;
  states.SetInvertedDepthTest(false);
  assert.equal(states._overridesSnapshot, snapshot, "unchanged: the setups stay as they are");

  states.SetRenderStateOverride(RenderState.RS_ZFUNC, true);
  assert.equal(states.IsDepthTestInverted(), true);
  assert.equal(states._overridesSnapshot, null, "changed: the setups are dirty");
  assert.equal(states.SetWireframeRendering(true), true);
  states.SetInvertedCullMode(true);
  assert.equal(states.IsCullModeInverted(), true);
});

test("AssignFrom takes another manager's span and overrides (cpp:1179-1191)", () =>
{
  const states = StubContext().GetEffectStateManager(), other = StubContext().GetEffectStateManager();
  other.SetWireframeRendering(true);
  other.BeginManagedRendering();
  other.SetInvertedCullMode(true);
  states.AssignFrom(other);
  assert.equal(states.IsWireframeRendering(), true);
  assert.equal(states.IsCullModeInverted(), true);
  assert.equal(states.IsManagedRendering(), true);

  other.EndManagedRendering();
  states.AssignFrom(other);
  assert.equal(states.IsManagedRendering(), false, "an unmanaged source leaves the span ended");
});

test("SetupContextResources makes each interned declaration's layout once (cpp:1165-1177)", t =>
{
  const states = StubContext().GetEffectStateManager();
  Tr2EffectStateManager.getVertexDeclarationHandle([ { usage: 0, usageIndex: 0, registerIndex: 0 } ]);
  const create = t.mock.method(Tr2VertexLayoutAL.prototype, "Create");
  states.SetupContextResources();
  const made = create.mock.callCount();
  assert.ok(made >= 1);
  states.SetupContextResources();
  assert.equal(create.mock.callCount(), made, "a valid layout is not made again");
});

test("Shutdown empties the shader table; shader libraries refuse (cpp:515-543, :652-666)", () =>
{
  const states = StubContext().GetEffectStateManager();
  const handle = Tr2EffectStateManager.registerShader(0, new Uint8Array([ 1, 2, 3, 4 ]), "4|parity");
  assert.notEqual(Tr2EffectStateManager.getShaderRecord(handle), null);
  states.Shutdown();
  assert.equal(Tr2EffectStateManager.getShaderRecord(handle), null);
  assert.throws(() => Tr2EffectStateManager.registerShaderLibrary({}), /ray-tracing/);
  assert.throws(() => Tr2EffectStateManager.getShaderLibraryCode(0), /ray-tracing/);
});
