import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { matchingImportEntry } from "../../scripts/layering.js";

// The formats, codecs, ImageIO and the shader compiler are the @carbonenginejs/resources package. The runtime
// holds none of their source, and its modules reach them only through the "#" imports package.json maps to that
// package's exported subpaths.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SOURCE = join(ROOT, "src");
const PACKAGE = "@carbonenginejs/resources";
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const resources = JSON.parse(readFileSync(join(ROOT, "node_modules", PACKAGE, "package.json"), "utf8"));

const IMPORT = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s*["']([^"']+)["']/gu;

/** Whether the package exports a specifier of its own, such as `@carbonenginejs/resources/formats/gr2`. */
function isExported(specifier)
{
  const subpath = `.${specifier.slice(PACKAGE.length)}`;
  if (Object.hasOwn(resources.exports, subpath)) return true;
  return Object.keys(resources.exports).some(key =>
  {
    const star = key.indexOf("*");
    return star !== -1 && subpath.startsWith(key.slice(0, star)) && subpath.endsWith(key.slice(star + 1))
      && subpath.length > key.length - 1;
  });
}

const isPackageSpecifier = specifier => specifier === PACKAGE || specifier.startsWith(`${PACKAGE}/`);

/** The imports of package.json that name the package. */
const packageImports = Object.entries(manifest.imports).filter(([ , target ]) => isPackageSpecifier(target));

test("the runtime holds no resource source and exports none", () =>
{
  assert.equal(existsSync(join(SOURCE, "resource")), false, "src/resource is gone");
  for (const [ subpath, target ] of Object.entries(manifest.exports))
  {
    assert.ok(!/^\.\/(?:resource(?:\/|$)|imageio$|shadercompiler$)/u.test(subpath), `${subpath} is no export of the runtime`);
    assert.ok(typeof target !== "string" || !target.startsWith("./src/resource/"), `${subpath} names no resource source`);
  }
});

test("every resource import of package.json names an exported subpath of the package", () =>
{
  assert.equal(packageImports.length, 22);
  for (const [ key, target ] of packageImports)
  {
    assert.match(key, /^#(?:resource|imageio|geometryio|audioio|fontio)(?:\/|$)/u);
    if (!target.includes("*")) assert.ok(isExported(target), `${key} -> ${target} is exported`);
  }
  // No other import reaches into the package's files.
  for (const [ key, target ] of Object.entries(manifest.imports))
  {
    if (!isPackageSpecifier(target)) assert.ok(target.startsWith("./src/") && !target.startsWith("./src/resource/"), `${key} -> ${target}`);
  }
});

test("source reaches the package only through those imports", () =>
{
  const files = readdirSync(SOURCE, { recursive: true })
    .filter(file => file.endsWith(".js"))
    .map(file => join(SOURCE, file));
  assert.ok(files.length > 1000, `${files.length} files`);

  const failures = [];
  let reached = 0;
  for (const file of files)
  {
    const shown = relative(ROOT, file).split(sep).join("/");
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT))
    {
      const specifier = match[1] || match[2] || match[3];
      if (specifier.startsWith("#"))
      {
        const entry = matchingImportEntry(specifier, manifest.imports);
        if (entry === null || !isPackageSpecifier(entry[1])) continue;
        reached += 1;
        const target = entry[1].replace("*", entry[2]);
        if (!isExported(target)) failures.push(`${shown}: ${specifier} -> ${target} is not exported by the package`);
      }
      else if (isPackageSpecifier(specifier)) failures.push(`${shown}: imports ${specifier}; use its "#" import`);
      else if (specifier.startsWith(".") && !resolve(dirname(file), specifier).startsWith(SOURCE + sep))
      {
        failures.push(`${shown}: ${specifier} leaves src`);
      }
    }
  }
  assert.deepEqual(failures, []);
  assert.ok(reached > 150, `${reached} imports of the package`);
});
