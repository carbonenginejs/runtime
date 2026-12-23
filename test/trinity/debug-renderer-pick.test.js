// Tr2DebugRenderer.Pick (Tr2DebugRenderer.cpp:747-817): one draw per owner with its picking word and area, lines
// before triangles, each owner added to the readback. The word is the readback's retained index and sequence, which
// stand in for Carbon's object pointer.
import assert from "node:assert/strict";
import test from "node:test";
import { Tr2DebugRenderer } from "../../npm/dist/trinity/core/line/Tr2DebugRenderer.js";
import { EvePendingPickingReadback } from "../../npm/dist/trinity/index.js";
import { Tr2DebugColor } from "../../npm/dist/blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../npm/dist/blue/interfaces/Tr2DebugObjectReference.js";
import { ALResult } from "../../npm/dist/trinityal/index.js";
import { Topology } from "../../npm/dist/trinityal/consts/index.js";

/** A renderer with fakes for the picking effect and vertex buffer, and a context, all recording into `calls`. */
function picking(calls)
{
  const renderer = new Tr2DebugRenderer();
  const shader = { ApplyAllStateForPass: (technique, pass) => calls.push([ "state", technique, pass ]) };
  renderer._pickingEffect = {
    IsGood: () => true,
    GetShaderStateInterface: () => shader,
    SetParameter__UInt32: (name, value) => calls.push([ name, value ]),
    ApplyMaterialDataForPass: (technique, pass) => calls.push([ "material", technique, pass ])
  };
  renderer._vertexBuffer = {
    IsValid: () => true,
    PutData: () => ({ result: ALResult.S_OK, offset: 0 }),
    GetBuffer: () => "buffer",
    DoneUsingData: () => calls.push([ "done" ])
  };
  const esm = {
    ApplyVertexDeclaration: () => calls.push([ "declaration" ]),
    ApplyStreamSource: () => calls.push([ "stream" ])
  };
  const context = {
    GetEffectStateManager: () => esm,
    SetTopology: topology => calls.push([ "topology", topology ]),
    DrawPrimitive: (start, count) => calls.push([ "draw", start, count ])
  };
  return { renderer, context };
}

test("Pick draws each owner with its retained word and area, lines then triangles", () =>
{
  const calls = [];
  const { renderer, context } = picking(calls);
  const first = {}, second = {};
  const color = Tr2DebugColor.create__Uint32(0xffffffff);
  renderer.DrawLine(Tr2DebugObjectReference.create__Object(first), [ 0, 0, 0 ], [ 1, 0, 0 ], color);
  renderer.DrawLine(Tr2DebugObjectReference.create__Object(first), [ 1, 0, 0 ], [ 1, 1, 0 ], color);
  renderer.DrawLine(Tr2DebugObjectReference.create__ObjectArea(second, 3), [ 0, 0, 0 ], [ 0, 0, 1 ], color);
  renderer.DrawTriangle__FaceNormal(Tr2DebugObjectReference.create__ObjectArea(second, 3), [ 0, 0, 0 ], [ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 1 ], color);

  const readback = new EvePendingPickingReadback(4, 5);
  renderer.Pick(readback, context);

  const sequence = readback.sequence;
  assert.deepEqual(calls, [
    [ "state", 0, 0 ], [ "declaration" ],
    [ "stream" ], [ "topology", Topology.TOP_LINES ],
    [ "PickingPointerLowBits", 1 ], [ "PickingPointerHighBits", sequence ], [ "PickingArea", 0 ], [ "material", 0, 0 ], [ "draw", 0, 2 ],
    [ "PickingPointerLowBits", 2 ], [ "PickingPointerHighBits", sequence ], [ "PickingArea", 3 ], [ "material", 0, 0 ], [ "draw", 4, 1 ],
    [ "done" ],
    [ "stream" ], [ "topology", Topology.TOP_TRIANGLES ],
    [ "PickingPointerLowBits", 3 ], [ "PickingPointerHighBits", sequence ], [ "PickingArea", 3 ], [ "material", 0, 0 ], [ "draw", 0, 1 ],
    [ "done" ]
  ]);
  assert.deepEqual(readback.blueObjects, [ first, second, second ]);
});

test("Pick draws nothing without queued owners", () =>
{
  const calls = [];
  const { renderer, context } = picking(calls);
  const readback = new EvePendingPickingReadback();
  renderer.Pick(readback, context);
  assert.deepEqual(calls, []);
  assert.deepEqual(readback.blueObjects, []);
});
