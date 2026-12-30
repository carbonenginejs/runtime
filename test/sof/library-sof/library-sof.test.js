import assert from "node:assert/strict";
import { test } from "node:test";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import {
  CjsLibrarySOF,
  EveSOFDNA,
  EveSOFDataArea,
  EveSOFDataAreaMaterial,
  EveSOFDataFaction,
  EveSOFDataHull,
  EveSOFDataLayout,
  EveSOFDataHullExtensionPlacement,
  EveSOFDNADescriptor,
  EveSOFDataMaterial,
  EveSOFDataPattern,
  EveSOFDataRace
} from "../../../npm/dist/sof/index.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { genericRecord, installSofResMan, sofCatalogue } from "../../support/sofResMan.js";
// The object build needs every class the SOF names registered, as CjsLibrary's Blue has them.
import "../../../npm/dist/trinity/index.js";
import "../../../npm/dist/audio/trinity/index.js";

const BASE = "res:/dx9/model/spaceobjectfactory";
const DNA = "test:neutral:neutral";

/** One record of a SOF data class, holding `fields`. */
function record(Class, fields)
{
  return Object.assign(new Class(), fields);
}

/** A faction's areas, the primary area naming one material. */
function primaryArea(material)
{
  const area = new EveSOFDataArea();
  area.materials[EveSOFDataArea.AreaType.TYPE_PRIMARY] = record(EveSOFDataAreaMaterial, { material1: material });
  return area;
}

/** The record files a small SOF folder holds, by res path; each read builds a new record, as resMan does. */
function files()
{
  return {
    [`${BASE}/generic.black`]: () => genericRecord({ genericWreckMaterial: { material1: "wreck" } }),
    [`${BASE}/hulls/test.black`]: () => record(EveSOFDataHull, { name: "test", buildClass: 0, opaqueAreas: [], boundingSphere: [0, 0, 0, 1] }),
    [`${BASE}/hulls/unused.black`]: () => record(EveSOFDataHull, { name: "unused", buildClass: 0, opaqueAreas: [], boundingSphere: [0, 0, 0, 1] }),
    [`${BASE}/hulls/pod.black`]: () => record(EveSOFDataHull, { name: "pod", buildClass: 0, opaqueAreas: [], boundingSphere: [0, 0, 0, 1] }),
    // A file that holds a record of another name.
    [`${BASE}/hulls/shoe01_t1.black`]: () => record(EveSOFDataHull, { name: "shoe_t1", buildClass: 0, opaqueAreas: [], boundingSphere: [0, 0, 0, 1] }),
    [`${BASE}/factions/neutral.black`]: () => record(EveSOFDataFaction, {
      name: "neutral",
      defaultPatternName: "stripes",
      defaultPatternLayer1MaterialName: "layer1",
      areaTypes: primaryArea("hullpaint")
    }),
    [`${BASE}/factions/other.black`]: () => record(EveSOFDataFaction, { name: "other" }),
    [`${BASE}/races/neutral.black`]: () => record(EveSOFDataRace, { name: "neutral" }),
    [`${BASE}/materials/wreck.black`]: () => record(EveSOFDataMaterial, { name: "wreck" }),
    [`${BASE}/materials/layer1.black`]: () => record(EveSOFDataMaterial, { name: "layer1" }),
    [`${BASE}/materials/hullpaint.black`]: () => record(EveSOFDataMaterial, { name: "hullpaint" }),
    [`${BASE}/materials/chrome.black`]: () => record(EveSOFDataMaterial, { name: "chrome" }),
    [`${BASE}/materials/podpaint.black`]: () => record(EveSOFDataMaterial, { name: "podpaint" }),
    [`${BASE}/patterns/stripes.black`]: () => record(EveSOFDataPattern, { name: "stripes" }),
    [`${BASE}/layouts/ring.black`]: () => record(EveSOFDataLayout, {
      name: "ring",
      placements: [
        record(EveSOFDataHullExtensionPlacement, {
          name: "pods",
          locatorSetName: "pods",
          descriptor: record(EveSOFDNADescriptor, { hull: "pod", material1: "podpaint", layout: "inner" })
        })
      ]
    }),
    [`${BASE}/layouts/inner.black`]: () => record(EveSOFDataLayout, { name: "inner", placements: [] })
  };
}

/** Serves `files()` through resMan's LoadObject; an unknown path answers null, as LoadObject does for a missing file. */
function serveFiles()
{
  const served = files();
  return installSofResMan(path => served[path] ? served[path]() : null).requests;
}

