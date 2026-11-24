import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { DictReader, DictWriter, Copier } from "../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { Tr2PostProcessAttributes } from "../../npm/dist/trinity/postProcess/Tr2PostProcessAttributes.js";
import { Tr2PostProcess2 } from "../../npm/dist/trinity/postProcess/Tr2PostProcess2.js";
import { EveChildPostProcessVolume } from "../../npm/dist/trinity/eve/child/EveChildPostProcessVolume.js";
import { Tr2MaterialBoundsAdjustment } from "../../npm/dist/trinity/utilities/Tr2MaterialBoundsAdjustment.js";
import { Tr2MeshBase } from "../../npm/dist/trinity/core/mesh/Tr2MeshBase.js";
import { box3 } from "../../npm/dist/global/math/box3.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

for (const [Type, interfaces] of [[Tr2PostProcessAttributes, [Tr2PostProcessAttributes]], [Tr2MaterialBoundsAdjustment, []]])
test(`${Type.name} has supported native queries and no model services`, () =>
{
  const value = new Type();
  assert.equal(Object.getPrototypeOf(Type.prototype), Type === Tr2PostProcessAttributes ? ExposureRoot.prototype : Object.prototype);
  assert.equal("GetValues" in value, false);
  assert.deepEqual([...exposedInterfaces(Type)], interfaces.length ? [ExposureRoot, ...interfaces] : []);
  assert.equal(Type.from, undefined);
  for (const method of ["GetValues", "SetValues", "UpdateValues", "Dispose", "Initialize"]) assert.equal(value[method], undefined);
});

test("plain attributes retain actual volume ownership and graph extraction/blending", () =>
{
  const owner = new EveChildPostProcessVolume();
  const attributes = owner._EnsureAttributes();
  assert.ok(attributes instanceof Tr2PostProcessAttributes);
  attributes.Reset();
  attributes.bloomBrightnessEnabled = true; attributes.bloomBrightness = 4; attributes.intensity = 0.5;
  const graph = new Tr2PostProcess2();
  assert.equal(Tr2PostProcessAttributes.MergeInto(graph,[attributes]),graph);
  assert.equal(graph.bloom.brightness,2);
  const captured = new Tr2PostProcessAttributes();
  captured.FromPostProcess(graph,Tr2PostProcessAttributes.HIGH_PRIORITY,0.75);
  assert.equal(captured.bloomBrightness,2);
  assert.equal(captured.intensity,0.75);
  const clone = new Copier().CloneTo(owner);
  assert.ok(clone.postProcessAttributes instanceof Tr2PostProcessAttributes);
  assert.notEqual(clone.postProcessAttributes,attributes);
  assert.equal(clone.postProcessAttributes.bloomBrightness,4);
});

