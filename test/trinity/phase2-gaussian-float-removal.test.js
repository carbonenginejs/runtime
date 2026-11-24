import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { DictReader, DictWriter, Copier } from "../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { GaussianData } from "../../npm/dist/trinity/postProcess/GaussianData.js";
import { Float4x3 } from "../../npm/dist/trinity/utilities/Float4x3.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
const { fieldRow, memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

for (const Type of [GaussianData, Float4x3]) test(`${Type.name} is a plain typed record without Blue queries or model services`, () =>
{
  const record = new Type();
  assert.equal(Object.getPrototypeOf(Type.prototype),Object.prototype);
  assert.equal("GetValues" in record, false);
  assert.deepEqual([...exposedInterfaces(Type)],[]);
  for (const name of ["GetValues","SetValues","UpdateValues","Initialize","Dispose"]) assert.equal(record[name],undefined);
  assert.equal(Type.from,undefined);
  for (const member of memberRows(Type))
  {
    for (const flag of ["read","write","persist","notify"]) assert.notEqual(((member.flags & EDITFLAGS[flag.toUpperCase()]) !== 0),true);
  }
});

test("Float4x3 packs exact column strides and restores the affine fourth column", () =>
{
  const matrix=Float32Array.from([1,2,3,91,4,5,6,92,7,8,9,93,10,11,12,94]);
  const before=Array.from(matrix),record=new Float4x3();
  assert.equal(record.SetFromMat4(matrix),record);
  assert.deepEqual(Array.from(record.elements),[1,4,7,10,2,5,8,11,3,6,9,12]);
  const out=mat4.create();
  assert.equal(record.GetMat4(out),out);
  assert.deepEqual(Array.from(out),[1,2,3,0,4,5,6,0,7,8,9,0,10,11,12,1]);
  assert.deepEqual(Array.from(matrix),before);
});

