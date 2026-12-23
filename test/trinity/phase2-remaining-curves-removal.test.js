import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { blue, DictReader, Copier, BlueList, ITriFunction, ITriScalarFunction, ITriCurveLength, IInitialize, INotify } from "../../npm/dist/blue/index.js";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { TriPerlinCurve } from "../../npm/dist/trinity/curves/curve/TriPerlinCurve.js";
import { Tr2DistanceTracker } from "../../npm/dist/trinity/curves/curve/Tr2DistanceTracker.js";
import { Tr2BoneMatrixCurve } from "../../npm/dist/trinity/curves/curve/Tr2BoneMatrixCurve.js";
import { EveSpaceObject2 } from "../../npm/dist/trinity/eve/spaceObject/EveSpaceObject2.js";
import { Tr2SkinnedObject } from "../../npm/dist/character/index.js";
import { listHolders } from "../support/listMembers.js";

const boundList = listHolders({ IRoot: ExposureRoot, BlueList, ClassInfo, meta, type, be });
const { fieldRow, memberRows } = classRows(ClassInfo);

for (const [Type, values, query] of [
  [TriPerlinCurve, { name: "船", N: 4, offset: 2 }, [TriPerlinCurve, ITriFunction, ITriScalarFunction]],
  [Tr2DistanceTracker, { name: "距離", signedDistance: false }, [Tr2DistanceTracker, ITriFunction, INotify]],
  [Tr2BoneMatrixCurve, { name: "bone", length: 2 }, [Tr2BoneMatrixCurve, ITriFunction, IInitialize, ITriCurveLength]]
]) test(`${getRegisteredClassName(Type)} uses Blue declarations and exact native interfaces without model services`, () =>
{
  const instance = new Type();
  for (const key of ["UpdateValues", "Dispose"])
    assert.equal(instance[key], undefined);
  assert.deepEqual([...exposedInterfaces(Type)], query.length ? [ExposureRoot, ...query] : []);
  const created = new DictReader().CreateObject({ _type: getRegisteredClassName(Type), ...values });
  const clone = new Copier().CloneTo(created);
  assert.ok(clone instanceof Type);
  const written = clone.GetValues();
  for (const [key, value] of Object.entries(values)) assert.equal(written[key], value);
  const list = boundList(ITriFunction);
  assert.equal(list.Append(clone), true);
  assert.equal(list.GetAt(0), clone);
});

test("Perlin canonical N roundtrips through its storage while phase and cache remain private", () =>
{
  assert.deepEqual(memberRows(TriPerlinCurve).map(field => field.name),
    ["name", "value", "offset", "scale", "alpha", "speed", "beta", "N"]);
  const curve = new DictReader().CreateObject({ _type: "TriPerlinCurve", N: 5 });
  assert.equal(curve.N, 5);
  curve.value = 123;
  assert.equal(curve.Update(-1), 123);
  curve.Update(2);
  curve.value = 456;
  assert.equal(curve.Update(2), 456);
  assert.notEqual(curve.Update(3), 456);
  const clone = new Copier().CloneTo(curve);
  assert.equal(clone.N, 5);
  assert.equal(clone._lastUpdated, -1);
  const written = clone.GetValues();
  assert.equal(written.N, 5);
  for (const key of ["n", "_startOffset", "_lastUpdated"]) assert.equal(Object.hasOwn(written, key), false);
  const speed = curve.speed;
  curve.ScaleTime(7);
  assert.equal(curve.scale, 7);
  assert.equal(curve.speed, speed);
});

