// Exposure chains: every registered class that extends another registered class
// declares the class its exposure chains to, and a Carbon class chains where
// Carbon's does.
//
// WHY. Readers, writers, the Copier, getValues/setValues and the graph compile
// walk the exposure chain, as Carbon's FindEntry, writer and Copier walk
// ClassInfo::mParentClassInfo. Nothing walks `extends` for exposure. A class
// with no chain of its own answers with its nearest ancestor's
// (`exposureChainTo`), so a missing declaration skips a level silently: the
// rows of the class it extends stop being read.
//
// WHAT FAILS, per registered class:
// - ours (meta.define) with a registered JS ancestor: no chain of its own, or a
//   chain to anything but the registered class it extends. When that ancestor
//   is an interface, the bag's `interfaces` must list it instead, and a chain to
//   the interface does not stand in for that: Carbon's actions MAP_INTERFACE(
//   ITr2ControllerAction ) and chain to nothing (Tr2ActionPython_Blue.cpp:12-17),
//   as `extends` carries nothing and the bag does. An interface is a class
//   registered as one (meta.interface, be.interface), or IRoot, the one
//   implicit interface: EXPOSURE_BEGIN pushes IRoot itself into every class's
//   table (BlueExposureMacrosPython.h:31-42), and nothing chains to it;
// - a class Carbon never exposes (a @carbon class in src with no EXPOSURE_BEGIN
//   in Carbon's sources) is skipped: Carbon gives it no ClassInfo and maps no
//   interface, so there is no chain and no listing to follow. BlueRttiType
//   (BlueClasses.cpp:72) is a plain struct over IBlueRtti with no exposure
//   block; asking its bag to list IBlueRtti would invent a MAP_INTERFACE. A
//   @carbon class Carbon does expose is checked as above;
// - Carbon's (be.define), with or without a registered ancestor: a chain that
//   differs from the EXPOSURE_CHAINTO, or EXPOSURE_END(), that closes its
//   EXPOSURE_BEGIN in Carbon's sources, or no EXPOSURE_BEGIN for it at all.
//   IRoot alone is exempt, as above.
// An interface has no exposure block of its own and is not checked, and a class
// with no registered ancestor that is ours is a chain root. The generic
// EXPOSURE_BEGIN_IMP blocks (BlueDict.h, BlueListUtil.h, BlueStructureList.h)
// name no class and are not read. A block a macro writes for its first
// parameter (SOF_PARAM_EXPOSE_TO_BLUE, SOCKET_PARAM_EXPOSE_TO_BLUE) is read at
// each call of that macro. A class retired from Carbon is checked against the
// block in the donor commit its file cites (RETIRED_BLOCKS).
//
// Classes are read from a build of npm/dist, which this needs, and Carbon's
// exposure blocks from CARBON_ROOT, which must be set. There is no baseline:
// every finding fails.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { requireCarbonRoot } from "./lib/carbon-root.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(root, "npm", "dist");
const SRC = path.join(root, "src");

/** The one implicit interface: EXPOSURE_BEGIN pushes it into every class's table (BlueExposureMacrosPython.h:31-42). */
const IROOT = "IRoot";

/** Blocks of classes retired from Carbon that we still port, read from the donor commit their files cite. */
const RETIRED_BLOCKS = new Map([
    [ "Tr2InteriorCell", { chainTo: null, at: "trinity 24d033fa~1 Interior/Tr2InteriorCell_Blue.cpp:12" } ],
    [ "Tr2InteriorStatic", { chainTo: null, at: "trinity 24d033fa~1 Interior/Tr2InteriorStatic_Blue.cpp:59" } ],
    [ "Tr2InteriorFlare", { chainTo: null, at: "trinity 71329945~1 Interior/Tr2InteriorFlare_Blue.cpp:10" } ],
    [ "Tr2InteriorFlareData", { chainTo: null, at: "trinity 71329945~1 Interior/Tr2InteriorFlareData_Blue.cpp:9" } ],
    [ "Tr2InteriorParticleObject", { chainTo: null, at: "trinity 71329945~1 Interior/Tr2InteriorParticleObject_Blue.cpp:15" } ],
]);

