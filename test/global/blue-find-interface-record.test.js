import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../src/blue/index.js";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { registerClassInfo } from "../../src/global/blueexposure/compileRecord.js";
import { unregisterClass } from "../../src/global/blueexposure/registry.js";
import { exposure as be } from "#be";

test("FindInterface uses the nearest declared table and the registered constructor", () =>
{
  const iid = "BlueFindRecordInterface";
  class Interface {}
  class Mapped { static className = "BlueFindRecordMapped"; }
  be.mapInterface(Interface)(Mapped);
  class Inherited extends Mapped {}
  class Chained extends Mapped { static className = "BlueFindRecordChained"; }
  be.mapInterface()(Chained);
  CjsSchema.exposure.exposureChainTo(Mapped)(Chained);

  const mapped = new Mapped();
  const inherited = new Inherited();
  const chained = new Chained();
  assert.deepEqual(blue.FindInterface(mapped, iid), []);

  try
  {
    assert.equal(registerClassInfo({ name: iid, type: Interface }), true);
    assert.deepEqual(blue.FindInterface(mapped, iid), [ mapped ]);
    assert.deepEqual(blue.FindInterface(inherited, iid), [ inherited ]);
    // Carbon's IsMatch reads the concrete exposure table, even when it visits the parent (Find.cpp:159-173).
    assert.deepEqual(blue.FindInterface(chained, iid), []);
  }
  finally
  {
    unregisterClass(iid);
  }
});