test("Distance native notification uses frame seconds and required vector calls", t =>
{
  const curve = new Tr2DistanceTracker(), calls = [];
  t.mock.method(blue.os, "GetCurrentFrameTime", () => 30000000);
  curve.sourceObject = { GetValueAt(time, out) { calls.push(time); out.set([1, 0, 0]); } };
  curve.targetObject = { GetValueAt(time, out) { calls.push(time); out.set([4, 0, 0]); } };
  curve.direction.set([2, 0, 0]);
  assert.equal(curve.OnModified("sourceObject"), true);
  assert.deepEqual(calls, [3, 3]);
  assert.equal(curve.value, 6, "native does not normalize direction");
  curve.distanceToClosest = false;
  curve.UpdateValue(4);
  assert.equal(curve.value, 3);
  curve.sourceObject = {};
  assert.throws(() => curve.UpdateValue(5), TypeError);
  curve.sourceObject = curve.targetObject = null;
  curve.direction.set([-1, 0, 0]);
  curve.UpdateValue(6);
  assert.equal(curve.value, -3);
  const output = curve.GetValues();
  assert.equal(Object.hasOwn(output, "value"), false);
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2DistanceTracker, "name")), "wstring");
});

test("Bone native time gates precede Carbon's Interpolate on a skinned object", () =>
{
  const curve = new Tr2BoneMatrixCurve(), out = mat4.create(), bone = mat4.create();
  let samples = 0;
  bone[12] = 4;
  curve.startValue[12] = 1;
  curve.endValue[12] = 2;
  curve.bone = "joint";
  assert.equal(curve.GetBone(), "joint");
  // Carbon Interpolate (Tr2BoneMatrixCurve.cpp:123-152): the joint index comes from
  // GetBoneIndex(name), and GetBoneTransform takes that index.
  curve.skinnedObject = Object.assign(new Tr2SkinnedObject(), {
    GetSkeletonTag() { return 1; },
    GetBoneIndex(name) { assert.equal(name, "joint"); return 3; },
    GetBoneTransform(joint) { assert.equal(joint, 3); samples++; return bone; }
  });
  for (const time of [0, -1, -Infinity, NaN])
  {
    curve.GetValueAt(time, out);
    assert.equal(out[12], 1);
  }
  assert.equal(samples, 0);
  curve.UpdateValue(0);
  assert.equal(curve.currentValue[12], 1);
  for (const time of [0.5, 1, 2, Infinity])
  {
    curve.GetValueAt(time, out);
    assert.equal(out[12], 4);
  }
  curve.cycle = false;
  curve.GetValueAt(Infinity, out);
  assert.equal(out[12], 2);
  curve.reversed = true;
  curve.GetValueAt(2, out);
  assert.equal(out[12], 1);
  curve.length = 0;
  curve.GetValueAt(0.5, out);
  assert.equal(out[12], 1);
  assert.equal(samples, 4);
  const written = curve.GetValues();
  for (const key of ["bone", "currentValue", "skinnedObject"]) assert.equal(Object.hasOwn(written, key), false);
});

test("child damage overlay clones plain Perlin authored values through Blue Copier", () =>
{
  const parent = new EveSpaceObject2(), source = new TriPerlinCurve();
  source.N = 7;
  source.name = "flicker";
  source.offset = 2;
  source.Update(2);
  let created = false, clone = null;
  const overlay = {
    SetArmorDamageShaderEffect() {}, SetHullDamageFlickerCurve(value) { clone = value; },
    SetSeed() {}, SetDamageLocatorCount() {}, SetEnabledDamageLocators() {}, SetImpactIndexSource() {}
  };
  parent.impactOverlay = { GetDamageOverlay: () => ({ GetHullDamageFlickerCurve: () => source, GetSeed: () => 0 }) };
  const owner = {
    GetPartDamageOverlay: () => created ? overlay : null,
    CreatePartDamageOverlay() { created = true; }, GetPartArmorDamageShaderEffect: () => null
  };
  assert.equal(parent.EnsureChildDamageOverlay({ owner, partTag: 1, count: 0, start: 0 }), overlay);
  assert.ok(clone instanceof TriPerlinCurve);
  assert.notEqual(clone, source);
  assert.equal(clone.N, 7);
  assert.equal(clone.name, "flicker");
  assert.equal(clone.offset, 2);
  assert.equal(clone._lastUpdated, -1);
});

