import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2BufferAL, Tr2SamplerStateAL, Tr2TextureAL } from "../../npm/dist/trinityal/index.js";

/** A shared implementation as the handles count it, recording when it is destroyed. */
function Share(log, name)
{
  return { owners: 1, implementation: { Destroy() { log.push(name); } } };
}

for (const [ Handle, field ] of [ [ Tr2TextureAL, "_texture" ], [ Tr2BufferAL, "_buffer" ] ])
{
  test(`${Handle.name}.Assign is C++'s copy assignment: it shares the other's implementation and lets go of its own`, () =>
  {
    const log = [];
    const a = new Handle(), b = new Handle();
    a[field] = Share(log, "a");
    b[field] = Share(log, "b");

    assert.equal(b.Assign(a), b);
    assert.equal(b[field], a[field], "b shares a's implementation");
    assert.equal(a[field].owners, 2);
    assert.deepEqual(log, [ "b" ], "b's own was its last owner, so it is destroyed");

    b.Destroy();
    assert.deepEqual(log, [ "b" ], "a still owns the shared one");
    a.Destroy();
    assert.deepEqual(log, [ "b", "a" ]);
  });

  test(`${Handle.name}.Assign keeps a value assigned to itself`, () =>
  {
    const log = [];
    const a = new Handle();
    a[field] = Share(log, "a");
    const share = a[field];
    a.Assign(a);
    assert.equal(a[field], share);
    assert.equal(share.owners, 1);
    assert.deepEqual(log, [], "nothing is destroyed");
  });
}

test("Tr2SamplerStateAL.Assign shares the other's sampler, itself included", () =>
{
  const a = new Tr2SamplerStateAL(), b = new Tr2SamplerStateAL();
  a._sampler = { IsValid: () => true };
  assert.equal(b.Assign(a), b);
  assert.equal(b._sampler, a._sampler);
  assert.equal(b.Equals(a), true);
  b.Assign(b);
  assert.equal(b._sampler, a._sampler);
});
