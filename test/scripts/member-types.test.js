import assert from "node:assert/strict";
import { test } from "node:test";
import { VARTYPE, carbonTrait, compareClass, memberType, readReports } from "../../scripts/lint-member-types.js";

// Two report classes standing for Carbon's: a Blue object with a list typedef, and a class that derives from it.
const carbon = readReports([ {
    classes: [
        {
            name: "LintHolder",
            bases: [],
            fields: [ { name: "m_name", type: "BlueSharedString" }, { name: "m_items", type: "PLintItemVector" } ],
            blue: { exposures: [ {} ], rows: [] }
        },
        {
            name: "LintItem",
            bases: [ "LintHolder" ],
            fields: [ { name: "m_color", type: "Color" }, { name: "m_mode", type: "LintMode" }, { name: "m_ids", type: "uint32_t[4]" } ],
            blue: {
                exposures: [ {} ],
                rows: [
                    { kind: "ATTR", name: "name", member: "m_name", source: "LintItem.cpp", line: 10 },
                    { kind: "ATTR", name: "color", member: "m_color", source: "LintItem.cpp", line: 11 },
                    { kind: "ATTR", name: "mode", member: "m_mode", source: "LintItem.cpp", line: 12 },
                    { kind: "ATTR", name: "firstId", member: "m_ids[0]", source: "LintItem.cpp", line: 13 },
                    { kind: "ATTR", name: "unknown", member: "m_unknown", source: "LintItem.cpp", line: 14 }
                ]
            }
        }
    ],
    enums: [ { name: "LintMode", qualifiedName: "LintItem::LintMode", values: [] } ]
} ]);
const names = {
    isBlueClass: name => carbon.classes.has(name),
    isEnum: name => carbon.enums.has(name)
};

test("Carbon's traits give the VARTYPE of each C++ member type", () =>
{
    assert.deepEqual(carbonTrait("const float", names), { type: VARTYPE.FLOAT });
    assert.deepEqual(carbonTrait("mutable uint32_t", names), { type: VARTYPE.ULONG });
    assert.deepEqual(carbonTrait("Matrix", names), { type: VARTYPE.FLOATARRAY, length: 16 });
    assert.deepEqual(carbonTrait("BlueSharedString", names), { type: VARTYPE.SHAREDSTRING });
    assert.deepEqual(carbonTrait("LintMode", names), { type: VARTYPE.LONG });
    assert.deepEqual(carbonTrait("LintItem*", names), { type: VARTYPE.IROOTPTR });
    assert.deepEqual(carbonTrait("LintItemPtr", names), { type: VARTYPE.IROOTPTR });
    assert.deepEqual(carbonTrait("BlueWeakRef<LintItem>", names), { type: VARTYPE.IROOTWEAKREF });
    // PX locks what X names: a Blue object, or one of its list typedefs.
    assert.deepEqual(carbonTrait("PLintItem", names), { type: VARTYPE.IROOT });
    assert.deepEqual(carbonTrait("PLintItemVector", names), { type: VARTYPE.IROOT });
    assert.deepEqual(carbonTrait("LintItemStructureList", names), { type: VARTYPE.IROOT });
    assert.equal(carbonTrait("SomeTypedef", names), null);
});

test("a member is found on the class or on a base", () =>
{
    assert.equal(memberType(carbon.classes, "LintItem", "m_color"), "Color");
    assert.equal(memberType(carbon.classes, "LintItem", "m_name"), "BlueSharedString");
    assert.equal(memberType(carbon.classes, "LintItem", "m_unknown"), null);
});

test("an attribute row whose type or float array length differs from Carbon's is a finding", () =>
{
    const counts = { compared: 0, skipped: 0, unresolved: 0 };
    const findings = compareClass("LintItem", [
        { name: "name", type: VARTYPE.STDSTRING },
        { name: "color", type: VARTYPE.FLOATARRAY, length: 3 },
        { name: "mode", type: VARTYPE.LONG },
        { name: "firstId", type: VARTYPE.ULONG },
        { name: "unknown", type: VARTYPE.LONG }
    ], carbon, counts);
    assert.deepEqual(findings.map(finding => finding.key), [ "LintItem#name type", "LintItem#color length" ]);
    assert.deepEqual(counts, { compared: 3, skipped: 1, unresolved: 1 });
});
