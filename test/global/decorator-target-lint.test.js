import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inventoryRuntime } from "../../scripts/lib/decorator-target-inventory.js";
import { requireCarbonRoot } from "../../scripts/lib/carbon-root.js";
import { auditDecorators, findingFingerprint, readCarbonReports, shrinkBaseline, run } from "../../scripts/lint-decorator-target.js";

/** A carbon-blue report holding the given class records. */
const report = (...classes) => ({ freeFunctions: [], classes: classes.map(c => ({ methods: [], bases: [], headerFiles: [], cppFiles: [], blue: { exposures: [], properties: [], rows: [] }, ...c })) });
const header = (name, methods, bases = []) => ({ name, methods: methods.map(m => ({ name: m })), bases });
const carbon = readCarbonReports([ report(header("Native", [ "Call", "Native", "operator=" ])) ]);

/** Parses real source in a disposable fixture, without importing or executing it. */
function inspect(source, relative = "src/Example.js", facts = carbon, options = {})
{
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "decorator-lint-"));
    try
    {
        const file = path.join(root, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, source);
        return auditDecorators(inventoryRuntime(root), facts, options);
    }
    finally { fs.rmSync(root, { recursive: true }); }
}
const origin = findings => findings.filter(f => f.rule === "carbon-origin-name").map(f => f.member);

test("a @carbon method with no header match on a Carbon class is a carbon-origin-name finding", () =>
{
    assert.deepEqual(origin(inspect(`import {exposure as target} from '#be';
        @target.define('Native') class Example { /** @carbon */ Call(){} /** @carbon */ Renamed(){} }`)), [ "Renamed" ]);
});

test("an untagged method on a Carbon class is ours, and no finding", () =>
{
    assert.deepEqual(origin(inspect(`import {exposure as target} from '#be';
        @target.define('Native') class Example { Call(){} Ours(){} }`)), []);
});

test("a be row is Carbon's without a tag; a meta row is ours", () =>
{
    assert.deepEqual(origin(inspect(`import {exposure as be} from '#be'; import {meta} from '#schema';
        @be.define({ name: "Native", members: [ [ be.METHOD, "Exposed" ], [ be.METHOD, "Mapped", be.WRAP, "mapped" ], [ meta.METHOD, "Mine" ] ] })
        class Example { Exposed(){} mapped(){} Mine(){} }`)), [ "Exposed", "mapped" ]);
});

test("a be row's method lands on the C++ method Carbon maps, or on its exposed name where that method is glue", () =>
{
    const facts = readCarbonReports([ report({ ...header("Native", [ "py__init__" ]), blue: { exposures: [ {} ], properties: [], rows: [
        { kind: "METHOD", name: "__init__", target: "Native::py__init__" },
        { kind: "METHOD", name: "Exposed", target: "Native::DoWork" },
        { kind: "METHOD", name: "Other", target: "Native::PyOther" }
    ] } }) ]);
    assert.deepEqual(origin(inspect(`import {exposure as be} from '#be';
        @be.define({ name: "Native", members: [ [ be.METHOD, "__init__", be.WRAP ], [ be.METHOD, "Exposed", be.WRAP, "DoWork" ], [ be.METHOD, "Other", be.WRAP, "PyOther" ] ] })
        class Example { __init__(){} DoWork(){} PyOther(){} }`, "src/Example.js", facts)), [ "PyOther" ]);
});

test("a bag's name finds Carbon's method rows when the donor line names another class, and _Destructor is ~Class", () =>
{
    const facts = readCarbonReports([ report(header("Native", [ "~Native" ]), { ...header("Exposed", []), blue: { exposures: [ {} ], properties: [], rows: [
        { kind: "METHOD", name: "keys", target: "Native::PyKeys" }
    ] } }) ]);
    assert.deepEqual(origin(inspect(`import {exposure as be} from '#be';
        /** Carbon: Native (native/Native.h:1) */
        @be.define({ name: "Exposed", members: [ [ be.METHOD, "keys" ] ] })
        class Example { keys(){} /** @carbon */ _Destructor(){} }`, "src/Example.js", facts)), []);
});

test("a free function of the class's own files matches its static or helper port", () =>
{
    const facts = readCarbonReports([ { ...report({ ...header("Native", []), cppFiles: [ "native/Native.cpp" ] }), freeFunctions: [
        { name: "Contains", source: "native/Native.cpp", line: 4, kind: "definition" },
        { name: "Elsewhere", source: "native/Other.cpp", line: 9, kind: "definition" }
    ] } ]);
    assert.deepEqual(origin(inspect(`import {exposure as target} from '#be';
        @target.define('Native') class Example { /** @carbon */ static contains(){} /** @carbon */ static elsewhere(){} }`, "src/Example.js", facts)), [ "elsewhere" ]);
});

