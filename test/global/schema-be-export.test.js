import assert from "node:assert/strict";
import test from "node:test";
import { be } from "@carbonenginejs/runtime/schema";
import { exposure } from "#be";

test("the schema subpath exports be, the same object as #be", () =>
{
    assert.equal(be, exposure);
    assert.equal(typeof be.define, "function");
    assert.equal(typeof be.setting, "function");
});
