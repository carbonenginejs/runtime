// Checks working files, staged blobs, or a proposed commit message without printing private text.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rules = [
    [ "private document reference", /(?:^|[^\w.-])\/?docs[\\/](?:internal|research|projects|architecture|specifications|standards|decisions)[\\/]/iu ],
    // The same folders named without their docs/ prefix; a path to code is a package folder (src/audio/internal).
    [ "private document reference", /(?:^|[^\w./-])(?:internal|research|projects|architecture|specifications|standards|decisions)\/(?![\w./-]*\.(?:m?js|cjs|ts)\b)[\w-]+/u ],
    [ "private repository reference", /carbonenginejs[\\/]private-docs\b/iu ],
    [ "agent workspace", /(?:^|[^\w.-])\.(?:agents|claude|codex)[\\/]/iu ],
    [ "machine path", /\b[A-Za-z]:[\\/](?:carbon|Users|ccpwgl|skindr|[\w-]*carbonenginejs)/iu ],
    // Lowercase forward-slash resource identifiers are valid; backslashes are filesystem paths.
    [ "restricted drive path", /\b(?:[Qq]:[\\/]|[Rr]:\\|[R]:\/)/u ],
    // A comment says why, not where it was decided. "The plan, or null" and a class that is a plan are not citations.
    [ "private plan citation", /\b[a-z][\w-]* plan,? (?:§|(?:steps?|layers?|items?|phases?|rules?|decisions?) \d|rules?:|\d+\.\d)|\((?!the |its |this )[a-z][\w-]*-[\w-]* plan\)/iu ],
    // "Rule 1" of a public page is stated there; a lower-case rule number in brackets points at a list a reader cannot see.
    [ "private rule or finding", /\((?:[a-z-]+ )?rule \d|\b(?:agent|skill|agent(?:-rules)|carbonenginejs) rule \d|\b[Ff]indings? \d/u ],
    [ "private decision citation", /\bbrief\s+decisions?\b|\bgap\s+list\s+[A-Z]\d|\brulings?\b/iu ]
];

/** Private page names that are also code vocabulary, so a bare use names the code: a transform type, an effect, a curve. */
const ALSO_CODE = new Set([ "detail-map-array", "dynamic-exposure", "ship-speed" ]);

/**
 * A rule for the private organization documentation's page names, read at run time from its checkout beside this
 * repository, so no name is kept here: a page's file name (`page.md`), or a hyphenated name used bare. Pages under
 * its `public/`, names this repository's own pages use, and ALSO_CODE are left out. Without the checkout there is no
 * rule.
 *
 * @returns {Array<[string, RegExp]>} The rule, or none.
 */
function privatePageRule()
{
    const docs = path.resolve(root, "..", "docs");
    if (!fs.existsSync(path.join(docs, ".git"))) return [];

    const list = cwd => execFileSync("git", [ "ls-files", "-z", "*.md" ], { cwd, maxBuffer: 64 * 1024 * 1024 })
        .toString("utf8").split("\0").filter(Boolean);
    const own = new Set(list(root).map(name => path.basename(name, ".md")));
    const names = new Set(list(docs).filter(page => !page.startsWith("public/")).map(page => path.basename(page, ".md")));
    const escape = name => name.replace(/[.*+?^${}()|[\]\\]/gu, "\\/** The text of a line that continues a comment, without the comment's own marks. */");
    const bare = [], filed = [];
    for (const name of names)
    {
        if (own.has(name) || ALSO_CODE.has(name)) continue;
        (name.includes("-") ? bare : filed).push(escape(name));
    }
    const parts = [];
    if (bare.length) parts.push(`(?<![\\w/.-])(?:${bare.join("|")})(?:\\.md)?(?![\\w-])`);
    if (filed.length) parts.push(`(?<![\\w/.-])(?:${filed.join("|")})\\.md\\b`);
    return parts.length ? [ [ "private page name", new RegExp(parts.join("|"), "u") ] ] : [];
}

/** The text of a line that continues a comment, without the comment's own marks. */
const COMMENT_LEAD = /^\s*(?:\/\/+|\*(?!\/)|#+)?\s*/u;

/** Run Git without a shell, preserving NUL-separated names and blob bytes. */
function git(args)
{
    return execFileSync("git", args, { cwd: root, maxBuffer: 128 * 1024 * 1024 });
}

/** Report only the location and rule; never echo the offending text. */
function scan(label, bytes)
{
    if (bytes.includes(0)) return 0;
    let count = 0;
    const lines = bytes.toString("utf8").split(/\r?\n/u);
    for (let i = 0; i < lines.length; i++)
    {
        // With the next line's text, so a citation that wraps is found, on the line where it starts.
        const next = i + 1 < lines.length ? lines[i + 1].replace(COMMENT_LEAD, "") : "";
        const line = lines[i].trimEnd(), text = `${line} ${next}`;
        for (const [kind, pattern] of rules)
        {
            const match = pattern.exec(text);
            if (match === null || match.index >= line.length) continue;
            console.error(`${JSON.stringify(label)}:${i + 1}: ${kind}`);
            count++;
        }
    }
    return count;
}

/** Check the selected Git view. Errors fail closed. */
function main()
{
    rules.push(...privatePageRule());
    const args = process.argv.slice(2);
    let hits = 0;
    let count = 0;
    if (args.length === 2 && args[0] === "--commit-msg")
    {
        hits = scan("commit message", fs.readFileSync(args[1]));
        count = 1;
    }
    else
    {
        if (args.length > 1 || (args.length && args[0] !== "--staged"))
        {
            throw new Error("Usage: lint-private-references.js [--staged | --commit-msg FILE]");
        }
        const staged = args[0] === "--staged";
        const names = git(staged
            ? ["diff", "--cached", "--name-only", "--diff-filter=ACMRT", "-z"]
            : ["ls-files", "-z"]).toString("utf8").split("\0").filter(Boolean);
        for (const name of names)
        {
            // These files name ignored infrastructure directories, not dependencies on them.
            if (name === ".gitignore" || name === ".npmignore") continue;
            hits += scan("path", Buffer.from(name));
            let bytes;
            if (staged) bytes = git(["show", `:${name}`]);
            else
            {
                const filename = path.join(root, name);
                let stat;
                try { stat = fs.lstatSync(filename); }
                catch (error)
                {
                    if (error.code === "ENOENT") continue;
                    throw error;
                }
                // Inspect a link's target text, never follow it into another filesystem.
                if (stat.isSymbolicLink()) bytes = Buffer.from(fs.readlinkSync(filename));
                else if (stat.isFile()) bytes = fs.readFileSync(filename);
                else continue;
            }
            hits += scan(name, bytes);
            count++;
        }
    }
    console.log(`Private-reference lint: ${count} inputs, ${hits} hit(s).`);
    process.exitCode = hits ? 1 : 0;
}

try { main(); }
catch
{
    console.error("Private-reference lint could not inspect all inputs; refusing to pass.");
    process.exitCode = 1;
}
