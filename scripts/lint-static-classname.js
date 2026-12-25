// Fails on a `static className` the baseline does not hold, and on a baseline entry whose declaration has gone, so
// the count only falls. A class exposed to the graph takes its name from its define (`CJS_CLASS_NAME`), a resource
// class needs none, a format's name is its CjsFormat ID, and a class never exposed to the graph declares no name.
//
//   node scripts/lint-static-classname.js            check against scripts/static-classname-baseline.json
//   node scripts/lint-static-classname.js --write    record today's declarations (only after removing some)
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { baselineProblems, filesUnder } from "./lib/carbon-source-index.js";
import { isUnshippedSource } from "./lib/unshipped-source.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Every `static className` declared on a class in one module.
 *
 * @param {string} source The module's text.
 * @param {string} file Its path, for parse errors.
 * @returns {string[]} The names of the classes that declare one.
 */
export function staticClassNames(source, file)
{
    const ast = parse(source, { sourceType: "module", plugins: [ "decorators" ], sourceFilename: file });
    const found = [];
    const visit = node =>
    {
        if (!node || typeof node.type !== "string") return;
        if ((node.type === "ClassDeclaration" || node.type === "ClassExpression") && node.body)
        {
            for (const member of node.body.body)
            {
                const named = member.key && !member.computed && (member.key.name === "className" || member.key.value === "className");
                if (member.static && named && (member.type === "ClassProperty" || member.type === "ClassMethod"))
                    found.push(node.id ? node.id.name : "(anonymous class)");
            }
        }
        for (const value of Object.values(node))
        {
            if (Array.isArray(value)) for (const child of value) visit(child);
            else if (value && typeof value === "object" && typeof value.type === "string") visit(value);
        }
    };
    visit(ast.program);
    return found;
}

async function main()
{
    const findings = new Map();
    for (const file of await filesUnder(path.join(root, "src"), [ ".js" ]))
    {
        const relative = path.relative(root, file).replaceAll("\\", "/");
        if (isUnshippedSource(relative)) continue;
        const source = await readFile(file, "utf8");
        if (!source.includes("className")) continue;
        for (const name of staticClassNames(source, file))
            findings.set(`${relative}#${name}`, "declares static className; its name belongs in its define, or it needs none");
    }
    const passed = await baselineProblems(findings, path.join(root, "scripts/static-classname-baseline.json"), process.argv.includes("--write"));
    console.log(`Static className: ${findings.size} declaration(s).`);
    if (!passed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
