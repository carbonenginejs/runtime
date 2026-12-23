// Member types: every attribute row's declared type against the C++ member Carbon's row maps.
//
// WHAT IS COMPARED. Carbon's MAP_ATTRIBUTE takes its row's VARTYPE from the C++ member type
// (VarTypeForVariable, blueexposure/include/BlueTypeTraits.h:206-325, with the traits at :50-95), and a float
// array's element count from its size. Ours takes them from the field's `type.*` declaration (VarEntry.type and
// .length, declaredMemberType in blue/exposure/type.js). For each attribute row of a class whose exposure block the
// carbon-blue reports hold, this lint works out the VARTYPE Carbon's traits give the member's C++ type and compares
// it, and a float array's length, with the row on our class record.
//
// WHERE THE C++ TYPES COME FROM. The carbon-blue reports (tools-core/scripts/carbon-blue/reports, or
// CARBON_BLUE_REPORTS) record each class's members with their declared type, its bases and every enum. The record
// is read from npm/dist (or CJS_DIST), as lint-exposure-chains reads it. With no report or no build it SKIPS.
//
// WHAT IS NOT COMPARED: a row over an array element or a vector component (m_x[i], m_v.x), a row whose member is
// declared on no class the reports hold, and a C++ type the traits below do not resolve (a typedef the reports do
// not expand). Those are counted, not reported.
//
// Findings are a shrink-only baseline (member-type-baseline.json): a new one fails, and one that is fixed must be
// written out with --write. `--by-folder` prints the count of findings per source folder, `--unresolved` the C++ types
// not compared.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { baselineProblems } from "./lib/carbon-source-index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = process.env.CJS_DIST ? path.resolve(process.env.CJS_DIST) : path.join(root, "npm", "dist");
const REPORTS = process.env.CARBON_BLUE_REPORTS ?? path.resolve(root, "..", "tools-core", "scripts", "carbon-blue", "reports");
const REPORT_FILES = [ "latest.json", "trinity-root-latest.json" ];
const baselinePath = path.join(root, "scripts", "member-type-baseline.json");

/** Carbon's VARTYPE values (blueexposure/include/BlueTypes.h:216-262), by name. */
export const VARTYPE = {
    LONG: 1, FLOAT: 2, DOUBLE: 3, BOOL: 4, IROOT: 5, IROOTPTR: 6, CHARARRAY: 7, CSTRING: 8, INT64: 9, PYOBJECTPTR: 11,
    WCSTRING: 13, FLOATARRAY: 15, DOUBLEARRAY: 16, INTARRAY: 17, IROOTWEAKREF: 21, STDSTRING: 23, STDWSTRING: 24,
    BINARYBLOCK: 25, BYTE: 31, SHORT: 32, SCRIPTCALLBACK: 33, SHAREDSTRING: 34, SHAREDSTRINGW: 35, ULONG: 36, UINT64: 37
};
const VARTYPE_NAME = new Map(Object.entries(VARTYPE).map(([ name, value ]) => [ value, name ]));

/**
 * BLUE_DEFINE_TYPE_TRAIT's table (BlueTypeTraits.h:50-95), with an element count for a float, double or int array.
 * `int` is int32_t and `unsigned` uint32_t on the compilers Carbon builds with. size_t is uint64_t's type there: its
 * own INT64 trait is for Apple's clang only (:82-86).
 */
