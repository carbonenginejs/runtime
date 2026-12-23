import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { transformSync } from "@babel/core";
import decorators from "@babel/plugin-proposal-decorators";
import { Fixture } from "../support/blackFixture.js";

// Exercise the production declarations without a generated tree. Only decorated source modules
// need transformation; imports keep their original URLs and share one registration identity.
const sourceRoot = new URL("../../src/", import.meta.url).href;
const transformedSources = new Set();
const hooks = registerHooks({
  load(url, context, nextLoad)
  {
    const result = nextLoad(url, context);
    if (!url.startsWith(sourceRoot) || !url.endsWith(".js") || result.format !== "module") return result;
    const source = typeof result.source === "string" ? result.source : Buffer.from(result.source).toString();
    if (!/(^|\n)\s*@/u.test(source)) return result;
    const transformed = transformSync(source, {
      filename: fileURLToPath(url), babelrc: false, configFile: false,
      plugins: [ [ decorators, { version: "2023-11" } ] ]
    }).code;
    transformedSources.add(url);
    return { ...result, source: transformed };
  }
});

/** Loads a decorated module through the transform hook and verifies it never ran as raw source. */
async function importDecoratedSource(path)
{
  const url = new URL(path, sourceRoot).href;
  const module = await import(url);
  assert.ok(transformedSources.has(url), "the source loader must transform " + path);
  return module;
}

const { type, meta } = await import("../../src/blue/exposure/index.js");
const { exposure: be } = await import("../../src/blue/exposure/be.js");
const { blue } = await import("../../src/blue/index.js");
const { ClassInfo } = await import("../../src/blue/exposure/ClassInfo.js");
const { EDITFLAGS } = await import("../../src/blue/exposure/consts/index.js");
const { BlackReader } = await import("../../src/blue/formats/black/BlackReader.js");
const { Tr2MeshArea } = await importDecoratedSource("trinity/core/mesh/Tr2MeshArea.js");
const { Tr2Effect } = await importDecoratedSource("trinity/shader/Tr2Effect.js");

/** A synthetic area with one effect object and no resource paths. */
function areaBytes(effectType)
{
  const f = new Fixture();
  return f.Finish(f.Object(1, "Tr2MeshArea", [ [ "effect", f.Object(2, effectType) ] ]));
}

/** Hydrates authored storage without starting resources or converting materials. */
function read(bytes)
{
  const reader = new BlackReader();
  reader.SetDoInitialize(false);
  const root = reader.ReadFromStream(bytes);
  assert.equal(reader.GetErrorMessage(), "");
  assert.ok(root);
  return root;
}

await test("Trinity-only mesh areas hydrate ordinary effects without character registration", () =>
{
  assert.equal((blue.classes.GetClassRegistration("Tr2ShaderMaterial") ?? {}).type ?? null, null);
  const area = read(areaBytes("Tr2Effect"));
  assert.equal(area.constructor, Tr2MeshArea);
  assert.equal(area.effect.constructor, Tr2Effect);
  assert.deepEqual(ClassInfo.exposeToBlue(Tr2MeshArea).GetEntry("effect", EDITFLAGS.PERSIST).iids, [ Tr2Effect ]);
});

await test("a member declaring a class with no record fails the read", () =>
{
  class Host { effect = null; }
  meta.decorateField(Host, "effect", type.object.ref("MaterialAbsentTarget"));
  be.define({
    name: "MaterialMissingTarget",
    members: [
      [ be.ATTR, "effect", be.READWRITE | be.PERSIST ]
    ]
  })(Host);
  const f = new Fixture();
  const bytes = f.Finish(f.Object(1, "MaterialMissingTarget", [ [ "effect", f.Object(2, "Tr2Effect") ] ]));
  // A row naming a class with no record is a declaration bug: the read fails where it reads the record.
  assert.throws(() => new BlackReader().ReadFromStream(bytes), TypeError);
});

hooks.deregister();
