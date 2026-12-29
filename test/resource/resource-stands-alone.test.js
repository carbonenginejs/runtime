// The resources package stands apart from the runtime: what the runtime imports of it loads nothing of the runtime,
// and one runtime module alone reaches its files that are not MIT.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const PACKAGE = "@carbonenginejs/resources";
const PACKAGE_ROOT = `node_modules/${PACKAGE}/`;
const runtime = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const resources = JSON.parse(readFileSync(new URL(`${PACKAGE_ROOT}package.json`, root), "utf8"));

/**
 * Imports modules in a process of their own and lists every file they load.
 *
 * @param {string[]} specifiers Package specifiers, or files relative to the runtime.
 * @returns {string[]} The loaded files, relative to the runtime.
 */
function loadedWith(specifiers)
{
  const hook = `export async function load(url, context, next) {
    if (url.startsWith("file:")) process._rawDebug("LOADED " + url);
    return next(url, context);
  }`;
  const targets = specifiers.map(specifier => specifier.startsWith(PACKAGE) ? specifier : new URL(specifier, root).href);
  const source = `import { register } from "node:module";
    register(${JSON.stringify("data:text/javascript," + encodeURIComponent(hook))});
    for (const target of ${JSON.stringify(targets)}) await import(target);`;
  const result = spawnSync(process.execPath, [ "--input-type=module", "--eval", source ], { cwd: fileURLToPath(root), encoding: "utf8", maxBuffer: 1 << 26 });

  assert.equal(result.status, 0, result.stderr.replace(/^LOADED .*\n/gmu, ""));
  return [ ...result.stderr.matchAll(/^LOADED (.*)$/gmu) ].map(match => match[1].trim().slice(root.href.length));
}

const outside = files => files.filter(file => !file.startsWith("node_modules/"));

test("what the runtime imports of the package loads without the runtime", () =>
{
  const targets = [ ...new Set(Object.values(runtime.imports).filter(target => target.startsWith(PACKAGE) && !target.includes("*"))) ];
  assert.ok(targets.length > 15, `${targets.length} entries`);

  const loaded = loadedWith(targets);
  assert.ok(loaded.length > 300, `${loaded.length} files loaded`);
  assert.deepEqual(outside(loaded), []);
});

test("the check sees a file of the runtime", () =>
{
  assert.notDeepEqual(outside(loadedWith([ "src/trinityal/vertexElementType.js", "src/global/consts/effectPaths.js" ])), []);
});

/** The package's files that are not MIT, whose terms its format-notices and THIRD-PARTY-NOTICES.md carry. */
const NOT_MIT = [
  "src/formats/gr2/core/oodle1.js",
  "src/formats/wem/core/wemToOgg.js",
  "src/formats/wem/core/codebookLibrary.js",
  "src/formats/wem/core/bitStream.js",
  "src/formats/wem/core/packedCodebooksAotuv603.js",
  "src/formats/opentype/core/HintMap.js",
  "src/formats/opentype/core/freetypeMetrics.js",
  "src/shader/compiler/core/MD5.js",
  "src/shader/compiler/core/lemon/"
].map(file => PACKAGE_ROOT + file);

/** The one runtime module that names them: CjsLibrary's configuration, which injects them into the IO hubs. */
const INJECTOR = "src/core/configuration.js";

/** The target a package.json map gives a key, a `*` filled in; null where no entry matches. */
function mapped(map, name)
{
  let target = null, best = -1;
  for (const [ key, value ] of Object.entries(map))
  {
    if (typeof value !== "string") continue;
    const star = key.indexOf("*");
    if (star < 0 ? key === name : name.startsWith(key.slice(0, star)) && name.endsWith(key.slice(star + 1)) && star > best)
    {
      best = star < 0 ? Infinity : star;
      target = star < 0 ? value : value.replace("*", name.slice(star, name.length - (key.length - star - 1)));
    }
  }
  return target;
}

/** The package file one of its specifiers names, relative to the runtime. */
function packageFile(specifier)
{
  const target = mapped(resources.exports, `.${specifier.slice(PACKAGE.length)}`);
  return target === null ? null : PACKAGE_ROOT + target.slice(2);
}

const importsCache = new Map();

/** Every module a file names in an import, export-from or dynamic import, as a file relative to the runtime. */
function importsOf(file)
{
  if (importsCache.has(file)) return importsCache.get(file);
  const inPackage = file.startsWith(PACKAGE_ROOT);
  const scope = inPackage ? PACKAGE_ROOT : "";
  const aliases = inPackage ? resources.imports : runtime.imports;
  const source = readFileSync(new URL(file, root), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
  const specifiers = [ ...source.matchAll(/(?:^|[;\s])(?:import|export)\s[^;"'`]*?from\s*["']([^"']+)["']|(?:^|[;\s])import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/gmu) ]
    .map(match => match[1] ?? match[2] ?? match[3]);
  const resolved = [];
  for (const specifier of specifiers)
  {
    if (specifier.startsWith(".")) resolved.push(new URL(specifier, new URL(file, root)).href.slice(root.href.length));
    else
    {
      const target = specifier.startsWith("#") ? mapped(aliases, specifier) : specifier;
      if (target === null) continue;
      if (target.startsWith("./")) resolved.push(scope + target.slice(2));
      else if (target.startsWith(PACKAGE)) resolved.push(packageFile(target));
    }
  }
  const files = resolved.filter(path => path !== null && path.endsWith(".js"));
  importsCache.set(file, files);
  return files;
}

test("no runtime file reaches a package file that is not MIT, but CjsLibrary's configuration", () =>
{
  const notMit = file => NOT_MIT.some(path => file.startsWith(path));
  const files = readdirSync(new URL("src/", root), { recursive: true })
    .map(file => "src/" + file.replaceAll("\\", "/"))
    .filter(file => file.endsWith(".js") && file !== INJECTOR);
  assert.ok(files.length > 1000, `${files.length} files`);

  // A runtime file's imports are followed through the package, where a reader may reach a file that is not MIT.
  const reachedFrom = file =>
  {
    const reached = [], seen = new Set(), pending = importsOf(file).filter(path => path.startsWith(PACKAGE_ROOT));
    while (pending.length)
    {
      const next = pending.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      if (notMit(next)) reached.push(next);
      else for (const path of importsOf(next)) if (path.startsWith(PACKAGE_ROOT)) pending.push(path);
    }
    return reached;
  };
  assert.deepEqual(files.flatMap(file => reachedFrom(file).map(path => `${file} -> ${path}`)), []);

  // The check sees them: CjsLibrary's configuration reaches the Granny decompressor, ww2ogg and FreeType's hinter.
  const injected = reachedFrom(INJECTOR);
  for (const path of [ "src/formats/gr2/core/oodle1.js", "src/formats/wem/core/wemToOgg.js", "src/formats/opentype/core/HintMap.js" ])
    assert.ok(injected.includes(PACKAGE_ROOT + path), `${INJECTOR} reaches ${path}`);
});