const TRAITS = new Map([
    [ "int64_t", { type: VARTYPE.INT64 } ], [ "uint64_t", { type: VARTYPE.UINT64 } ],
    [ "long", { type: VARTYPE.LONG } ], [ "int32_t", { type: VARTYPE.LONG } ], [ "int", { type: VARTYPE.LONG } ],
    [ "unsigned long", { type: VARTYPE.ULONG } ], [ "uint32_t", { type: VARTYPE.ULONG } ], [ "unsigned int", { type: VARTYPE.ULONG } ],
    [ "unsigned", { type: VARTYPE.ULONG } ],
    [ "short", { type: VARTYPE.SHORT } ], [ "unsigned short", { type: VARTYPE.SHORT } ], [ "int16_t", { type: VARTYPE.SHORT } ],
    [ "uint16_t", { type: VARTYPE.SHORT } ],
    [ "float", { type: VARTYPE.FLOAT } ], [ "double", { type: VARTYPE.DOUBLE } ], [ "bool", { type: VARTYPE.BOOL } ],
    [ "char", { type: VARTYPE.BYTE } ], [ "unsigned char", { type: VARTYPE.BYTE } ], [ "int8_t", { type: VARTYPE.BYTE } ],
    [ "uint8_t", { type: VARTYPE.BYTE } ],
    [ "Vector2", { type: VARTYPE.FLOATARRAY, length: 2 } ], [ "Vector2d", { type: VARTYPE.DOUBLEARRAY, length: 2 } ],
    [ "Vector3", { type: VARTYPE.FLOATARRAY, length: 3 } ], [ "Vector3d", { type: VARTYPE.DOUBLEARRAY, length: 3 } ],
    [ "Vector3i", { type: VARTYPE.INTARRAY, length: 3 } ], [ "Vector4", { type: VARTYPE.FLOATARRAY, length: 4 } ],
    [ "Vector4d", { type: VARTYPE.DOUBLEARRAY, length: 4 } ], [ "Matrix", { type: VARTYPE.FLOATARRAY, length: 16 } ],
    [ "Color", { type: VARTYPE.FLOATARRAY, length: 4 } ], [ "Quaternion", { type: VARTYPE.FLOATARRAY, length: 4 } ],
    [ "PyObject*", { type: VARTYPE.PYOBJECTPTR } ], [ "char*", { type: VARTYPE.CSTRING } ], [ "wchar_t*", { type: VARTYPE.WCSTRING } ],
    [ "std::string", { type: VARTYPE.STDSTRING } ], [ "std::wstring", { type: VARTYPE.STDWSTRING } ],
    [ "size_t", { type: VARTYPE.UINT64 } ], [ "ssize_t", { type: VARTYPE.INT64 } ],
    [ "BlueScriptCallback", { type: VARTYPE.SCRIPTCALLBACK } ], [ "BlueSharedString", { type: VARTYPE.SHAREDSTRING } ],
    [ "BlueSharedStringW", { type: VARTYPE.SHAREDSTRINGW } ],
    // Typedefs of the types above (Be::Time is int64_t, BlueTypes.h; DWORD is unsigned long).
    [ "Be::Time", { type: VARTYPE.INT64 } ], [ "DWORD", { type: VARTYPE.ULONG } ], [ "granny_real32", { type: VARTYPE.FLOAT } ]
]);

/** The template wrappers VarTypeForVariable gives a VARTYPE (BlueTypeTraits.h:266-312). */
const WRAPPERS = new Map([
    [ "RootParentLock", VARTYPE.IROOT ], [ "RootParentLockWR", VARTYPE.IROOT ], [ "RootRefLock", VARTYPE.IROOT ],
    [ "RootNoLock", VARTYPE.IROOT ], [ "RootNoLockWR", VARTYPE.IROOT ], [ "BlueBasicPtr", VARTYPE.IROOTPTR ],
    [ "BluePtr", VARTYPE.IROOTPTR ], [ "BlueWeakRef", VARTYPE.IROOTWEAKREF ],
    // Blue's containers derive from IRoot, so a member holding one by value is IROOT.
    [ "BlueList", VARTYPE.IROOT ], [ "BlueDict", VARTYPE.IROOT ], [ "BlueStructureList", VARTYPE.IROOT ]
]);

/**
 * The VARTYPE and float array length Carbon's traits give a C++ member type, or null when the traits below cannot
 * resolve it.
 *
 * @param {string} cppType The member's declared type, as the reports record it.
 * @param {{isBlueClass: (name: string) => boolean, isEnum: (name: string) => boolean}} names What the reports know.
 * @returns {{type: number, length?: number}|null} The trait, or null.
 */
