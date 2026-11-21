import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta } from "../../src/blue/schema/index.js";
import { CjsUnusedMethodError, CJS_UNUSED_METHOD, CjsError } from "../../src/global/utils/errors/index.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
const { methodRow } = classRows(ClassInfo, carbonTypeOfEntry);

test("define({ unused }) installs throwers raising CjsUnusedMethodError", () =>
{
  class UnusedHost { Used() { return 1; } }
  meta.define(UnusedHost, { name: "DefineUnusedHost", unused: [ "Dropped", " Other " ], methods: { Used: [] } });
  const host = new UnusedHost();
  assert.equal(host.Used(), 1);
  for (const name of [ "Dropped", "Other" ])
  {
    assert.throws(() => host[name](), error =>
      error instanceof CjsUnusedMethodError && error instanceof CjsError
      && error.code === CJS_UNUSED_METHOD && error.className === "DefineUnusedHost" && error.methodName === name);
    assert.equal(methodRow(UnusedHost, name), null, "an unused method is not exposed");
  }
  assert.deepEqual(ClassInfo.exposeToBlue(UnusedHost).unused, [ "Dropped", "Other" ]);
});

test("a name cannot be both unused and declared or defined", () =>
{
  class Declared {}
  assert.throws(() => meta.define(Declared, { name: "DefineUnusedDeclared", unused: [ "Run" ], methods: { Run: [] } }), /also declares/);
  class Defined { Run() {} }
  assert.throws(() => meta.define(Defined, { name: "DefineUnusedDefined", unused: [ "Run" ] }), /also declares/);
  for (const unused of [ "Run", [ "" ], [ 3 ], [ "Run", "Run" ] ])
  {
    class Invalid {}
    assert.throws(() => meta.define(Invalid, { name: "DefineUnusedInvalid", unused }), TypeError);
  }
});

test("the BlueClasses stubs are unused, not notImplemented", () =>
{
  const classes = new BlueClasses();
  for (const name of [ "FindVariable", "UpdateObjectCount", "ProcessPendingDeletes",
    "SetPendingDeletesEnabled", "IsPendingDeletesEnabled", "RegisterThunker" ])
  {
    assert.throws(() => classes[name](), CjsUnusedMethodError, name);
  }
});
