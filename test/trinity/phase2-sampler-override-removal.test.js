import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { Copier, DictReader } from "../../npm/dist/blue/index.js";
import { Tr2SamplerOverrideData, Tr2SamplerOverride, Tr2Effect } from "../../npm/dist/trinity/index.js";
import { Tr2SamplerStateAL } from "../../npm/dist/trinityal/index.js";
const { fieldRow, memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("sampler records are plain native structs without query or model behavior", () =>
{
  for (const Type of [Tr2SamplerOverrideData, Tr2SamplerOverride])
  {
    assert.equal(Object.getPrototypeOf(Type.prototype), Object.prototype);
    assert.deepEqual([...mappedInterfaces(Type)], []);
    for (const method of ["SetValues", "UpdateValues", "OnEvent", "Initialize", "Traverse", "GetResources"])
      assert.equal(method in new Type(), false, Type.name + "." + method);
  }
});

test("sampler override record follows unsigned native structure fields and defaults", () =>
{
  const row = new Tr2SamplerOverride();
  const names = ["name", "addressU", "addressV", "addressW", "filter", "mipFilter", "lodBias", "maxMipLevel", "maxAnisotropy"];
  assert.deepEqual(memberRows(Tr2SamplerOverride).map(field => field.name), names);
  for (const field of memberRows(Tr2SamplerOverride))
  {
    assert.equal(carbonTypeOfEntry(field).kind, field.name === "name" ? "string" : field.name === "lodBias" ? "float32" : "uint32");
    assert.equal(((field.flags & EDITFLAGS.PERSIST) !== 0), true);
  }
  assert.deepEqual(names.map(name => row[name]), ["", 1, 1, 1, 2, 2, 0, 0, 4]);
  assert.equal(fieldRow(Tr2SamplerOverride, "sampler"), null);
  assert.equal(CjsSchema.getSchema(Tr2SamplerOverride).structureDefinition.size, 56);
});

test("sampler data holds its AL sampler state as a plain field", () =>
{
  const row = new Tr2SamplerOverrideData(), members = memberRows(Tr2SamplerOverrideData);
  // Carbon exposes no member of this struct (Shader/Tr2Material.h:30-34), so sampler is a plain field, not a graph
  // member (graph plan § 5 item 17).
  assert.equal(members.some(field => field.name === "sampler"), false);
  assert.equal(row.registerIndex, 0);
  // Tr2SamplerStateAL sampler (Shader/Tr2Material.h:33), by value and invalid until created.
  assert.ok(row.sampler instanceof Tr2SamplerStateAL);
  assert.equal(row.sampler.IsValid(), false);
});

test("sampler declared reader and Copier preserve full unsigned authored values", () =>
{
  const row = new DictReader({ declarations: true }).CreateObject({ _type: "Tr2SamplerOverride", name: "Sampler", addressU: 0xffffffff, filter: 0xfffffffe, lodBias: 1.5 });
  assert.equal(row.addressU, 0xffffffff);
  assert.equal(row.filter, 0xfffffffe);
  const copy = new Copier().CopyTo(row);
  assert.equal(copy.addressU, 0xffffffff);
  assert.equal(copy.filter, 0xfffffffe);
  assert.equal(copy.lodBias, 1.5);
  copy.addressU = 3;
  assert.equal(row.addressU, 0xffffffff);
});

test("actual effect owner keeps signed scalar edits separate from native record types", context =>
{
  const effect = new Tr2Effect();
  const rebuild = context.mock.method(effect, "RebuildCachedDataInternal", () => {});
  assert.equal(effect.SetSamplerOverrides({ Sampler: { addressU: 0xffffffff, filter: "2" } }), true);
  const row = effect.samplerOverrides[0];
  assert.equal(row.constructor, Tr2SamplerOverride);
  assert.equal(row.addressU, -1, "held authored API coercion remains signed");
  assert.equal(row.filter, 2);
  assert.equal(rebuild.mock.callCount(), 1);
  assert.equal(effect.SetSamplerOverrides({ Sampler: { addressU: -1, filter: 2 } }), false);
  assert.equal(rebuild.mock.callCount(), 1);
  const replacement = new Tr2SamplerOverride();
  assert.equal(effect.SetSamplerOverrides({ Sampler: replacement }), true);
  assert.equal(effect.samplerOverrides[0], replacement);
  assert.equal(effect.SetSamplerOverrides({ Sampler: null }), true);
  assert.equal(effect.samplerOverrides.length, 0);
});