export function carbonTrait(cppType, names)
{
    // CleanType: const and references go (BlueTypeTraits.h:316-320).
    const type = cppType.replace(/\bconst\b|\bvolatile\b|\bmutable\b|&/gu, "").replace(/\b(?:class|struct|enum)\s+/gu, "").replace(/\s+/gu, " ")
        .replace(/\s*\*\s*/gu, "*").replace(/\s*<\s*/gu, "<").replace(/\s*>\s*/gu, ">").trim();
    if (TRAITS.has(type)) return TRAITS.get(type);

    const template = /^([\w:]+)<(.+)>$/u.exec(type);
    if (template && WRAPPERS.has(template[1].split("::").pop())) return { type: WRAPPERS.get(template[1].split("::").pop()) };

    if (type.endsWith("*"))
    {
        const pointee = type.slice(0, -1);
        // A pointer to a Blue type is IROOTPTR (BlueTypeTraits.h:226-230); char* and the like are in the table.
        return names.isBlueClass(pointee) ? { type: VARTYPE.IROOTPTR } : null;
    }
    if (/\[\d+\]$/u.test(type)) return type.startsWith("char[") ? { type: VARTYPE.CHARARRAY } : null;

    // An enum is LONG (BlueTypeTraits.h:250-258).
    if (names.isEnum(type)) return { type: VARTYPE.LONG };
    // BLUE_DECLARE's XPtr is BluePtr<X>, its PX a RootParentLock<X>, BLUE_DECLARE_VECTOR's XVector a BlueList
    // (BlueTypes.h:573-597, BlueClass.h:252-274).
    const bare = type.split("::").pop();
    if (/Ptr$/u.test(bare) && names.isBlueClass(bare.slice(0, -3))) return { type: VARTYPE.IROOTPTR };
    if (/(?:VectorRO|Vector|Dict|StructureList)$/u.test(bare) && names.isBlueClass(bare.replace(/(?:VectorRO|Vector|Dict|StructureList)$/u, ""))) return { type: VARTYPE.IROOT };
    // PX locks whatever X is held by value: a Blue object or one of its list and dict typedefs.
    if (/^P[A-Z]/u.test(bare))
    {
        const held = carbonTrait(bare.slice(1), names);
        if (held !== null && held.type === VARTYPE.IROOT) return held;
    }
    // A Blue object held by value.
    if (names.isBlueClass(type)) return { type: VARTYPE.IROOT };
    return null;
}

/**
 * What the reports hold: each class's members by name, its bases, its exposure rows, and the enums.
 *
 * @param {object[]} reports The carbon-blue reports, first winning.
 * @returns {{classes: Map<string, {fields: Map<string, string>, bases: string[], rows: (object[]|null)}>, enums: Set<string>}}
 */
export function readReports(reports)
{
    const classes = new Map();
    const enums = new Set();
    for (const report of reports)
    {
        for (const record of report.classes)
        {
            if (!classes.has(record.name)) classes.set(record.name, { fields: new Map(), bases: [], rows: null });
            const entry = classes.get(record.name);
            for (const field of record.fields ?? []) if (!entry.fields.has(field.name)) entry.fields.set(field.name, field.type);
            for (const base of record.bases ?? []) if (!entry.bases.includes(base)) entry.bases.push(base);
            if (entry.rows === null && record.blue && record.blue.exposures && record.blue.exposures.length && Array.isArray(record.blue.rows))
                entry.rows = record.blue.rows;
        }
        for (const item of report.enums ?? [])
        {
            enums.add(item.name);
            if (item.qualifiedName) enums.add(item.qualifiedName);
        }
    }
    return { classes, enums };
}