/**
 * Every file under dir whose name passes the test, skipping the directories named in skip.
 *
 * @param {string} dir Directory to walk.
 * @param {(name: string) => boolean} test File name test.
 * @param {Set<string>} skip Directory names to leave out.
 * @param {string[]} [files=[]] Accumulator.
 * @returns {string[]} Absolute paths, unsorted.
 */
function walk(dir, test, skip, files = [])
{
    for (const entry of readdirSync(dir, { withFileTypes: true }))
    {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { if (!skip.has(entry.name)) walk(full, test, skip, files); }
        else if (test(entry.name)) files.push(full);
    }
    return files;
}

/**
 * Carbon's exposure blocks, from every .cpp, .h and .inl: each EXPOSURE_BEGIN( Name, ... ) with the chain
 * its closing macro names, EXPOSURE_CHAINTO( Parent ) or EXPOSURE_END() (blueexposure/include/BlueExposureMacros.h:128-138).
 *
 * @param {string} carbonRoot The Carbon checkout.
 * @returns {Map<string, {chainTo: string|null, at: string}>} By class name.
 */
export function readCarbonChains(carbonRoot)
{
    const blocks = new Map();
    const token = /\bEXPOSURE_(BEGIN|CHAINTO|END)\s*\(\s*([A-Za-z_][\w:]*)?/gu;
    const files = walk(carbonRoot, name => /\.(cpp|h|inl)$/u.test(name), new Set([ ".git", "vendor", "node_modules" ]))
        .sort()
        .map(file => ({ at: path.relative(carbonRoot, file).replace(/\\/gu, "/"), text: readFileSync(file, "utf8") }))
        .filter(({ text }) => text.includes("EXPOSURE_"));

    // A macro that writes a whole block for the class its first parameter names
    // (SOF_PARAM_EXPOSE_TO_BLUE, EveSOFData_Blue2.cpp:20-31): its name, with the chain its body closes on.
    const wrappers = new Map();
    const definition = /^[ \t]*#[ \t]*define[ \t]+(\w+)\(\s*(\w+)[^)]*\)((?:.*\\\r?\n)*.*)$/gmu;
    for (const { text } of files)
    {
        for (const [ , macro, parameter, body ] of text.matchAll(definition))
        {
            const tokens = [ ...body.matchAll(token) ];
            if (tokens.length < 2 || tokens[0][1] !== "BEGIN" || tokens[0][2] !== parameter) continue;
            const close = tokens[1];
            if (close[1] !== "BEGIN") wrappers.set(macro, close[1] === "CHAINTO" ? close[2] : null);
        }
    }
    const call = wrappers.size ? new RegExp(`\\b(${[ ...wrappers.keys() ].join("|")})\\s*\\(\\s*([A-Za-z_]\\w*)`, "gu") : null;

    for (const file of files)
    {
        // The macro definitions themselves are not blocks.
        const text = file.text.replace(/^[ \t]*#[ \t]*define\b(?:.*\\\r?\n)*.*$/gmu, "");
        const lineOf = index => text.slice(0, index).split("\n").length;
        let open = null;
        for (const match of text.matchAll(token))
        {
            if (match[1] === "BEGIN") open = { name: match[2], at: `${file.at}:${lineOf(match.index)}` };
            else if (open)
            {
                blocks.set(open.name, { chainTo: match[1] === "CHAINTO" ? match[2] : null, at: open.at });
                open = null;
            }
        }
        if (call) for (const match of text.matchAll(call)) blocks.set(match[2], { chainTo: wrappers.get(match[1]), at: `${file.at}:${lineOf(match.index)}` });
    }
    return blocks;
}

/**
 * The names of the classes under src whose doc block carries a @carbon tag.
 *
 * @returns {Set<string>} Class names.
 */
function carbonTaggedClasses()
{
    const names = new Set();
    for (const file of walk(SRC, name => name.endsWith(".js"), new Set([ "node_modules" ])))
    {
        const text = readFileSync(file, "utf8");
        for (const match of text.matchAll(/\/\*\*((?:(?!\*\/)[\s\S])*?)\*\/[ \t]*\r?\n[ \t]*export\s+(?:default\s+)?class\s+(\w+)/gu))
            if (/^[ \t]*\*[ \t]*@carbon\b/mu.test(match[1])) names.add(match[2]);
    }
    return names;
}

/**
 * The findings for every registered class. Exported so a check can register a class of its own first.
 *
 * @param {Map<string, {chainTo: string|null, at: string}>} carbon Carbon's chains, from readCarbonChains.
 * @returns {Promise<string[]>} One line per finding.
 */
export async function check(carbon)
{
    // Every module registers its classes on import; their log output is not this lint's.
    const quiet = [ "warn", "info", "debug", "error" ].map(name => [ name, console[name] ]);
    for (const [ name ] of quiet) console[name] = () => {};
    const failedImports = [];
    for (const file of walk(DIST, name => name.endsWith(".js") && !/worker|\.min\.|bundle/iu.test(name), new Set([ "workers" ])).sort())
    {
        try { await import(pathToFileURL(file).href); }
        catch (error) { failedImports.push(`${path.relative(DIST, file)}: ${String(error.message).split("\n")[0]}`); }
    }
    for (const [ name, fn ] of quiet) console[name] = fn;

    const load = file => import(pathToFileURL(path.join(DIST, file)).href);
    const { getRegisteredClassName } = await load("global/blueexposure/className.js");
    const { ClassInfo } = await load("global/blueexposure/ClassInfo.js");
    const { getClassRegistrations } = await load("global/blueexposure/registry.js");
    const { exposureChainTo, hasOwnInterfaceTable, ownMappedInterfaces } = await load("blue/compose/interface.js");

    const tagged = carbonTaggedClasses();
    const findings = failedImports.map(line => `import failed: ${line}`);
    for (const { type } of getClassRegistrations())
    {
        let parent = Object.getPrototypeOf(type);
        while (typeof parent === "function" && parent !== Function.prototype && !getRegisteredClassName(parent)) parent = Object.getPrototypeOf(parent);
        const hasParent = typeof parent === "function" && parent !== Function.prototype;

        const name = getRegisteredClassName(type);
        const info = ClassInfo.getData(type);
        if (info.interface) continue;
        const own = hasOwnInterfaceTable(type) ? exposureChainTo(type) : null;
        const ownName = own ? getRegisteredClassName(own) : null;
        if (info.blue)
        {
            // IRoot is the one implicit interface (BlueExposureMacrosPython.h:31-42): it has no block.
            if (name === IROOT) continue;
            const block = carbon.get(name) ?? RETIRED_BLOCKS.get(name);
            if (!block) findings.push(`${name}: a Carbon class with no EXPOSURE_BEGIN in Carbon's sources.`);
            else if (block.chainTo !== ownName)
                findings.push(`${name}: chains to ${ownName ?? "nothing"}; Carbon's ${block.chainTo ? `EXPOSURE_CHAINTO( ${block.chainTo} )` : "EXPOSURE_END()"} at ${block.at}.`);
            continue;
        }
        if (!hasParent) continue;
        // Carbon exposes nothing for it: no chain and no interface listing to follow.
        if (tagged.has(type.name) && !carbon.has(name) && !RETIRED_BLOCKS.has(name)) continue;
        const parentName = getRegisteredClassName(parent);
        if (parentName === IROOT || ClassInfo.getData(parent).interface)
        {
            if (!hasOwnInterfaceTable(type) || !ownMappedInterfaces(type).has(parent))
                findings.push(`${name}: extends the interface ${parentName} and its bag's interfaces do not list it.`);
            continue;
        }
        if (!own) findings.push(`${name}: extends ${parentName} and declares no exposure chain.`);
        else if (own !== parent) findings.push(`${name}: extends ${parentName} but chains to ${ownName}.`);
    }
    return findings.sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    const findings = await check(readCarbonChains(requireCarbonRoot()));
    for (const line of findings) console.error(line);
    console.log(findings.length ? `\n${findings.length} exposure chain finding(s).` : "Every exposure chain matches.");
    process.exit(findings.length ? 1 : 0);
}
