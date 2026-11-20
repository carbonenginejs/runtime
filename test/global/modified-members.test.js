import { NotifyModified, IsMatch } from "#blue";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsSchema, meta } from "#schema";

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
  for (const name of ["a", "b", "quiet"])
  {
    CjsSchema.defineField(Probe, name, "type", { kind: "int32" });
    CjsSchema.defineField(Probe, name, "exposure", { macro: "MAP_ATTRIBUTE", flags: name === "quiet" ? 16 : 20 });
    CjsSchema.defineField(Probe, name, "edit", { persist: true, notify: name !== "quiet" });
  }
  meta.define(Probe, { name: `MemberNotificationProbe${serial++}` });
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