/**
 * A member's C++ type: declared on the class or, depth first, on a base the reports hold.
 *
 * @param {Map<string, object>} classes From readReports.
 * @param {string} className The class.
 * @param {string} member The C++ member (`m_name`).
 * @param {Set<string>} [seen] Classes already walked.
 * @returns {string|null} Its type, or null.
 */
export function memberType(classes, className, member, seen = new Set())
{
    const entry = classes.get(className.split("<")[0]);
    if (entry === undefined || seen.has(className)) return null;
    seen.add(className);
    if (entry.fields.has(member)) return entry.fields.get(member);
    for (const base of entry.bases)
    {
        const found = memberType(classes, base, member, seen);
        if (found !== null) return found;
    }
    return null;
}

/**
 * The findings for one class: each attribute row whose VARTYPE, or float array length, differs from Carbon's.
 *
 * @param {string} className The class's registered (Carbon) name.
 * @param {object[]} entries Our record's own member rows (VarEntry: name, type, length).
 * @param {{classes: Map<string, object>, enums: Set<string>}} carbon From readReports.
 * @param {{compared: number, skipped: number, unresolved: number, unresolvedTypes?: Map<string, number>}} counts Tallied in place.
 * @returns {Array<{key: string, detail: string}>} The findings.
 */
export function compareClass(className, entries, carbon, counts)
{
    const record = carbon.classes.get(className);
    const findings = [];
    if (record === undefined || record.rows === null) return findings;
    const names = {
        isBlueClass: name => name === "IRoot" || carbon.classes.has(name.split("::").pop()),
        isEnum: name => carbon.enums.has(name) || carbon.enums.has(name.split("::").pop())
    };
    for (const row of record.rows)
    {
        if (row.kind !== "ATTR" || typeof row.member !== "string") continue;
        const entry = entries.find(item => item.name === row.name && item.role !== "property");
        if (entry === undefined) continue;
        // An array element or a vector component takes the element's type, which the reports do not record.
        if (!/^m_\w+$|^\w+$/u.test(row.member.trim()))
        {
            counts.skipped++;
            continue;
        }
        const cppType = memberType(carbon.classes, className, row.member.trim());
        const trait = cppType === null ? null : carbonTrait(cppType, names);
        if (trait === null)
        {
            counts.unresolved++;
            if (counts.unresolvedTypes) counts.unresolvedTypes.set(cppType ?? "(member on no class the reports hold)", (counts.unresolvedTypes.get(cppType ?? "(member on no class the reports hold)") ?? 0) + 1);
            continue;
        }
        counts.compared++;
        // A binary block is MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK's own VARTYPE, whatever the member holds.
        if (entry.type === VARTYPE.BINARYBLOCK) continue;
        const at = `${row.source}:${row.line}`;
        if (entry.type !== trait.type)
            findings.push({ key: `${className}#${row.name} type`, detail: `Carbon's ${row.member} is ${cppType} (${VARTYPE_NAME.get(trait.type)}, ${at}); ours is ${VARTYPE_NAME.get(entry.type) ?? entry.type}.` });
        else if (trait.length !== undefined && entry.length !== trait.length)
            findings.push({ key: `${className}#${row.name} length`, detail: `Carbon's ${row.member} is ${cppType}, ${trait.length} long (${at}); ours is ${entry.length} long.` });
    }
    return findings;
}

function walk(dir, files = [], test = name => name.endsWith(".js") && !/worker|\.min\.|bundle/iu.test(name))
{
    for (const entry of readdirSync(dir, { withFileTypes: true }))
    {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { if (entry.name !== "workers") walk(full, files, test); }
        else if (test(entry.name)) files.push(full);
    }
    return files;
}

/**
 * The source folder (its first two segments under src) of each class, by the name its define registers and by its
 * JS name, for --by-folder.
 *
 * @returns {Map<string, string>} Class name to folder.
 */