/** A door in lazy mode. */
function lazyDoor()
{
  const sof = new CjsLibrarySOF();
  sof.lazyData = true;
  return sof;
}

/** A door in lazy mode, prewarmed with LoadData. */
async function prewarmedLazyDoor()
{
  const sof = lazyDoor();
  await sof.LoadData();
  return sof;
}

/** A door in full mode. */
function fullDoor()
{
  const sof = new CjsLibrarySOF();
  sof.lazyData = false;
  return sof;
}

/** The small catalogue full mode installs from data.black. */
function catalogue()
{
  return sofCatalogue({
    generic: genericRecord({}),
    hull: [ record(EveSOFDataHull, { name: "test", buildClass: 0, opaqueAreas: [], boundingSphere: [0, 0, 0, 1] }) ],
    faction: [ record(EveSOFDataFaction, { name: "neutral" }) ],
    race: [ record(EveSOFDataRace, { name: "neutral" }) ],
    material: [], pattern: [], layout: []
  });
}

test("the mode is read from the setting when a door is made", () =>
{
  const saved = CjsLibrarySOF.lazyData;
  try
  {
    CjsLibrarySOF.lazyData = false;
    assert.equal(new CjsLibrarySOF().lazyData, false);
    CjsLibrarySOF.lazyData = true;
    assert.equal(new CjsLibrarySOF().lazyData, true);
  }
  finally
  {
    CjsLibrarySOF.lazyData = saved;
  }
  assert.equal(CjsLibrarySOF.dataPath, `${BASE}/data.black`);
});

test("Initialize loads nothing and resolves while resMan is never ticked, in either mode", async () =>
{
  // A load that never settles, as a MAIN-queue build waits for a tick that has not come.
  const reads = installSofResMan(() => new Promise(() => {})).requests;
  for (const sof of [ lazyDoor(), fullDoor() ])
  {
    assert.equal(await sof.Initialize(), sof);
  }
  assert.deepEqual(reads, []);
});

test("lazy LoadData prewarms generic.black and its generic wreck materials, nothing else", async () =>
{
  const reads = serveFiles();
  const sof = await prewarmedLazyDoor();
  assert.deepEqual(reads, [`${BASE}/generic.black`, `${BASE}/materials/wreck.black`]);
  assert.equal(sof.factory.dataMgr.HasGenericData(), true);
  assert.equal(sof.factory.dataMgr.HasMaterialData("wreck"), true);

  reads.length = 0;
  await sof.LoadData();
  assert.deepEqual(reads, [], "the manager holds the generic record now");
});

test("lazy LoadData with an unreadable generic.black installs nothing and reads it again on the next call", async () =>
{
  const reads = installSofResMan(() => null).requests;
  const sof = lazyDoor();
  await sof.LoadData();
  assert.deepEqual(reads, [`${BASE}/generic.black`]);
  assert.equal(sof.factory.dataMgr.HasGenericData(), false);
  assert.equal(sof.factory.dataMgr.GetGenericData().genericWreckMaterial, null);

  await sof.LoadData();
  assert.deepEqual(reads, [`${BASE}/generic.black`, `${BASE}/generic.black`]);
});

test("a lazy door with no prior LoadData loads generic.black and its wreck materials with what the DNA names", async () =>
{
  const reads = serveFiles();
  const sof = lazyDoor();
  await sof.Initialize();
  assert.ok(await sof.BuildValuesFromDNA(DNA));
  assert.ok(reads.includes(`${BASE}/generic.black`));
  assert.ok(reads.includes(`${BASE}/materials/wreck.black`));
  assert.ok(reads.includes(`${BASE}/hulls/test.black`));
  assert.equal(sof.factory.dataMgr.HasGenericData(), true);
});

test("a lazy DNA request fetches only what the DNA needs, once", async () =>
{
  const reads = serveFiles();
  const sof = await prewarmedLazyDoor();
  reads.length = 0;

  const values = await sof.BuildValuesFromDNA(`${DNA}:material?chrome;none`);
  assert.ok(values);
  assert.deepEqual([...reads].sort(), [
    `${BASE}/factions/neutral.black`,
    `${BASE}/hulls/test.black`,
    `${BASE}/materials/chrome.black`,
    `${BASE}/materials/hullpaint.black`,
    `${BASE}/materials/layer1.black`,
    `${BASE}/patterns/stripes.black`,
    `${BASE}/races/neutral.black`
  ]);

  reads.length = 0;
  assert.deepEqual(await sof.BuildValuesFromDNA(`${DNA}:material?chrome;none`), values);
  assert.deepEqual(reads, [], "the manager holds every record now");
});

