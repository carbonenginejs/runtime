import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync, traverse } from "@babel/core";
import { rewriteModuleUrls, usesModuleUrl } from "../../scripts/lib/bundle-module-urls.js";
import { isUnshippedSource } from "../../scripts/lib/unshipped-source.js";

// carbonenginejs.min.js bundles the per-file tree, so a module's
// `import.meta.url` reads the bundle's URL. Default worker entries, callback
// modules and format worker declarations are all built from it, and build-min
// once missed three of them because it rewrote a hand list of files. This
// finds every `import.meta.url` in shipped source and checks that build-min's
// rewrite turns each into its module's own URL, without running the build:
// dist mirrors src (rollup `preserveModulesRoot: "src"`).

const runtime = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const src = path.join(runtime, "src");
const BUNDLE = "https://cdn.example/runtime/dist/carbonenginejs.min.js";

/** Every shipped source file under `dir`. */
function* sourceFiles(dir)
{
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }))
  {
    const file = path.join(dir, entry.name);
    if (isUnshippedSource(file)) continue;
    if (entry.isDirectory()) yield* sourceFiles(file);
    else if (/\.m?js$/u.test(entry.name)) yield file;
  }
}

/** Parses a module as the bundle's rewrite does. */
const parseModule = code => parseSync(code, {
  babelrc: false, configFile: false, sourceType: "module",
  parserOpts: { plugins: [ [ "decorators", { version: "2023-11" } ] ] }
});

/** Whether an AST node is `import.meta.url`. */
const isModuleUrl = node => node.type === "MemberExpression" && !node.computed
  && node.object.type === "MetaProperty" && node.object.meta.name === "import" && node.object.property.name === "meta"
  && node.property.type === "Identifier" && node.property.name === "url";

/** The `import.meta.url` sites of a module, with what each one is used for. */
function moduleUrlSites(code)
{
  const sites = [];
  traverse(parseModule(code), {
    MemberExpression(p)
    {
      if (!isModuleUrl(p.node)) return;
      const parent = p.parent;
      if (parent.type === "NewExpression" && parent.callee.name === "URL")
      {
        const spec = parent.arguments.length === 2 && parent.arguments[0].type === "StringLiteral" ? parent.arguments[0].value : null;
        sites.push({ use: parent.arguments.length === 1 ? "self" : "relative", spec });
      }
      else if (parent.type === "ObjectProperty" && parent.key.name === "module") sites.push({ use: "worker declaration", spec: null });
      else sites.push({ use: "other", spec: null });
    }
  });
  return sites;
}

/** Shipped modules that use their own URL, by path relative to src. */
const modules = [];
for (const file of sourceFiles(src))
{
  const code = fs.readFileSync(file, "utf8");
  if (!code.includes("import.meta")) continue;
  const sites = moduleUrlSites(code);
  if (sites.length) modules.push({ file, relative: path.relative(src, file).replaceAll("\\", "/"), code, sites });
}

test("the worker entries the bundle once missed are among the modules found", () =>
{
  const found = new Set(modules.map(module => module.relative));
  for (const expected of [
    "blue/worker/CjsResManWorkerLoader.js",
    "blue/services/BlueCallbackMan.js",
    "resource/codecs/bcn/carbon/dxtCompressionAsync.js",
    "resource/imageio/imageDecodeCallbacks.js",
    "resource/formats/dds/CjsDdsFormat.js",
    "resource/formats/gr2/CjsGr2Format.js",
    "resource/formats/fsd/CjsFsdFormat.js",
    "resource/formats/sqlite/CjsSqliteFormat.js",
    "resource/formats/jsonl/CjsJsonlFormat.js"
  ])
  {
    assert.ok(found.has(expected), `${expected} uses its module URL`);
  }
});

test("build-min selects every module that uses its own URL, and rewrites each use", async () =>
{
  const buildMin = fs.readFileSync(path.join(runtime, "scripts", "build-min.js"), "utf8");
  assert.match(buildMin, /from "\.\/lib\/bundle-module-urls\.js"/u, "build-min uses the rewrite tested here");

  for (const module of modules)
  {
    assert.equal(usesModuleUrl(module.code), true, `${module.relative} is selected`);
    const result = await rewriteModuleUrls(module.code, module.file, src);
    assert.equal(result.relative, `./${module.relative}`);
    assert.equal(result.count, module.sites.length, `${module.relative}: every import.meta.url is rewritten`);

    // What remains is the bundle's URL, only as the base of this module's own.
    let remaining = 0;
    traverse(parseModule(result.code), {
      MemberExpression(p)
      {
        if (!isModuleUrl(p.node)) return;
        ++remaining;
        const rebuilt = p.parent;
        assert.equal(rebuilt.type, "NewExpression", `${module.relative}: bundle URL is only a base`);
        assert.equal(rebuilt.arguments[0].value, `./${module.relative}`);
        assert.equal(p.parentPath.parent.property.name, "href");
      }
    });
    assert.equal(remaining, module.sites.length);
  }
});

test("each default worker or callback module URL resolves, from the bundle, to its file in the per-file tree", () =>
{
  const bundleDir = new URL("./", BUNDLE).href;
  let relativeSites = 0;
  for (const module of modules)
  {
    // The module's own URL as the rewrite rebuilds it from the bundle's.
    const own = new URL(`./${module.relative}`, BUNDLE).href;
    assert.equal(own, bundleDir + module.relative);

    for (const site of module.sites)
    {
      assert.notEqual(site.use, "other", `${module.relative}: an import.meta.url use this test does not know`);
      if (site.use !== "relative") continue;
      assert.ok(site.spec, `${module.relative}: a relative worker URL is a string literal`);
      ++relativeSites;
      const target = new URL(site.spec, own).href;
      assert.ok(target.startsWith(bundleDir), `${module.relative}: ${site.spec} stays inside dist`);
      const targetFile = path.join(src, target.slice(bundleDir.length));
      assert.ok(fs.existsSync(targetFile), `${module.relative}: ${site.spec} names a shipped file`);
    }
  }
  assert.ok(relativeSites >= 3, "the default resource worker, callback-manager worker and DXT callback module");
});
