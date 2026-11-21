import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../src/blue/index.js";
import { CjsSchema, meta } from "../../src/blue/schema/index.js";
import { exposure as be } from "#be";

test("FindInterface uses the nearest declared table and the registered constructor", () =>
{
  const iid = "BlueFindRecordInterface";
  class Interface {}
  meta.define({ name: iid })(Interface);
  class Mapped {}
  be.mapInterface(Interface)(Mapped);
  meta.define({ name: "BlueFindRecordMapped" })(Mapped);
  class Inherited extends Mapped {}
  class Chained extends Mapped {}
  be.mapInterface()(Chained);
  CjsSchema.exposure.exposureChainTo(Mapped)(Chained);
  meta.define({ name: "BlueFindRecordChained" })(Chained);

  const mapped = new Mapped();
  const inherited = new Inherited();
  const chained = new Chained();
  assert.deepEqual(blue.FindInterface(mapped, iid), [ mapped ]);
  assert.deepEqual(blue.FindInterface(inherited, iid), [ inherited ]);
  // Carbon's IsMatch reads the concrete exposure table, even when it visits the parent (Find.cpp:159-173).
  assert.deepEqual(blue.FindInterface(chained, iid), []);
});
