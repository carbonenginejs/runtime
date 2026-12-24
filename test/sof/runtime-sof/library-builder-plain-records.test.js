// CjsSofLibraryBuilder and EveSOF.Create take records handed in as plain values, as a source or a caller gives them,
// and build each through its class, so the fields the values leave out keep the class's defaults, as resMan's
// LoadObject builds a record from its file (EveSOFDataMgr.cpp:592-610). Values written out leave out the fields
// at their defaults: a shipped generic.black's hull damage names no hullParticleColor3.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import {
  CjsSofLibraryBuilder,
  EveSOF,
  EveSOFDataGeneric,
  EveSOFDataHull,
  EveSOFDataMgr
} from "../../../npm/dist/sof/index.js";

const GENERIC = {
  _type: "EveSOFDataGeneric",
  hullDamage: { _type: "EveSOFDataGenericHullDamage", hullParticleRate: 2 }
};

test("a source's plain generic and hull values are built through their classes", async () =>
{
  const dataMgr = new EveSOFDataMgr();
  const source = async path => (path.endsWith("/generic.black")
    ? structuredClone(GENERIC)
    : { _type: "EveSOFDataHull", name: "plainhull" });
  const library = new CjsSofLibraryBuilder({ dataMgr, source });

  await library.EnsureGeneric();
  const generic = dataMgr.GetGenericData();
  assert.notEqual(BeClasses.DynamicCast(generic, EveSOFDataGeneric), null);
  const { hullDamage } = EveSOFDataGeneric.generateGenericData(generic);
  assert.equal(hullDamage.hullParticleRate, 2);
  assert.deepEqual(hullDamage.hullParticleColors[3], [ 0, 0, 0, 0 ], "the class default stands");

  await library.FetchHull("plainhull");
  const hull = dataMgr.GetHullData("plainhull");
  assert.notEqual(BeClasses.DynamicCast(hull, EveSOFDataHull), null);
  assert.deepEqual(Array.from(hull.shapeEllipsoidRadius), [ -1, -1, -1 ], "EveSOFData.cpp:349");
});

test("SetData builds a handed-in catalogue's plain records", () =>
{
  const dataMgr = new EveSOFDataMgr();
  const library = new CjsSofLibraryBuilder({ dataMgr, source: async () => null });
  library.SetData({ hull: [ { _type: "EveSOFDataHull", name: "plainhull" } ], generic: structuredClone(GENERIC) });

  assert.notEqual(BeClasses.DynamicCast(dataMgr.GetHullData("plainhull"), EveSOFDataHull), null);
  const { hullDamage } = EveSOFDataGeneric.generateGenericData(dataMgr.GetGenericData());
  assert.deepEqual(hullDamage.hullParticleColors[3], [ 0, 0, 0, 0 ]);
});

test("EveSOF.Create builds a plain catalogue through EveSOFData", async () =>
{
  const sof = await EveSOF.Create({
    data: { _type: "EveSOFData", hull: [ { _type: "EveSOFDataHull", name: "plainhull" } ], generic: structuredClone(GENERIC) }
  });

  assert.notEqual(BeClasses.DynamicCast(sof.dataMgr.GetHullData("plainhull"), EveSOFDataHull), null);
  const { hullDamage } = EveSOFDataGeneric.generateGenericData(sof.dataMgr.GetGenericData());
  assert.deepEqual(hullDamage.hullParticleColors[3], [ 0, 0, 0, 0 ]);
});
