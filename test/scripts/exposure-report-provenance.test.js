import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { refreshReports, loadQualifiedReports } from "../../scripts/lib/exposure-report-provenance.js";

function fixture(t)
{
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "exposure-provenance-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const toolsRoot = path.join(root, "tools"), carbonRoot = path.join(root, "donor"), reportRoot = path.join(root, "reports");
    const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
    const git = (cwd, args) => execFileSync("git", [ "-C", cwd, ...args ], { windowsHide: true, stdio: "pipe" });
    for (const directory of [ toolsRoot, carbonRoot ])
    {
        fs.mkdirSync(directory, { recursive: true });
        git(directory, [ "init" ]);
        git(directory, [ "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--allow-empty", "-m", "fixture" ]);
    }
    const configRoot = path.join(toolsRoot, "scripts/carbon-blue/config");
    for (const name of [ "default.json", "trinity-root.json" ])
        write(path.join(configRoot, name), JSON.stringify({ families: [ { name: "tiny", root: "source", exclude: [ "excluded" ] } ] }));
    const input = path.join(carbonRoot, "source/Class.h");
    write(input, "class Class {};\n");
    const scanner = path.join(toolsRoot, "scripts/carbon-blue/convert.cjs");
    write(scanner, `const fs = require("node:fs");
const value = name => process.argv[process.argv.indexOf(name) + 1];
const config = JSON.parse(fs.readFileSync(value("--config"), "utf8"));
const report = { carbonRoot: value("--carbon-root"), generatedAt: new Date().toISOString(),
 summary: { families: 1, files: 1, classes: 1, stalls: 0, exposureMacroCalls: 0, exposureRowsCaptured: 0, exposureCallsDropped: 0 }, families: config.families,
 classes: [{name: "Class", blue: {exposures: [{}], rows: []}}], stalls: [], warnings: [], exposureDrops: [] };
fs.writeFileSync(value("--report"), JSON.stringify(report));
fs.writeFileSync(value("--markdown-report"), "fixture");
`);
    return { toolsRoot, carbonRoot, reportRoot, input, scanner, write, root };
}

test("refresh qualifies both reports, pins inputs and rejects a nonempty destination", t =>
{
    const f = fixture(t);
    const result = refreshReports(f);
    assert.equal(result.reports.length, 2);
    assert.equal(result.provenance.commands.length, 2);
    assert.ok(result.provenance.commands.every(command => command.args.includes("--fail-on-stall")));
    assert.equal(loadQualifiedReports(f.reportRoot).reports.length, 2);
    assert.throws(() => refreshReports(f), /must be empty/);
});

for (const [ name, change ] of [
    [ "changed donor bytes", f => fs.appendFileSync(f.input, "// dirty\n") ],
    [ "new donor filename", f => f.write(path.join(f.carbonRoot, "source/New.cpp"), "// new\n") ],
    [ "deleted donor filename", f => fs.unlinkSync(f.input) ],
    [ "changed scanner", f => fs.appendFileSync(f.scanner, "// scanner\n") ],
    [ "changed config", f => fs.appendFileSync(path.join(f.toolsRoot, "scripts/carbon-blue/config/default.json"), "\n") ],
    [ "changed report", f => fs.appendFileSync(path.join(f.reportRoot, "latest.json"), "\n") ],
    [ "missing report", f => fs.unlinkSync(path.join(f.reportRoot, "trinity-root-latest.json")) ]
]) test(`load rejects ${name}`, t =>
{
    const f = fixture(t);
    refreshReports(f);
    change(f);
    assert.throws(() => loadQualifiedReports(f.reportRoot));
});

test("excluded files do not stale reports; already dirty donor inputs are qualified by content", t =>
{
    const f = fixture(t);
    fs.appendFileSync(f.input, "// uncommitted\n");
    refreshReports(f);
    f.write(path.join(f.carbonRoot, "source/excluded/Ignore.h"), "ignored");
    assert.equal(loadQualifiedReports(f.reportRoot).reports.length, 2);
});