test("a base named with its namespace is found under its class name", () =>
{
    const facts = readCarbonReports([ report(header("Native", [], [ "Ns::Base" ]), header("Base", [ "Inherited" ])) ]);
    assert.deepEqual(origin(inspect(`import {exposure as target} from '#be';
        @target.define('Native') class Example { /** @carbon */ Inherited(){} /** @carbon */ Missing(){} }`, "src/Example.js", facts)), [ "Missing" ]);
});

test("renamed, static, private and overload spellings resolve before a finding", () =>
{
    assert.deepEqual(origin(inspect(`import {exposure as target} from '#be'; import {meta} from '#schema';
        @target.define('Native') class Example {
            /** @carbon */ @meta.renamed('Call') Other(){}
            /** @carbon */ static call(){}
            /** @carbon */ _Call(){}
            /** @carbon */ Call__Twice(){}
        }`)), []);
});

test("literal imperative registrations carry native identity", () =>
{
    const findings = inspect(`import {exposure as be} from '#be'; /** Carbon: Native (native/Native.h:1) */ class Example {Call(){} /** @carbon */ Extra(){}}
        be.define({name:'Example'})(Example);`);
    assert.deepEqual(origin(findings), [ "Extra" ]);
});

test("create__ and Assign__ variants resolve to the constructor and operator= of the header", () =>
{
    assert.deepEqual(origin(inspect(`import {exposure as target} from '#be';
        @target.define('Native') class Example {
            /** @carbon */ static create__Move(){}
            /** @carbon */ Assign__Move(){}
            /** @carbon */ Invented(){}
        }`)), [ "Invented" ]);
});

test("methods declared on a Carbon base resolve, and a nested class is found by either spelling", () =>
{
    const facts = readCarbonReports([ report(header("Child", [], [ "Base" ]), header("Base", [ "Shared" ]), header("Outer.Inner", [ "Step" ])) ]);
    assert.deepEqual(origin(inspect(`import {exposure as target} from '#be';
        @target.define('Child') class Child { /** @carbon */ Shared(){} }`, "src/Child.js", facts)), []);
    assert.deepEqual(origin(inspect(`import {meta} from '#schema';
        /** Carbon: Outer::Inner (native/Outer.h:1) */ class Inner { /** @carbon */ Step(){} }
        meta.define('Outer::Inner')(Inner);`, "src/Inner.js", facts)), []);
});

test("a class @carbon tag makes its define name the Carbon class; without it the class is ours", () =>
{
    assert.deepEqual(origin(inspect(`import {meta} from '#schema';
        /** @carbon */ class Example { Call(){} /** @carbon */ Extra(){} }
        meta.define('Native')(Example);`)), [ "Extra" ]);
    assert.deepEqual(origin(inspect(`import {meta} from '#schema';
        /**
         * Unexposed.
         *
         * @carbon
         */
        @meta.define({ name: "Native" }) class Example { Call(){} /** @carbon */ Extra(){} }`)), [ "Extra" ]);
    assert.deepEqual(origin(inspect(`import {meta} from '#schema';
        class Example { Call(){} /** @carbon */ Extra(){} }
        meta.define('Native')(Example);`)), []);
});

test("a be.define bag names the Carbon class", () =>
{
    assert.deepEqual(origin(inspect(`import {exposure as be} from '#be';
        @be.define({ name: "Native", members: [] }) class Example { Call(){} /** @carbon */ Extra(){} }`)), [ "Extra" ]);
});

test("direct static and prototype metadata retain factory rename arguments", () =>
{
    const findings = inspect(`import {meta} from '#schema';
        /** @carbon */ class Example { /** @carbon */ static Call() {} /** @carbon */ Call() {} /** @carbon */ static renamed() {} }
        meta.define('Native')(Example);
        meta.renamed('Call')(Example, 'renamed');`);
    assert.deepEqual(origin(findings), []);
});

test("class donor comments give the same identity whatever the registration syntax", () =>
{
    const expected = origin(inspect(`import {blue} from '#schema';
        /** Carbon: Native (native/Native.h:1) */
        @blue.define('CjsAlias') class CjsAlias { Call(){} /** @carbon */ Extra(){} }`));
    assert.deepEqual(expected, [ "Extra" ]);
    for (const definition of [ "blue.define('CjsAlias')", "target.define('CjsAlias')" ])
    {
        assert.deepEqual(origin(inspect(`import {blue} from '#schema'; import {exposure as target} from '#be';
            /** Carbon: Native (native/Native.h:1) */
            @${definition} export class CjsAlias { Call(){} /** @carbon */ Extra(){} }`)), expected);
    }
});

