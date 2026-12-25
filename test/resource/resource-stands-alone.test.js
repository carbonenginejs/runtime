// src/resource is to be a package of its own: every public entry of it loads, as source, with nothing else of the
// runtime but global/math, the maths it takes until its own cutover to the maths library. global/math loads with
// nothing but itself and its dependencies.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);

/** What resources may load: itself, the maths it takes for now, and its dependencies. */
const ALLOWED = [ "src/resource/", "src/global/math/", "node_modules/" ];

/**
 * Imports source files in a process of their own and lists every package file they load.
 *
 * @param {string[]} files Files, relative to the package.
 * @returns {string[]} The loaded files, relative to the package.
 */
function loadedWith(files)
{
  const hook = `export async function load(url, context, next) {
    if (url.startsWith("file:")) process._rawDebug("LOADED " + url);
    return next(url, context);
  }`;
  const source = `import { register } from "node:module";
    register(${JSON.stringify("data:text/javascript," + encodeURIComponent(hook))});
    for (const file of ${JSON.stringify(files.map(file => new URL(file, root).href))}) await import(file);`;
  const result = spawnSync(process.execPath, [ "--input-type=module", "--eval", source ], { cwd: fileURLToPath(root), encoding: "utf8", maxBuffer: 1 << 26 });

  assert.equal(result.status, 0, result.stderr.replace(/^LOADED .*\n/gmu, ""));
  return [ ...result.stderr.matchAll(/^LOADED (.*)$/gmu) ].map(match => match[1].trim().slice(root.href.length));
}

const outside = files => files.filter(file => !ALLOWED.some(allowed => file.startsWith(allowed)));

test("every public entry of src/resource loads without the rest of the runtime", () =>
{
  const { exports } = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  const entries = [ ...new Set(Object.values(exports).filter(file => typeof file === "string" && file.startsWith("./src/resource/") && !file.includes("*"))) ];
  assert.ok(entries.length > 45, `${entries.length} entries`);

  const loaded = loadedWith(entries);
  assert.ok(loaded.length > 300, `${loaded.length} files loaded`);
  assert.deepEqual(outside(loaded), []);
});

/** The maths resources takes until its cutover. */
const MATH = [ "src/global/math/" ];

test("every file of global/math loads with nothing else of the runtime", () =>
{
  const files = MATH.flatMap(folder => readdirSync(new URL(folder, root), { recursive: true })
    .filter(file => file.endsWith(".js"))
    .map(file => folder + file.replaceAll("\\", "/")));
  assert.ok(files.length > 20, `${files.length} files`);

  const loaded = loadedWith(files);
  assert.deepEqual(loaded.filter(file => ![ ...MATH, "node_modules/" ].some(allowed => file.startsWith(allowed))), []);
});

/** The files that are not MIT, whose terms format-notices and THIRD-PARTY-NOTICES.md carry. */
const NOT_MIT = [
  "src/resource/formats/gr2/core/oodle1.js",
  "src/resource/formats/wem/core/wemToOgg.js",
  "src/resource/formats/wem/core/codebookLibrary.js",
  "src/resource/formats/wem/core/bitStream.js",
  "src/resource/formats/wem/core/packedCodebooksAotuv603.js",
  "src/resource/formats/opentype/core/HintMap.js",
  "src/resource/formats/opentype/core/freetypeMetrics.js",
  "src/resource/shader/compiler/core/MD5.js",
  "src/resource/shader/compiler/core/lemon/"
];

/** The one runtime module that names them: CjsLibrary's configuration, which injects them into the IO hubs. */
const INJECTOR = "src/core/configuration.js";

/** Every module a source file names in an import, export-from or dynamic import, resolved within the package. */
function importsOf(file, aliases)
{
  const source = readFileSync(new URL(file, root), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
  const specifiers = [ ...source.matchAll(/(?:^|[;\s])(?:import|export)\s[^;"'`]*?from\s*["']([^"']+)["']|(?:^|[;\s])import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/gmu) ]
    .map(match => match[1] ?? match[2] ?? match[3]);
  const resolved = [];
  for (const specifier of specifiers)
  {
    if (specifier.startsWith("."))
    {
      resolved.push(new URL(specifier, new URL(file, root)).href.slice(root.href.length));
      continue;
    }
    if (!specifier.startsWith("#")) continue;
    let target = null, best = -1;
    for (const [ key, value ] of Object.entries(aliases))
    {
      const star = key.indexOf("*");
      if (star < 0 ? key === specifier : specifier.startsWith(key.slice(0, star)) && specifier.endsWith(key.slice(star + 1)) && star > best)
      {
        best = star < 0 ? Infinity : star;
        target = star < 0 ? value : value.replace("*", specifier.slice(star, specifier.length - (key.length - star - 1)));
      }
    }
    if (target !== null) resolved.push(target.replace(/^\.\//u, ""));
  }
  return resolved.filter(path => path.endsWith(".js"));
}

test("no runtime file outside resources reaches a file that is not MIT, but CjsLibrary's configuration", () =>
{
  const { imports: aliases } = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  const notMit = file => NOT_MIT.some(path => file.startsWith(path));
  const files = readdirSync(new URL("src/", root), { recursive: true })
    .map(file => "src/" + file.replaceAll("\\", "/"))
    .filter(file => file.endsWith(".js") && !file.startsWith("src/resource/") && file !== INJECTOR);
  assert.ok(files.length > 1000, `${files.length} files`);

  // A runtime file's imports are followed through resources, where a reader may reach a file that is not MIT.
  const reachedFrom = file =>
  {
    const reached = [], seen = new Set(), pending = importsOf(file, aliases).filter(path => path.startsWith("src/resource/"));
    while (pending.length)
    {
      const next = pending.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      if (notMit(next)) reached.push(next);
      else for (const path of importsOf(next, aliases)) if (path.startsWith("src/resource/")) pending.push(path);
    }
    return reached;
  };
  assert.deepEqual(files.flatMap(file => reachedFrom(file).map(path => `${file} -> ${path}`)), []);

  // The check sees them: CjsLibrary's configuration reaches the Granny decompressor, ww2ogg and FreeType's hinter.
  const injected = reachedFrom(INJECTOR);
  for (const path of [ "src/resource/formats/gr2/core/oodle1.js", "src/resource/formats/wem/core/wemToOgg.js", "src/resource/formats/opentype/core/HintMap.js" ])
    assert.ok(injected.includes(path), `${INJECTOR} reaches ${path}`);
});

test("the check sees an import of anything else", () =>
{
  assert.notDeepEqual(outside(loadedWith([ "src/trinityal/vertexElementType.js", "src/global/consts/effectPaths.js" ])), []);
});
