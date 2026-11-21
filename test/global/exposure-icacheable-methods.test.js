import assert from "node:assert/strict";
import test from "node:test";
import { exposure as be } from "#be";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
const { methodRow } = classRows(ClassInfo, carbonTypeOfEntry);

// decorator-upgrade.md § 00 rare macros: Carbon's MAP_ICACHEABLE_METHODS() (ICacheable.h:21) is one line that
// registers MAP_METHOD_AND_WRAP rows for IsMemoryUsageKnown and GetMemoryUsage. In a bag it is one row.
test("an ICACHEABLE_METHODS row registers both ICacheable rows", () =>
{
  class Cached
  {
    IsMemoryUsageKnown() { return true; }
    GetMemoryUsage() { return 4; }
  }
  be.define({
    name: "ExposureICacheableMethodsProbe",
    members: [
      [ be.ICACHEABLE_METHODS ]
    ]
  })(Cached);
  for (const name of [ "IsMemoryUsageKnown", "GetMemoryUsage" ])
  {
    const row = methodRow(Cached, name);
    assert.equal(row.macro, "MAP_METHOD_AND_WRAP", name);
  }
});

test("an ICACHEABLE_METHODS row refuses a class without the ICacheable methods", () =>
{
  class Bare {}
  assert.throws(() => be.define({
    name: "ExposureICacheableMethodsBare",
    members: [
      [ be.ICACHEABLE_METHODS ]
    ]
  })(Bare), /IsMemoryUsageKnown/);
});
