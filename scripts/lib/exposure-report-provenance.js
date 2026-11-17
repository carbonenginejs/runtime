import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const scans = [
    { config: "default.json", report: "latest.json", markdown: "latest.md" },
    { config: "trinity-root.json", report: "trinity-root-latest.json", markdown: "trinity-root-latest.md" }
];
const extensions = new Set([ ".h", ".hpp", ".cpp" ]);
const digest = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const portable = value => value.split(path.sep).join("/");

function inside(root, target)
{
    const relative = path.relative(root, target);
    return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function head(root)
{
    return execFileSync("git", [ `--git-dir=${path.join(root, ".git")}`, `--work-tree=${root}`, "rev-parse", "HEAD" ],
        { encoding: "utf8", windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } }).trim();
}

function repositoryAbove(directory, carbonRoot, repositories)
{
    for (let current = directory; inside(carbonRoot, current); current = path.dirname(current))
    {
        if (fs.existsSync(path.join(current, ".git")))
        {
            repositories.add(current);
            return;
        }
        if (current === carbonRoot) break;
    }
    throw new Error(`No donor git repository for ${directory}`);
}

/** Hash the scanner's input filenames and bytes, including optional macro-argument sources. */
function snapshot(toolsRoot, carbonRoot)
{
    const scanner = path.join(toolsRoot, "scripts/carbon-blue/convert.cjs");
    const files = new Set(), repositories = new Set(), configs = [];
    for (const scan of scans)
    {
        const file = path.join(toolsRoot, "scripts/carbon-blue/config", scan.config);
        const config = readJson(file);
        if (!Array.isArray(config.families)) throw new Error(`Missing families: ${file}`);
        const families = config.families.filter(family => family.enabled !== false);
        if (!families.length) throw new Error(`No enabled families: ${file}`);
        configs.push({ file: portable(path.relative(toolsRoot, file)), sha256: digest(file), families });
        for (const family of families)
        {
            if (typeof family.root !== "string") throw new Error(`Missing family root: ${file}`);
            const root = path.resolve(carbonRoot, family.root);
            if (!inside(carbonRoot, root)) throw new Error(`Family outside donor root: ${root}`);
            repositoryAbove(root, carbonRoot, repositories);
            const excluded = (family.exclude ?? []).map(folder => path.resolve(root, folder));
            const walk = directory =>
            {
                if (excluded.some(folder => inside(folder, directory))) return;
                if (fs.existsSync(path.join(directory, ".git"))) repositories.add(directory);
                for (const entry of fs.readdirSync(directory, { withFileTypes: true }))
                {
                    const target = path.join(directory, entry.name);
                    if (entry.isDirectory()) walk(target);
                    else if (extensions.has(path.extname(entry.name).toLowerCase())) files.add(target);
                }
            };
            walk(root);
        }
    }
    return {
        scanner: { file: portable(path.relative(toolsRoot, scanner)), sha256: digest(scanner) },
        toolsHead: head(toolsRoot),
        configs,
        donors: [ ...repositories ].sort().map(root => ({ root: portable(path.relative(carbonRoot, root)) || ".", head: head(root) })),
        inputs: [ ...files ].sort().map(file => ({ file: portable(path.relative(carbonRoot, file)), sha256: digest(file) }))
    };
}

function validateReport(report, file, carbonRoot, families)
{
    if (!report || !Array.isArray(report.classes) || !Array.isArray(report.families)
        || !Array.isArray(report.stalls) || !Array.isArray(report.warnings) || !Array.isArray(report.exposureDrops)
        || !report.summary || !Number.isFinite(Date.parse(report.generatedAt)))
        throw new Error(`Incomplete scanner report: ${file}`);
    if (path.resolve(report.carbonRoot) !== carbonRoot) throw new Error(`Wrong donor root: ${file}`);
    if (report.stalls.length || report.summary.stalls !== 0) throw new Error(`Scanner stalls: ${file}`);
    let droppedCount = 0;
    for (const group of report.exposureDrops)
    {
        if (!group || typeof group.source !== "string" || !group.source || !Array.isArray(group.dropped))
            throw new Error(`Malformed exposure drops: ${file}`);
        for (const drop of group.dropped)
        {
            // BlueRegistration.h:226-230 registers these as module functions, not class members.
            if (!drop || ![ "MAP_FUNCTION", "MAP_FUNCTION_AND_WRAP" ].includes(drop.macro)
                || drop.reason !== "module function outside an exposure block"
                || !Number.isSafeInteger(drop.line) || drop.line < 1 || typeof drop.name !== "string" || !drop.name)
                throw new Error(`Unqualified exposure drop: ${group.source} in ${file}`);
            droppedCount++;
        }
    }
    const { exposureMacroCalls, exposureRowsCaptured, exposureCallsDropped } = report.summary;
    if (![ exposureMacroCalls, exposureRowsCaptured, exposureCallsDropped ].every(value => Number.isSafeInteger(value) && value >= 0)
        || exposureCallsDropped !== droppedCount || exposureMacroCalls !== exposureRowsCaptured + exposureCallsDropped)
        throw new Error(`Exposure row accounting mismatch: ${file}`);
    const expected = families.map(family => family.name).sort();
    const actual = report.families.map(family => family.name).sort();
    if (!equal(expected, actual) || report.summary.families !== expected.length)
        throw new Error(`Incomplete family coverage: ${file}`);
    if (!report.summary.files || !report.summary.classes) throw new Error(`Empty scan: ${file}`);
    for (const record of report.classes)
        if (record.blue?.exposures?.length && !Array.isArray(record.blue.rows))
            throw new Error(`Missing exposure rows for ${record.name}: ${file}`);
}