// Tr2BoneMatrixCurve.cpp:123-152 and Tr2SkinnedObject.h:57: the joint resolves once per
// skeleton tag, and the result is (m_transform * bone) * the object's world transform.
test("Bone curve caches its joint per skeleton and composes the object's world transform", () =>
{
  const curve = new Tr2BoneMatrixCurve(), out = mat4.create(), bone = mat4.fromTranslation(mat4.create(), [4, 0, 0]);
  let lookups = 0, tag = 1;
  const skinned = Object.assign(new Tr2SkinnedObject(), {
    GetSkeletonTag() { return tag; },
    GetBoneIndex() { lookups++; return 0; },
    GetBoneTransform() { return bone; }
  });
  mat4.fromTranslation(skinned.transform, [10, 0, 0]);
  curve.SetBone("joint");
  curve.skinnedObject = skinned;
  curve.GetValueAt(0.5, out);
  curve.GetValueAt(0.5, out);
  assert.equal(lookups, 1, "resolved once for the skeleton");
  assert.equal(out[12], 14, "bone then world translation");
  tag = 2;
  curve.GetValueAt(0.5, out);
  assert.equal(lookups, 2, "a new skeleton re-resolves");
  curve.SetBone("other");
  curve.GetValueAt(0.5, out);
  assert.equal(lookups, 3, "SetBone resets the cache");
});

/** A bone curve with keys at 1, 2, 3 and 4 over five seconds; its Interpolate ignores the keys. */
function KeyedBoneCurve()
{
  const curve = new Tr2BoneMatrixCurve();
  curve.cycle = false;
  curve.length = 5;
  for (const time of [1, 2, 3, 4]) curve.AddKey(time, mat4.create());
  return curve;
}

// Tr2Curve.h:331-437: GetValueAt records the local time and walks and caches the segment around it.
test("Tr2CurveBase GetValueAt walks and caches the key segment", () =>
{
  const curve = KeyedBoneCurve(), out = mat4.create(), keys = curve.keys;
  assert.deepEqual(keys.map(key => key.time), [1, 2, 3, 4]);

  curve.GetValueAt(3.5, out);
  assert.equal(curve.localTime, 3.5);
  assert.equal(curve.currentKeyIdx, 2);
  assert.equal(curve.startOfSegment, 3);
  assert.equal(curve.endOfSegment, 4);
  assert.equal(curve.lastKey, keys[2]);
  assert.equal(curve.nextKey, keys[3]);

  // Inside the cached segment nothing moves (h:381-384).
  curve.GetValueAt(3.75, out);
  assert.equal(curve.currentKeyIdx, 2);
  assert.equal(curve.lastKey, keys[2]);

  // Before the first key (h:389-397) and after the last (h:398-406).
  curve.GetValueAt(0.5, out);
  assert.deepEqual([curve.startOfSegment, curve.endOfSegment, curve.currentKeyIdx, curve.lastKey, curve.nextKey], [0, 1, 0, null, keys[0]]);
  curve.GetValueAt(4.5, out);
  assert.deepEqual([curve.startOfSegment, curve.endOfSegment, curve.currentKeyIdx, curve.lastKey, curve.nextKey], [4, 5, 0, keys[3], null]);

  // Sort clears the cached keys (Tr2BoneMatrixCurve.cpp:106-107); Initialize only sorts (h:132-137).
  curve.currentValue[12] = 9;
  assert.equal(curve.Initialize(), true);
  assert.equal(curve.lastKey, null);
  assert.equal(curve.nextKey, null);
  assert.equal(curve.currentValue[12], 9, "Initialize does not sample");
});

// Carbon known defect CE-286 (Tr2Curve.h:170-182, :409): RemoveKey leaves m_currentKeyIdx stale, so the next sample
// inside the keys reads past them. C++ reads out of bounds; ours throws a TypeError there.
test("Carbon known defect CE-286: a stale currentKeyIdx after RemoveKey reads past the keys", () =>
{
  const curve = KeyedBoneCurve(), out = mat4.create();
  curve.GetValueAt(3.5, out);
  assert.equal(curve.currentKeyIdx, 2);
  curve.RemoveKey(0);
  curve.RemoveKey(0);
  assert.deepEqual(curve.keys.map(key => key.time), [3, 4]);
  assert.equal(curve.currentKeyIdx, 2, "RemoveKey does not reset the index");
  assert.throws(() => curve.GetValueAt(3.5, out), TypeError);
});