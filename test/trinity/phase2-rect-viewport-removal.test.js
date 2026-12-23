import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { IPythonMethods } from "../../npm/dist/blue/exposure/interfaces/IPythonMethods.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { DictReader, Copier, BlueWrapper } from "../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { TriRect } from "../../npm/dist/trinity/core/view/TriRect.js";
import { TriViewport, Vec3TransformByViewport } from "../../npm/dist/trinity/core/view/TriViewport.js";
import { TriStepSetViewport } from "../../npm/dist/trinity/renderJob/step/TriStepSetViewport.js";
const { memberRows } = classRows(ClassInfo);

for (const [Type, className, values, query, Parent] of [
  [TriRect, "TriRect", {left: -10, top: 20, right: 60, bottom: 90}, [TriRect, IPythonMethods], IPythonMethods],
  [TriViewport, "TriViewport", {x: -10, y: 20, width: 640, height: 480, minZ: 0.25, maxZ: 0.75}, [TriViewport], ExposureRoot]
]) test(`${Type.name} uses declared storage and supported queries without model services`, () =>
{
  const instance = new Type();
  assert.equal(Object.getPrototypeOf(Type.prototype), Parent.prototype);
  assert.deepEqual([...exposedInterfaces(Type)], query.length ? [ExposureRoot, ...query] : []);
  for (const key of ["UpdateValues", "Dispose"]) assert.equal(instance[key], undefined);
  const fields = memberRows(Type);
  assert.deepEqual(fields.map(f => f.name), Object.keys(values));
  for (const field of fields)
  {
    assert.equal(((field.editFlags & EDITFLAGS.READ) !== 0), true);
    assert.equal(((field.editFlags & EDITFLAGS.WRITE) !== 0), true);
    assert.equal(((field.editFlags & EDITFLAGS.PERSIST) !== 0), true);
    assert.notEqual(((field.editFlags & EDITFLAGS.NOTIFY) !== 0), true);
    assert.equal(VarEntry.typeNameOf(field), ["minZ", "maxZ"].includes(field.name) ? "float32" : "int32");
  }
  const methods = Type === TriRect
    ? [["SetDimentions", "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", 4], ["SetRect", "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", 4]]
    : [["__init__", "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", 6], ["GetAspectRatio", "MAP_METHOD_AND_WRAP", undefined]];
  // The class's own method rows come first in its method table; a parent's follow.
  const info = ClassInfo.exposeToBlue(Type), own = info.pyMethodTable.slice(0, methods.length);
  assert.deepEqual(info.memberTable.map(row => row.name), Object.keys(values));
  assert.deepEqual(own.map(row => [row.key, row.macro, row.numOptional === 0 ? undefined : row.numOptional]), methods);
  const reversedValues = Object.fromEntries(Object.entries(values).reverse());
  const created = new DictReader().CreateObject({_type: className, ...reversedValues});
  const clone = new Copier().CloneTo(created);
  assert.ok(clone instanceof Type);
  assert.notEqual(clone, created);
  const written = clone.GetValues();
  assert.equal(written._type, className);
  assert.deepEqual(Object.keys(written).filter(key => Object.hasOwn(values, key)), Object.keys(values));
  const restored = new DictReader().CreateObject(written);
  for (const [key, value] of Object.entries(values))
  {
    assert.equal(written[key], value);
    assert.equal(restored[key], value);
  }
});

test("rectangle exposed optional-argument adapters preserve untouched edges", () =>
{
  const rect = new TriRect();
  assert.deepEqual([rect.left, rect.top, rect.right, rect.bottom], [0, 0, 0, 0]);
  rect.SetDimentions(-10, 20, 60, 90);
  rect.SetRect(undefined, 25, -5);
  assert.deepEqual([rect.left, rect.top, rect.right, rect.bottom], [-10, 25, -5, 90]);
  rect.SetRect();
  assert.equal(rect.bottom, 90);
  rect.SetDimentions();
  assert.deepEqual([rect.left, rect.top, rect.right, rect.bottom], [0, 0, 0, 0]);
  assert.equal(exposedInterfaces(TriRect).has(TriRect), true);
});

test("rectangle answers IPythonMethods with Carbon's TriRect bodies", () =>
{
  const rect = new TriRect();
  rect.SetDimentions(-10, 20, 60, 90);
  assert.equal(rect.Destroy(), undefined);
  assert.equal(rect.GetAttr("left"), null);
  assert.equal(rect.SetAttr("left", 5), false);
  assert.equal(rect.left, -10);
  assert.equal(rect.Repr(), "<Instance of 'TriRect' (left=-10 top=20 right=60 bottom=90)>");
  // SetAttr leaves the write unhandled, so the wrapper writes the member (BluePyWrap.cpp:792-801).
  const wrap = BlueWrapper.create(rect);
  wrap.PySetAttr("left", 5);
  assert.equal(rect.left, 5);
  assert.equal(wrap.PyGetAttr("left"), 5);
});

test("viewport adapters retain defaults, signed window coordinates and unguarded division", () =>
{
  const viewport = new TriViewport();
  assert.deepEqual([viewport.x, viewport.y, viewport.width, viewport.height, viewport.minZ, viewport.maxZ], [0, 0, 1, 1, 0, 1]);
  viewport.__init__(-100, -50, 200, 100, 0.25, 0.75);
  assert.equal(viewport.GetAspectRatio(), 2);
  const point = new Float32Array([1, -1, 0.5]);
  assert.equal(Vec3TransformByViewport(point, viewport), point);
  assert.deepEqual(Array.from(point), [100, 50, 0.5]);
  viewport.__init__(0, 0, 3, 0);
  assert.equal(viewport.GetAspectRatio(), Infinity);
  viewport.width = 0;
  assert.ok(Number.isNaN(viewport.GetAspectRatio()));
  viewport.__init__();
  assert.equal(viewport.maxZ, 1);
  assert.equal(viewport.GetAspectRatio(), 1);
});

test("existing viewport step preserves identity through the plain child and legacy owner graph", () =>
{
  const viewport = new TriViewport(), step = new TriStepSetViewport(), calls = [];
  step.__init__(viewport);
  const context = {GetEffectStateManager() { return {SetViewport(value) { calls.push(value); }}; }, SetFullScreenViewport() {calls.push(null);}};
  step.Execute(0, 0, context);
  assert.equal(calls[0], viewport);
  const clone = new Copier().CloneTo(step);
  assert.ok(clone.viewport instanceof TriViewport);
  assert.notEqual(clone.viewport, viewport);
  step.SetViewport(null);
  step.Execute(0, 0, context);
  assert.equal(calls[1], null);
});
