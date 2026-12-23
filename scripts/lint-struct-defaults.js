import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { sourceIndex, baselineProblems } from "./lib/carbon-source-index.js";
import { requireCarbonRoot } from "./lib/carbon-root.js";
import { attributeKeys, compareDefaults, compareInitializers, constructorBodyAssignments, convertedInitializer, literalValue } from "./lib/carbon-header-shape.js";

/** The carbon-blue reports a class's constructor initialisers come from (their `defaults`), or CARBON_BLUE_REPORTS. */
const REPORTS = process.env.CARBON_BLUE_REPORTS
    ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "tools-core", "scripts", "carbon-blue", "reports");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const carbonRoot = requireCarbonRoot();
{
    const { sources, classes } = await sourceIndex(root, carbonRoot);
    const cppConstants = {};
    const jsConstants = {};
    // Resolve the sampler's enum values from BOTH current source declarations.
    const enumSource = await readFile(path.join(carbonRoot, "trinity/trinityal/Tr2RenderContextEnum.h"), "utf8");
    for (const match of enumSource.matchAll(/\b((?:TF_|TA_|CMP_)\w+)\s*=\s*(\d+)\s*[,}]/g)) cppConstants[`Tr2RenderContextEnum::${match[1]}`] = Number(match[2]);
    const states = parse(await readFile(path.join(root, "src/trinityal/consts/renderStates.js"), "utf8"), { sourceType: "module" });
    for (const node of states.program.body)
    {
        if (node.type !== "ExportNamedDeclaration" || !node.declaration || node.declaration.type !== "VariableDeclaration") continue;
        for (const declaration of node.declaration.declarations)
        {
            if (![ "CompareFunc", "TextureAddressMode", "TextureFilter" ].includes(declaration.id.name)) continue;
            for (const property of declaration.init.arguments[0].properties)
            {
                if (property.value.type === "NumericLiteral") jsConstants[`${declaration.id.name}.${property.key.name}`] = property.value.value;
            }
        }
    }
    // C++ float max is a language/library constant, not an assumed port value.
    cppConstants["std::numeric_limits<float>::max()"] = 3.4028234663852886e38;
    const sampler = await readFile(path.join(root, "src/trinityal/Tr2HalHelperStructures/Tr2SamplerDescription.js"), "utf8");
    const bound = sampler.match(/const SAMPLER_LOD_UNBOUNDED\s*=\s*([^;]+);/);
    if (bound) jsConstants.SAMPLER_LOD_UNBOUNDED = literalValue(bound[1]).value;
    const problems = new Map();
    const unchecked = [];
    let checked = 0;
    let structs = 0;
    for (const [ header, { types } ] of sources)
    {
        for (const type of types)
        {
            if (type.kind !== "struct") continue;
            for (const declaration of classes.get(type.qualifiedName) ?? [])
            {
                // Native identities and class `Carbon:` comments name a donor but
                // carry no AST node; there are no field initializers to compare.
                if (!declaration.node) continue;
                structs++;
                const result = compareDefaults(type, declaration.node, cppConstants, jsConstants);
                checked += result.checked.length;
                for (const mismatch of result.mismatches) problems.set(`${header}#${type.name}.${mismatch.split(":")[0]}`, `${declaration.file}: ${mismatch}`);
                for (const detail of result.unchecked) unchecked.push(`${header}:${type.line} ${type.name}: ${detail}`);
            }
        }
    }
    // Class members: Carbon's out-of-line constructor initialisers, which the carbon-blue reports record per class
    // (`defaults`: member, value, the .cpp line), against the JS class's field initializers; an assignment in the
    // constructor's body overrides its initialiser (Tr2SolidSet.cpp:16). A member's JS key follows its attribute row
    // where the exposed name differs (Tr2Sprite2dContainer_Blue.cpp:76-77). A struct is the header pass's above. The
    // reports also give every enum's members, so a default naming one resolves.
    const reportFiles = [ "latest.json", "trinity-root-latest.json" ].map(name => path.join(REPORTS, name)).filter(file => existsSync(file));
    let classPairs = 0, classChecked = 0, classUnchecked = 0;
    if (reportFiles.length)
    {
        const reports = reportFiles.map(file => JSON.parse(readFileSync(file, "utf8")));
        const constants = { ...cppConstants };
        for (const report of reports)
        {
            for (const item of report.enums ?? [])
            {
                const scope = (item.qualifiedName ?? item.name).split("::").slice(0, -1).join("::");
                for (const member of item.values ?? [])
                {
                    if (typeof member.value !== "number") continue;
                    constants[`${item.qualifiedName ?? item.name}::${member.name}`] = member.value;
                    if (scope) constants[`${scope}::${member.name}`] = member.value;
                }
            }
        }
        const seen = new Set();
        for (const report of reports)
        {
            for (const record of report.classes)
            {
                if (seen.has(record.name) || record.declarationKind === "struct" || !record.defaults) continue;
                const entries = Object.values(record.defaults);
                if (!entries.length) continue;
                seen.add(record.name);
                const memberTypes = new Map((record.fields ?? []).map(field => [ field.name, field.type ]));
                const cpp = path.join(carbonRoot, entries[0].source);
                const assigned = existsSync(cpp) ? constructorBodyAssignments(readFileSync(cpp, "utf8"), Math.max(...entries.map(entry => entry.line))) : new Map();
                const values = new Map([ ...entries.map(entry => [ entry.member, entry.value ]), ...assigned ]);
                const defaults = new Map([ ...values ].map(([ member, value ]) => [ member, convertedInitializer(value, memberTypes.get(member), constants) ]));
                const keys = attributeKeys(record.blue && Array.isArray(record.blue.rows) ? record.blue.rows : []);
                for (const declaration of classes.get(record.name) ?? [])
                {
                    if (!declaration.node) continue;
                    classPairs++;
                    const result = compareInitializers(defaults, [], declaration.node, constants, jsConstants, keys);
                    classChecked += result.checked.length;
                    classUnchecked += result.unchecked.length;
                    const at = entries[0].source;
                    for (const mismatch of result.mismatches) problems.set(`${at}#${record.name}.${mismatch.split(":")[0]}`, `${declaration.file}: ${mismatch}`);
                }
            }
        }
    }

    const passed = await baselineProblems(problems, path.join(root, "scripts/struct-defaults-baseline.json"), process.argv.includes("--write"));
    console.log(`Struct defaults: ${structs} cited struct/class pairs; ${checked} field initializer literals compared; ${problems.size} recorded mismatches; ${unchecked.length} unchecked items.`);
    console.log(reportFiles.length
        ? `Class defaults: ${classPairs} classes against their Carbon constructor initialisers (carbon-blue reports); ${classChecked} literals compared; ${classUnchecked} unchecked.`
        : `Class defaults: SKIPPED - no carbon-blue report in ${REPORTS}.`);
    console.log("Scope: inline field initializers and zero-argument inline constructor lists. Out-of-line/parameterized constructors, body assignments and unresolved expressions require review; they are NOT equality evidence.");
    if (process.argv.includes("--unchecked")) console.log(unchecked.join("\n"));
    process.exitCode = passed ? 0 : 1;
}
