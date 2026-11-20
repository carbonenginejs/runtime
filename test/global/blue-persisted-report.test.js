import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { meta } from "../../src/blue/schema/index.js";
import { type } from "../../src/blue/schema/index.js";
import { blue } from "../../src/blue/index.js";
import { exposure as be } from "#be";


test("GetPersistedClassesReport walks the chained Blue rows with the write persistence flag", () =>
{
  class ReportBase
  {
    baseValue = 0;
    hidden = 0;
  }
  CjsSchema.exposure.define({ name: "BlueClassesManagerReportBase", fields: {
    baseValue: [ be.mapAttribute(be.PERSIST, "shared"), type.uint32 ],
    hidden: [ be.mapAttribute(be.PERSIST), type.uint32 ]
  } })(ReportBase);

  class ReportChild extends ReportBase
  {
    childValue = [ 0, 0, 0 ];
    readPersist = 0;
    ours = 0;
    _saved = 0;

    get saved() { return this._saved; }
    set saved(value) { this._saved = value; }
  }
  CjsSchema.exposure.define({ name: "BlueClassesManagerReportChild", chainTo: ReportBase, fields: {
    childValue: [ be.mapAttribute(be.PERSISTONLY, "shared"), type.vec3 ],
    readPersist: [ be.mapAttribute(be.READ | be.RPERSIST), type.uint32 ],
    ours: [ meta.mapAttribute(meta.PERSIST), type.uint32 ],
    saved: [ be.mapPropertyPersisted(), type.uint32 ]
  } })(ReportChild);

  const report = blue.classes.GetPersistedClassesReport();
  const section = title => report.match(new RegExp(`^${title}:\\n((?:-   [^\\n]+\\n(?:    -   [^\\n]+\\n)+)+)`, "m"))?.[1];
  // BlueClasses.cpp:607-669 and BlueMemberIterator.cpp:35-42,59-114,151-175 walk the child table first
  // and select PERSIST. Both rows named "shared" survive because each has its own table entry, and the parent's
  // "hidden" row is walked as well: a Carbon class cannot hide a row of the class it chains to.
  assert.equal(section("BlueClassesManagerReportChild"),
    "-   shared:\n    -   vector3\n    -   3\n-   saved:\n    -   uint32\n-   shared:\n    -   uint32\n-   hidden:\n    -   uint32\n");
  assert.equal(section("BlueClassesManagerReportBase"), "-   shared:\n    -   uint32\n-   hidden:\n    -   uint32\n");
});
