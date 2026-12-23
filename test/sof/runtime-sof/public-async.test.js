import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { EveSOF, EveSOFDataFaction, EveSOFDataGeneric } from "../../../npm/dist/sof/index.js";
import {
  child, factionRecord, genericRecord, hullRecord, installSofResMan, layoutRecord, material, patternRecord, race, sofCatalogue
} from "../../support/sofResMan.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
// The object builds (Build, BuildFromDNA) need every class the SOF names registered, as CjsLibrary's Blue has
// them; the values builds need none.
import "../../../npm/dist/trinity/index.js";
import "../../../npm/dist/audio/trinity/index.js";

const DNA = "test:neutral:neutral";
const BASE = "res:/dx9/model/spaceobjectfactory";
const PLACEMENT = [[1, 1, 1], [0, 0, 0, 1], [0, 0, 0]];
function data()
{
  return {
    generic: genericRecord({ materialPrefixes: [{ str: "Mtl1" }] }),
    hull: [hullRecord({ name: "test", buildClass: 0, opaqueAreas: [], boundingSphere: [0, 0, 0, 2] })],
    faction: [factionRecord({ name: "neutral", areaTypes: { Primary: { material1: "paint" } } })],
    race: [race({ name: "neutral" })],
    material: [material({ name: "paint", parameters: [{ name: "Diffuse", value: [1, 2, 3, 4] }] })],
    pattern: [patternRecord({ name: "pattern" })], layout: [layoutRecord({ name: "layout" })]
  };
}
function gate()
{
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function owner()
{
  return { _type: "EveStation2", effectChildren: [], children: [], attachments: [], curveSets: [], locatorSets: [] };
}
const operations = {
  Build: sof => sof.Build("test", "neutral", "neutral"),
  BuildFromDNA: sof => sof.BuildFromDNA(DNA),
  BuildValues: sof => sof.BuildValues("test", "neutral", "neutral"),
  BuildValuesFromDNA: sof => sof.BuildValuesFromDNA(DNA),
  CreateDna: async sof => (await sof.CreateDna(DNA)).IsValid(),
  InspectDna: async sof => (await sof.InspectDna(DNA)).buildable,
  ValidateDNA: sof => sof.ValidateDNA(DNA),
  GetDnaVisibilityGroups: sof => sof.GetDnaVisibilityGroups(DNA),
  PlanLayoutFromDNA: sof => sof.PlanLayoutFromDNA(DNA),
  GetGenericData: sof => sof.GetGenericData(),
  GetHullData: sof => sof.GetHullData("test"),
  GetHullBuildClass: sof => sof.GetHullBuildClass("test").then(buildClass => buildClass === 0),
  GetFactionData: sof => sof.GetFactionData("neutral"),
  GetRaceData: sof => sof.GetRaceData("neutral"),
  GetMaterialData: sof => sof.GetMaterialData("paint"),
  GetPatternData: sof => sof.GetPatternData("pattern"),
  GetLayoutData: sof => sof.GetLayoutData("layout"),
  BuildChild: sof => sof.BuildChild(owner(), DNA, 7, ...PLACEMENT),
  BuildChildValues: sof => sof.BuildChildValues(owner(), DNA, 7, ...PLACEMENT)
};
for (const mode of ["monolithic", "lazy"])
{
  for (const [name, invoke] of Object.entries(operations))
  {
    test(`${name} awaits cold ${mode} data through the public entry`, { timeout: 5000 }, async () => {
      const ready = gate();
      const catalog = data();
      const records = new Map([[`${BASE}/generic.black`, catalog.generic]]);
      for (const kind of ["hull", "faction", "race", "material", "pattern", "layout"])
      {
        for (const record of catalog[kind]) records.set(`${BASE}/${kind}s/${record.name}.black`, record);
      }
      if (mode === "monolithic") installSofResMan(async () => { await ready.promise; return sofCatalogue(catalog); });
      const sof = (await new EveSOF().Register(mode === "monolithic"
        ? { dataPath: "res:/sof/data.black" }
        : { lazyData: { source: async path => { await ready.promise; assert.ok(records.has(path), path); return records.get(path); } } }));
      let settled = false;
      const result = invoke(sof);
      assert.equal(typeof result.then, "function");
      const pending = result.then(value => { settled = true; return value; });
      await nextTurn();
      assert.equal(settled, false, "public operation must await catalog readiness");
      ready.resolve();
      assert.ok(await pending);
    });
  }
}

for (const method of ["SetupTurretMaterialFromFaction", "SetupChildTurretMaterialFromFaction", "SetupTurretMaterialFromDNA", "ApplyFactionToTurretShader"])
{
  test(`${method} acquires faction materials before applying parameters`, { timeout: 5000 }, async () => {
    const catalog = data();
    const material = gate(), started = gate();
    const sof = (await new EveSOF().Register({ lazyData: { source: async path => {
      if (path.endsWith("/generic.black")) return catalog.generic;
      if (path.includes("/materials/")) { started.resolve(); await material.promise; return catalog.material[0]; }
      if (path.includes("/factions/")) return catalog.faction[0];
      if (path.includes("/hulls/")) return catalog.hull[0];
      if (path.includes("/races/")) return catalog.race[0];
      throw new Error(path);
    } } }));
    const applied = [];
    const turret = { ApplySofTurretMaterial: resolve => applied.push(resolve("Mtl1Diffuse")) };
    const reference = new EveSOF();
    reference.dataMgr.SetData(catalog);
    const pending = method === "ApplyFactionToTurretShader"
      ? sof[method](turret, EveSOFDataGeneric.generateGenericData(reference.dataMgr.GetGenericData()),
        EveSOFDataFaction.generateFactionData(reference.dataMgr.GetFactionData("neutral")))
      : sof[method](turret, method.endsWith("DNA") ? DNA : "neutral");
    await started.promise;
    assert.deepEqual(applied, [], "no parameter callback before material acquisition");
    material.resolve();
    await pending;
    assert.deepEqual(applied, [[1, 2, 3, 4]]);
  });
}

// LoadObject logs a file it cannot read and answers null, as Carbon's does (BlueResMan.cpp:754-759, 788-793); EveSOF
// logs "resource file %s is invalid!" and goes on with the build (EveSOF.cpp:2006-2011).
test("a child dependency that fails to load is logged, adds no child, and the build goes on", async () => {
  const catalog = data();
  catalog.hull[0].children = [child({ redFilePath: "res:/unavailable.red" })];
  installSofResMan(async () => null);
  const sof = new EveSOF();
  sof.dataMgr.SetData(catalog);
  const messages = [];
  const echo = (channel, type, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  try
  {
    const target = owner();
    await sof.BuildChild(target, DNA, 1, ...PLACEMENT);
    // The part's container is built; the file that failed adds nothing to it (EveSOF.cpp:2006-2011).
    const container = target.effectChildren.find(child => child._type === "EveChildContainer");
    assert.deepEqual(container.objects, []);
    assert.equal(messages.filter(message => message === "resource file res:/unavailable.red is invalid!").length, 1);

    const values = await sof.BuildValues("test", "neutral", "neutral");
    assert.ok(values, "a full build completes without the child");
  }
  finally { CcpLog.UnregisterLogEcho(echo); }
});

test("malformed lazy queries retain invalid results without requesting malformed paths", async () => {
  const sof = (await new EveSOF().Register({ lazyData: { source: async path => { throw new Error(`unexpected ${path}`); } } }));
  assert.equal(await sof.CreateDna("invalid"), null);
  assert.equal(await sof.BuildFromDNA("invalid"), null);
  assert.equal((await sof.InspectDna("invalid")).buildable, false);
});

test("supplied faction projections acquire their own material overrides", async () => {
  const catalog = data();
  const reference = new EveSOF();
  const edited = data();
  // The primary area (type 0) of the faction record.
  edited.faction[0].areaTypes.materials[0].material1 = "override";
  reference.dataMgr.SetData(edited);
  const materialGate = gate(), entered = gate();
  const paths = [];
  const sof = (await new EveSOF().Register({ lazyData: { source: async path => {
    paths.push(path);
    if (path.endsWith("/generic.black")) return catalog.generic;
    if (path.endsWith("/materials/override.black")) {
      entered.resolve(); await materialGate.promise;
      return material({ name: "override", parameters: [{ name: "Diffuse", value: [5, 6, 7, 8] }] });
    }
    if (path.endsWith("/factions/neutral.black")) return catalog.faction[0];
    if (path.endsWith("/materials/paint.black")) return catalog.material[0];
    throw new Error(path);
  } } }));
  const applied = [];
  const pending = sof.ApplyFactionToTurretShader({ ApplySofTurretMaterial: resolve => applied.push(resolve("Mtl1Diffuse")) },
    EveSOFDataGeneric.generateGenericData(reference.dataMgr.GetGenericData()),
    EveSOFDataFaction.generateFactionData(reference.dataMgr.GetFactionData("neutral")));
  assert.equal(await Promise.race([entered.promise.then(() => true), pending.then(() => false)]), true,
    "supplied projection material must be acquired before applying parameters");
  assert.deepEqual(applied, []);
  materialGate.resolve();
  await pending;
  assert.deepEqual(applied, [[5, 6, 7, 8]]);
  assert.ok(paths.includes(BASE + "/materials/override.black"));
});

test("public data lookups take names exactly, as Carbon's map finds them", async () => {
  // EveSOFDataMgr.cpp:191-210: an exact find, so a listed name looks up as given and no other spelling does.
  const sof = new EveSOF();
  sof.dataMgr.SetData(data());
  for (const [kind, name] of [["Hull", "test"], ["Faction", "neutral"], ["Race", "neutral"], ["Material", "paint"], ["Pattern", "pattern"], ["Layout", "layout"]])
  {
    assert.ok(await sof["Get" + kind + "Data"](name), kind);
    assert.equal(await sof["Get" + kind + "Data"](" " + name.toUpperCase() + " "), null, kind);
  }
});
