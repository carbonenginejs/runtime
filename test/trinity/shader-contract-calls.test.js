import test from "node:test";
import assert from "node:assert/strict";
import { Tr2RuntimeTextureParameter, Tr2Material, TriTransformParameter, Tr2RenderContext, TriVariableParameter, TriVariable } from "../../npm/dist/trinity/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";

test("runtime texture changes require ResourceChanged on attached materials", () =>
{
  const parameter = new Tr2RuntimeTextureParameter();
  const material = new Tr2Material();
  parameter.OnAddedToMaterial(material);
  material.ResourceChanged = undefined;
  assert.throws(() => parameter.OnModified("texture"), /ResourceChanged/);
  let calls = 0;
  material.ResourceChanged = () => calls++;
  parameter.OnModified("texture");
  assert.equal(calls, 1);
});

test("non-fixed transform parameters read the renderer's inverse view (TriTransformParameter.cpp:45)", () =>
{
  const parameter = new TriTransformParameter();
  parameter.transformBase = 1;
  const dest = new Float32Array(16);
  // A view with translation only: the inverse view's rotation is the identity
  // and its translation is dropped.
  Tr2Renderer.SetViewTransform([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 5, 6, 1 ]);
  parameter.CopyValueToEffect(0, dest, 64, null);
  assert.deepEqual(Array.from(dest), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
});

test("a transform parameter is TRITB_FIXED by default, as Carbon's constructor sets it (TriTransformParameter.cpp:13)", () =>
{
  assert.equal(new TriTransformParameter().transformBase, TriTransformParameter.TRITRANSFORMBASE.TRITB_FIXED);
});

test("TRITB_OBJECT transform parameters add the inverse of the object world's rotation (TriTransformParameter.cpp:47-66)", () =>
{
  const parameter = new TriTransformParameter();
  parameter.transformBase = TriTransformParameter.TRITRANSFORMBASE.TRITB_OBJECT;
  // The world turns 90 degrees about z and moves; its inverse rotation, translation dropped, is the transform.
  parameter.worldTransform.set([ 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1 ]);
  Tr2Renderer.SetViewTransform([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 5, 6, 1 ]);
  const dest = new Float32Array(16);
  parameter.CopyValueToEffect(0, dest, 64, null);
  // Transposed for the shader: the inverse rotation's transpose is the world's own rotation.
  assert.deepEqual(Array.from(dest), [ 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
});

test("a transform parameter's hash takes the rotation centre and the world transform too (TriTransformParameter.cpp:18-22)", () =>
{
  const parameter = new TriTransformParameter();
  const first = parameter.GetHashValue(2166136261);
  parameter.rotationCenter.set([ 1, 0, 0 ]);
  const second = parameter.GetHashValue(2166136261);
  assert.notEqual(second, first);
  parameter.worldTransform[12] = 3;
  assert.notEqual(parameter.GetHashValue(2166136261), second);
});

test("fixed transform parameters need no render context", () =>
{
  const parameter = new TriTransformParameter();
  const dest = new Float32Array(16);
  parameter.CopyValueToEffect(0, dest, 64, null);
  assert.deepEqual(Array.from(dest), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
});

test("variable parameters require and forward the native direct binding methods", () =>
{
  const parameter = new TriVariableParameter();
  parameter.variable = new TriVariable();
  const context = new Tr2RenderContext();
  const calls = [];
  const srvArgs = [0, 2, 1, context];
  const uavArgs = [5, 3, context];

  parameter.variable.SetSrv = undefined;
  assert.throws(() => parameter.SetSrv(...srvArgs), /SetSrv/);
  parameter.variable.SetUav = undefined;
  assert.throws(() => parameter.SetUav(...uavArgs), /SetUav/);

  parameter.variable.SetSrv = (...args) => { calls.push(args); return 1; };
  parameter.variable.SetUav = (...args) => { calls.push(args); return 1; };
  assert.equal(parameter.SetSrv(...srvArgs), undefined);
  assert.equal(parameter.SetUav(...uavArgs), undefined);
  assert.deepEqual(calls, [srvArgs, uavArgs]);
});

test("an unbound variable parameter skips its SRV and clears its texture UAV", () =>
{
  const parameter = new TriVariableParameter();
  const calls = [];
  const context = {
    SetSrv__TextureAL: () => assert.fail("unbound variable touched an SRV"),
    SetUav__TextureAL: (...args) => calls.push(args)
  };
  parameter.SetSrv(0, 2, 0, context);
  parameter.SetUav(5, 3, context);
  assert.deepEqual(calls, [[5, 3, null]]);
});
