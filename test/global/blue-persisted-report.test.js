import assert from "node:assert/strict";
import test from "node:test";
import { meta } from "../../npm/dist/blue/exposure/index.js";
import { type } from "../../npm/dist/blue/exposure/index.js";
import { VARTYPE } from "../../npm/dist/blue/exposure/consts/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { fieldDecorator } from "../../npm/dist/blue/exposure/type.js";


test("GetPersistedClassesReport walks the chained Blue rows with the write persistence flag", () =>
{
  class ReportBase
  {
    baseValue = 0;
    hidden = 0;
  }
  meta.decorateField(ReportBase, "baseValue", type.uint32);
  meta.decorateField(ReportBase, "hidden", type.uint32);
  be.define({ name: "BlueClassesManagerReportBase", members: [
    [ be.ATTR, "shared", be.PERSIST, "baseValue" ],
    [ be.ATTR, "hidden", be.PERSIST ]
  ] })(ReportBase);

  class ReportChild extends ReportBase
  {
    childValue = [ 0, 0, 0 ];
    readPersist = 0;
    ours = 0;
    _saved = 0;

    get saved() { return this._saved; }
    set saved(value) { this._saved = value; }
  }
  meta.decorateField(ReportChild, "childValue", type.vec3);
  meta.decorateField(ReportChild, "readPersist", type.uint32);
  meta.decorateField(ReportChild, "ours", type.uint32);
  meta.decorateField(ReportChild, "saved", type.uint32);
  be.define({ name: "BlueClassesManagerReportChild", chainTo: ReportBase, members: [
    [ be.ATTR, "shared", be.PERSISTONLY, "childValue" ],
    [ be.ATTR, "readPersist", be.READ | be.RPERSIST ],
    [ be.PROP_PERSISTED, "saved" ],
    [ meta.ATTR, "ours", meta.PERSIST ]
  ] })(ReportChild);

  const report = blue.classes.GetPersistedClassesReport();
  const section = title => (report.match(new RegExp(`^${title}:\\n((?:-   [^\\n]+\\n(?:    -   [^\\n]+\\n)+)+)`, "m")) ?? [])[1];
  // BlueClasses.cpp:607-669 and BlueMemberIterator.cpp:35-42,59-114,151-175 walk the child table first
  // and select PERSIST. Both rows named "shared" survive because each has its own table entry, and the parent's
  // "hidden" row is walked as well: a Carbon class cannot hide a row of the class it chains to.
  assert.equal(section("BlueClassesManagerReportChild"),
    `-   shared:\n    -   ${VARTYPE.FLOATARRAY}\n    -   3\n-   saved:\n    -   ${VARTYPE.ULONG}\n-   shared:\n    -   ${VARTYPE.ULONG}\n-   hidden:\n    -   ${VARTYPE.ULONG}\n`);
  assert.equal(section("BlueClassesManagerReportBase"), `-   shared:\n    -   ${VARTYPE.ULONG}\n-   hidden:\n    -   ${VARTYPE.ULONG}\n`);
});

test("persisted reports include native counts for float, double and integer arrays", () =>
{
  class ReportArrays
  {
    floats = new Float32Array(4);
    doubles = new Float64Array(3);
    integers = new Int32Array(3);
  }
  meta.decorateField(ReportArrays, "floats", type.vec4);
  meta.decorateField(ReportArrays, "doubles", type.vec3d);
  meta.decorateField(ReportArrays, "integers", fieldDecorator("type", { kind: "vec3i" }));
  be.define({ name: "BlueClassesManagerReportArrays", members: [
    [be.ATTR, "floats", be.PERSIST],
    [be.ATTR, "doubles", be.PERSIST],
    [be.ATTR, "integers", be.PERSIST]
  ] })(ReportArrays);
  const report = blue.classes.GetPersistedClassesReport();
  assert.ok(report.includes(`BlueClassesManagerReportArrays:\n-   floats:\n    -   ${VARTYPE.FLOATARRAY}\n    -   4\n-   doubles:\n    -   ${VARTYPE.DOUBLEARRAY}\n    -   3\n-   integers:\n    -   ${VARTYPE.INTARRAY}\n    -   3\n`));
});
