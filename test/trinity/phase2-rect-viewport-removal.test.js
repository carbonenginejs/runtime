import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { DictReader, DictWriter, Copier } from "../../npm/dist/blue/index.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { TriRect } from "../../npm/dist/trinity/core/view/TriRect.js";
import { TriViewport, Vec3TransformByViewport } from "../../npm/dist/trinity/core/view/TriViewport.js";
import { TriStepSetViewport } from "../../npm/dist/trinity/renderJob/step/TriStepSetViewport.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

for (const [Type, className, values, query] of [
  [TriRect, "TriRect", {left: -10, top: 20, right: 60, bottom: 90}, [TriRect]],
  [TriViewport, "TriViewport", {x: -10, y: 20, width: 640, height: 480, minZ: 0.25, maxZ: 0.75}, [TriViewport]]
]) test(`${Type.name} uses declared storage and supported queries without model services`, () =>
{
  const instance = new Type();
  assert.equal(Object.getPrototypeOf(Type.prototype), ExposureRoot.prototype);
  assert.equal("GetValues" in instance, false);
  assert.deepEqual([...mappedInterfaces(Type)], query.length ? [ExposureRoot, ...query] : []);
  assert.equal(Type.from, undefined);
  for (const key of ["GetValues", "SetValues", "UpdateValues", "Dispose"]) assert.equal(instance[key], undefined);
  const fields = memberRows(Type);
  assert.deepEqual(fields.map(f => f.name), Object.keys(values));
  for (const field of fields)
  {
    assert.equal(((field.flags & EDITFLAGS.READ) !== 0), true);
    assert.equal(((field.flags & EDITFLAGS.WRITE) !== 0), true);
    assert.equal(((field.flags & EDITFLAGS.PERSIST) !== 0), true);
    assert.notEqual(((field.flags & EDITFLAGS.NOTIFY) !== 0), true);
    assert.equal(carbonTypeOfEntry(field).kind, ["minZ", "maxZ"].includes(field.name) ? "float32" : "int32");
  }
  const methods = Type === TriRect
    ? [["__init__", "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", 4], ["SetRect", "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", 4]]
    : [["__init__", "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", 6], ["GetAspectRatio", "MAP_METHOD_AND_WRAP", undefined]];
  // The class's own method rows come first in its method table; a parent's follow.
  const info = ClassInfo.exposeToBlue(Type), own = info.pyMethodTable.slice(0, methods.length);
  assert.deepEqual(info.memberTable.map(row => row.name), Object.keys(values));
  assert.deepEqual(own.map(row => [row.key, row.macro, row.numOptional === 0 ? undefined : row.numOptional]), methods);
  const reversedValues = Object.fromEntries(Object.entries(values).reverse());
  const created = new DictReader({declarations: true}).CreateObject({_type: className, ...reversedValues});
  const clone = new Copier().CloneTo(created);
  assert.ok(clone instanceof Type);
  assert.notEqual(clone, created);
  const written = new DictWriter().WriteObject(clone, {}, {persistOnly: true, forceTypeTags: true});
  assert.equal(written._type, className);
  assert.deepEqual(Object.keys(written).filter(key => Object.hasOwn(values, key)), Object.keys(values));
  const restored = new DictReader({declarations: true}).CreateObject(written);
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
  rect.__init__(-10, 20, 60, 90);
  rect.SetRect(undefined, 25, -5);
  assert.deepEqual([rect.left, rect.top, rect.right, rect.bottom], [-10, 25, -5, 90]);
  rect.SetRect();
  assert.equal(rect.bottom, 90);
  rect.__init__();
  assert.deepEqual([rect.left, rect.top, rect.right, rect.bottom], [0, 0, 0, 0]);
  assert.equal(mappedInterfaces(TriRect).has(TriRect), true);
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