test("a scanner changing input during refresh publishes no provenance", t =>
{
    const f = fixture(t);
    fs.appendFileSync(f.scanner, `\nfs.appendFileSync(require("node:path").join(value("--carbon-root"), "source/Class.h"), "changed");\n`);
    assert.throws(() => refreshReports(f), /changed during refresh/);
    assert.equal(fs.existsSync(path.join(f.reportRoot, "provenance.json")), false);
});

for (const [ name, addition ] of [
    [ "stalls", `report.stalls.push({type:"unreadable"}); report.summary.stalls=1;` ],
    [ "missing family", `report.families=[];` ],
    [ "missing exposure rows", `delete report.classes[0].blue.rows;` ],
    [ "invalid JSON", `fs.writeFileSync(value("--report"), "{");` ]
]) test(`refresh refuses ${name}`, t =>
{
    const f = fixture(t);
    const script = fs.readFileSync(f.scanner, "utf8");
    fs.writeFileSync(f.scanner, name === "invalid JSON" ? script + addition : script.replace('fs.writeFileSync(value("--report")', addition + '\nfs.writeFileSync(value("--report")'));
    assert.throws(() => refreshReports(f));
    assert.equal(fs.existsSync(path.join(f.reportRoot, "provenance.json")), false);
});


function alterReportScanner(f, addition)
{
    const script = fs.readFileSync(f.scanner, "utf8");
    fs.writeFileSync(f.scanner, script.replace('fs.writeFileSync(value("--report")', addition + '\nfs.writeFileSync(value("--report")'));
}

for (const macro of [ "MAP_FUNCTION", "MAP_FUNCTION_AND_WRAP" ]) test(`qualifies documented module drop ${macro}`, t =>
{
    const f = fixture(t);
    alterReportScanner(f, `report.exposureDrops = [{source:"source/Class.cpp", dropped:[{macro:${JSON.stringify(macro)},line:1,reason:"module function outside an exposure block",name:"freeFunction"}]}]; report.summary.exposureMacroCalls=1; report.summary.exposureCallsDropped=1;`);
    refreshReports(f);
    assert.equal(loadQualifiedReports(f.reportRoot).reports[0].summary.exposureCallsDropped, 1);
});

for (const [ label, addition ] of [
    [ "member drop", `report.exposureDrops=[{source:"source/Class.cpp",dropped:[{macro:"MAP_ATTRIBUTE",line:1,reason:"module function outside an exposure block",name:"field"}]}]; report.summary.exposureMacroCalls=1; report.summary.exposureCallsDropped=1;` ],
    [ "unknown reason", `report.exposureDrops=[{source:"source/Class.cpp",dropped:[{macro:"MAP_FUNCTION",line:1,reason:"unknown macro",name:"f"}]}]; report.summary.exposureMacroCalls=1; report.summary.exposureCallsDropped=1;` ],
    [ "mismatched drop count", `report.summary.exposureMacroCalls=1; report.summary.exposureCallsDropped=1;` ],
    [ "unaccounted macro", `report.summary.exposureMacroCalls=1;` ],
    [ "malformed drop group", `report.exposureDrops=[{}];` ],
    [ "missing counts", `delete report.summary.exposureMacroCalls;` ]
]) test(`rejects ${label}`, t =>
{
    const f = fixture(t);
    alterReportScanner(f, addition);
    assert.throws(() => refreshReports(f), /exposure drop|row accounting/i);
    assert.equal(fs.existsSync(path.join(f.reportRoot, "provenance.json")), false);
});

test("load rejects a mismatched public report hash identity", t =>
{
    const f = fixture(t);
    refreshReports(f);
    const file = path.join(f.reportRoot, "provenance.json");
    const provenance = JSON.parse(fs.readFileSync(file, "utf8"));
    provenance.reportHashes["latest.json"] = "wrong";
    fs.writeFileSync(file, JSON.stringify(provenance));
    assert.throws(() => loadQualifiedReports(f.reportRoot), /hash mismatch/);
});
