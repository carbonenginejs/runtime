import assert from "node:assert/strict";
import test from "node:test";
import { EveSOF } from "../../../npm/dist/sof/index.js";
import { LogType, RegisterLogEcho, UnregisterLogEcho } from "../../../npm/dist/global/logging/ccpLog.js";
import { factionRecord, genericRecord, hullRecord, layoutRecord, locatorSet, race } from "../../support/sofResMan.js";

const base = "res:/dx9/model/spaceobjectfactory";
const missing = base + "/hulls/missing.black";
const dna = "root:faction:race:layout?hangar";

async function fixture({ indexed = false } = {})
{
  const hull = name => hullRecord({ name, buildClass: 0, geometryResFilePath: "res:/" + name + ".gr2", opaqueAreas: [] });
  const records = new Map([
    [base + "/generic.black", genericRecord({ materialPrefixes: [], variants: [] })],
    [base + "/hulls/root.black", { ...hull("root"), locatorSets: [locatorSet({ name: "spots", locators: [
      { position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 }
    ] })] }],
    [base + "/hulls/before.black", hull("before")],
    [base + "/hulls/after.black", hull("after")],
    [base + "/factions/faction.black", factionRecord({ name: "faction" })],
    [base + "/races/race.black", race({ name: "race" })],
    [base + "/layouts/hangar.black", layoutRecord({ name: "hangar", seed: 1, placements:
      // No distribution, so the parts share the one locator.
      ["before", "missing", "after"].map(name => ({ name, locatorSetName: "spots", descriptor: { hull: name }, distribution: null,
        isInstanced: false, isShared: false })) })]
  ]);
  const failures = new Map();
  const reads = [];
  const sof = new EveSOF();
  (await sof.Register({ lazyData: { exists: indexed ? path => records.has(path) : null, source: async path => {
    reads.push(path);
    if (records.has(path)) return records.get(path);
    const error = failures.get(path) ?? new Error("Unavailable: " + path);
    failures.set(path, error);
    throw error;
  } } }));
  return { sof, records, failures, reads, hull };
}

test("a layout naming a hull the file index does not list reads nothing for it and skips its placement", async () =>
{
  // The index is the files present: `missing` is not listed.
  const { sof, reads } = (await fixture({ indexed: true }));
  const values = await sof.BuildValuesFromDNA(dna);
  assert.equal(values._type, "EveShip2");
  assert.equal(reads.includes(missing), false, "no request for a hull the index does not list");
  const library = (await sof.GetSofLibraryBuilder());
  assert.deepEqual(library.GetLoadErrors(), []);
  assert.equal(sof.dataMgr.HasHullData("missing"), false);
  assert.equal(await library.FetchHull("missing"), null);
  assert.equal(reads.includes(missing), false);
  // EveSOF.cpp:3896-3900: the placement with the invalid extension DNA is skipped; its siblings are placed.
  const layouts = values.effectChildren.find(child => child.name === "layouts");
  assert.deepEqual(layouts.objects.map(object => object.mesh.geometryResPath), ["res:/before.gr2", "res:/after.gr2"]);
});

test("optional layout failure preserves the path error and builds both siblings", async () =>
{
  const { sof, records, failures, hull } = (await fixture());
  const values = await sof.BuildValuesFromDNA(dna);
  assert.equal(values._type, "EveShip2");
  const json = JSON.stringify(values);
  assert.ok(json.includes("res:/before.gr2"));
  assert.ok(json.includes("res:/after.gr2"));
  assert.ok(!json.includes("res:/missing.gr2"));
  const library = (await sof.GetSofLibraryBuilder());
  assert.deepEqual(library.GetLoadErrors(), [{ path: missing, error: failures.get(missing) }]);
  assert.equal(sof.dataMgr.HasHullData("missing"), false);
  await assert.rejects(library.FetchHull("missing"), error => error === failures.get(missing));
  records.set(missing, hull("missing"));
  const retried = await sof.BuildValuesFromDNA(dna);
  assert.ok(JSON.stringify(retried).includes("res:/missing.gr2"));
  assert.deepEqual(library.GetLoadErrors(), []);
});

for (const suffix of ["generic.black", "hulls/root.black", "factions/faction.black", "races/race.black"])
{
  test("essential failure still aborts: " + suffix, async () =>
  {
    const { sof, records } = (await fixture());
    records.delete(base + "/" + suffix);
    await assert.rejects(sof.BuildValuesFromDNA(dna), /Unavailable/);
  });
}