/** Refresh both existing scanner reports into a new or empty directory; never emit runtime/schema code. */
export function refreshReports({ toolsRoot, carbonRoot, reportRoot })
{
    toolsRoot = path.resolve(toolsRoot);
    carbonRoot = path.resolve(carbonRoot);
    reportRoot = path.resolve(reportRoot);
    fs.mkdirSync(reportRoot, { recursive: true });
    if (fs.readdirSync(reportRoot).length) throw new Error(`Report directory must be empty: ${reportRoot}`);
    const before = snapshot(toolsRoot, carbonRoot);
    const commands = [];
    for (const scan of scans)
    {
        const args = [ path.join(toolsRoot, before.scanner.file), "--config",
            path.join(toolsRoot, "scripts/carbon-blue/config", scan.config), "--carbon-root", carbonRoot,
            "--fail-on-stall", "--report", path.join(reportRoot, scan.report),
            "--markdown-report", path.join(reportRoot, scan.markdown) ];
        commands.push({ executable: process.execPath, args, cwd: toolsRoot });
        execFileSync(process.execPath, args, { cwd: toolsRoot, encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    }
    const after = snapshot(toolsRoot, carbonRoot);
    if (!equal(before, after)) throw new Error("Scanner inputs or donor revisions changed during refresh.");
    const reports = scans.map(scan => readJson(path.join(reportRoot, scan.report)));
    reports.forEach((report, index) => validateReport(report, scans[index].report, carbonRoot, before.configs[index].families));
    const provenance = {
        version: 1, generatedAt: new Date().toISOString(), toolsRoot, carbonRoot,
        commands, before, after, donors: before.donors,
        reportHashes: Object.fromEntries(scans.map(scan => [ scan.report, digest(path.join(reportRoot, scan.report)) ])),
        reports: reports.map((report, index) => ({
            file: scans[index].report, sha256: digest(path.join(reportRoot, scans[index].report)),
            generatedAt: report.generatedAt, summary: report.summary, stalls: report.stalls,
            warnings: report.warnings, exposureDrops: report.exposureDrops
        }))
    };
    // Published last: a failed/partial refresh never qualifies as current.
    fs.writeFileSync(path.join(reportRoot, "provenance.json"), JSON.stringify(provenance, null, 2) + "\n", { flag: "wx" });
    return { reports, provenance };
}

/** Load only reports whose scanner, configuration, donor filenames/bytes/revisions and outputs remain unchanged. */
export function loadQualifiedReports(reportRoot)
{
    reportRoot = path.resolve(reportRoot);
    const provenance = readJson(path.join(reportRoot, "provenance.json"));
    if (provenance.version !== 1 || !Array.isArray(provenance.reports) || provenance.reports.length !== scans.length
        || !provenance.before || !equal(provenance.before, provenance.after)
        || !equal(provenance.donors, provenance.before.donors) || !provenance.reportHashes)
        throw new Error("Invalid exposure report provenance.");
    const current = snapshot(provenance.toolsRoot, provenance.carbonRoot);
    if (!equal(current, provenance.before)) throw new Error("Stale exposure reports: scanner inputs or donor revisions changed.");
    const reports = scans.map((scan, index) =>
    {
        const file = path.join(reportRoot, scan.report), recorded = provenance.reports[index];
        if (recorded.file !== scan.report || provenance.reportHashes[scan.report] !== recorded.sha256 || digest(file) !== recorded.sha256) throw new Error(`Report hash mismatch: ${scan.report}`);
        const report = readJson(file);
        validateReport(report, scan.report, provenance.carbonRoot, current.configs[index].families);
        return report;
    });
    return { reports, provenance };
}