test("a lazy DNA request walks each layout's placements, nested layouts included", async () =>
{
  const reads = serveFiles();
  const sof = await prewarmedLazyDoor();
  reads.length = 0;

  assert.equal(await sof.ValidateDNA(`${DNA}:layout?ring`), true);
  for (const path of [ "layouts/ring", "layouts/inner", "hulls/pod", "materials/podpaint" ])
  {
    assert.ok(reads.includes(`${BASE}/${path}.black`), `${path} is read`);
  }
  assert.equal(reads.includes(`${BASE}/hulls/unused.black`), false);
});

test("lazy mode builds a file name, and a DNA naming a renamed record's own name finds nothing", async () =>
{
  serveFiles();
  const sof = await prewarmedLazyDoor();
  assert.ok(await sof.BuildValuesFromDNA("shoe01_t1:neutral:neutral"), "the listed file name builds");
  assert.equal(await sof.BuildValuesFromDNA("shoe_t1:neutral:neutral"), null, "the record's own name is a content defect in lazy mode");
});

test("missing parts follow Carbon's nulls: the build answers null and nothing throws", async () =>
{
  serveFiles();
  const sof = await prewarmedLazyDoor();
  assert.equal(await sof.BuildValuesFromDNA("missing:neutral:neutral"), null);
  assert.equal(await sof.BuildValuesFromDNA("test:neutral"), null, "a DNA that does not parse fetches nothing");
  assert.equal(await sof.FetchHull("missing"), null);
});

test("the object build builds the object the values describe", async () =>
{
  serveFiles();
  const sof = await prewarmedLazyDoor();
  const object = await sof.BuildFromDNA(DNA);
  assert.ok(object);
  assert.equal(getRegisteredClassName(object.constructor), "EveShip2");
});

test("full LoadData installs data.black with Carbon's LoadData, and no door reads it again or per record", async () =>
{
  const installed = catalogue();
  const reads = installSofResMan(path => path === CjsLibrarySOF.dataPath ? installed : null).requests;
  const sof = fullDoor();
  await sof.LoadData();
  assert.deepEqual(reads, [ CjsLibrarySOF.dataPath ]);

  assert.ok(await sof.BuildValuesFromDNA(DNA));
  assert.equal(await sof.BuildValuesFromDNA("missing:neutral:neutral"), null);
  assert.deepEqual(reads, [ CjsLibrarySOF.dataPath ], "full mode fetches no record");
  assert.deepEqual(await sof.FetchHullNames(), [ "test" ]);
  assert.deepEqual(await sof.FetchFactionNames(), [ "neutral" ]);
});

test("a full door with no prior LoadData loads data.black; one during an in-flight LoadData does not load it twice", async () =>
{
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const reads = installSofResMan(path => path === CjsLibrarySOF.dataPath ? pending : null).requests;

  const alone = fullDoor();
  const loading = alone.LoadData();
  const values = alone.BuildValuesFromDNA(DNA);
  const names = alone.FetchHullNames();
  release(catalogue());
  await loading;
  assert.ok(await values);
  assert.deepEqual(await names, [ "test" ]);
  assert.deepEqual(reads, [ CjsLibrarySOF.dataPath ]);

  reads.length = 0;
  const sof = fullDoor();
  await sof.Initialize();
  assert.ok(await sof.BuildValuesFromDNA(DNA));
  assert.deepEqual(reads, [ CjsLibrarySOF.dataPath ]);
});

test("FetchGeneric returns generic values in either mode and honours the caller's options", async () =>
{
  const reads = serveFiles();
  const lazy = lazyDoor();
  const first = await lazy.FetchGeneric();
  assert.equal(first._type, "EveSOFDataGeneric");
  assert.deepEqual(first, lazy.factory.dataMgr.GetGenericData().GetValues({ skipGUIDs: true }));
  assert.deepEqual(await lazy.FetchGeneric({ skipGUIDs: false }),
    lazy.factory.dataMgr.GetGenericData().GetValues({ skipGUIDs: false }));
  assert.deepEqual(reads, [ `${BASE}/generic.black`, `${BASE}/materials/wreck.black` ]);

  const full = fullDoor();
  const requests = installSofResMan(path => path === CjsLibrarySOF.dataPath ? catalogue() : null).requests;
  assert.equal((await full.FetchGeneric())._type, "EveSOFDataGeneric");
  assert.deepEqual(requests, [ CjsLibrarySOF.dataPath ]);
});