test("an aborted layout load is not treated as an optional missing part", async () =>
{
  const { sof } = (await fixture());
  const library = (await sof.GetSofLibraryBuilder());
  const original = library._readObject;
  library._readObject = path => path === missing ? Promise.reject(new DOMException("Cancelled", "AbortError")) : original(path);
  await assert.rejects(sof.BuildValuesFromDNA(dna), { name: "AbortError" });
});

test("a required caller sharing an optional layout read still receives its error", async () =>
{
  const { sof } = (await fixture());
  const library = (await sof.GetSofLibraryBuilder());
  const original = library._readObject;
  let release;
  let reached;
  const started = new Promise(resolve => { reached = resolve; });
  const failure = new Error("shared missing hull");
  library._readObject = path => path === missing ? new Promise((resolve, reject) => {
    release = () => reject(failure);
    reached();
  }) : original(path);
  const optional = sof.BuildValuesFromDNA(dna);
  await started;
  const required = assert.rejects(library.FetchHull("missing"), error => error === failure);
  release();
  const values = await optional;
  await required;
  assert.ok(JSON.stringify(values).includes("res:/after.gr2"));
});

test("a layout placement whose extension DNA is invalid is logged and skipped", async () =>
{
  const { sof } = (await fixture());
  const errors = [];
  const echo = (channel, type, userData, message) => errors.push(message);
  RegisterLogEcho(echo, LogType.LOGTYPE_ERR);
  let values;
  try
  {
    values = await sof.BuildValuesFromDNA(dna);
  }
  finally { UnregisterLogEcho(echo); }
  // EveSOF.cpp:3896-3900, once per build. The DNA string is empty: setup returns before composing it when a hull is
  // missing (EveSOFDNA.cpp:347-354).
  assert.deepEqual(errors.filter(message => message.includes("extentionDNA is invalid")), [
    "Creating layout placement failed because extentionDNA is invalid (probably missing assets): "
  ]);
  const layouts = values.effectChildren.find(child => child.name === "layouts");
  assert.deepEqual(layouts.objects.map(object => object.mesh.geometryResPath), ["res:/before.gr2", "res:/after.gr2"]);
});

test("a layout part's missing hull, faction or race logs the setup's error, then the placement's, once per build", async () =>
{
  const { sof, records } = (await fixture({ indexed: true }));
  const placement = (name, descriptor) => ({ name, locatorSetName: "spots", descriptor, distribution: null, isInstanced: false,
    isShared: false });
  records.set(base + "/layouts/hangar.black", layoutRecord({ name: "hangar", seed: 1, placements: [
    placement("unknown hull", { hull: "missing" }),
    placement("no hull", { hull: "" }),
    placement("unknown faction", { hull: "before", faction: "nofaction" }),
    placement("unknown race", { hull: "before", race: "norace" }),
    placement("placed", { hull: "after" })
  ] }));
  const errors = [];
  const echo = (channel, type, userData, message) => errors.push(message);
  RegisterLogEcho(echo, LogType.LOGTYPE_ERR);
  let values;
  try
  {
    values = await sof.BuildValuesFromDNA(dna);
  }
  finally { UnregisterLogEcho(echo); }
  // EveSOFDNA.cpp:349-380, then EveSOF.cpp:3896-3900; setup returns before it composes the DNA string, so it is empty.
  const invalid = "Creating layout placement failed because extentionDNA is invalid (probably missing assets): ";
  assert.deepEqual(errors, [
    // EveSOFDataMgr.cpp:1636-1637 (EveSOFDataLayout.generateLayoutData), once: with no document to load, the build runs
    // once (EveSOF._ResolveResources).
    "Layout placement (no hull) has no hull",
    "Couldn't find the requested hull: missing for layout: hangar", invalid,
    "Couldn't find at least one hull name for layout: hangar", invalid,
    "Couldn't find the requested faction: nofaction for layout: hangar", invalid,
    "Couldn't find the requested race: norace for layout: hangar", invalid
  ]);
  const layouts = values.effectChildren.find(child => child.name === "layouts");
  assert.deepEqual(layouts.objects.map(object => object.mesh.geometryResPath), ["res:/after.gr2"]);
});
