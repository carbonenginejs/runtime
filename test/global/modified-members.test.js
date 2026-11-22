import { NotifyModified, IsMatch } from "#blue";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsSchema, meta, type } from "#schema";

const be = CjsSchema.exposure;

let serial = 0;
function fixture()
{
  const Base = class {};
  class Probe extends Base
  {
    a = 0;
    b = 0;
    quiet = 0;
    seen = [];
    OnModified(name) { this.seen.push(name); return this.action?.(name) ?? true; }
  }
  for (const name of ["a", "b", "quiet"]) meta.decorateField(Probe, name, type.int32);
  meta.define(Probe, { name: `MemberNotificationProbe${serial++}`, members: [
    [ be.ATTR, "a", be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "b", be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "quiet", be.PERSIST ]
  ] });
  return new Probe();
}


test("explicit notification tells each distinct name once", () =>
{
  const p = fixture();
  const input = ["a", "a", "b"];
  assert.equal(NotifyModified(p, input), true);
  assert.deepEqual(input, ["a", "a", "b"]);
  assert.deepEqual(p.seen, ["a", "b"]);
  assert.equal(NotifyModified(p, []), true);
  assert.equal(p.seen.length, 2);
  NotifyModified(p, ["quiet", "quiet"]);
  assert.equal(p.seen[2], "quiet", "manual notification bypasses the NOTIFY declaration gate");
  assert.throws(() => NotifyModified(p, ["a", 1]), /names must be strings/);
});

test("IsMatch compares the one modified member", () =>
{
  assert.equal(IsMatch("a", "a"), true);
  assert.equal(IsMatch("b", "a"), false);
  assert.equal(IsMatch(null, "a"), false);
});