test("FetchGeneric returns null while the lazy generic record is missing and retries on demand", async () =>
{
  let attempts = 0;
  installSofResMan(() => ++attempts === 1 ? null : genericRecord({}));
  const sof = lazyDoor();
  assert.equal(await sof.FetchGeneric(), null);
  assert.equal((await sof.FetchGeneric())._type, "EveSOFDataGeneric");
  assert.equal(attempts, 2);
});

test("full Fetch returns authored values by exact catalogue name without reading individual files", async () =>
{
  const data = catalogue();
  const filesByPath = files();
  data.hull = [ filesByPath[`${BASE}/hulls/shoe01_t1.black`]() ];
  data.material = [ filesByPath[`${BASE}/materials/chrome.black`]() ];
  data.pattern = [ filesByPath[`${BASE}/patterns/stripes.black`]() ];
  data.layout = [ filesByPath[`${BASE}/layouts/ring.black`]() ];
  const { requests } = installSofResMan(path => path === CjsLibrarySOF.dataPath ? data : null);
  const sof = fullDoor();

  for (const kind of [ "Hull", "Faction", "Race", "Material", "Pattern", "Layout" ])
  {
    const entry = data[kind.toLowerCase()][0];
    const values = await sof[`Fetch${kind}`](entry.name);
    assert.deepEqual(values, entry.GetValues({ skipGUIDs: true }), kind);
    const options = { skipGUIDs: false };
    assert.deepEqual(await sof[`Fetch${kind}`](entry.name, options), entry.GetValues(options), kind);
    assert.equal(await sof[`Fetch${kind}`](entry.name.toUpperCase()), null);
  }
  assert.equal(await sof.FetchHull("shoe01_t1"), null);
  assert.deepEqual(requests, [ CjsLibrarySOF.dataPath ]);
});

test("lazy listings and loads retain mixed case in the file key even when the record name differs", async () =>
{
  const reads = installSofResMan(path =>
  {
    if (path === `${BASE}/generic.black`) return genericRecord({});
    if (path === `${BASE}/hulls/js4_controlT.black`) return record(EveSOFDataHull, { name: "inside" });
    return null;
  }).requests;
  const sof = lazyDoor();
  sof.paths = { GetDirectoryContents: () => [ "js4_controlT.red" ] };
  assert.deepEqual(await sof.FetchHullNames(), [ "js4_controlT" ]);
  assert.equal((await sof.FetchHull("js4_controlT")).name, "inside");
  assert.equal(sof.factory.dataMgr.HasHullData("js4_controlT"), true);
  assert.equal(sof.factory.dataMgr.HasHullData("js4_controlt"), false);
  assert.equal(sof.factory.dataMgr.HasHullData("inside"), false);
  assert.deepEqual(reads, [ `${BASE}/generic.black`, `${BASE}/hulls/js4_controlT.black` ]);
});

test("full record queries use the same root installed by LoadData and return detached values", async () =>
{
  const root = catalogue();
  const { requests } = installSofResMan(() => root);
  const sof = fullDoor();
  const [ hull, race ] = await Promise.all([ sof.FetchHull("test"), sof.FetchRace("neutral") ]);
  assert.equal(sof.factory.dataMgr.GetHullData("test"), root.hull[0]);
  assert.equal(race.name, "neutral");
  hull.name = "edited";
  assert.equal((await sof.FetchHull("test")).name, "test");
  assert.equal(root.hull[0].name, "test");

  const replacement = record(EveSOFDataHull, { name: "replacement" });
  assert.equal(sof.factory.dataMgr.UpdateHull("test", replacement), true);
  assert.equal(sof.factory.dataMgr.GetHullData("test"), replacement);
  assert.equal((await sof.FetchHull("test")).name, "test");
  assert.deepEqual(requests, [ CjsLibrarySOF.dataPath ]);
});

test("a failed full catalogue install logs Carbon's notice and error once", async t =>
{
  const { requests } = installSofResMan(() => catalogue());
  const sof = fullDoor();
  const messages = [];
  const echo = (channel, logType, userData, message) => messages.push([ logType, message ]);
  CcpLog.RegisterLogEcho(echo);
  t.after(() => CcpLog.UnregisterLogEcho(echo));
  t.mock.method(sof.factory.dataMgr, "SetData", () => false);

  await sof.LoadData();
  assert.equal(await sof.FetchHull("test"), null);
  assert.deepEqual(requests, [ CjsLibrarySOF.dataPath ]);
  assert.deepEqual(messages, [
    [ CcpLog.LogType.LOGTYPE_NOTICE, "SOF: start loading data from: " + CjsLibrarySOF.dataPath ],
    [ CcpLog.LogType.LOGTYPE_ERR, "resource set SOF db data resource file: " + CjsLibrarySOF.dataPath ]
  ]);
});

