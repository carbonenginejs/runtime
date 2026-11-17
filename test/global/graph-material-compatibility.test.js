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

const { CjsSchema, type } = await import("../../src/blue/schema/index.js");
const { exposure: be } = await import("../../src/blue/exposure/be.js");
const { CjsGraph } = await import("../../src/global/graph/CjsGraph.js");
const { CjsBlueGraph } = await import("../../src/blue/formats/graph/CjsBlueGraph.js");
const { blue } = await import("../../src/blue/index.js");
const { ClassInfo } = await import("../../src/global/blueexposure/ClassInfo.js");
const { BlueClasses } = await import("../../src/blue/exposure/BlueClasses.js");
const { BlackReader } = await import("../../src/blue/formats/black/BlackReader.js");
const { IInitialize } = await import("../../src/blue/exposure/IInitialize.js");
const { INotify } = await import("../../src/blue/exposure/INotify.js");
const { Tr2MeshArea } = await importDecoratedSource("trinity/core/mesh/Tr2MeshArea.js");
const { Tr2Effect } = await importDecoratedSource("trinity/shader/Tr2Effect.js");
CjsBlueGraph.register(blue.classes);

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
  assert.equal(blue.classes.Get("Tr2ShaderMaterial"), null);
  const area = read(areaBytes("Tr2Effect"));
  assert.equal(area.constructor, Tr2MeshArea);
  assert.equal(area.effect.constructor, Tr2Effect);
  assert.deepEqual(ClassInfo.exposeToBlue(Tr2MeshArea).entries.get("effect").iids, [ Tr2Effect ]);
});

const { Tr2ShaderMaterial } = await importDecoratedSource("character/incarna/shader/Tr2ShaderMaterial.js");

await test("registered legacy materials satisfy the effect edge without acquiring effect lifecycle hooks", () =>
{
  const area = read(areaBytes("Tr2ShaderMaterial"));
  const material = area.effect;
  assert.equal(material.constructor, Tr2ShaderMaterial);
  const query = target => blue.classes.QueryThisInterface(material, target, material.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
  assert.equal(query(Tr2Effect), material);
  assert.equal(CjsSchema.cast(material, Tr2Effect), null, "interface admission does not grant native effect ancestry");
  assert.equal(CjsSchema.cast(material, Tr2ShaderMaterial), material);
  assert.equal(query(IInitialize), null);
  assert.equal(query(INotify), null);
  assert.equal(material.IsGood(), false);
  const values = CjsGraph.get(area, { full: true, typeTags: true });
  assert.equal(values.effect._type, "Tr2ShaderMaterial");
  const copy = CjsGraph.from(Tr2MeshArea, values, { skipEvents: true });
  assert.equal(copy.effect.constructor, Tr2ShaderMaterial);
});

await test("interior binding skips an unconverted material and binds its converted effect", async t =>
{
  const { Tr2InteriorStatic } = await importDecoratedSource("character/incarna/interior/Tr2InteriorStatic.js");
  const { Tr2FloatParameter } = await importDecoratedSource("trinity/shader/parameter/Tr2FloatParameter.js");
  const area = read(areaBytes("Tr2ShaderMaterial"));
  const material = area.effect;
  material.highLevelShaderName = "SyntheticMaterial";
  const parameter = new Tr2FloatParameter();
  parameter.name = "Strength";
  parameter.value = 0.5;
  material.parameters.set(parameter.name, parameter);
  const resolve = t.mock.method(material, "_ResolveEffectPath", async () => {});
  const owner = new Tr2InteriorStatic();
  owner.detailMeshes.push({ GetAreas: index => index === 0 ? [ area ] : [] });
  assert.doesNotThrow(() => owner.BindLowLevelShaders());
  assert.equal(area.effect, material);
  // Exercise Initialize's conversion without starting unrelated geometry loading.
  t.mock.method(owner, "InitializeGeometryResource", () => {});
  assert.equal(owner.Initialize(), true);
  const effect = area.effect;
  assert.equal(effect.constructor, Tr2Effect);
  assert.equal(effect.name, "SyntheticMaterial");
  assert.deepEqual([ ...effect.parameters ], [ parameter ]);
  assert.equal(material.parameters.size, 0);
  assert.equal(resolve.mock.calls[0].arguments[0], effect);
  const store = {};
  owner._parentCell = { GetVariableStore: () => store };
  const bind = t.mock.method(effect, "SetVariableStore", () => {});
  const rebuild = t.mock.method(effect, "RebuildCachedData", () => {});
  owner.BindLowLevelShaders();
  assert.equal(bind.mock.callCount(), 1);
  assert.equal(bind.mock.calls[0].arguments[0], store);
  assert.equal(rebuild.mock.callCount(), 1);
});

await test("missing declared targets and partially unresolved unions still reject", () =>
{
  for (const [ name, edge ] of [
    [ "MaterialMissingTarget", "MaterialAbsentTarget" ],
    [ "MaterialMissingUnion", [ "Tr2Effect", "MaterialAbsentTarget" ] ]
  ])
  {
    class Host { effect = null; }
    CjsSchema.decorateField(Host, "effect", be.mapAttribute(be.READWRITE | be.PERSIST), type.object.ref(edge));
    be.define(name)(Host);
    const f = new Fixture();
    const bytes = f.Finish(f.Object(1, name, [ [ "effect", f.Object(2, "Tr2Effect") ] ]));
    assert.throws(() => new BlackReader().ReadFromStream(bytes), /Graph edge type 'MaterialAbsentTarget' is not registered\./u);
  }
});

hooks.deregister();
