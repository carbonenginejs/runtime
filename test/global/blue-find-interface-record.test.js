import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../src/blue/index.js";
import { ownMappedInterfaces } from "../../src/blue/compose/interface.js";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { registerClassInfo } from "../../src/blue/schema/compileClassInfo.js";
import { exposure as be } from "#be";

test("FindInterface uses the nearest declared table and the registered constructor", () =>
{
  const iid = "BlueFindRecordInterface";
  const alias = "BlueFindRecordInterfaceAlias";
  class Interface {}
  class Mapped {}
  be.mapInterface(Interface)(Mapped);
  class Inherited extends Mapped {}
  class Impostor { static className = iid; }
  class Chained extends Mapped {}
  be.mapInterface(Impostor)(Chained);
  CjsSchema.be.chainTo(Mapped)(Chained);

  const mapped = new Mapped();
  const inherited = new Inherited();
  const chained = new Chained();
  assert.deepEqual(blue.FindInterface(mapped, iid), []);

  try
  {
    assert.equal(registerClassInfo({ name: iid, type: Interface }), true);
    assert.equal(registerClassInfo({ name: alias, type: Interface }), true);
    assert.deepEqual(blue.FindInterface(mapped, iid), [ mapped ]);
    assert.deepEqual(blue.FindInterface(inherited, iid), [ inherited ]);
    assert.deepEqual(blue.FindInterface(mapped, alias), [ mapped ]);
    // Carbon's IsMatch reads the concrete exposure table, even when it visits the parent (Find.cpp:159-173).
    assert.deepEqual(blue.FindInterface(chained, iid), []);
  }
  finally
  {
    CjsSchema.deleteConstructor(alias);
    CjsSchema.deleteConstructor(iid);
  }
});

test("FindInterface resolves implicit IRoot through its current registration", () =>
{
  const alias = "BlueFindRecordInterimRootAlias";
  const original = blue.classes.GetClassRegistration("IRoot");
  assert.ok(original);
  class Mapped {}
  class InterimRoot {}
  class CurrentRoot {}
  be.mapInterface()(Mapped);
  const mapped = new Mapped();
  assert.deepEqual(blue.FindInterface(mapped, "IRoot"), [ mapped ]);

  assert.equal(CjsSchema.deleteConstructor("IRoot"), true);
  try
  {
    assert.equal(registerClassInfo({ name: "IRoot", type: InterimRoot }), true);
    assert.equal(registerClassInfo({ name: alias, type: InterimRoot }), true);
    // The old live table retained InterimRoot after this read.
    assert.deepEqual(blue.FindInterface(mapped, "IRoot"), [ mapped ]);
    assert.equal(CjsSchema.deleteConstructor("IRoot"), true);
    assert.equal(registerClassInfo({ name: "IRoot", type: CurrentRoot }), true);
    assert.deepEqual(blue.FindInterface(mapped, "IRoot"), [ mapped ]);
    assert.deepEqual(blue.FindInterface(mapped, alias), []);
  }
  finally
  {
    CjsSchema.deleteConstructor(alias);
    CjsSchema.deleteConstructor("IRoot");
    assert.equal(registerClassInfo(original), true);
  }
});

test("FindInterface keeps explicit mappings when publishing an exposure table after IRoot replacement", () =>
{
  const alias = "BlueFindRecordPublishedInterimRootAlias";
  const iid = "BlueFindRecordPublishedInterface";
  const original = blue.classes.GetClassRegistration("IRoot");
  assert.ok(original);
  class Owner {}
  class InterimRoot {}
  class FinalRoot {}
  class Interface {}
  be.mapInterface()(Owner);
  const owner = new Owner();

  assert.equal(CjsSchema.deleteConstructor("IRoot"), true);
  try
  {
    assert.equal(registerClassInfo({ name: "IRoot", type: InterimRoot }), true);
    assert.equal(registerClassInfo({ name: alias, type: InterimRoot }), true);
    assert.ok(ownMappedInterfaces(Owner).has(InterimRoot));

    assert.equal(CjsSchema.deleteConstructor("IRoot"), true);
    assert.equal(registerClassInfo({ name: "IRoot", type: FinalRoot }), true);
    assert.equal(registerClassInfo({ name: iid, type: Interface }), true);
    be.mapInterface(Interface)(Owner);
    assert.deepEqual(blue.FindInterface(owner, "IRoot"), [ owner ]);
    assert.deepEqual(blue.FindInterface(owner, iid), [ owner ]);
    assert.deepEqual(blue.FindInterface(owner, alias), []);

    be.mapInterface(InterimRoot)(Owner);
    assert.deepEqual(blue.FindInterface(owner, alias), [ owner ]);
  }
  finally
  {
    CjsSchema.deleteConstructor(iid);
    CjsSchema.deleteConstructor(alias);
    CjsSchema.deleteConstructor("IRoot");
    assert.equal(registerClassInfo(original), true);
  }
});
