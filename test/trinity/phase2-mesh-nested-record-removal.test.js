import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { Copier, DictReader } from "../../npm/dist/blue/index.js";
import { GetResources } from "../../npm/dist/blue/getResources.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { ITr2InstanceDataInstanceData, ITr2ImpostorSourceImpostorHash, ITr2InstanceData, ITr2ImpostorSource, Tr2RuntimeInstanceData } from "../../npm/dist/trinity/core/index.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("nested mesh records retain flattened identities without inheriting their enclosing interfaces", () =>
{
  for (const [Type, Owner] of [[ITr2InstanceDataInstanceData, ITr2InstanceData], [ITr2ImpostorSourceImpostorHash, ITr2ImpostorSource]])
  {
    assert.equal(Object.getPrototypeOf(Type.prototype), Object.prototype);
    assert.equal(getRegisteredConstructor(getRegisteredClassName(Type)), Type);
    assert.deepEqual([...mappedInterfaces(Type)], []);
    assert.equal(CjsGraph.cast(new Type(), Owner), null);
    for (const method of ["SetValues", "UpdateValues", "OnEvent", "Initialize", "Traverse", "GetResources"])
      assert.equal(method in new Type(), false, getRegisteredClassName(Type) + "." + method);
  }
});

test("nested record fields preserve native order and remain nonpersistent", () =>
{
  const instance = memberRows(ITr2InstanceDataInstanceData);
  // The borrowed Tr2BufferAL is a plain field: nothing of the abstraction layer is declared to the graph.
  assert.deepEqual(instance.map(field => [field.name, carbonTypeOfEntry(field).kind]), [["offset", "uint32"], ["stride", "uint32"], ["count", "uint32"]]);
  const hash = memberRows(ITr2ImpostorSourceImpostorHash);
  assert.deepEqual(hash.map(field => [field.name, carbonTypeOfEntry(field).kind]), [["viewDir", "vec3"], ["upDir", "vec3"]]);
  for (const member of [...instance, ...hash])
  {
    assert.notEqual(((member.flags & EDITFLAGS.PERSIST) !== 0), true);
    assert.notEqual(((member.flags & EDITFLAGS.NOTIFY) !== 0), true);
  }
});

test("instance record defaults and borrowed opaque storage survive model removal", () =>
{
  const record = new ITr2InstanceDataInstanceData();
  assert.deepEqual([record.buffer, record.offset, record.stride, record.count], [null, 0, 0, 0]);
  const borrowed = new (class { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; })();
  record.buffer = borrowed;
  record.count = 3;
  assert.equal(record.buffer, borrowed);
  assert.deepEqual(GetResources(record, []), [], "opaque AL storage does not become a Blue resource edge");
  const copy = new Copier().CopyTo(record);
  assert.deepEqual([copy.buffer, copy.offset, copy.stride, copy.count], [null, 0, 0, 0], "runtime record slots do not persist");
});

test("impostor record keeps independent mutable vectors for each instance and direction", () =>
{
  const first = new ITr2ImpostorSourceImpostorHash(), second = new ITr2ImpostorSourceImpostorHash();
  assert.deepEqual(Array.from(first.viewDir), [0, 0, 0]);
  assert.deepEqual(Array.from(first.upDir), [0, 0, 0]);
  first.viewDir.set([1, 2, 3]);
  assert.deepEqual(Array.from(first.upDir), [0, 0, 0]);
  assert.deepEqual(Array.from(second.viewDir), [0, 0, 0]);
  const copy = new Copier().CopyTo(first);
  assert.deepEqual(Array.from(copy.viewDir), [0, 0, 0], "runtime camera state does not persist");
  assert.notEqual(copy.viewDir, first.viewDir);
});

test("declared reader uses the existing nested record names and unsigned fields", () =>
{
  const reader = new DictReader({ declarations: true });
  const instance = reader.CreateObject({ _type: "ITr2InstanceDataInstanceData", offset: 0xffffffff, stride: 16, count: 5 });
  assert.equal(instance.constructor, ITr2InstanceDataInstanceData);
  assert.equal(instance.offset, 0xffffffff);
  assert.equal(instance.stride, 16);
  const hash = reader.CreateObject({ _type: "ITr2ImpostorSourceImpostorHash", viewDir: [1, 0, 0], upDir: [0, 1, 0] });
  assert.equal(hash.constructor, ITr2ImpostorSourceImpostorHash);
  assert.deepEqual(Array.from(hash.viewDir), [1, 0, 0]);
  assert.deepEqual(Array.from(hash.upDir), [0, 1, 0]);
});

test("runtime instance-data owner reuses its plain borrowed record after CPU publication", () =>
{
  const owner = new Tr2RuntimeInstanceData();
  const empty = owner.GetInstanceData();
  assert.equal(empty.constructor, ITr2InstanceDataInstanceData);
  assert.deepEqual([empty.buffer, empty.offset, empty.stride, empty.count], [null, 0, 0, 0]);
  owner.SetElementLayout([[4, 0, 4]]);
  owner.SetData([[[1, 2, 3, 4]], [[5, 6, 7, 8]]]);
  owner.UpdateData();
  const data = owner.GetInstanceData();
  assert.equal(data, empty, "owner returns its existing record");
  assert.equal(data.buffer, null, "CPU publication does not fabricate an AL buffer before device creation");
  assert.equal(owner.GetData().byteLength, 32);
  assert.deepEqual([data.offset, data.stride, data.count], [0, 16, 2]);
  assert.equal("SetValues" in data, false);
  owner.Destruct();
});
