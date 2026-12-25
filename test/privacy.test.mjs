import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/lint-private-references.js");

test("privacy checks inspect staged bytes and messages while allowing resource identifiers", () =>
{
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "privacy-test-"));
    const run = (cmd, args, input) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", input });
    const git = (...args) =>
    {
        const result = run("git", args);
        assert.equal(result.status, 0, result.stderr);
        return result.stdout.trim();
    };
    const lint = (...args) => run(process.execPath, ["scripts/lint-private-references.js", ...args]);
    try
    {
        fs.mkdirSync(path.join(root, "scripts"));
        fs.copyFileSync(source, path.join(root, "scripts/lint-private-references.js"));
        fs.writeFileSync(path.join(root, "package.json"), '{"type":"module"}');
        git("init", "-q");
        git("config", "user.name", "Test");
        git("config", "user.email", "test@example.invalid");
        const file = path.join(root, "example.txt");
        const blocked = [
            "Q" + ":/private", "q" + ":/private", "Q" + ":\\private",
            "R" + ":/private", "r" + ":\\private",
            "docs/" + "inter" + "nal/example.md", "docs\\" + "projects\\example.md",
            "https://github.com/carbonenginejs/" + "private-docs/blob/main/example",
            ".claude" + "/notes", ".codex" + "/notes", ".agents" + "/notes",
            "// Drawn last (character " + "plan, layer 8c).", "// Refused (graph " + "plan § 5).", "// The forms (graph " + "plan 2.2): a list",
            "// It is left out (character " + "plan, Rules: Failure).", " * Left out (character " + "plan,\n * Rules: Failure).",
            "// Meeting anything else throws (graph " + "plan\n  // § 5 item 12).",
            "// The bake (layer 8 brief " + "decision 5)", "// The pick doors (gap " + "list R4)", "// Kept by a rul" + "ing",
            "// The output is returned (ru" + "le 11).", "// Read from the class (agent-" + "rules ru" + "le 8)", 'test("find' + 'ing 12: the count")',
            "// Refused for now (avatar-" + "shaders " + "plan)", "decided in inter" + "nal/decisions", "kept in internal/" + "notes.md"
        ];
        for (const value of blocked)
        {
            fs.writeFileSync(file, value);
            git("add", "example.txt");
            fs.writeFileSync(file, "clean working copy");
            const result = lint("--staged");
            assert.equal(result.status, 1, value);
            assert.ok(!result.stderr.includes(value), "diagnostics must not repeat private text");
            assert.match(result.stderr, /^"example\.txt":1: /u, "a citation that wraps is reported once, where it starts");
            assert.equal(result.stderr.trim().split("\n").length, 1, value);
            fs.writeFileSync(path.join(root, "message"), value);
            assert.equal(lint("--commit-msg", "message").status, 1, value);
        }
        fs.writeFileSync(file, 'resPath = "r' + ':/texture.dds"; translate("r' + ':/", "res:/");');
        git("add", "example.txt");
        assert.equal(lint("--staged").status, 0);
        // A plan that is an object, its layers, and a list of gaps are not citations.
        fs.writeFileSync(file, [
            "@param {CjsBlueTraversalPlan} plan The plan, or null.", "Null on a merged plan, whose plans answer.", "every plan layer, in order",
            "The binding plan, the layout and the stage's output.", "the gap list is what is left to write", "the plan\n * 5 items are walked",
            "parses to exactly its end (Rule 1)", "Rule 1 requires it", "recorded in the binding plan)", "(the pass-global plan)"
        ].join("\n"));
        git("add", "example.txt");
        assert.equal(lint("--staged").status, 0, lint("--staged").stderr);
        fs.writeFileSync(file, "Q" + ":/unstaged");
        assert.equal(lint("--staged").status, 0, "working copy must not replace staged input");
        assert.equal(lint().status, 1);
        fs.writeFileSync(path.join(root, "message"), "Handle r" + ":/ resource aliases");
        assert.equal(lint("--commit-msg", "message").status, 0);
        assert.equal(lint("--commit-msg", "missing").status, 1);
        fs.writeFileSync(file, "clean");
        git("add", "example.txt");
        git("commit", "-qm", "Initial fixture");
        // Stage only link-mode metadata and target bytes; never create or follow a link.
        const originalBlob = git("rev-parse", "HEAD:example.txt");
        const targetBlob = run("git", ["hash-object", "-w", "--stdin"], ".agents" + "/synthetic-note");
        assert.equal(targetBlob.status, 0, targetBlob.stderr);
        git("update-index", "--cacheinfo", "120000", targetBlob.stdout.trim(), "example.txt");
        assert.equal(git("diff", "--cached", "--name-status"), "T\texample.txt");
        const typeChange = lint("--staged");
        assert.equal(typeChange.status, 1, "type-changed index blobs must be inspected");
        assert.match(typeChange.stderr, /agent workspace/u);
        git("update-index", "--cacheinfo", "100644", originalBlob, "example.txt");
        git("rm", "example.txt");
        assert.equal(lint("--staged").status, 0);
        const scripts = path.dirname(source);
        fs.copyFileSync(path.join(scripts, "install-privacy-hooks.js"), path.join(root, "scripts/install-privacy-hooks.js"));
        fs.mkdirSync(path.join(root, "scripts/git-hooks"));
        for (const name of ["pre-commit", "commit-msg"])
        {
            fs.copyFileSync(path.join(scripts, "git-hooks", name), path.join(root, "scripts/git-hooks", name));
        }
        assert.equal(run(process.execPath, ["scripts/install-privacy-hooks.js"]).status, 0);
        fs.writeFileSync(file, "Q" + ":/private");
        git("add", "example.txt");
        assert.notEqual(run("git", ["commit", "-qm", "Safe message"]).status, 0);
        fs.writeFileSync(file, "clean new content");
        git("add", "example.txt");
        assert.notEqual(run("git", ["commit", "-qm", "Q" + ":/private"]).status, 0);
        git("commit", "-qm", "Handle r" + ":/ aliases");
    }
    finally
    {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test("with the private documentation checked out beside it, a page's name is a hit; its public pages and this repository's own are not", () =>
{
    const org = fs.mkdtempSync(path.join(os.tmpdir(), "privacy-pages-"));
    const docs = path.join(org, "docs"), pkg = path.join(org, "pkg");
    const git = (cwd, ...args) => assert.equal(spawnSync("git", args, { cwd, encoding: "utf8" }).status, 0, args.join(" "));
    const lint = (...args) => spawnSync(process.execPath, [ "scripts/lint-private-references.js", ...args ], { cwd: pkg, encoding: "utf8" });
    try
    {
        for (const [ dir, files ] of [
            [ docs, { ["inter" + "nal/decisions/hidden" + "-page.md"]: "x", "plain.md": "x", "public/open-page.md": "x", "shared-name.md": "x", "dotted-v1.2.md": "x" } ],
            [ pkg, { ["docs/" + "shared-name.md"]: "x", "package.json": '{"type":"module"}' } ]
        ])
        {
            for (const [ name, text ] of Object.entries(files))
            {
                fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
                fs.writeFileSync(path.join(dir, name), text);
            }
            git(dir, "init", "-q");
            git(dir, "add", ".");
        }
        fs.mkdirSync(path.join(pkg, "scripts"));
        fs.copyFileSync(source, path.join(pkg, "scripts/lint-private-references.js"));

        const message = path.join(pkg, "message");
        for (const [ text, hit ] of [
            [ "// Kept (hidden" + "-page: the reason).", true ],
            [ "// See plain" + ".md for why.", true ],
            [ "// Mentions plain text and a hidden page.", false ],
            [ "// See open" + "-page for why.", false ],
            [ "// See shared" + "-name for why.", false ],
            // A page name holding a regex character matches only itself.
            [ "// See dotted" + "-v1.2 for why.", true ],
            [ "// See dotted" + "-v1x2 for why.", false ]
        ])
        {
            fs.writeFileSync(message, text);
            const result = lint("--commit-msg", "message");
            assert.equal(result.status, hit ? 1 : 0, text);
            if (hit) assert.match(result.stderr, /private page name/u);
        }
    }
    finally
    {
        fs.rmSync(org, { recursive: true, force: true });
    }
});