function sourceFolders()
{
    const folders = new Map();
    const src = path.join(root, "src");
    for (const file of walk(src, [], name => name.endsWith(".js")))
    {
        const folder = path.relative(src, path.dirname(file)).split(path.sep).slice(0, 2).join("/");
        const text = readFileSync(file, "utf8");
        for (const match of text.matchAll(/\b(?:be|meta)\.define\(\s*(?:[A-Za-z_$][\w$]*\s*,\s*)?\{\s*name:\s*"([^"]+)"/gu))
            if (!folders.has(match[1])) folders.set(match[1], folder);
        for (const match of text.matchAll(/^export class ([A-Za-z_$][\w$]*)/gmu)) if (!folders.has(match[1])) folders.set(match[1], folder);
    }
    return folders;
}

async function main()
{
    const reportFiles = REPORT_FILES.map(name => path.join(REPORTS, name)).filter(file => existsSync(file));
    if (!reportFiles.length)
    {
        console.log(`Member types: SKIPPED - no carbon-blue report in ${REPORTS}. Run the scan in tools-core (scripts/carbon-blue), or set CARBON_BLUE_REPORTS.`);
        return;
    }
    if (!existsSync(DIST))
    {
        console.log(`Member types: SKIPPED - no build at ${DIST}. Build npm/dist first, or set CJS_DIST.`);
        return;
    }
    const carbon = readReports(reportFiles.map(file => JSON.parse(readFileSync(file, "utf8"))));

    // Every module registers its classes on import; each class's module is noted for --by-folder.
    const load = file => import(pathToFileURL(path.join(DIST, file)).href);
    const { getClassRegistrations } = await load("blue/exposure/registry.js");
    const { ClassInfo } = await load("blue/exposure/ClassInfo.js");
    const { getRegisteredClassName } = await load("blue/exposure/className.js");
    const quiet = [ "warn", "info", "debug", "error", "log" ].map(name => [ name, console[name] ]);
    for (const [ name ] of quiet) console[name] = () => {};
    const failedImports = [];
    for (const file of walk(DIST).sort())
    {
        try { await import(pathToFileURL(file).href); }
        catch (error) { failedImports.push(`${path.relative(DIST, file)}: ${String(error.message).split("\n")[0]}`); }
    }
    for (const [ name, fn ] of quiet) console[name] = fn;
    const folders = process.argv.includes("--by-folder") ? sourceFolders() : new Map();

    const counts = { compared: 0, skipped: 0, unresolved: 0, unresolvedTypes: new Map() };
    const findings = new Map();
    const byFolder = new Map();
    for (const { type } of getClassRegistrations())
    {
        const name = getRegisteredClassName(type);
        if (!carbon.classes.has(name)) continue;
        const info = ClassInfo.exposeToBlue(type);
        const own = info.memberTable.filter(entry => entry.owner === info);
        for (const finding of compareClass(name, own, carbon, counts))
        {
            if (findings.has(finding.key)) continue;
            findings.set(finding.key, finding.detail);
            const folder = folders.get(name) ?? folders.get(type.name) ?? "?";
            byFolder.set(folder, (byFolder.get(folder) ?? 0) + 1);
        }
    }
    for (const line of failedImports) findings.set(`import failed: ${line}`, "the module could not be read");

    const passed = await baselineProblems(findings, baselinePath, process.argv.includes("--write"));
    console.log(`Member types: ${counts.compared} attribute rows compared with Carbon's C++ member types, ${findings.size} finding(s); ${counts.skipped} element or component rows and ${counts.unresolved} unresolved C++ types not compared.`);
    if (process.argv.includes("--unresolved"))
        for (const [ cppType, count ] of [ ...counts.unresolvedTypes ].sort((a, b) => b[1] - a[1])) console.log(`  unresolved ${count} ${cppType}`);
    if (process.argv.includes("--by-folder"))
        for (const [ folder, count ] of [ ...byFolder ].sort((a, b) => b[1] - a[1])) console.log(`  ${folder}: ${count}`);
    process.exitCode = passed ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
