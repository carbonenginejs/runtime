import { GraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { DictReader, Copier } from "../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { EveSOFDataBooster } from "../../npm/dist/sof/shared/EveSOFDataBooster.js";
import { EveSOFDataBoosterShape } from "../../npm/dist/sof/shared/EveSOFDataBoosterShape.js";
import { EveSOFDataRace } from "../../npm/dist/sof/race/EveSOFDataRace.js";
import { EveSOFDataMgr } from "../../npm/dist/sof/EveSOFDataMgr.js";
import { EveSOFDataGeneric } from "../../npm/dist/sof/generic/EveSOFDataGeneric.js";
/** An object's persisted members as Graph's writer writes them, defaults included: Carbon's names, `_type`, `_id` and `_ref`. */
function Written(object)
{
  const writer = new GraphWriter();
  writer.skipDefaults = false;
  return JSON.parse(writer.WriteObjectToString(object));
}

const { memberRows } = classRows(ClassInfo);

for (const Type of [EveSOFDataBooster, EveSOFDataBoosterShape])
test(`${Type.name} retains native self-only queries and no model services`, () =>
{
  const value = new Type();
  assert.equal(Object.getPrototypeOf(Type.prototype), ExposureRoot.prototype);
  assert.deepEqual([...exposedInterfaces(Type)], [ExposureRoot, Type]);
  for (const name of ["UpdateValues", "Initialize", "Dispose"])
    assert.equal(value[name], undefined);
});

test("all native fields retain ordered RW persistence and four independent default shapes", () =>
{
  const expected = [
    [EveSOFDataBooster, ["scale", "glowColor", "warpGlowColor", "glowScale", "haloColor", "warpHalpColor", "haloScaleX", "haloScaleY", "symHaloScale", "trailColor", "trailSize", "shape0", "shape1", "warpShape0", "warpShape1", "shapeAtlasResPath", "gradient0ResPath", "gradient1ResPath", "shapeAtlasHeight", "shapeAtlasCount", "lightOffset", "lightRadius", "lightWarpRadius", "lightFlickerAmplitude", "lightFlickerFrequency", "lightColor", "lightWarpColor"]],
    [EveSOFDataBoosterShape, ["noiseFunction", "noiseSpeed", "noiseAmplitureStart", "noiseAmplitureEnd", "noiseFrequency", "color"]]
  ];
  for (const [Type, names] of expected)
  {
    const fields = memberRows(Type);
    assert.deepEqual(fields.map(f => f.name), names);
    for (const field of fields)
    {
      for (const flag of ["read", "write", "persist"]) assert.equal(((field.editFlags & EDITFLAGS[flag === "persistOnly" ? "PERSISTONLY" : flag.toUpperCase()]) !== 0), true);
      assert.notEqual(((field.editFlags & EDITFLAGS.NOTIFY) !== 0), true);
    }
  }
  const value = new EveSOFDataBooster();
  const shapes = [value.shape0, value.shape1, value.warpShape0, value.warpShape1];
  assert.equal(new Set(shapes).size, 4);
  assert.ok(shapes.every(shape => shape instanceof EveSOFDataBoosterShape));
  value.shape0.color[0] = 3;
  assert.equal(value.shape1.color[0], 0);
});

test("Race owner hydration and copying preserve shared shapes and manager projection", () =>
{
  const race = new DictReader().CreateObject({
    _type: "EveSOFDataRace", name: "authored-booster-race", booster: {
      _type: "EveSOFDataBooster", warpHalpColor: [1, 2, 3, 4], gradient0ResPath: "res:/test/gradient.dds",
      shape0: { _ref: "shared" }, shape1: { _type: "EveSOFDataBoosterShape", _id: "shared", noiseFunction: 2, noiseSpeed: 3, noiseAmplitureStart: [4, 5, 6, 7] }, warpShape0: null
    }
  });
  assert.ok(race instanceof EveSOFDataRace);
  assert.ok(race.booster instanceof EveSOFDataBooster);
  assert.equal(race.booster.shape0, race.booster.shape1);
  // Native Copier rejects a null source replacing a constructor-owned object.
  assert.equal(new Copier().CloneTo(race), null);
  race.booster.warpShape0 = new EveSOFDataBoosterShape();
  const copy = new Copier().CloneTo(race);
  assert.notEqual(copy.booster, race.booster);
  assert.notEqual(copy.booster.shape0, race.booster.shape0);
  assert.equal(copy.booster.shape0, copy.booster.shape1);
  assert.ok(copy.booster.warpShape0 instanceof EveSOFDataBoosterShape);
  assert.notEqual(copy.booster.shape0.noiseAmplitureStart, race.booster.shape0.noiseAmplitureStart);
  const manager = new EveSOFDataMgr();
  copy.booster.warpShape0 = null;
  assert.equal(manager.SetData({ hull: [], faction: [], race: [copy], material: [], pattern: [], layout: [], generic: new EveSOFDataGeneric() }), true);
  // Fix (EveSOFDataMgr.cpp:1446-1458; Carbon known defect CE-416): copyShape reads a null shape unchecked; ours reads
  // it as a default shape.
  assert.deepEqual(Array.from(manager.GetRaceData(copy.name).boosters.warpShape0.color), Array.from(new EveSOFDataBoosterShape().color));
  copy.booster.warpShape0 = new EveSOFDataBoosterShape();
  const projected = manager.GetRaceData(copy.name).boosters;
  assert.deepEqual(Array.from(projected.warpHaloColor), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(projected.shape0.noiseAmplitureStart), [4, 5, 6, 7]);
  assert.equal(projected.shape1.noiseFunction, 2);
  assert.equal(projected.shape1.noiseSpeed, 3);
  assert.equal(projected.gradient0ResPath, "res:/test/gradient.dds");
  assert.deepEqual(Array.from(projected.warpShape0.color), [0, 0, 0, 0]);
  assert.notEqual(projected.shape0.noiseAmplitureStart, copy.booster.shape0.noiseAmplitureStart);
  copy.booster.warpShape0 = null;
  const bag = Written(copy);
  const restored = new DictReader().CreateObject({ _type: "EveSOFDataRace", ...bag });
  assert.equal(restored.booster.shape0, restored.booster.shape1);
  assert.equal(restored.booster.warpShape0, null);
});

test("correctly spelled shape accessors copy in place while persistence keeps native spellings", () =>
{
  const value = new EveSOFDataBooster(), shape = value.shape0;
  const start = shape.noiseAmplitureStart, end = shape.noiseAmplitureEnd;
  value.warpHalpColor.set([1, 2, 3, 4]);
  shape.noiseAmplitudeStart = [5, 6, 7, 8];
  shape.noiseAmplitudeEnd = [9, 10, 11, 12];
  assert.equal("warpHaloColor" in value, false, "no correctly spelled accessor over Carbon's warpHalpColor");
  assert.equal(shape.noiseAmplitudeStart, start);
  assert.equal(shape.noiseAmplitudeEnd, end);
  assert.deepEqual(Array.from(start), [5, 6, 7, 8]);
  const bag = Written(value);
  assert.deepEqual(bag.warpHalpColor, [1, 2, 3, 4]);
  assert.equal(Object.hasOwn(bag, "warpHaloColor"), false);
  assert.equal(Object.hasOwn(bag.shape0, "noiseAmplitudeStart"), false);
  assert.deepEqual(bag.shape0.noiseAmplitureEnd, [9, 10, 11, 12]);
});

test("composition preserves vector/shape output identity and accepts zero overrides", () =>
{
  const base = new EveSOFDataBooster(), output = new EveSOFDataBooster();
  base.glowScale = 2; base.shapeAtlasResPath = "base"; base.shape0.noiseSpeed = 4;
  const vector = output.scale, shape = output.shape0, amplitude = shape.noiseAmplitureStart;
  assert.equal(EveSOFDataBooster.combine(base, { glowScale: 0, shapeAtlasResPath: "", shape0: { noiseSpeed: 0 } }, output), output);
  assert.equal(output.glowScale, 0);
  assert.equal(output.shapeAtlasResPath, "base");
  assert.equal(output.scale, vector);
  assert.equal(output.shape0, shape);
  assert.equal(output.shape0.noiseAmplitureStart, amplitude);
  assert.equal(output.shape0.noiseSpeed, 0);
  assert.equal(EveSOFDataBooster.combine(null, null, output), output);
});
