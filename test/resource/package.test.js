import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const npmRoot = path.join(root, "npm");

test("published package exposes every declared subpath", async () =>
{
  const manifest = JSON.parse(await readFile(path.join(npmRoot, "package.json"), "utf8"));

  for (const [subpath, target] of Object.entries(manifest.exports))
  {
    for (const resolved of await expandExportTargets(subpath, target))
    {
      const targetPath = path.resolve(npmRoot, resolved.target);
      await access(targetPath);
      if (resolved.target.endsWith(".css"))
      {
        assert.ok((await readFile(targetPath)).length > 0, `${resolved.subpath} must contain CSS`);
        continue;
      }
      const options = resolved.target.endsWith(".json") ? { with: { type: "json" } } : undefined;
      const exports = await import(pathToFileURL(targetPath).href, options);

      assert.ok(
        exports && typeof exports === "object",
        `${resolved.subpath} must import from ${resolved.target}`
      );
    }
  }
});

async function expandExportTargets(subpath, target)
{
  // A null target is an explicit package-export exclusion, not an advertised
  // import path. Domain-specific tests verify the corresponding files remain
  // absent from the artifact.
  if (target === null) return [];

  const star = target.indexOf("*");
  if (star === -1) return [ { subpath, target } ];

  assert.equal(target.indexOf("*", star + 1), -1, `${subpath} has one target wildcard`);
  assert.ok(subpath.includes("*"), `${subpath} mirrors the target wildcard`);

  const prefix = target.slice(0, star);
  const suffix = target.slice(star + 1);
  const directoryTarget = prefix.slice(0, prefix.lastIndexOf("/") + 1);
  const files = await listFiles(path.resolve(npmRoot, directoryTarget));
  const resolved = files.flatMap(file =>
  {
    const relativeTarget = `./${path.relative(npmRoot, file).replaceAll(path.sep, "/")}`;
    if (!relativeTarget.startsWith(prefix) || !relativeTarget.endsWith(suffix)) return [];
    const value = relativeTarget.slice(prefix.length, relativeTarget.length - suffix.length);
    if (!value) return [];
    return [ {
      subpath: subpath.replace("*", value),
      target: relativeTarget
    } ];
  });

  assert.ok(resolved.length > 0, `${subpath} must expose at least one built target`);
  return resolved;
}

async function listFiles(directory)
{
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true }))
  {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(target));
    else if (entry.isFile()) files.push(target);
  }
  return files;
}

test("published package includes every README document target", async () =>
{
  const readmePath = path.join(npmRoot, "README.md");
  const readme = await readFile(readmePath, "utf8");
  const linkPattern = /!?\[[^\]]*\]\(([^)]+)\)/gu;

  for (const match of readme.matchAll(linkPattern))
  {
    const target = match[1].trim().split(/\s+/u, 1)[0];

    if (!target || target.startsWith("#") || /^(?:https?:|mailto:)/iu.test(target))
    {
      continue;
    }

    const targetPath = path.resolve(npmRoot, target.split("#", 1)[0]);
    const relative = path.relative(npmRoot, targetPath);

    assert.equal(relative.startsWith("..") || path.isAbsolute(relative), false);
    await access(targetPath);
  }
});

const PACKAGE = "@carbonenginejs/resources";

/** Whether the resources package exports a specifier of its own. */
function isExported(resources, specifier)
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

// The formats, codecs, ImageIO and the shader compiler are the resources package, a peer. The built runtime holds
// none of its files, and no file of the maths library either.
test("published package holds no resource code and names its peers", async () =>
{
  const manifest = JSON.parse(await readFile(path.join(npmRoot, "package.json"), "utf8"));
  const source = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));

  assert.equal(manifest.peerDependencies[PACKAGE], source.version, "the peer is the runtime's own version");
  assert.ok(Object.hasOwn(manifest.peerDependencies, "@carbonenginejs/math"));
  for (const [ name, range ] of Object.entries(manifest.dependencies))
  {
    assert.ok(!name.startsWith("@carbonenginejs/") && !range.startsWith("file:"), `${name}: ${range} is no dependency of the published package`);
  }
  for (const subpath of Object.keys(manifest.exports))
  {
    assert.ok(!/^\.\/(?:resource(?:\/|$)|imageio$|shadercompiler$)/u.test(subpath), `${subpath} is no export of the runtime`);
  }

  const dist = path.join(npmRoot, "dist");
  await assert.rejects(access(path.join(dist, "resource")), "dist has no resource folder");
  await assert.rejects(access(path.join(dist, "node_modules", "@carbonenginejs")), "dist copies no organization package");
  assert.deepEqual((await readdir(path.join(dist, "workers"))).sort(), [ "callback-man.worker.bundle.js", "resource.worker.bundle.js" ]);
});

test("built modules import the resources package by its exported subpaths", async () =>
{
  const resources = JSON.parse(await readFile(path.join(root, "node_modules", PACKAGE, "package.json"), "utf8"));
  const dist = path.join(npmRoot, "dist");
  const specifiers = new Map();

  for (const file of await listFiles(dist))
  {
    if (!file.endsWith(".js")) continue;
    const shown = path.relative(dist, file).replaceAll(path.sep, "/");
    const code = await readFile(file, "utf8");
    for (const match of code.matchAll(/["'](@carbonenginejs\/[^"']+)["']/gu))
    {
      if (shown.startsWith("workers/")) assert.fail(`${shown} names ${match[1]}; a worker bundle has no import map`);
      if (match[1] !== PACKAGE && !match[1].startsWith(`${PACKAGE}/`)) continue;
      if (!specifiers.has(match[1])) specifiers.set(match[1], shown);
    }
  }

  assert.ok(specifiers.size > 30, `${specifiers.size} specifiers`);
  for (const [ specifier, shown ] of specifiers)
  {
    assert.ok(isExported(resources, specifier), `${shown} imports ${specifier}, which the package does not export`);
  }
});