test("a missing or wrong full catalogue cannot supply named or generic values", async () =>
{
  for (const bad of [ null, record(EveSOFDataHull, { name: "test" }) ])
  {
    const { requests } = installSofResMan(() => bad);
    const sof = fullDoor();
    assert.equal(await sof.FetchHull("test"), null);
    assert.equal(await sof.FetchGeneric(), null);
    assert.deepEqual(requests, [ CjsLibrarySOF.dataPath ]);
  }
});

test("Fetch[Kind] installs the record and answers its values; a file of another name installs under its own", async () =>
{
  serveFiles();
  const sof = await prewarmedLazyDoor();

  const hull = await sof.FetchHull("test");
  assert.equal(hull._type, "EveSOFDataHull");
  assert.equal(hull.name, "test");
  assert.equal(sof.factory.dataMgr.HasHullData("test"), true);
  assert.equal((await sof.FetchFaction("neutral")).defaultPatternName, "stripes");
  assert.equal((await sof.FetchMaterial("chrome")).name, "chrome");
  assert.equal((await sof.FetchPattern("stripes")).name, "stripes");
  assert.equal((await sof.FetchRace("neutral")).name, "neutral");
  assert.equal((await sof.FetchLayout("inner")).name, "inner");

  // A file holding a record of another name is installed under the file's name (EveSOFDataMgr.cpp:365-377).
  assert.equal((await sof.FetchHull("shoe01_t1")).name, "shoe_t1");
  assert.equal(sof.factory.dataMgr.HasHullData("shoe01_t1"), true);
  assert.equal(sof.factory.dataMgr.HasHullData("shoe_t1"), false);
});

test("Fetch[Kind]Names lists the folders' file names through the door's paths", async () =>
{
  const served = files();
  installSofResMan(path => served[path] ? served[path]() : null);
  const listed = [];
  const paths = {
    GetDirectoryContents(directory, results = new Set())
    {
      listed.push(directory);
      const prefix = `${directory}/`;
      for (const path of Object.keys(served))
      {
        if (path.startsWith(prefix)) results.add(path.slice(prefix.length));
      }
      results.add("notes.txt");
      return results;
    }
  };
  const sof = lazyDoor();
  sof.paths = paths;
  await sof.Initialize();

  assert.deepEqual(await sof.FetchHullNames(), [ "pod", "shoe01_t1", "test", "unused" ]);
  assert.deepEqual(listed, [ `${BASE}/hulls` ]);
  await sof.FetchHull("shoe01_t1");
  assert.deepEqual(await sof.FetchHullNames(), [ "pod", "shoe01_t1", "test", "unused" ], "a file read stays listed by its name");
  assert.deepEqual(await sof.FetchMaterialNames(), [ "chrome", "hullpaint", "layer1", "podpaint", "wreck" ]);
  assert.deepEqual(await sof.FetchLayoutNames(), [ "inner", "ring" ]);
});

test("the turret doors fetch the faction before the factory applies it", async () =>
{
  const reads = serveFiles();
  const sof = await prewarmedLazyDoor();
  reads.length = 0;
  const asked = [];
  const turret = { ApplySofTurretMaterial: lookup => asked.push(lookup) };
  await sof.SetupTurretMaterialFromFaction(turret, "neutral");
  assert.equal(asked.length, 1);
  assert.ok(reads.includes(`${BASE}/factions/neutral.black`));
  await sof.SetupTurretMaterialFromDNA(turret, DNA);
  assert.equal(asked.length, 2);
});

test("EveSOFDNA.parse reads the names without a manager, with the parse error Setup records", () =>
{
  const parsed = EveSOFDNA.parse("Test;Other:Neutral:Race:material?a;b:pattern?p;m1;m2");
  assert.equal(parsed.parseError, null);
  assert.deepEqual(parsed.hullNames, [ "test", "other" ]);
  assert.equal(parsed.factionName, "neutral");
  assert.equal(parsed.raceName, "race");
  assert.deepEqual(parsed.commands.get("material"), [ "a", "b" ]);
  assert.deepEqual(parsed.commands.get("pattern"), [ "p", "m1", "m2" ]);

  assert.equal(EveSOFDNA.parse("a:b").parseError, "not-enough-parts");
  assert.equal(EveSOFDNA.parse("a:b:c:material").parseError, "malformed-command");
  assert.equal(EveSOFDNA.parse(":b:c").parseError, "missing-hull");

  const dna = new EveSOFDNA();
  dna.Setup("a:b", null);
  assert.equal(dna.GetParseError(), "not-enough-parts");
});