test("baseline updates retire resolved findings but never absorb new ones", () =>
{
    const first = { rule: "carbon-origin-name", source: "src/A.js", class: "A", member: "Call", detail: "No match", line: 1 };
    const resolved = { ...first, member: "Resolved" };
    const fresh = { ...first, member: "New" };
    const baseline = { version: 1, fingerprints: [ findingFingerprint(first), findingFingerprint(resolved) ] };
    const result = shrinkBaseline([ { ...first, line: 100 }, fresh ], baseline);
    assert.deepEqual(result.fingerprints, [ findingFingerprint(first) ]);
    assert.equal(baseline.fingerprints.length, 2);
    assert.deepEqual(shrinkBaseline([], result).fingerprints, []);
});

test("a declared rename carries its baselined finding and nothing else", () =>
{
    const old = { rule: "carbon-origin-name", source: "src/A.js", class: "A", member: "#Call", detail: "No match" };
    const renamed = { ...old, member: "_Call" };
    const other = { ...old, member: "_Other" };
    const baseline = { version: 1, fingerprints: [ findingFingerprint(old) ] };
    const rename = [ { class: "A", from: "#Call", to: "_Call" } ];
    assert.deepEqual(shrinkBaseline([ renamed, other ], baseline, rename).fingerprints, [ findingFingerprint(renamed) ]);
    assert.deepEqual(shrinkBaseline([ renamed, other ], baseline).fingerprints, []);
    assert.deepEqual(shrinkBaseline([ renamed ], { version: 1, fingerprints: [] }, rename).fingerprints, []);
    assert.deepEqual(shrinkBaseline([ { ...renamed, class: "B" } ], baseline, rename).fingerprints, []);
});

test("application package roots are excluded before source or report access", () =>
{
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "decorator-scope-"));
    try
    {
        for (const name of [ "@carbonenginejs/graphene", "@carbonenginejs/tools-core", "@carbonenginejs/server" ])
        {
            fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name }));
            const result = run([ "--root", root ]);
            assert.equal(result.scope, "excluded"); assert.equal(result.total, 0);
        }
    }
    finally { fs.rmSync(root, { recursive: true }); }
});

test("with no carbon-blue report the audit skips", () =>
{
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "decorator-scope-"));
    try
    {
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "@carbonenginejs/runtime" }));
        assert.equal(run([ "--root", root, "--reports", path.join(root, "none") ]).scope, "skipped");
    }
    finally { fs.rmSync(root, { recursive: true }); }
});

const carbonAvailable = fs.existsSync(requireCarbonRoot());
const fieldFacts = readCarbonReports([ report(
    { name: "Child", bases: [ "EveSpaceObjectChild" ], blue: { exposures: [ { name: "Child" } ], properties: [
        { name: "partTag", macro: "MAP_PROPERTY_READONLY", getter: "GetPartTag" }, { name: "wide", macro: "MAP_PROPERTY_READONLY", getter: "GetWidth" } ], rows: [] } },
    header("EveSpaceObjectChild", [ "GetPartTag" ]),
    header("Tr2ImageRes", [ "GetWidth" ])) ]);

test("a class-level __Field property needs a trivial Carbon getter, found on a base when the member is inherited", { skip: !carbonAvailable }, () =>
{
    const audit = source => inspect(source, "src/Child.js", fieldFacts, { accessorBodies: true });
    const ok = audit(`import {exposure as be} from '#be'; @be.define('Child') @be.mapPropertyReadOnly__Field('partTag') class Child {}`);
    assert.equal(ok.some(f => f.rule === "property-field-body"), false);
    const refused = audit(`import {exposure as be} from '#be'; @be.define('Child') @be.mapPropertyReadOnly__Field('wide') class Child {}`);
    assert.ok(refused.some(f => f.rule === "property-field-body" && f.member === "wide"));
});

test("without Carbon's source the accessor check is not made", () =>
{
    const findings = inspect(`import {exposure as be} from '#be'; @be.define('Child') @be.mapPropertyReadOnly__Field('wide') class Child {}`, "src/Child.js", fieldFacts);
    assert.equal(findings.some(f => f.rule === "property-field-body"), false);
});
