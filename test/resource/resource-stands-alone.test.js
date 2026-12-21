// src/resource is to be a package of its own beside one of utils, maths and logging: every public entry of it loads, as
// source, with nothing else of the runtime. The utils package to be, global/utils, global/math and global/logging, loads
// with nothing but itself and its dependencies.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);

/** What resources may load: itself, the folders that become utils, its dependencies, and Blue's VARTYPE (CjsTableData). */
const ALLOWED = [ "src/resource/", "src/global/utils/", "src/global/math/", "src/global/logging/", "node_modules/", "src/blue/exposure/consts/index.js" ];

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

/** The folders that become utils. */
const UTILS = [ "src/global/utils/", "src/global/math/", "src/global/logging/" ];

test("every file of utils, maths and logging loads with nothing else of the runtime", () =>
{
  const files = UTILS.flatMap(folder => readdirSync(new URL(folder, root), { recursive: true })
    .filter(file => file.endsWith(".js"))
    .map(file => folder + file.replaceAll("\\", "/")));
  assert.ok(files.length > 45, `${files.length} files`);

  const loaded = loadedWith(files);
  assert.deepEqual(loaded.filter(file => ![ ...UTILS, "node_modules/" ].some(allowed => file.startsWith(allowed))), []);
});

test("the check sees an import of anything else", () =>
{
  assert.notDeepEqual(outside(loadedWith([ "src/trinityal/vertexElementType.js", "src/global/consts/effectPaths.js" ])), []);
});
