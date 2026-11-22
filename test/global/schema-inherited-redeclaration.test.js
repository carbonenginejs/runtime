import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

const be = CjsSchema.exposure;


// A class's definition comes from the class itself and its bag's relations, never from JavaScript extends (agent-rules
// rule 8): a subclass restating a base member's ui no longer merges the base's declaration into its own.

test("explicit member declarations are complete and do not merge inherited metadata", () =>
{
    class Parent { value = 0; }
    meta.decorateField(Parent, "value", type.int32);
    meta.define(Parent, { name: "InheritedExplicitParent", members: [
        [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
    ] });
    class Child extends Parent {}
    meta.decorateField(Child, "value", type.int32);
    meta.define(Child, { name: "InheritedExplicitChild", members: [
        [ be.ATTR, "value", be.READ ]
    ] });
    const member = memberRows(Child).find(entry => entry.owner.ctor === Child);
    assert.equal(member.flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
});
