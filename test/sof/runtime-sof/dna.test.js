import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { BeClasses, getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";
import { composeStubResMan } from "../../support/stubResMan.js";
import {
  banner, bannerSet, child as hullChild, childSet, decalSet, documentObject, hazeSet, hullAnimation, hullBooster,
  hullController, hullRecord, hullSoundEmitter, installSofResMan, instancedMesh, lightSet, locatorSet, locatorSetGroup,
  material, race, raceBooster, raceDamage,
  factionAreaTypes, factionChild, factionColorSet, factionLogoSet, factionPlaneSet, factionRecord, factionSpotlightSet,
  factionVisibilityGroupSet, genericRecord, genericShader, genericDecalShader, genericDamage, genericHullDamage,
  areaMaterialRecord, patternLayerRecord, patternRecord, layoutRecord, placementRecord,
  depletionCounterRecord,
  planeSet, sofCatalogue, spotlightSet, spriteLineSet, spriteSet,
} from "../../support/sofResMan.js";
import { EDITFLAGS, LOADOBJECT_INIT_FLAG } from "../../../npm/dist/blue/exposure/consts/index.js";

// How EveSOF writes a document resMan loaded, for comparing with a synchronous resolver's.
const DOCUMENT_VALUES = { skipDefaults: true, skipGUIDs: true };

// blue.resMan has no source until something configures it, so a test that
// builds an object with a res path composes one. It answers null, which is
// what these tests already asserted - previously by accident, because
// nothing in src ever filled the old static slot.
//
// Import declarations are hoisted, so this runs after every import above
// has been evaluated, whatever order it is written in.
composeStubResMan();

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { random } from "../../../npm/dist/global/math/random.js";
import { blue, BeObjectMetadata, BlueResFileSystemForm, IBlueResFileSystem } from "../../../npm/dist/blue/index.js";
import {
  CjsSofLibraryBuilder,
  EveSOF,
  EveSOFDNA,
  EveSOFDataGeneric,
  EveSOFDataMgr,
} from "../../../npm/dist/sof/index.js";
import { EveSOFDataArea } from "../../../npm/dist/sof/shared/EveSOFDataArea.js";
import { EveSOFDataDecalIndexBuffer } from "../../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
import { EveSOFDataHull } from "../../../npm/dist/sof/hull/EveSOFDataHull.js";
import { EveSOFDataFaction } from "../../../npm/dist/sof/faction/EveSOFDataFaction.js";
import { EveSOFDataLayout } from "../../../npm/dist/sof/layout/EveSOFDataLayout.js";
import { IEveSOFDataHullExtensionPlacementDistribution } from "../../../npm/dist/sof/layout/IEveSOFDataHullExtensionPlacementDistribution.js";
import { EveSOFDataTexture } from "../../../npm/dist/sof/shared/EveSOFDataTexture.js";
import { EveSOFDataParameter } from "../../../npm/dist/sof/shared/EveSOFDataParameter.js";
import { EveSOFDataHullArea } from "../../../npm/dist/sof/hull/EveSOFDataHullArea.js";
import { EveSOFDataHullBanner } from "../../../npm/dist/sof/hull/EveSOFDataHullBanner.js";
import { EveSOFDataHullBannerSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullBannerSetItem.js";
import { EveSOFDataHullChild } from "../../../npm/dist/sof/hull/EveSOFDataHullChild.js";
import { EveSOFDataHullChildSet } from "../../../npm/dist/sof/hull/EveSOFDataHullChildSet.js";
import { EveSOFDataHullChildSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullChildSetItem.js";
import { EveSOFDataHullController } from "../../../npm/dist/sof/hull/EveSOFDataHullController.js";
import { EveSOFDataHullDecalSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullDecalSetItem.js";
import { EveSOFDataHullHazeSet } from "../../../npm/dist/sof/hull/EveSOFDataHullHazeSet.js";
import { EveSOFDataHullLightSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullLightSetItem.js";
import { EveSOFDataHullLightSetSpotLight } from "../../../npm/dist/sof/hull/EveSOFDataHullLightSetSpotLight.js";
import { EveSOFDataHullLightSetTexturedPointLight } from "../../../npm/dist/sof/hull/EveSOFDataHullLightSetTexturedPointLight.js";
import { EveSOFDataHullPlaneSet } from "../../../npm/dist/sof/hull/EveSOFDataHullPlaneSet.js";
import { EveSOFDataHullPlaneSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullPlaneSetItem.js";
import { EveSOFDataHullSpotlightSet } from "../../../npm/dist/sof/hull/EveSOFDataHullSpotlightSet.js";
import { EveSOFDataHullSpotlightSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullSpotlightSetItem.js";
import { EveSOFDataInstancedMesh } from "../../../npm/dist/sof/shared/EveSOFDataInstancedMesh.js";
import { EveSofDataMeshInstance } from "../../../npm/dist/sof/shared/EveSofDataMeshInstance.js";
import { EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings } from "../../../npm/dist/sof/layout/EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings.js";
import { EveSOFDataLogoSet } from "../../../npm/dist/sof/shared/EveSOFDataLogoSet.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { LogType, RegisterLogEcho, UnregisterLogEcho } from "../../../npm/dist/global/logging/ccpLog.js";
import {
  EveChildTurret,
  EveTurretSet,
  Tr2ConstantEffectParameter,
  Tr2Effect,
  Tr2Mesh,
  Tr2MeshArea,
  Tr2Vector4Parameter,
} from "../../../npm/dist/trinity/index.js";

const trinityConsumerEntry = new URL("../../../npm/dist/trinity/index.js", import.meta.url);
// Document-hydration compatibility tests require both migrated consumer
// families. The placeholder audio barrel is intentionally insufficient.
const audioTrinityConsumerEntry = new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url);
let hasHydrationConsumerBundles = false;
try
{
  const [ trinityConsumer, audioTrinityConsumer ] = await Promise.all([
    import(trinityConsumerEntry),
    import(audioTrinityConsumerEntry),
  ]);
  hasHydrationConsumerBundles = typeof trinityConsumer.EveShip2 === "function"
    && typeof audioTrinityConsumer.AudEmitter === "function";
}
catch
{
  // The compatibility cases activate when both owning migrations have landed.
}


function createData()
{
  return {
    hull: [
      hullRecord({
        name: "rifter",
        buildClass: 0,
        geometryResFilePath: "res:/model/rifter.gr2",
        boundingSphere: [1, 2, 3, 4],
        shapeEllipsoidCenter: [5, 6, 7],
        shapeEllipsoidRadius: [8, 9, 10],
        enableDynamicBoundingSphere: false,
        castShadow: true,
        isSkinned: false,
        sof6: false,
        opaqueAreas: [],
      }),
      hullRecord({ name: "rifter2", buildClass: 1, isSkinned: true, sof6: true, opaqueAreas: [] }),
    ],
    faction: [factionRecord({ name: "minmatar", visibilityGroupSet: { visibilityGroups: [{ str: "primary" }] } })],
    race: [race({ name: "minmatar" })],
    material: [
      material({ name: "rust", parameters: [] }),
      material({ name: "paint", parameters: [] }),
    ],
    pattern: [patternRecord({ name: "stripes" })],
    layout: [layoutRecord({ name: "antennae" }), layoutRecord({ name: "cargo" })],
    generic: genericRecord({
      materialPrefixes: [{ str: "Mtl1" }, { str: "Mtl2" }],
      variants: [{ name: "transparent", isTransparent: true, hullArea: { shader: "glass" } }],
    }),
  };
}

function createManager()
{
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(createData()), true);
  return manager;
}

test("EveSOFDNA inserts animation prefixes at the shader filename", () => {
  const dna = new EveSOFDNA();
  dna.genericData = {
    areaShaderLocation: "res:/graphics/effect/managed/space/spaceobject/v5",
    shaderPrefix: "static_",
    shaderPrefixAnimated: "skinned_",
  };
  for (const [ animated, prefix ] of [[ false, "static_" ], [ true, "skinned_" ]])
  {
    dna.isSkinned = animated;
    for (const [ suffix, expected ] of [
      [ "quad.fx", `${prefix}quad.fx` ],
      [ "quad/quadv5.fx", `quad/${prefix}quadv5.fx` ],
      [ "pbr/structurematerial/structure.fx", `pbr/structurematerial/${prefix}structure.fx` ],
    ])
    {
      assert.equal(dna.GetCompleteShaderPath(suffix), `${dna.genericData.areaShaderLocation}/${expected}`);
    }
  }
  dna.genericData.shaderPrefixAnimated = "";
  assert.equal(dna.GetCompleteShaderPath("quad/quadv5.fx"), `${dna.genericData.areaShaderLocation}/quad/quadv5.fx`);
});

test("EveSOFDataMgr lists each name as its record is keyed, so a listed name looks up as given", () => {
  // The shipped hull js4_controlT is keyed in mixed case (Carbon keys by m_name, EveSOFDataMgr.cpp:664).
  const data = createData();
  data.hull.push(hullRecord({ ...data.hull[0], name: "js4_controlT" }));
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  assert.ok(manager.ListHullDataNames().includes("js4_controlT"));
  for (const name of manager.ListHullDataNames()) assert.notEqual(manager.GetHullData(name), null, name);
  assert.equal(manager.GetHullData("js4_controlt"), null, "and only as given");
});

test("EveSOFDataMgr indexes every top-level SOF catalog", () => {
  const emptyManager = new EveSOFDataMgr();
  assert.equal(emptyManager.HasGenericData(), false);
  const manager = createManager();
  assert.equal(manager.HasGenericData(), true);
  assert.equal(manager.HasHullData("rifter"), true);
  // Carbon's lookups are exact map finds (EveSOFDataMgr.cpp:191-210).
  assert.equal(manager.HasHullData("Rifter"), false);
  assert.equal(manager.GetFactionData("minmatar").name, "minmatar");
  assert.equal(manager.GetRaceData("missing"), null);
  assert.equal(manager.HasMaterialData("rust"), true);
  assert.equal(manager.HasPatternData("stripes"), true);
  assert.deepEqual(
    manager.GetLayoutData__Vector(["cargo", "missing", "antennae", "cargo"]).map(value => value.name),
    ["cargo", "antennae", "cargo"],
  );
  const generic = EveSOFDataGeneric.generateGenericData(manager.GetGenericData());
  assert.deepEqual(generic.materialPrefixes, ["Mtl1", "Mtl2"]);
  assert.equal(generic.variants.has("transparent"), true);
});

// Carbon validates CMD_MESH as one argument and reads it nowhere (EveSOFDNA.cpp:136-142); materials come only from
// `material`.
test("a mesh command takes one argument and sets no materials, as Carbon's", async () => {
  const sof = new EveSOF();
  sof.dataMgr.SetData(createData());

  assert.equal((await sof.InspectDna("rifter:minmatar:minmatar:mesh?rust")).valid, true);
  assert.equal((await sof.InspectDna("rifter:minmatar:minmatar:mesh?rust;paint")).valid, false);

  const dna = (await sof.CreateDna("rifter:minmatar:minmatar:mesh?rust"));
  assert.equal(dna.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_MATERIAL), null);

  const material = (await sof.CreateDna("rifter:minmatar:minmatar:material?rust;paint"));
  assert.deepEqual(material.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_MATERIAL), [ "rust", "paint" ]);
});

test("lazy SOF data boots generic and publishes each requested catalog record once", async () => {
  const data = createData();
  Object.assign(data.faction[0], {
    defaultPatternName: "stripes",
    defaultPatternLayer1MaterialName: "paint",
    areaTypes: factionAreaTypes({
      Primary: { material1: "factioncoat" },
    }),
  });
  data.generic.genericWreckMaterial = areaMaterialRecord({ material1: "wreckcoat" });
  data.material.push(
    material({ name: "factioncoat", parameters: [] }),
    material({ name: "wreckcoat", parameters: [] }),
  );
  data.layout[0].placements = [{
    name: "nested",
    locatorSetName: "missing",
    descriptor: {
      hull: "rifter2",
      faction: "",
      race: "",
      material1: "rust",
      pattern: "stripes",
      layout: "cargo",
    },
  }].map(placementRecord);
  // The hull FetchHull is asked for is the record resMan builds, which has GetValues.
  const rifter = data.hull[0];
  const records = new Map([
    ["res:/dx9/model/spaceobjectfactory/generic.black", data.generic],
    ["res:/dx9/model/spaceobjectfactory/hulls/rifter.black", rifter],
    ["res:/dx9/model/spaceobjectfactory/hulls/rifter2.black", data.hull[1]],
    ["res:/dx9/model/spaceobjectfactory/factions/minmatar.black", data.faction[0]],
    ["res:/dx9/model/spaceobjectfactory/races/minmatar.black", data.race[0]],
    ["res:/dx9/model/spaceobjectfactory/materials/rust.black", data.material[0]],
    ["res:/dx9/model/spaceobjectfactory/materials/paint.black", data.material[1]],
    ["res:/dx9/model/spaceobjectfactory/materials/factioncoat.black", data.material[2]],
    ["res:/dx9/model/spaceobjectfactory/materials/wreckcoat.black", data.material[3]],
    ["res:/dx9/model/spaceobjectfactory/patterns/stripes.black", data.pattern[0]],
    ["res:/dx9/model/spaceobjectfactory/layouts/antennae.black", data.layout[0]],
    ["res:/dx9/model/spaceobjectfactory/layouts/cargo.black", data.layout[1]],
  ]);
  const calls = installSofResMan(path =>
  {
    if (!records.has(path)) throw new Error(`missing lazy SOF fixture ${path}`);
    return records.get(path);
  }).requests;
  // The folders, as the paths service lists them: a stored .black file is listed as .red (Carbon's remote file
  // system), and a file of another type is not a record.
  const folders = new Map();
  for (const path of [ ...records.keys(), "res:/dx9/model/spaceobjectfactory/hulls/unread.black", "res:/dx9/model/spaceobjectfactory/hulls/notes.txt" ])
  {
    const folder = path.slice(0, path.lastIndexOf("/"));
    if (!folders.has(folder)) folders.set(folder, new Set());
    folders.get(folder).add(path.slice(folder.length + 1).replace(/\.black$/u, ".red"));
  }
  const paths = { GetDirectoryContents: folder => new Set(folders.get(folder) ?? []) };
  const sof = new EveSOF();
  (await sof.Register({ lazyData: { paths } }));

  assert.ok((await sof.GetSofLibraryBuilder()) instanceof CjsSofLibraryBuilder);
  await sof.Initialize(blue);
  assert.deepEqual(calls, [
    "res:/dx9/model/spaceobjectfactory/generic.black",
    "res:/dx9/model/spaceobjectfactory/materials/wreckcoat.black",
  ]);
  assert.equal(sof.dataMgr.HasGenericData(), true);
  // Lazy names answer as a whole catalogue does, from the folders, before a record is read.
  assert.deepEqual(sof.dataMgr.ListHullDataNames(), ["rifter", "rifter2", "unread"]);
  assert.deepEqual(sof.dataMgr.ListFactionDataNames(), ["minmatar"]);
  assert.deepEqual(sof.dataMgr.ListMaterialDataNames(), ["factioncoat", "paint", "rust", "wreckcoat"]);
  assert.deepEqual(sof.dataMgr.ListLayoutDataNames(), ["antennae", "cargo"]);
  assert.equal(sof.dataMgr.HasHullData("rifter"), false, "listing reads no record");
  assert.equal(calls.length, 2);

  const dna = "rifter:minmatar:minmatar:layout?antennae";
  const [first, second] = await Promise.all([
    sof.BuildValuesFromDNA(dna),
    sof.BuildValuesFromDNA(dna),
  ]);
  assert.equal(first._type, "EveShip2");
  assert.deepEqual(second, first);
  assert.deepEqual(sof.dataMgr.ListHullDataNames(), ["rifter", "rifter2", "unread"]);
  assert.deepEqual(sof.dataMgr.ListFactionDataNames(), ["minmatar"]);
  assert.deepEqual(sof.dataMgr.ListRaceDataNames(), ["minmatar"]);
  assert.deepEqual(sof.dataMgr.ListMaterialDataNames(), ["factioncoat", "paint", "rust", "wreckcoat"]);
  assert.deepEqual(sof.dataMgr.ListPatternDataNames(), ["stripes"]);
  assert.deepEqual(sof.dataMgr.ListLayoutDataNames(), ["antennae", "cargo"]);

  const counts = new Map();
  for (const path of calls) counts.set(path, (counts.get(path) ?? 0) + 1);
  for (const path of records.keys()) assert.equal(counts.get(path), 1, path);

  // FetchHull answers the record's values; a forced fetch reads and installs the file again.
  const builder = (await sof.GetSofLibraryBuilder());
  const replacement = EveSOFDataHull.from({ ...data.hull[0], boundingSphere: [9, 8, 7, 6] });
  records.set("res:/dx9/model/spaceobjectfactory/hulls/rifter.black", replacement);
  assert.deepEqual(await builder.FetchHull("rifter"), rifter.GetValues({ skipGUIDs: true }));
  assert.deepEqual(await builder.FetchHull("rifter", { force: true }), replacement.GetValues({ skipGUIDs: true }));
  assert.deepEqual(Array.from(sof.dataMgr.GetHullData("rifter").boundingSphere), [9, 8, 7, 6]);
  assert.equal(counts.get("res:/dx9/model/spaceobjectfactory/generic.black"), 1);
});

test("lazy SOF answers null for a file holding another record, lists that record once read, and answers as a whole catalogue does", async () => {
  const data = createData();
  const base = "res:/dx9/model/spaceobjectfactory";
  // The hulls are the records resMan builds, whose values FetchHull answers.
  const rifter = data.hull[0];
  const records = new Map([
    [`${base}/generic.black`, data.generic],
    [`${base}/materials/wreckcoat.black`, data.material[3]],
    // The file's name is not the record's: it holds "rifter", as hulls/shoe01_t1.black holds shoe_t1.
    [`${base}/hulls/rifter01.black`, rifter],
    // Nor its case: js4_controlt.black holds js4_controlT.
    [`${base}/hulls/js4_controlt.black`, EveSOFDataHull.from({ ...data.hull[0], name: "js4_controlT" })],
    [`${base}/patterns/stripes.black`, data.pattern[0]],
  ]);
  installSofResMan(path => records.get(path) ?? null);
  const folders = new Map([
    [`${base}/hulls`, new Set(["js4_controlt.red", "rifter01.red"])],
    [`${base}/patterns`, new Set(["stripes.red"])],
  ]);
  const paths = { GetDirectoryContents: folder => new Set(folders.get(folder) ?? []) };
  const sof = new EveSOF();
  (await sof.Register({ lazyData: { paths } }));
  await sof.Initialize(blue);
  const builder = await sof.GetSofLibraryBuilder();

  assert.deepEqual(sof.dataMgr.ListHullDataNames(), ["js4_controlt", "rifter01"]);
  assert.equal(await builder.FetchHull("rifter01"), null, "the file's name has no record");
  assert.equal(await builder.FetchHull("js4_controlt"), null, "nor its lowercase");
  assert.deepEqual(sof.dataMgr.ListHullDataNames(), ["js4_controlT", "rifter"], "a read file is listed by its record's name");
  const controlT = await builder.FetchHull("js4_controlT");
  assert.equal(controlT._type, "EveSOFDataHull", "which looks up as given, as values");
  assert.equal(controlT.name, "js4_controlT");
  assert.deepEqual(await builder.FetchHull("rifter"), rifter.GetValues({ skipGUIDs: true }));
  assert.equal(await builder.FetchHull("rifter01"), null, "and is not read again");
  assert.equal(await sof.GetFactionData("missing"), null, "a file resMan cannot read is an unknown name");

  const whole = new EveSOFDataMgr();
  assert.equal(whole.SetData(createData()), true);
  assert.deepEqual(await sof.ListPatternDataNamesForHull("rifter"), whole.ListPatternDataNamesForHull("rifter"));
  assert.deepEqual(await sof.GetPatternHullDataJson("stripes", "rifter"), whole.GetPatternHullDataJson("stripes", "rifter"));

  // With a whole catalogue the builder's folders are not listed.
  records.set("res:/sof/data.black", sofCatalogue(createData()));
  (await sof.Register({ dataPath: "res:/sof/data.black" }));
  await sof.Initialize(blue);
  assert.deepEqual(sof.dataMgr.ListHullDataNames(), whole.ListHullDataNames());
});

test("lazy SOF DNA requirements include multi-hull and command catalogs", () => {
  assert.deepEqual(
    CjsSofLibraryBuilder.ParseDnaRequirements(
      "Rifter;Rifter2:Minmatar:Minmatar:MATERIAL?Rust;Paint:PATTERN?Stripes;Paint;None:LAYOUT?Antennae;Cargo",
    ),
    {
      dna: "rifter;rifter2:minmatar:minmatar:material?rust;paint:pattern?stripes;paint;none:layout?antennae;cargo",
      hulls: ["rifter", "rifter2"],
      faction: "minmatar",
      race: "minmatar",
      materials: ["rust", "paint"],
      patterns: ["stripes"],
      layouts: ["antennae", "cargo"],
    },
  );
});

// Designs in the live feed carry `MATERIAL?...`. Carbon compares command names
// exactly, so the faithful port rejected them outright.
test("a DNA string is lowercased before parsing, so case never decides validity", async () => {
  const sof = new EveSOF();
  sof.dataMgr.SetData(createData());

  assert.equal((await sof.InspectDna("rifter:minmatar:minmatar:MATERIAL?rust;paint")).valid, true);
  assert.equal((await sof.InspectDna("RIFTER:MINMATAR:MINMATAR:MATERIAL?RUST;PAINT")).valid, true);

  const dna = (await sof.CreateDna("Rifter:Minmatar:Minmatar:Material?Rust;Paint"));
  assert.deepEqual(dna.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_MATERIAL), [ "rust", "paint" ]);
  assert.deepEqual(dna.GetHullNames(), [ "rifter" ]);

  // The stored string is the folded one, so a consumer never sees a spelling
  // that would not parse again.
  assert.equal(dna.GetDnaString(), "rifter:minmatar:minmatar:material?rust;paint");
});

test("EveSOF DNA inspection distinguishes malformed and unknown selections", async () => {
  const sof = new EveSOF();
  sof.dataMgr.SetData(createData());

  assert.deepEqual((await sof.InspectDna("rifter:minmatar:minmatar")), {
    buildable: true,
    valid: true,
    error: null,
  });
  assert.deepEqual((await sof.InspectDna("rifter:minmatar")), {
    buildable: false,
    valid: false,
    error: "not-enough-parts",
  });
  assert.deepEqual((await sof.InspectDna("missing:minmatar:minmatar")), {
    buildable: false,
    valid: false,
    error: "unknown-hull",
  });
  assert.deepEqual((await sof.InspectDna("rifter:minmatar:minmatar:pattern")), {
    buildable: false,
    valid: false,
    error: "malformed-command",
  });
});

test("an unknown faction logs Carbon's error naming the faction, and the build returns null", async () => {
  const sof = new EveSOF();
  sof.dataMgr.SetData(createData());
  const errors = [];
  const echo = (_channel, _type, _userData, message) => errors.push(message);
  RegisterLogEcho(echo, LogType.LOGTYPE_ERR);
  try
  {
    assert.deepEqual(await sof.InspectDna("rifter:nosuchfaction:minmatar"), {
      buildable: false,
      valid: false,
      error: "unknown-faction",
    });
    assert.equal(await sof.BuildValuesFromDNA("rifter:nosuchfaction:minmatar"), null);
  }
  finally
  {
    UnregisterLogEcho(echo);
  }
  assert.ok(errors.some(message => message.includes("Couldn't find the requested faction nosuchfaction")
    && message.includes("rifter:nosuchfaction:minmatar")), JSON.stringify(errors));
});

test("a fresh EveSOFDataMgr exposes Carbon zero-valued damage records", () => {
  const generic = EveSOFDataGeneric.generateGenericData(new EveSOFDataMgr().GetGenericData());
  assert.equal(generic.damage.armorParticleColorMidPoint, 0);
  assert.equal(generic.damage.armorParticleTurbulenceFrequency, 0);
  assert.equal(generic.hullDamage.hullParticleColorMidpoint, 0);
  assert.equal(generic.hullDamage.hullParticleTurbulenceFrequency, 0);
});

test("EveSOFDataMgr and EveSOFDNA preserve Carbon swarm behavior defaults", () => {
  const expected = {
    mass: 1,
    speedMultiplier: 1.1,
    speedMinimum: 10,
    agility: 2,
    maxDistance0: 500,
    maxDistance1: 125,
    timeMultiplier: 1,
    maxTime: 0.2,
    speed0: 700,
    speed1: 1000,
    weightCohesion: 0.1,
    weightSeparation: 0.1,
    separationDistance: 250,
    weightAlign: 50,
    weightWander: 0.33,
    wanderFluctuation: 0.05,
    wanderDistance: 100,
    wanderRadius: 80,
    weightAnchor: 0.5,
    anchorRadius0: 75,
    anchorRadius1: 250,
    weightDecelerate: 0.1,
    maxDeceleration: 200,
    weightFormation: 1,
    formationDistance: 50,
  };
  // The missing record uses plain fallback values. Only an actual swarm stores float32 fields.
  assert.deepEqual(EveSOFDataGeneric.generateGenericData(new EveSOFDataMgr().GetGenericData()).swarmBehavior, expected);

  const data = createData();
  data.generic.swarm = documentObject({
    _type: "EveSOFDataGenericSwarm",
    speedMultiplier: 2.5,
    weightDeceleration: 0.75,
    formationDistance: 125,
  });
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const behavior = EveSOFDataGeneric.generateGenericData(manager.GetGenericData()).swarmBehavior;
  const stored = Object.fromEntries(Object.entries(expected).map(([name, value]) => [name, Math.fround(value)]));
  assert.deepEqual(behavior, {
    ...stored,
    speedMultiplier: 2.5,
    weightDecelerate: 0.75,
    formationDistance: 125,
  });
  assert.notEqual(behavior, data.generic.swarm);

  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", manager);
  assert.equal(dna.IsValid(), true);
  assert.deepEqual(dna.GetGenericSwarmProperties(), behavior);
});

test("EveSOF emits and hydrates Carbon swarm behavior on the EveShip2-derived root", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].buildClass = EveSOFDataHull.BuildClass.BUILDCLASS_SWARM;
  data.generic.swarm = documentObject({
    _type: "EveSOFDataGenericSwarm",
    speedMultiplier: 2.5,
    weightDeceleration: 0.75,
    formationDistance: 125,
  });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const root = rootNode(document);
  assert.equal(root._type, "EveSwarm");
  assert.equal(root.mass, 1);
  assert.equal(root.speedMultiplier, 2.5);
  assert.equal(root.agility, 2);
  // timeMultiplier is READWRITE, not PERSIST: Carbon sets it by SetBehavior (EveSOF.cpp:303), not as a member.
  assert.equal(Object.hasOwn(root, "timeMultiplier"), false);
  assert.equal(root.weightDeceleration, 0.75);
  assert.equal(root.formationDistance, 125);
  assert.equal(root.boosters, null);

  const behavior = EveSOFDataGeneric.generateGenericData(sof.dataMgr.GetGenericData()).swarmBehavior;
  assert.equal(Object.keys(behavior).length, 25);
  for (const [key, value] of Object.entries(behavior))
  {
    if (key === "timeMultiplier") continue;
    const fieldName = key === "weightDecelerate" ? "weightDeceleration" : key;
    assert.equal(root[fieldName], value, fieldName);
  }

  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.constructor), "EveSwarm");
  assert.equal(hydrated.root.speedMultiplier, 2.5);
  assert.equal(hydrated.root.weightDeceleration, 0.75);
  assert.equal(hydrated.root.formationDistance, 125);
  assert.equal(hydrated.root.boosters, null);
  for (const [key, value] of Object.entries(behavior))
  {
    const fieldName = key === "weightDecelerate" ? "weightDeceleration" : key;
    // EveSwarm's behaviour members are C++ floats: a value equal to the member at float32 precision is not stored.
    assert.equal(typeof value === "number" ? Math.fround(hydrated.root[fieldName]) : hydrated.root[fieldName],
      typeof value === "number" ? Math.fround(value) : value, fieldName);
  }
});

test("EveSOFDNA variants construct fresh Carbon custom hull records", () => {
  const data = createData();
  Object.assign(data.hull[0], {
    category: "frigate",
    sof6: true,
    audioPosition: [11, 12, 13],
    opaqueAreas: [
      { name: "first", index: 3, count: 2, shader: "source.fx" },
      { name: "second", index: 9, count: 4, shader: "source.fx" },
    ],
    decalAreas: [{ name: "discarded", index: 20, count: 1 }],
    children: [hullChild({ redFilePath: "res:/discarded.red" })],
    locatorSets: [locatorSet({
      name: "discarded",
      locators: [{ position: [1, 2, 3] }],
    })],
    booster: hullBooster({ items: [{ transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1] }] }),
  });
  data.generic.variants[0].hullArea = documentObject({
    _type: "EveSOFDataHullArea",
    shader: "glass.fx",
    blockedMaterials: 7,
    textures: [{ name: "DiffuseMap", resFilePath: "res:/glass_d.dds" }],
    parameters: [{ _type: "EveSOFDataParameter", name: "GlowColor", value: [1, 2, 3, 4] }],
  });
  data.generic.variants.push(documentObject({ _type: "EveSOFDataGenericVariant", name: "missing-area", isTransparent: false }));

  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const generic = EveSOFDataGeneric.generateGenericData(manager.GetGenericData());
  assert.equal(generic.variants.has("missing-area"), false);
  const source = manager.GetHullData("rifter");
  const variant = generic.variants.get("transparent");
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar:variant?transparent", manager);
  assert.equal(dna.IsValid(), true);

  const custom = dna.hullDatas[0];
  assert.equal(custom, dna.customHullData[0]);
  assert.notEqual(custom, source);
  assert.equal(custom.buildClass, source.buildClass);
  assert.equal(custom.geometryResFilePath, source.geometryResFilePath);
  assert.deepEqual(custom.boundingSphere, Array.from(source.boundingSphere));
  assert.deepEqual(custom.shapeEllipsoidCenter, Array.from(source.shapeEllipsoidCenter));
  assert.deepEqual(custom.shapeEllipsoidRadius, Array.from(source.shapeEllipsoidRadius));
  assert.deepEqual(custom.audioPosition, [11, 12, 13]);
  assert.equal(custom.enableDynamicBoundingSphere, source.enableDynamicBoundingSphere);
  assert.equal(custom.castShadow, source.castShadow);
  assert.equal(custom.isSkinned, source.isSkinned);

  assert.deepEqual(custom.opaqueAreas, []);
  assert.deepEqual(custom.decalAreas, []);
  assert.deepEqual(custom.children, []);
  assert.equal(EveSOFDataHull.getLocatorSets(custom).size, 0);
  assert.deepEqual(EveSOFDataHull.getBoosters(custom).items, []);
  assert.equal(custom.category, "");
  assert.equal(custom.sof6, false);
  assert.equal(custom.name, undefined);
  assert.equal(EveSOFDataHull.getDefaultPattern(custom).enabled, false);

  assert.deepEqual(
    custom.transparentAreas.map(area => [area.index, area.count, area.shader, area.blockedMaterials]),
    [[3, 2, "glass.fx", 7], [9, 4, "glass.fx", 7]],
  );
  assert.notEqual(custom.transparentAreas[0], custom.transparentAreas[1]);
  assert.equal("name" in custom.transparentAreas[0], false);
  assert.notEqual(custom.transparentAreas[0].textures, variant.hullAreaData.textures);
  assert.notEqual(custom.transparentAreas[0].textures, custom.transparentAreas[1].textures);
  assert.equal(EveSOFDataTexture.getMapByName(custom.transparentAreas[0].textures).get("DiffuseMap").resFilePath,
    "res:/glass_d.dds");
  assert.deepEqual(EveSOFDataParameter.getMapByName(custom.transparentAreas[0].parameters).get("GlowColor"),
    [1, 2, 3, 4]);

  const unknown = new EveSOFDNA();
  unknown.Setup("rifter:minmatar:minmatar:variant?unknown", manager);
  // Bug (EveSOFDNA.cpp:150-160; Carbon known defect CE-362): a one-argument variant always validates.
  assert.equal(unknown.ValidateContent(), true);
  assert.equal(unknown.customHullData.length, 1);
  assert.equal(unknown.hullDatas[0], unknown.customHullData[0]);
  assert.deepEqual(unknown.hullDatas[0].opaqueAreas, []);
  assert.deepEqual(unknown.hullDatas[0].transparentAreas, []);
  assert.equal(unknown.hullDatas[0].category, "");
});

test("EveSOFDataMgr rejects duplicates and supports deterministic reload", () => {
  const manager = createManager();
  const duplicate = createData();
  duplicate.pattern.push(patternRecord({ name: "stripes" }));
  assert.equal(manager.SetData(duplicate), false);
  assert.equal(manager.SetData(createData()), true);
  assert.equal(manager.HasLayoutData("antennae"), true);
});

test("EveSOF async data loading consumes one deduplicated object result", async () => {
  const data = createData();
  let loads = 0;
  installSofResMan(path =>
  {
    loads += 1;
    assert.equal(path, "res:/sof/data.black");
    return sofCatalogue(data);
  });
  const sof = (await new EveSOF().Register({ dataPath: "res:/sof/data.black" }));

  const first = sof.LoadData();
  const second = sof.LoadData();
  assert.equal(await first, true);
  assert.equal(await second, true);
  assert.equal(loads, 1);
  assert.equal(sof.dataMgr.HasHullData("rifter"), true);

  (await sof.Register({ resources: { exists: async () => true } }));
  assert.equal(await sof.LoadData("RES:\\SOF\\DATA.BLACK"), true);
  assert.equal(loads, 2);
  (await assert.rejects(async () => (await sof.Register({ resources: "" })), /must be an object or null/));
  (await assert.rejects(async () => (await sof.Register({ resources: { getObject: null } })), /getObject was removed/));
  assert.equal(loads, 2);
});

test("EveSOFDataMgr.LoadData loads the catalogue through resMan and reports a missing one", async () => {
  // Carbon: BeResMan->LoadObject<EveSOFData>( filePath ), then SetData (EveSOFDataMgr.cpp:592-610).
  const manager = new EveSOFDataMgr();
  let attempts = 0;
  const requests = installSofResMan(async () => {
    attempts += 1;
    if (attempts === 1) return null;
    if (attempts === 2) throw new Error("temporary load failure");
    return attempts === 3 ? createData() : sofCatalogue(createData());
  }).requests;

  assert.equal(await manager.LoadData("res:/sof/data.black"), false);
  await assert.rejects(manager.LoadData("res:/sof/data.black"), /temporary load failure/);
  // An object of another class is refused, as Carbon's LoadObject<EveSOFData> refuses it.
  assert.equal(await manager.LoadData("res:/sof/data.black"), false);
  assert.equal(manager.HasHullData("rifter"), false);
  assert.equal(await manager.LoadData("res:/sof/data.black"), true);
  assert.equal(manager.HasHullData("rifter"), true);
  assert.deepEqual(requests, ["res:/sof/data.black", "res:/sof/data.black", "res:/sof/data.black", "res:/sof/data.black"]);
});

test("EveSOFDataMgr deeply projects Carbon extension layouts for DNA consumers", () => {
  const data = createData();
  data.hull[0].locatorSets = [locatorSet({
    name: "hardpoints",
    locators: [{
      position: [1, 2, 3],
      rotation: [0, 0, 0, 1],
      scaling: [1, 1, 1],
      boneIndex: 4,
    }],
  })];
  const layout = {
    name: "deep",
    seed: -1,
    randomizeSeedOnLoad: true,
    depletionCounters: [{ name: "root", value: 2 }],
    placements: [{
      name: "outer",
      enabled: false,
      depletionCounters: [{ name: "group", value: 3 }],
      distributionConditions: [{ chanceOfUsage: 0.25 }],
      placements: [{
        name: "antenna",
        locatorSetName: "hardpoints",
        offset: [4, 5, 6],
        descriptor: {
          hull: "rifter2",
          faction: "minmatar",
          race: "minmatar",
          pattern: "stripes",
          material1: "rust",
          layout: "cargo",
        },
        distribution: {
          completeness: 0.75,
          placementBias: [1, 2, 3],
          centerBias: 0.5,
          cap: 7,
          randomRotationStepSizeYPR: [0, 0.5, 0, 0.5],
          randomRotationMaxSteps: [1, 2, 3],
          randomScaleMin: [0.5, 0.6, 0.7],
          randomScaleMax: [1.5, 1.6, 1.7],
          uniformScale: false,
          occupyLocators: false,
        },
        distributionConditions: [
          { parentDescriptor: { hull: "rifter", material2: "paint" } },
          { depletionCounters: [{ name: "leaf", value: 4 }] },
          { chanceOfUsage: 0.6 },
          { displayFilter: 3 },
        ],
        isInstanced: false,
        isShared: true,
        extendsBoundingSphere: false,
      }, {
        name: "defaulted",
        locatorSetName: "hardpoints",
        // A placement's constructor makes a distribution (EveSOFData.cpp:1098); a file can write none.
        distribution: null,
      }],
    }],
  };
  data.layout = [layoutRecord(layout)];

  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  assert.deepEqual(EveSOFDataMgr.DistributionMethod, {
    RANDOM_INCLUCION: 0,
    PARENT_MATCH: 1,
    DEPLETION_COUNTER: 2,
    GRAPHIC_SETTING_MAP: 3,
  });

  const projected = EveSOFDataLayout.generateLayoutData(manager.GetLayoutData("deep"));
  const group = projected.placements[0];
  const leaf = group.placements[0];
  assert.equal(projected.seed, 0xffffffff);
  assert.equal(projected.scrambleSeed, true);
  assert.deepEqual(projected.depletionCounters, [{ counterName: "root", counterValue: 2 }]);
  assert.equal(group.isAGroup, true);
  assert.equal(group.enabled, false);
  assert.deepEqual(group.depletionCounters, [{ counterName: "group", counterValue: 3 }]);
  assert.equal(group.placementConditions[0].distributionType, 0);
  assert.equal(group.placementConditions[0].triggerChance, 0.25);
  assert.equal(leaf.isAGroup, false);
  assert.equal(leaf.hasDistribution, true);
  assert.equal(leaf.isInstanced, false);
  assert.equal(leaf.isShared, true);
  assert.equal(leaf.extendsBoundingSphere, false);
  assert.equal(leaf.extendsShieldEllipsoid, true);
  assert.deepEqual(leaf.descriptor, {
    hull: "rifter2",
    faction: "minmatar",
    race: "minmatar",
    pattern: "stripes",
    material1: "rust",
    material2: "",
    material3: "",
    material4: "",
    layout: "cargo",
    seed: "",
  });
  assert.equal(leaf.distribution.uniformScaling, false);
  assert.equal(leaf.distribution.occupyLocators, false);
  // The distribution record holds float32 vectors.
  assert.deepEqual(leaf.distribution.randomScaleMax, [1.5, 1.6, 1.7].map(Math.fround));
  assert.deepEqual(
    leaf.placementConditions.map(value => value.distributionType),
    [1, 2, 0, 3],
  );
  assert.equal(leaf.placementConditions[0].spaceObjectParentDescriptor.material2, "paint");
  assert.deepEqual(leaf.placementConditions[1].depletionCounters, [
    { counterName: "leaf", counterValue: 4 },
  ]);
  assert.equal(leaf.placementConditions[2].triggerChance, Math.fround(0.6));
  assert.equal(leaf.placementConditions[3].displayModifier, 3);
  assert.equal(group.placements[1].hasDistribution, false);
  // Carbon's value-initialized ExtensionPlacementDistribution (EveSOFDataMgr.h:128-140), unread while hasDistribution
  // is false.
  assert.deepEqual(group.placements[1].distribution.randomScaleMin, [0, 0, 0]);

  layout.depletionCounters[0].value = 99;
  layout.placements[0].placements[0].descriptor.hull = "mutated";
  layout.placements[0].placements[0].distribution.randomScaleMax[0] = 99;
  assert.equal(projected.depletionCounters[0].counterValue, 2);
  assert.equal(leaf.descriptor.hull, "rifter2");
  assert.equal(leaf.distribution.randomScaleMax[0], 1.5);

  assert.equal(manager.UpdateLayout("deep", layoutRecord({
    name: "deep",
    seed: 9,
    placements: [{ name: "replacement", locatorSetName: "hardpoints" }],
  })), true);
  assert.equal(EveSOFDataLayout.generateLayoutData(manager.GetLayoutData("deep")).placements[0].name, "replacement");

  manager.UpdateLayout("deep", layoutRecord(layout));
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar:layout?deep", manager);
  assert.equal(dna.GetLayoutCount(), 1);
  assert.equal(dna.GetLayoutData(0).name, "deep");
  assert.equal(dna.GetLayoutData(1), null);
  assert.deepEqual(dna.GetPlacementLocators(0, "hardpoints")[0].position, [1, 2, 3]);
});

test("EveSOFDNA indexes all seven Carbon decal minimum-screen-size usages", () => {
  const data = createData();
  const expected = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5];
  Object.assign(data.generic, {
    decalMinScreenSizeSTANDARD: expected[0],
    decalMinScreenSizeKILLCOUNTER: expected[1],
    decalMinScreenSizeHOLE: expected[2],
    decalMinScreenSizeCYLINDRICAL: expected[3],
    decalMinScreenSizeGLOWCYLINDRICAL: expected[4],
    decalMinScreenSizeGLOWSTANDARD: expected[5],
    decalMinScreenSizeLOGO: expected[6],
  });

  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", manager);
  assert.deepEqual(
    expected.map((value, usage) => dna.GetDecalMinScreenSize(usage)),
    expected,
  );
  assert.equal(dna.GetDecalMinScreenSize(7), undefined);
});

test("EveSOF layouts draw Carbon's TriRand, occupy locators and restore a scrambled seed", async () => {
  const data = createData();
  data.hull[0].locatorSets = [locatorSet({
    name: "hardpoints",
    locators: [
      { position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 2 },
      { position: [2, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 3 },
    ],
  }), locatorSet({
    name: "utility",
    locators: [
      { position: [0, 4, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 5 },
    ],
  })];
  const distributed = (name, locatorSetName) => ({
    name,
    locatorSetName,
    isInstanced: false,
    descriptor: { hull: "rifter2" },
    distribution: {
      completeness: 1,
      placementBias: [0, 0, 0],
      centerBias: 0,
      cap: 0,
      randomRotationStepSizeYPR: [0, 0, 0, 1],
      randomRotationMaxSteps: [0, 0, 0],
      randomScaleMin: [1, 1, 1],
      randomScaleMax: [2, 2, 2],
      uniformScale: true,
      occupyLocators: true,
    },
  });
  data.layout = [layoutRecord({
    name: "deterministic",
    seed: 1337,
    placements: [
      distributed("first", "hardpoints"),
      { name: "occupied", locatorSetName: "hardpoints", isInstanced: false, descriptor: { hull: "rifter2" } },
    ],
  }), layoutRecord({
    name: "scrambled",
    seed: 1337,
    randomizeSeedOnLoad: true,
    placements: [distributed("second-layout", "utility")],
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = "rifter:minmatar:minmatar:layout?deterministic;scrambled";
  // A scrambled seed adds the build's time (EveSOF.cpp:3501-3504); a build given the time an earlier one kept repeats it.
  const first = await sof.BuildValuesFromDNA(dna, { layoutTime: 10 });
  assert.equal(sof.GetLayoutTime(first), 10);
  assert.equal(Object.hasOwn(first, "__bluemetadata__"), false);
  // The scrambled layout restores the seed it found (EveSOF.cpp:3514-3517): the deterministic layout's last state.
  assert.equal(random.triRandGetSeed(), 328814);
  assert.deepEqual(await sof.BuildValuesFromDNA(dna, { layoutTime: 10 }), first);

  const hulls = layoutHulls(first);
  // "first" takes both hardpoints, so "occupied" finds none (EveSOF.cpp:3868-3876); "second-layout" takes utility.
  assert.equal(hulls.length, 3);
  assert.deepEqual(hulls.map(hull => Array.from(hull.translation)), [ [ 1, 0, 0 ], [ 2, 0, 0 ], [ 0, 4, 0 ] ]);
  assert.ok(Math.abs(hulls[0].scaling[0] - 1.8445432782173157) < 1e-7);
  assert.ok(Math.abs(hulls[1].scaling[0] - 1.4605076909065247) < 1e-7);
  // Each placement takes the next part tag (EveSOF.cpp:201, :4006).
  assert.deepEqual(hulls.map(hull => hull.partTag), [ 1, 2, 3 ]);
});

test("EveSOF numbers an ordinary layout placement's parts from the build's first part tag", async () => {
  const data = createData();
  data.hull[0].locatorSets = [locatorSet({
    name: "hardpoints",
    locators: [
      { position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 2 },
      { position: [2, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 3 },
    ],
  })];
  data.layout = [layoutRecord({
    name: "plain",
    placements: [{ name: "parts", locatorSetName: "hardpoints", isInstanced: false, descriptor: { hull: "rifter2" } }],
  })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const hulls = layoutHulls(await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?plain"));
  // The root build starts at 1, as NO_PART_TAG is 0, and each part of the placement takes the next
  // (EveSOF.cpp:201, :285, :4006).
  assert.deepEqual(hulls.map(hull => hull.partTag), [ 1, 2 ]);
});

test("EveSOF composes randomized locator rotations in Carbon quaternion order", async () => {
  const data = createData();
  const halfSqrt = Math.sqrt(0.5);
  data.hull[0].locatorSets = [locatorSet({
    name: "rotated",
    locators: [{
      position: [0, 0, 0],
      rotation: [halfSqrt, 0, 0, halfSqrt],
      scaling: [1, 1, 1],
      boneIndex: 1,
    }],
  })];
  data.layout = [layoutRecord({
    name: "random-rotation",
    seed: 1337,
    placements: [{
      name: "placed",
      locatorSetName: "rotated",
      isInstanced: false,
      descriptor: { hull: "rifter2" },
      distribution: {
        completeness: 1,
        placementBias: [0, 0, 0],
        centerBias: 0,
        cap: 0,
        randomRotationStepSizeYPR: [0, halfSqrt, 0, halfSqrt],
        randomRotationMaxSteps: [1, 0, 0],
        randomScaleMin: [1, 1, 1],
        randomScaleMax: [1, 1, 1],
        uniformScale: true,
        occupyLocators: true,
      },
    }],
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const hull = layoutHulls(await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?random-rotation"))[0];
  const expected = [0.5, 0.5, -0.5, 0.5];
  const dot = Array.from(hull.rotation).reduce(
    (sum, value, index) => sum + value * expected[index],
    0,
  );
  assert.ok(Math.abs(dot) > 1 - 1e-5, "randomized locator rotation");
});

test("EveSOF layouts keep Carbon's condition quirks and nested transform order", async () => {
  const data = createData();
  data.hull[0].locatorSets = [locatorSet({
    name: "root",
    locators: [{ position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 1 }],
  })];
  data.hull[1].locatorSets = [locatorSet({
    name: "nested",
    locators: [{ position: [0, 0, 3], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 7 }],
  })];
  // No distribution, so the parts share the one locator (a placement's constructor makes one, EveSOFData.cpp:1098).
  const leaf = (name, conditions = []) => ({
    name,
    locatorSetName: "root",
    isInstanced: false,
    descriptor: { hull: "rifter2" },
    distribution: null,
    distributionConditions: conditions,
  });
  // A condition of no known class: the base class, which none of Carbon's casts matches.
  const unknown = placementRecord(leaf("unknown"));
  unknown.distributionConditions.push(new IEveSOFDataHullExtensionPlacementDistribution());
  data.layout = [layoutRecord({
    name: "parent",
    seed: 1337,
    placements: [
      leaf("strict-random", [{ chanceOfUsage: 0.8810139894485474 }]),
      leaf("wrong-faction", [{ parentDescriptor: { faction: "amarr" } }]),
      leaf("ignored-parent-fields", [{ parentDescriptor: { hull: "ignored", faction: "minmatar" } }]),
      leaf("depletion", [{ depletionCounters: [{ name: "unused", value: 1 }] }]),
      leaf("high", [{ displayFilter: 4 }]),
      unknown,
      {
        name: "nested-request",
        locatorSetName: "root",
        isInstanced: false,
        offset: [0, 2, 0],
        descriptor: { hull: "rifter2", layout: "nested" },
        distribution: null,
      },
    ],
  }), layoutRecord({
    name: "nested",
    seed: 5,
    placements: [{
      name: "nested-leaf",
      locatorSetName: "nested",
      isInstanced: false,
      descriptor: { hull: "rifter" },
      distribution: null,
    }],
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const hulls = layoutHulls(await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?parent"));
  // strict-random draws 0.8810139894485474 and needs more; wrong-faction differs; high asks for TR2SM_3_0_DEPTH, and
  // SOF compares Tr2Renderer's default TR2SM_3_0_HI; a condition of no known class is a random inclusion with no
  // chance. ignored-parent-fields passes (Carbon reads only the faction and race), and so does depletion.
  // nested-request's descriptor names a layout, so its own layout follows it (EveSOF.cpp:3647-3657, :4214).
  assert.deepEqual(hulls.map(hull => Array.from(hull.translation)),
    [ [ 1, 0, 0 ], [ 1, 0, 0 ], [ 1, 2, 0 ], [ 1, 2, 3 ] ]);
  assert.equal(await sof.BuildValuesFromDNA("missing:minmatar:minmatar"), null);
});

test("SOF emits and hydrates non-instanced, instanced, and shared layout placement graphs", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].boundingSphere = [0, 0, 0, 1];
  data.hull[0].shapeEllipsoidCenter = [0, 0, 0];
  data.hull[0].shapeEllipsoidRadius = [1, 1, 1];
  data.hull[0].locatorSets = [locatorSet({
    name: "ordinary",
    locators: [{ position: [1, 2, 3], rotation: [0, 0, 0, 1], scaling: [2, 2, 2], boneIndex: 4 }],
  }), locatorSet({
    name: "instanced",
    locators: [
      { position: [5, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 6 },
      { position: [7, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 8 },
    ],
  }), locatorSet({
    name: "shared",
    locators: [
      { position: [0, 9, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 10 },
      { position: [0, 11, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 12 },
    ],
  }), locatorSet({
    name: "controlled",
    locators: [{ position: [0, 0, 20], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 14 }],
  }), locatorSet({
    name: "damage",
    locators: [{ position: [0, 0, 0], rotation: [0, 0, 0, 1], scaling: [9, 9, 9], boneIndex: 16 }],
  })];
  data.hull.push(hullRecord({
    name: "controlled",
    buildClass: 1,
    geometryResFilePath: "res:/model/controlled.gr2",
    boundingSphere: [0, 0, 0, 1],
    shapeEllipsoidCenter: [0, 0, 0],
    shapeEllipsoidRadius: [1, 1, 1],
    castShadow: false,
    isSkinned: true,
    sof6: true,
    opaqueAreas: [],
    childSets: [childSet({
      items: [{
        redFilePath: "res:/layout-child.red",
        buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
      }],
    })],
    soundEmitters: [hullSoundEmitter({
      name: "placed-audio",
      prefix: "layout_",
      position: [1, 0, 0],
      rotation: [0, 0, 0, 1],
      attenuationScalingFactor: 3,
    })],
    controllers: [hullController({
      path: "res:/layout-controller.red",
      buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
    })],
  }));
  data.hull[1].geometryResFilePath = "res:/model/extension.gr2";
  data.hull[1].isSkinned = false;
  data.hull[1].castShadow = true;
  data.hull[1].reflectionMode = 2;
  data.hull[1].boundingSphere = [0, 0, 0, 1];
  data.hull[1].shapeEllipsoidCenter = [0, 0, 0];
  data.hull[1].shapeEllipsoidRadius = [1, 2, 3];
  data.hull[1].locatorSets = [locatorSet({
    name: "damage",
    locators: [{
      position: [1, 0, 0],
      rotation: [0, 0, 0, 1],
      scaling: [3, 4, 5],
      boneIndex: 15,
    }],
  })];
  data.hull[1].opaqueAreas = [{
    name: "Extension Hull",
    index: 3,
    count: 2,
    areaType: 0,
    blockedMaterials: 0,
    shader: "extension.fx",
    textures: [],
    parameters: [],
  }];
  data.hull[1].decalAreas = [{
    name: "Extension Decal Area",
    index: 5,
    count: 1,
    areaType: 0,
    blockedMaterials: 0,
    shader: "extension.fx",
    textures: [],
    parameters: [],
  }];
  data.hull[1].decalSets = [decalSet({
    name: "extension-decals",
    visibilityGroup: "primary",
    items: [{
      name: "extension-decal",
      usage: EveSOFDataHullDecalSetItem.Usage.USAGE_STANDARD,
      position: [1, 0, 0],
      rotation: [0, 0, 0, 1],
      scaling: [1, 1, 1],
      indexBuffers: [{ indexBuffer: new Uint32Array([2, 4, 6]) }],
    }],
  })];
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.shaderPrefix = "static_";
  data.generic.shaderPrefixAnimated = "skinned_";
  data.generic.areaShaders = [{
    shader: "extension.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.layout = [layoutRecord({
    name: "graph",
    seed: 7,
    placements: [{
      name: "ordinary",
      locatorSetName: "ordinary",
      descriptor: { hull: "rifter2" },
      isInstanced: false,
      isShared: false,
      extendsBoundingSphere: false,
      extendsShieldEllipsoid: true,
    }, {
      name: "instanced",
      locatorSetName: "instanced",
      descriptor: { hull: "rifter2" },
      isInstanced: true,
      isShared: false,
      extendsBoundingSphere: true,
      extendsShieldEllipsoid: false,
    }, {
      name: "shared",
      locatorSetName: "shared",
      descriptor: { hull: "rifter2" },
      isInstanced: true,
      isShared: true,
      extendsBoundingSphere: false,
      extendsShieldEllipsoid: false,
    }, {
      name: "controlled",
      locatorSetName: "controlled",
      descriptor: { hull: "controlled" },
      isInstanced: false,
      isShared: false,
      extendsBoundingSphere: false,
      extendsShieldEllipsoid: false,
    }],
  })];

  const sof = new EveSOF();
  (await sof.SetChildResourceResolver(path => path === "res:/layout-child.red" ? {
    kind: "EveChildMesh",
    target: "effectChildren",
    fields: { name: "layout-effect", mesh: null, decals: [], attachments: [], lights: [] },
  } : null));
  (await sof.SetObjectResourceResolver((path, context) => {
    if (path === "res:/layout-controller.red" && context.role === "controller")
    {
      return { kind: "Tr2ControllerReference", fields: { path } };
    }
    return null;
  }));
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?graph"));
  const root = rootNode(document);
  assert.deepEqual(root.boundingSphereCenter, [3.5, 0, 0]);
  assert.equal(root.boundingSphereRadius, 4.5);
  assert.deepEqual(root.shapeEllipsoidCenter, [1, 2, 3]);
  assert.deepEqual(root.shapeEllipsoidRadius, [2, 4, 6].map(value => value * Math.sqrt(3)),
    "AxisAlignedEllipsoid_inline.h:89-91: IncludeBox grows the box's half size by sqrt(3)");
  const children = root.effectChildren.map(ref => referencedNode(document, ref));
  const layouts = children.find(node => node._type === "EveChildContainer" && node.name === "layouts");
  const shared = children.find(node => node._type === "EveChildInstancedMeshes");
  assert.ok(layouts);
  assert.ok(shared);
  assert.equal(layouts.objects.length, 3);

  const ordinary = referencedNode(document, layouts.objects[0]);
  assert.equal(ordinary._type, "EveChildMesh");
  assert.equal(ordinary.name, "Hull");
  assert.equal(ordinary.decals.length, 1);
  assert.deepEqual(ordinary.scaling, [2, 2, 2]);
  assert.deepEqual(ordinary.translation, [1, 2, 3]);

  const instanced = referencedNode(document, layouts.objects[1]);
  const instancedMesh = referencedNode(document, instanced.mesh);
  const runtimeData = referencedNode(document, instancedMesh.instanceGeometryResource);
  assert.equal(instanced.name, "Instanced Hull");
  assert.equal(instancedMesh._type, "Tr2InstancedMesh");
  assert.equal(instanced.decals.length, 1);
  const instancedDecal = referencedNode(document, instanced.decals[0]);
  const instancedDecalEffect = referencedNode(document, instancedDecal.decalEffect);
  assert.ok(instancedDecalEffect.options.some(ref => (
    referencedNode(document, ref).value === "SOIA_ENABLED"
  )));
  for (const areaRef of instancedMesh.opaqueAreas)
  {
    const areaEffect = referencedNode(document, referencedNode(document, areaRef).effect);
    assert.ok(areaEffect.options.some(ref => (
      referencedNode(document, ref).value === "SOIA_ENABLED"
    )));
  }
  assert.deepEqual(runtimeData.rows.map(row => row.transform0[3]), [5, 7]);
  assert.deepEqual(runtimeData.rows.map(row => row.boneIndex), [6, 8]);
  assert.equal(instanced.instanceTransforms.length, 2);

  const controlled = layouts.objects
    .map(ref => referencedNode(document, ref))
    .find(node => node._type === "EveChildContainer" && node.name === "controlled");
  assert.ok(controlled);
  assert.equal(controlled.objects.length, 2);
  assert.equal(controlled.observers.length, 1);
  assert.equal(controlled.controllers.length, 1);
  assert.equal(typeof referencedNode(document, referencedNode(document, controlled.objects[0]).animationUpdater)._type, "string");
  assert.equal(referencedNode(document, controlled.animationOwner), referencedNode(document, controlled.objects[0]));
  const controlledObserver = referencedNode(document, controlled.observers[0]);
  assert.deepEqual(controlledObserver.position, [1, 0, 20]);
  const controlledEmitter = referencedNode(document, controlledObserver.observer);
  assert.equal(controlledEmitter._type, "AudEmitter");
  assert.equal(controlledEmitter.eventPrefix, "layout_");
  assert.equal(controlledObserver.raw, undefined);
  const controlledEffect = controlled.objects
    .map(ref => referencedNode(document, ref))
    .find(node => node.name === "layout-effect");
  assert.equal(controlledEffect.name, "layout-effect");

  assert.equal(shared.name, "SharedInstancedMeshes");
  assert.equal(shared.meshes.length, 1);
  const sharedMesh = referencedNode(document, shared.meshes[0]);
  assert.equal(sharedMesh._type, "EveChildInstancedMeshes::Mesh");
  assert.equal(sharedMesh.instances.length, 2);
  assert.equal(sharedMesh.areas.length, 2);
  const sharedAreas = sharedMesh.areas.map(ref => referencedNode(document, ref));
  assert.deepEqual(
    sharedAreas.map(area => area.batchType),
    [0, 0],
  );
  const sharedEffect = referencedNode(
    document,
    sharedAreas[0].effect,
  );
  assert.ok(sharedEffect.options.some(ref => (
    referencedNode(document, ref).value === "SOIA_SHARED"
  )));
  assert.equal(valueModels(document).filter(node => node._type === "EveSpaceObjectDecal").length, 2);
  const damageSet = root.locatorSets
    .map(ref => referencedNode(document, ref))
    .find(node => node.name === "damage");
  assert.ok(damageSet);
  // Only the ship's own and INSTANCED placements' damage locators bake into
  // the root set; non-instanced placements own theirs on the child and the
  // object merges them at runtime (Carbon EveSOF.cpp:4171-4174).
  assert.equal(damageSet.locators.length, 5);
  const damageLocators = damageSet.locators.map(ref => fieldsOf(referencedNode(document, ref)));
  assert.deepEqual(damageLocators.slice(1, 3).map(locator => locator.position), [
    [6, 0, 0],
    [8, 0, 0],
  ]);
  assert.deepEqual(damageLocators.slice(3).map(locator => locator.position), [
    [1, 9, 0],
    [1, 11, 0],
  ]);
  assert.deepEqual(damageLocators[1].scale, [3, 4, 5]);
  assert.equal(damageLocators[1].boneIndex, 15);
  const ordinaryOwnedSets = ordinary.ownedLocatorSets
    .map(ref => referencedNode(document, ref));
  const ordinaryOwnedDamage = ordinaryOwnedSets.find(node => node.name === "damage");
  assert.ok(ordinaryOwnedDamage);
  const ordinaryOwnedLocator = fieldsOf(referencedNode(document, ordinaryOwnedDamage.locators[0]));
  assert.deepEqual(ordinaryOwnedLocator.position, [1, 0, 0]);
  assert.deepEqual(ordinaryOwnedLocator.scale, [3, 4, 5]);
  assert.equal(ordinaryOwnedLocator.boneIndex, 15);

  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  const hydratedLayouts = hydrated.root.effectChildren.find(child => child.name === "layouts");
  const hydratedShared = hydrated.root.effectChildren.find(child => child.name === "SharedInstancedMeshes");
  assert.equal(hydratedLayouts.objects[1].mesh.instanceGeometryResource.GetCount(), 2);
  assert.equal(hydratedLayouts.objects[1].GetInstanceTransforms().length, 2);
  assert.equal(hydratedLayouts.objects[1].decals.length, 1);
  assert.deepEqual(hydratedLayouts.objects[1].decals[0].GetStaticIndexBuffers(), [[2, 4, 6]]);
  const hydratedControlled = hydratedLayouts.objects.find(child => child.name === "controlled");
  assert.equal(hydratedControlled.objects[0].name, "Hull");
  assert.equal(hydratedControlled.objects[1].name, "layout-effect");
  assert.equal(hydratedControlled.observers.length, 1);
  assert.equal(hydratedControlled.controllers.length, 1);
  assert.equal(hydratedControlled.animationOwner, hydratedControlled.objects[0]);
  assert.equal(getRegisteredClassName(hydratedControlled.objects[0].animationUpdater.constructor), "Tr2GrannyAnimation");
  assert.equal(getRegisteredClassName(hydratedControlled.observers[0].observer.constructor), "AudEmitter");
  assert.equal(hydratedControlled.observers[0].observer.eventPrefix, "layout_");
  assert.equal(hydratedShared.GetMeshCount(), 1);
  const sharedData = hydratedShared.GetMeshData(0);
  assert.equal(sharedData.instances.length, 2);
  assert.equal(sharedData.areas.length, 2);
  assert.equal(getRegisteredClassName(sharedData.areas[0].effect.constructor), "Tr2Effect");
  assert.equal(hydratedShared.meshes.length, 1);
  assert.equal(getRegisteredClassName(hydratedShared.meshes[0].constructor), "EveChildInstancedMeshes::Mesh");
  assert.equal(getRegisteredClassName(hydratedShared.meshes[0].instances[0].constructor), "EveInstancedMeshManager::StaticPerInstanceData");
  // EveSOF.cpp:4113-4125: the layout's shared mesh goes through AddMesh, which makes it drawable.
  assert.ok(DrawsOpaque(hydratedShared.meshes[0]));
  const hydratedDamage = hydrated.root.locatorSets.find(set => set.name === "damage");
  assert.equal(hydratedDamage.locators.length, 5);
  assert.deepEqual(Array.from(hydratedDamage.locators[1].scale), [3, 4, 5]);
  // The non-instanced placement's damage locator lives on the child and the
  // object lifts it into object space at runtime through the child transform.
  const hydratedOrdinary = hydratedLayouts.objects[0];
  assert.equal(hydratedOrdinary.ownedLocatorSets.some(set => set.name === "damage"), true);
  const mergedCount = hydrated.root.GetDamageLocatorCount();
  assert.ok(mergedCount > 5, `merged damage count ${mergedCount} should exceed the root's 5`);
  const mergedOrdinary = hydrated.root.GetDamageLocator(5, vec3.create());
  [3, 2, 3].forEach((value, index) => {
    assert.ok(Math.abs(mergedOrdinary[index] - value) < 1e-5, `merged position[${index}] ${mergedOrdinary[index]}`);
  });
});

/** Whether the instanced mesh manager's opaque pass takes a mesh (EveInstancedMeshManager::InstanceFlags::MatchesFilter). */
function DrawsOpaque(mesh)
{
  const filter = new mesh.flags.constructor();
  filter.AddBatchType(0);
  return mesh.flags.MatchesFilter(filter);
}

test("EveSOFDataMgr recursively normalizes locator sets in Carbon order", () => {
  const data = createData();
  data.hull[0].opaqueAreas = [
    { index: 4, count: 1 },
    { index: 9, count: 1 },
    { index: 4, count: 1 },
  ];
  data.hull[0].locatorSets = [
    locatorSet({
      name: "A",
      locators: [{ position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 2 }],
    }),
    locatorSetGroup({
      name: "ignored-group",
      locatorSets: [
        locatorSet({
          name: "B",
          locators: [{ position: [2, 0, 0], rotation: [0, 0, 0, 1], scaling: [2, 2, 2], boneIndex: 3 }],
        }),
        locatorSetGroup({
          name: "nested",
          locatorSets: [locatorSet({
            name: "A",
            locators: [{ position: [3, 0, 0], rotation: [0, 0, 0, 1], scaling: [3, 3, 3], boneIndex: 4 }],
          })],
        }),
      ],
    }),
    locatorSet({ name: "empty", locators: [] }),
  ];
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const hull = manager.GetHullData("rifter");

  const locatorSets = EveSOFDataHull.getLocatorSets(hull);
  assert.deepEqual([...locatorSets.keys()], ["A", "B"]);
  assert.deepEqual(locatorSets.get("A").map(locator => locator.uniqueID), [0, 2]);
  assert.equal(locatorSets.get("B")[0].uniqueID, 1);
  assert.equal(locatorSets.has("ignored-group"), false);
  assert.equal(locatorSets.has("empty"), false);
  assert.equal(EveSOFDataHull.getMeshIndexToOpaqueAreaLookup(hull).get(4), 2);
  assert.equal(EveSOFDataHull.getMeshIndexToOpaqueAreaLookup(hull).get(9), 1);
});

test("SOF locator sets apply Carbon placement matrix order and retain authored metadata", async () => {
  const data = createData();
  const halfSqrt = Math.sqrt(0.5);
  data.hull[0].locatorSets = [locatorSet({
    name: "placement",
    locators: [{
      position: [10, 20, 30],
      rotation: [0, 0, halfSqrt, halfSqrt],
      scaling: [2, 3, 4],
      boneIndex: 5,
    }],
  })];
  Object.assign(data.hull[1], {
    geometryResFilePath: "res:/model/extension.gr2",
    boundingSphere: [0, 0, 0, 1],
    shapeEllipsoidCenter: [0, 0, 0],
    shapeEllipsoidRadius: [1, 1, 1],
    opaqueAreas: [],
    locatorSets: [locatorSet({
      name: "damage",
      locators: [{
        position: [1, 0, 0],
        rotation: [0, 0, 0, 1],
        scaling: [7, 8, 9],
        boneIndex: 11,
      }],
    })],
  });
  data.layout = [layoutRecord({
    name: "locator-transform",
    placements: [{
      name: "placed",
      locatorSetName: "placement",
      offset: [1, 0, 0],
      descriptor: { hull: "rifter2" },
      isInstanced: false,
      isShared: false,
    }],
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = "rifter:minmatar:minmatar:layout?locator-transform";
  const document = (await sof.BuildValuesFromDNA(dna));
  // A non-instanced placement no longer bakes its locators into the root
  // sets: the child owns them UNTRANSFORMED and the object merges through
  // the child's live transform at runtime (Carbon EveSOF.cpp:4171-4174).
  const rootDamage = rootNode(document).locatorSets
    .map(ref => referencedNode(document, ref))
    .find(node => node.name === "damage");
  assert.equal(rootDamage, undefined);
  const placedChild = valueModels(document).find(node =>
    node._type === "EveChildMesh" && node.name === "Hull");
  assert.ok(placedChild);
  // The placement matrix order lands on the child transform: offset * locator, the offset first (EveSOF.cpp:3958),
  // decomposed: (1, 0, 0) scaled by 2, turned a quarter about z, then moved to (10, 20, 30).
  placedChild.translation.forEach((value, index) => {
    assert.ok(Math.abs(value - [10, 22, 30][index]) < 1e-5, `translation[${index}]`);
  });
  const ownedDamage = placedChild.ownedLocatorSets
    .map(ref => referencedNode(document, ref))
    .find(node => node.name === "damage");
  assert.ok(ownedDamage);
  assert.equal(ownedDamage.locators.length, 1);
  const locator = fieldsOf(referencedNode(document, ownedDamage.locators[0]));
  assert.deepEqual(locator.position, [1, 0, 0]);
  assert.deepEqual(locator.direction, [0, 0, 0, 1]);
  assert.deepEqual(locator.scale, [7, 8, 9]);
  assert.equal(locator.boneIndex, 11);
});

test("SOF applies Carbon row transforms to placed attachments, audio, and instances", async () => {
  const data = createData();
  const halfSqrt = Math.sqrt(0.5);
  data.hull[0].locatorSets = [locatorSet({
    name: "placement",
    locators: [{
      position: [10, 20, 30],
      rotation: [0, 0, halfSqrt, halfSqrt],
      scaling: [2, 3, 4],
      boneIndex: 5,
    }],
  })];
  Object.assign(data.hull[1], {
    geometryResFilePath: "res:/model/placed.gr2",
    boundingSphere: [0, 0, 0, 1],
    shapeEllipsoidCenter: [0, 0, 0],
    shapeEllipsoidRadius: [1, 1, 1],
    castShadow: true,
    sof6: true,
    opaqueAreas: [],
    hazeSets: [hazeSet({
      hazeType: EveSOFDataHullHazeSet.HazeType.TYPE_SPHERICAL,
      visibilityGroup: "primary",
      items: [{
        colorType: 0,
        position: [6, 0, 0],
        rotation: [0, 0, 0, 1],
        scaling: [7, 8, 9],
        hazeBrightness: 1,
        saturation: 1,
        lights: [{
          translation: [0, 1, 0],
          rotation: [halfSqrt, 0, 0, halfSqrt],
          saturation: 1,
          intensity: 1,
          innerScaleMultiplier: 1,
          outerScaleMultiplier: 2,
        }],
      }],
    })],
    spotlightSets: [spotlightSet({
      visibilityGroup: "primary",
      items: [{
        colorType: 0,
        coneIntensity: 1,
        flareIntensity: 1,
        spriteIntensity: 1,
        transform: [
          1, 0, 0, 0,
          0, 1, 0, 0,
          0, 0, 1, 0,
          1, 0, 0, 1,
        ],
        light: {
          innerScaleMultiplier: 2,
          outerScaleMultiplier: 3,
        },
      }],
    })],
    soundEmitters: [hullSoundEmitter({
      name: "placed-audio",
      prefix: "placed_",
      position: [0, 0, 0],
      rotation: [halfSqrt, 0, 0, halfSqrt],
      attenuationScalingFactor: 1,
    })],
    instancedMeshes: [instancedMesh({
      name: "placed-instance",
      displayModifier: EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_ALL,
      geometryResPath: "res:/model/instance.gr2",
      shader: "",
      instances: [{
        rotation: [0, 0, 0, 1],
        scaling: [1, 1, 1],
        translation: [1, 0, 0],
        boneIndex: 9,
      }],
    })],
  });
  data.layout = [layoutRecord({
    name: "placed-transforms",
    placements: [{
      name: "placed",
      locatorSetName: "placement",
      descriptor: { hull: "rifter2" },
      isInstanced: true,
      isShared: false,
    }],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 1, 1, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?placed-transforms"));
  const root = rootNode(document);
  const containers = root.effectChildren.map(ref => referencedNode(document, ref));
  const layouts = containers.find(node => node.name === "layouts");
  assert.ok(layouts);
  const attachments = layouts.attachments.map(ref => referencedNode(document, ref));

  const hazeNode = attachments.find(node => node._type === "EveHazeSet");
  const haze = referencedNode(document, hazeNode.hazes[0]);
  haze.position.forEach((value, index) => {
    assert.ok(Math.abs(value - [10, 32, 30][index]) < 1e-5, `haze position[${index}]`);
  });
  assert.deepEqual(haze.scaling, [7, 8, 9]);
  const hazeRotationDot = haze.rotation.reduce(
    (sum, value, index) => sum + value * [0, 0, halfSqrt, halfSqrt][index],
    0,
  );
  assert.ok(Math.abs(hazeRotationDot) > 1 - 1e-5, "haze rotation");
  const hazeLight = referencedNode(document, hazeNode.lights[0]).lightData;
  hazeLight.position.forEach((value, index) => {
    assert.ok(Math.abs(value - [9, 32, 30][index]) < 1e-5, `haze light position[${index}]`);
  });
  const hazeLightRotationDot = hazeLight.rotation.reduce(
    (sum, value, index) => sum + value * [0.5, 0.5, 0.5, 0.5][index],
    0,
  );
  assert.ok(Math.abs(hazeLightRotationDot) > 1 - 1e-5, "haze light rotation");

  const spotlightNode = attachments.find(node => node._type === "EveSpotlightSet");
  const spotlight = referencedNode(document, spotlightNode.spotlightItems[0]);
  spotlight.transform.slice(12, 15).forEach((value, index) => {
    assert.ok(Math.abs(value - [10, 22, 30][index]) < 1e-5, `spotlight position[${index}]`);
  });
  const spotlightLight = referencedNode(document, spotlightNode.lights[0]).lightData;
  assert.ok(Math.abs(spotlightLight.innerRadius - 8) < 1e-5);
  assert.ok(Math.abs(spotlightLight.radius - 12) < 1e-5);
  const spotlightRotationDot = spotlightLight.rotation.reduce(
    (sum, value, index) => sum + value * [0, 0, halfSqrt, halfSqrt][index],
    0,
  );
  assert.ok(Math.abs(spotlightRotationDot) > 1 - 1e-5, "spotlight rotation");

  const observer = referencedNode(document, layouts.observers[0]);
  observer.position.forEach((value, index) => {
    assert.ok(Math.abs(value - [10, 20, 30][index]) < 1e-5, `audio position[${index}]`);
  });
  observer.front.forEach((value, index) => {
    assert.ok(Math.abs(value - [1, 0, 0][index]) < 1e-5, `audio front[${index}]`);
  });

  const instanceContainer = containers.find(node => node.name === "Instanced Meshes");
  const instanceChild = referencedNode(document, instanceContainer.objects[0]);
  const instanceMesh = referencedNode(document, instanceChild.mesh);
  const instanceData = referencedNode(document, instanceMesh.instanceGeometryResource);
  const row = instanceData.rows[0];
  assert.deepEqual(
    [row.transform0[3], row.transform1[3], row.transform2[3]],
    [10, 22, 30],
  );
  // Fix (EveSOF.cpp:2441-2450; Carbon known defect CE-355): the offset instance's transform is stored untransposed, its
  // translation in the last row, as the instance without offsets is.
  const auxiliary = instanceChild.instanceTransforms[0];
  assert.deepEqual([auxiliary[12], auxiliary[13], auxiliary[14]], [10, 22, 30]);
});

test("EveSOFDataMgr indexes faction colors by Carbon enum value", () => {
  const data = createData();
  data.faction[0].colorSet = factionColorSet({
    Killmark: [17, 0, 0, 1],
    Primary: [0, 1, 2, 3],
    PrimaryForcefield: [31, 0, 0, 1],
    PrimaryDockedFX: [43, 0, 0, 1],
  });
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const colors = EveSOFDataFaction.generateFactionData(manager.GetFactionData("minmatar")).colorData.colors;
  assert.equal(colors.length, 44);
  assert.deepEqual(colors[0], [0, 1, 2, 3]);
  assert.deepEqual(colors[17], [17, 0, 0, 1]);
  assert.deepEqual(colors[31], [31, 0, 0, 1]);
  assert.deepEqual(colors[43], [43, 0, 0, 1]);
  assert.deepEqual(colors[1], [0, 0, 0, 1]);
});

test("EveSOFDNA resolves a Carbon DNA string without normalizing it", () => {
  const dnaString = "rifter;rifter2:minmatar:minmatar:material?rust;none:class?mobile:layout?cargo;antennae";
  const dna = new EveSOFDNA();
  dna.Setup(dnaString, createManager());

  assert.equal(dna.IsValid(), true);
  assert.equal(dna.ValidateContent(), true);
  assert.equal(dna.GetDnaString(), dnaString);
  assert.equal(dna.GetMultiHullCount(), 2);
  assert.deepEqual(dna.GetHullNames(), ["rifter", "rifter2"]);
  assert.equal(dna.GetBuildClass(), 1);
  assert.deepEqual(
    dna.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_LAYOUT),
    ["cargo", "antennae"],
  );
});

test("class-owned enums are exposed as frozen parent objects", () => {
  assert.equal(EveSOFDNA.DnaCommand.CMD_LAYOUT, 7);
  assert.equal(EveSOFDataArea.AreaType.TYPE_NO_OVERWRITE, EveSOFDataArea.AreaType.TYPE_MAX);
  assert.equal(EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION, 4);
  assert.equal(EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_HULL, 2);
  assert.equal(EveSOFDataHull.BuildFilter.STANDALONE, 1);
  assert.equal(EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT, 2);
  assert.equal(EveSOFDataHull.BuildFilter.INSTANCED_PLACEMENT, 4);
  assert.equal(EveSOFDataHull.BuildFilter.DEFAULT_FILTER, 0xffffffff);
  assert.equal(EveSOFDataHullDecalSetItem.Usage.USAGE_LOGO, 6);
  assert.equal(EveSOFDataHullBanner.Usage.VERTICAL_BANNER, 3);
  assert.equal(EveSOFDataHullBannerSetItem.Usage.RECRUITMENT_INFORMATION_4, 23);
  assert.equal(EveSOFDataHullBannerSetItem.Usage._USAGE_COUNT, 24);
  assert.equal(EveSOFDataLogoSet.LogoType.TYPE_MARKING_02, 4);
  assert.equal(Object.hasOwn(EveSOFDNA, "CMD_LAYOUT"), false);
  assert.equal(Object.hasOwn(EveSOFDataArea, "TYPE_PRIMARY"), false);
  assert.equal(Object.hasOwn(EveSOFDataHull, "BUILDCLASS_SHIP"), false);
});

test("SOF child defaults resolve Carbon named constants", () => {
  assert.equal(new EveSOFDataHullChild().buildFilter, 0xffffffff);
  assert.equal(new EveSOFDataHullChildSetItem().buildFilter, 0xffffffff);
  assert.equal(new EveSOFDataHullController().buildFilter, 0xffffffff);
  assert.equal(new EveSOFDataHullChildSet().visibilityGroup, "primary");
});

test("SOF projects first-hull legacy children, faction visibility, and animations", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].children = [
    hullChild({
      redFilePath: "res:/visible-transform.red",
      translation: [1, 2, 3],
      rotation: [0, 0, 0, 1],
      scaling: [4, 5, 6],
      lowestLodVisible: 1,
      id: 7,
      groupIndex: 10,
    }),
    hullChild({
      redFilePath: "res:/hidden-child.red",
      buildFilter: EveSOFDataHull.BuildFilter.STANDALONE,
      groupIndex: 11,
    }),
    hullChild({
      redFilePath: "res:/placement-only.red",
      buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
      groupIndex: -1,
    }),
  ];
  data.hull[0].animations = [
    hullAnimation({
      name: "spin-and-rate",
      id: 7,
      startRate: 2,
      endRate: 8,
      startRotationTime: 3,
      endRotationTime: 5,
      startRotationValue: [0, 0, 0, 1],
      endRotationValue: [0, 0, 1, 0],
      startTranslationTime: 1,
      endTranslationTime: 2,
      startTranslationValue: [1, 0, 0],
      endTranslationValue: [2, 0, 0],
    }),
    hullAnimation({ name: "empty", id: -1, startRate: -1, startRotationTime: -1 }),
  ];
  data.hull[1].children = [hullChild({ redFilePath: "res:/ignored-second-hull.red" })];
  data.hull[1].animations = [hullAnimation({ name: "ignored-second-hull" })];
  data.faction[0].children = [
    { groupIndex: 10, name: "first", isVisible: false },
    { groupIndex: 10, name: "last-wins", isVisible: true },
    { groupIndex: 11, name: "hidden", isVisible: false },
  ].map(factionChild);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter:minmatar:minmatar"));
  assert.equal(dna.GetHullChildren().length, 3);
  assert.equal(dna.GetHullAnimations().length, 2);
  assert.equal(dna.GetFactionChildData(-1), null);
  // Group 10's later child replaces the earlier, hidden one.
  assert.deepEqual(dna.GetFactionChildData(10), { isVisible: true });
  assert.equal(dna.GetFactionChildData(99), null);

  const resolved = [];
  (await sof.SetChildResourceResolver((path, context) => {
    resolved.push([path, context.sof6]);
    return { kind: "EveTransform", target: "children", fields: {} };
  }));
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  assert.deepEqual(resolved, [["res:/visible-transform.red", false]]);
  assert.equal(root.children.length, 1);
  assert.equal(root.effectChildren.length, 0);
  const child = referencedNode(document, root.children[0]);
  assert.deepEqual(child.translation, [1, 2, 3]);
  assert.deepEqual(child.scaling, [4, 5, 6]);
  assert.equal(root.curveSets.length, 2);
  const animated = referencedNode(document, root.curveSets[0]);
  const empty = referencedNode(document, root.curveSets[1]);
  assert.equal(animated.name, "spin-and-rate");
  assert.equal(animated.curves.length, 2);
  assert.equal(animated.bindings.length, 1);
  assert.deepEqual(fieldsOf(empty), { name: "empty", curves: [], bindings: [] });
  const scalar = referencedNode(document, animated.curves[0]);
  const rotation = referencedNode(document, animated.curves[1]);
  assert.deepEqual(scalar.keys.map(key => [key.time, key.value, key.interpolation, key.tangentType]), [
    [0, 2, 1, 1],
    [1, 8, 1, 1],
  ]);
  assert.deepEqual(rotation.keys.map(key => [key.time, key.value]), [
    [3, [0, 0, 0, 1]],
    [5, [0, 0, 1, 0]],
  ]);
  assert.equal(typeof referencedNode(document, root.modelRotationCurve)._type, "string");

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.children[0].constructor), "EveTransform");
  assert.equal(hydrated.root.curveSets[0].bindings[0].destinationObject, hydrated.root.modelRotationCurve);
});

test("SOF places static and dynamic effect children before their first transform update", async () => {
  const sentinel = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, -2, -3, 1];
  const parent = [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, 4, 0, 10, 20, 30, 1];
  const local = [-2, 0, 0, 0, 0, 3, 0, 0, 0, 0, -4, 0, 5, 6, 7, 1];
  const world = [0, -4, 0, 0, -9, 0, 0, 0, 0, 0, -16, 0, -8, 30, 58, 1];
  for (const sof6 of [false, true]) {
    const data = createData();
    const items = ["container", "mesh", "matrix", "turret"].map(name => ({
      redFilePath: `res:/${name}.red`, scaling: [2, 3, 4], rotation: [0, 1, 0, 0], translation: [5, 6, 7],
    }));
    data.hull[0].sof6 = sof6;
    if (sof6) {
      data.hull[0].childSets = [childSet({ items })];
      data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
    } else {
      data.hull[0].children = items.map(item => hullChild(item));
    }
    const sof = new EveSOF();
    assert.equal(sof.dataMgr.SetData(data), true);
    const fields = { staticTransform: true, localTransform: sentinel };
    await sof.SetChildResourceResolver(path => {
      if (path === "res:/mesh.red") return { kind: "EveChildMesh", fields };
      if (path === "res:/turret.red") return { _type: "EveChildTurret", localTransform: sentinel };
      return { _type: "EveChildContainer", ...fields, useSRT: path !== "res:/matrix.red" };
    });
    const values = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
    const children = values.effectChildren;
    assert.deepEqual(children[0].localTransform, local);
    assert.deepEqual(children[1].localTransform, local);
    assert.deepEqual(children[2].localTransform, sentinel);
    assert.deepEqual(children[3].localTransform, local);
    const built = await sof.BuildObjectFromValues(values);
    assert.equal(built.effectChildren[3].staticTransform, false);
    for (const child of built.effectChildren) {
      child.UpdateTransform(parent);
      assert.deepEqual(Array.from(child.localTransform), child.useSRT ? local : sentinel);
      assert.deepEqual(Array.from(child.worldTransform), child.useSRT ? world : [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, 4, 0, 16, 18, 18, 1]);
    }
  }
});

test("SOF retains authored transforms when the child's Setup does nothing", async () => {
  const types = ["EveChildCloud", "EveChildCloud2", "EveChildPlug", "EveChildContainer", "EveChildPartData", "EveChildBoosterSet"];
  const sentinel = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 21, 22, 23, 1];
  const authored = { scaling: [7, 8, 9], rotation: [0, 1, 0, 0], translation: [10, 11, 12] };
  const placement = { scaling: [2, 3, 4], rotation: [0, 0, 0, 1], translation: [5, 6, 7] };
  const data = createData();
  data.hull[0].children = types.map((type, i) => hullChild({ redFilePath: `res:/child${i}.red`, ...placement }));
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  await sof.SetChildResourceResolver(path => {
    const i = types.findIndex((type, index) => path === `res:/child${index}.red`);
    if (i === 2 || i >= 4) return { _type: types[i] };
    return i % 2 ? { kind: types[i], fields: authored } : { _type: types[i], ...authored };
  });
  const values = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  for (const child of values.effectChildren) {
    if (child._type === "EveChildPlug" || child._type === "EveChildPartData" || child._type === "EveChildBoosterSet") {
      assert.equal(Object.hasOwn(child, "translation"), false);
      continue;
    }
    const expected = child._type === "EveChildContainer" ? placement : authored;
    assert.deepEqual(child.scaling, expected.scaling);
    assert.deepEqual(child.rotation, expected.rotation);
    assert.deepEqual(child.translation, expected.translation);
  }
  const root = await sof.BuildObjectFromValues(values);
  assert.equal(root.effectChildren.length, types.length);
  assert.deepEqual(values.effectChildren.map(child => child._type), types);
  // The plug's local transform is internal, so exercise the empty Setup directly.
  const plug = root.effectChildren[2];
  plug.localTransform.set(sentinel);
  plug.Setup(placement.scaling, placement.rotation, placement.translation, 0);
  assert.deepEqual(Array.from(plug.localTransform), sentinel);
  const cloud = root.effectChildren[0];
  cloud.UpdateSyncronous({ GetTime: () => 0 }, { spaceObjectParent: root });
  assert.deepEqual(Array.from(cloud.localTransform), [-7, 0, 0, 0, 0, 8, 0, 0, 0, 0, -9, 0, 10, 11, 12, 1]);
});

test("SOF6 child sets apply primary visibility and standalone filters", async () => {
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].childSets = [
    childSet({
      items: [
        { redFilePath: "res:/primary.red" },
        { redFilePath: "res:/placement.red", buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT },
      ],
    }),
    childSet({ visibilityGroup: "hidden", items: [{ redFilePath: "res:/hidden.red" }] }),
  ];
  data.hull[0].children = [hullChild({ redFilePath: "res:/legacy-ignored.red" })];
  data.hull[0].animations = [hullAnimation({ name: "legacy-animation-ignored" })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter:minmatar:minmatar"));
  assert.equal(dna.GetHullChildSets()[0].items[0].buildFilter, 0xffffffff);
  const resolved = [];
  (await sof.SetChildResourceResolver(path => {
    resolved.push(path);
    return { kind: "EveChildRef", target: "effectChildren", fields: { resPath: path } };
  }));
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  assert.deepEqual(resolved, ["res:/primary.red"]);
  assert.equal(root.children.length, 0);
  assert.equal(root.effectChildren.length, 1);
  assert.equal(root.curveSets.length, 0);
  const child = referencedNode(document, root.effectChildren[0]);
  assert.equal(child.resPath, "res:/primary.red");
  // Placement carries only members the child's class declares; Carbon exposes
  // `origin` on EveChildContainer, EveChildInstanceContainer and EveChildMesh,
  // not EveChildRef (its _Blue.cpp maps no "origin").
  assert.equal(Object.hasOwn(fieldsOf(child), "origin"), false);
});

test("SOF child sets hash authored empty visibility groups like Carbon", async () => {
  // Carbon hashes the authored string as-is: an explicitly authored empty
  // string is its own visibility group. Only an absent value falls back to
  // "primary" (the projections use nullish, not falsy, defaults).
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].childSets = [
    childSet({ visibilityGroup: "", items: [{ redFilePath: "res:/empty-group.red" }] }),
    childSet({ items: [{ redFilePath: "res:/default-group.red" }] }),
  ];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "" }] });
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const resolved = [];
  (await sof.SetChildResourceResolver(path => {
    resolved.push(path);
    return { kind: "EveChildRef", target: "effectChildren", fields: { resPath: path } };
  }));
  assert.ok((await sof.BuildValues("rifter", "minmatar", "minmatar")));
  // The faction authorizes only the empty-string group; the absent-value set
  // still resolves to "primary" and stays unplaced.
  assert.deepEqual(resolved, ["res:/empty-group.red"]);
});

test("SOF booster trails take the injected volumetric trail path", async () => {
  // Carbon: trail->SetMeshResPath(g_volumetricTrailPath), a TRI setting that
  // defaults to the empty string (EveSOF.cpp:64-65,2720).
  const makeData = () => {
    const data = createData();
    data.hull[0].booster = hullBooster({ hasTrails: true, alwaysOn: false, items: [{}] });
    data.race[0].booster = raceBooster({ trailSize: [1, 2, 3, 4], trailColor: [5, 6, 7, 8] });
    return data;
  };
  const findTrails = document => {
    const boosters = referencedNode(document, rootNode(document).boosters);
    return boosters.trails ? referencedNode(document, boosters.trails) : null;
  };

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(makeData()), true);
  const trails = findTrails((await sof.BuildValues("rifter", "minmatar", "minmatar")));
  assert.ok(trails);
  assert.equal(trails.geometryResPath, "");

  const configured = (await new EveSOF().Register({ volumetricTrailPath: "res:/trail.gr2" }));
  assert.equal(configured.dataMgr.SetData(makeData()), true);
  const configuredTrails = findTrails((await configured.BuildValues("rifter", "minmatar", "minmatar")));
  assert.ok(configuredTrails);
  assert.equal(configuredTrails.geometryResPath, "res:/trail.gr2");
});

test("SOF child resolver is explicit and synchronous", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/child.red" })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  assert.deepEqual(rootNode((await sof.BuildValues("rifter", "minmatar", "minmatar"))).children, []);
  (await assert.rejects(async () => (await sof.SetChildResourceResolver({})), /function or null/));
  (await sof.SetChildResourceResolver(() => Promise.resolve(null)));
  (await assert.rejects(async () => (await sof.BuildValues("rifter", "minmatar", "minmatar")), /must be synchronous/));
});

test("SOF async builds collect and deduplicate selected child resources", async () => {
  const data = createData();
  data.hull[0].children = [
    hullChild({ redFilePath: "res:/child.red" }),
    hullChild({ redFilePath: "res:/child.red" }),
  ];
  let loads = 0;
  installSofResMan((path, init) =>
  {
    loads += 1;
    assert.equal(path, "res:/child.red");
    // A document is built uninitialized: the build writes it as values (Carbon's loads it at EveSOF.cpp:2006).
    assert.equal(init, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
    return documentObject(modelValues("EveTransform", { name: "async-child" }));
  });
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);

  const document = await sof.BuildValues("rifter", "minmatar", "minmatar");
  const root = rootNode(document);
  assert.equal(loads, 1);
  assert.equal(root.children.length, 2);
  assert.equal(referencedNode(document, root.children[0]).name, "async-child");
});

test("SOF async builds resolve selected direct documents and existence probes deterministically", async () => {
  const data = createData();
  data.hull[0].children = [
    hullChild({ redFilePath: "RES:\\CHILD.RED" }),
    hullChild({ redFilePath: "res:/child.red" }),
    hullChild({ redFilePath: "res:/x/insert/ship_insert_d.dds" }),
    hullChild({ redFilePath: "res:/hidden.red", groupIndex: 9 }),
  ];
  data.faction[0].children = [{ groupIndex: 9, isVisible: false }].map(factionChild);
  data.hull[0].controllers = [
    hullController({ path: "RES:\\CONTROLLER.RED" }),
    hullController({ path: "res:/filtered-controller.red", buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT }),
  ];
  data.hull[0].modelRotationCurvePath = "res:/rotation.red";
  data.hull[0].modelTranslationCurvePath = "res:/translation.red";
  data.hull[0].opaqueAreas = [{
    name: "hull",
    index: 0,
    count: 1,
    areaType: 0,
    shader: "ship.fx",
    textures: [{ name: "DiffuseMap", resFilePath: "res:/x/ship_d.dds" }],
    parameters: [],
  }];
  data.faction[0].resPathInsert = "insert";
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);

  const childDocument = {
    _type: "EveTransform",
    name: "direct-child",
    children: [{ _type: "EveTransform", name: "nested", children: [] }],
  };
  const documents = new Map([
    ["res:/child.red", childDocument],
    ["res:/x/insert/ship_insert_d.dds", childDocument],
    ["res:/controller.red", modelValues("Tr2Controller", {})],
    ["res:/rotation.red", modelValues("Tr2RotationAdapter", {})],
    ["res:/translation.red", modelValues("Tr2TranslationAdapter", {})],
  ]);
  const loaded = installSofResMan(path => documentObject(documents.get(path) ?? null)).requests;
  const requests = [];
  const sof = (await new EveSOF().Register({
    resources: {
      async exists(path, request) {
        requests.push([path, request.role, request.output]);
        return path === "res:/x/insert/ship_insert_d.dds";
      },
    },
  }));
  assert.equal(sof.dataMgr.SetData(data), true);

  const asyncDocument = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  assert.deepEqual(loaded.sort(), [
    "res:/child.red",
    "res:/controller.red",
    "res:/rotation.red",
    "res:/translation.red",
    "res:/x/insert/ship_insert_d.dds",
  ]);
  assert.deepEqual(requests, [["res:/x/insert/ship_insert_d.dds", "exists", "boolean"]]);

  // The same documents through the synchronous resolvers, as the values resMan's objects are written to.
  const written = new Map([ ...documents ].map(([ path, values ]) => [ path, BeClasses.graph.GetValues(documentObject(values), DOCUMENT_VALUES) ]));
  const sync = new EveSOF();
  assert.equal(sync.dataMgr.SetData(data), true);
  (await sync.SetChildResourceResolver(path => written.get(normalizeTestResourcePath(path)) ?? null));
  (await sync.SetObjectResourceResolver(path => written.get(normalizeTestResourcePath(path)) ?? null));
  (await sync.SetResourceExistsResolver(path => normalizeTestResourcePath(path) === "res:/x/insert/ship_insert_d.dds"));
  assert.deepEqual(asyncDocument, (await sync.BuildValuesFromDNA("rifter:minmatar:minmatar")));

  const root = rootNode(asyncDocument);
  assert.equal(root.children.length, 3);
  const imported = referencedNode(asyncDocument, root.children[0]);
  assert.equal(imported._type, "EveTransform");
  assert.deepEqual(imported.scaling, [1, 1, 1]);
  assert.equal(referencedNode(asyncDocument, root.controllers[0])._type, "Tr2Controller");
  assert.equal(referencedNode(asyncDocument, root.modelRotationCurve)._type, "Tr2RotationAdapter");
  assert.equal(referencedNode(asyncDocument, root.modelTranslationCurve)._type, "Tr2TranslationAdapter");
  assert.equal(findTextureResourcePath(asyncDocument, "DiffuseMap"), "res:/x/insert/ship_insert_d.dds");
  assertValueRefsResolve(asyncDocument);

  if (hasHydrationConsumerBundles)
  {
    const trinity = await import(trinityConsumerEntry);
    const audioTrinity = await import(audioTrinityConsumerEntry);
    assertValueKeys(asyncDocument);
    const hydrated = { root: getRegisteredConstructor(asyncDocument._type).from(asyncDocument) };
    assert.equal(hydrated.root.controllers[0].IsLinked(), true);
  }
});

test("SOF async document requests deduplicate one normalized path across consumer roles", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "RES:\\SHARED.RED" })];
  data.hull[0].controllers = [hullController({ path: "res:/shared.red" })];
  let loads = 0;
  installSofResMan(path => {
    loads += 1;
    assert.equal(path, "res:/shared.red");
    return documentObject(modelValues("EveTransform", { name: "shared", children: [] }));
  });
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  const root = rootNode(document);
  assert.equal(loads, 1);
  assert.equal(root.children.length, 1);
  assert.equal(referencedNode(document, root.children[0]).name, "shared");
  // The fetch deduplicates across roles, but the controller role then applies
  // Carbon's typed-load gate: an EveTransform root is not an ITr2Controller,
  // so the controller is skipped with a diagnostic (EveSOF.cpp:2257).
  assert.equal(root.controllers.length, 0);
  assert.deepEqual((await sof.GetBuildDiagnostics()), [{
    code: "object-resource-wrong-type",
    role: "controller",
    path: "res:/shared.red",
    kind: "EveTransform",
    expected: "ITr2Controller",
  }]);
});

test("SOF enforces Carbon resource interfaces at the resolver boundary", async () => {
  // Children: a root that casts to neither EveTransform nor IEveSpaceObjectChild logs "not of correct type" and is
  // skipped; CE-354 fixed, where Carbon returns and drops the remaining children and the animation pass
  // (EveSOF.cpp:2068-2072), and the SOF6 child sets (:2228-2232).
  const data = createData();
  data.hull[0].children = [
    hullChild({ redFilePath: "res:/wrong.red" }),
    hullChild({ redFilePath: "res:/after.red" }),
  ];
  data.hull[0].animations = [hullAnimation({ id: -1, name: "anim", startRotationTime: 0, startRotationValue: [0, 0, 0, 1], endRotationTime: 1, endRotationValue: [0, 0, 0, 1], startRate: -1 })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const resolved = [];
  (await sof.SetChildResourceResolver(path => {
    resolved.push(path);
    return path === "res:/wrong.red"
      ? { kind: "Tr2Effect", target: "effectChildren", fields: {} }
      : { kind: "EveTransform", fields: {} };
  }));
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  assert.deepEqual(resolved, ["res:/wrong.red", "res:/after.red"]);
  assert.equal(root.children.length, 1);
  assert.equal(root.effectChildren.length, 0);
  assert.equal(root.curveSets.length, 1, "CE-354 fixed: the animation pass runs");
  assert.deepEqual((await sof.GetBuildDiagnostics()), [{
    code: "child-resource-wrong-type",
    path: "res:/wrong.red",
    kind: "Tr2Effect",
    target: "effectChildren",
  }]);

  // Model curves: Carbon's typed loads silently skip non-conforming roots
  // (EveSOF.cpp:1672-1690); the builder records the same rejection as a
  // diagnostic. A descriptor may claim interface conformance explicitly.
  const curveData = createData();
  curveData.hull[0].modelRotationCurvePath = "res:/rotation.red";
  curveData.hull[0].modelTranslationCurvePath = "res:/translation.red";
  const curveSof = new EveSOF();
  assert.equal(curveSof.dataMgr.SetData(curveData), true);
  (await curveSof.SetObjectResourceResolver(path => path.includes("rotation")
    ? { kind: "Tr2CurveScalar", fields: {} }
    : { kind: "CjsCustomCurve", implements: ["ITriVectorFunction"], fields: {} }));
  const curveDocument = (await curveSof.BuildValues("rifter", "minmatar", "minmatar"));
  const curveRoot = rootNode(curveDocument);
  assert.equal(curveRoot.modelRotationCurve, null);
  assert.ok(curveRoot.modelTranslationCurve, "implements claim satisfies the gate");
  assert.deepEqual((await curveSof.GetBuildDiagnostics()), [{
    code: "object-resource-wrong-type",
    role: "modelRotationCurve",
    path: "res:/rotation.red",
    kind: "Tr2CurveScalar",
    expected: "ITriQuaternionFunction",
  }]);

  // SOF6 child sets: the wrong-type child is skipped and the next set still builds (CE-354 fixed).
  const sof6Data = createData();
  sof6Data.hull[0].sof6 = true;
  sof6Data.hull[0].childSets = [
    childSet({ items: [{ redFilePath: "res:/wrong.red" }] }),
    childSet({ items: [{ redFilePath: "res:/valid.red" }] }),
  ];
  sof6Data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  const sof6 = new EveSOF();
  assert.equal(sof6.dataMgr.SetData(sof6Data), true);
  (await sof6.SetChildResourceResolver(path => path === "res:/wrong.red"
    ? { kind: "Tr2Effect", target: "effectChildren", fields: {} }
    : { kind: "EveChildMesh", fields: {} }));
  const sof6Root = rootNode((await sof6.BuildValues("rifter", "minmatar", "minmatar")));
  assert.equal(sof6Root.children.length, 0);
  assert.equal(sof6Root.effectChildren.length, 1);
});

test("BuildFromDNA returns the space object and throws for a class Blue has not registered", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(createData()), true);
  const object = await sof.BuildFromDNA("rifter:minmatar:minmatar");
  assert.equal(getRegisteredClassName(object.constructor), "EveShip2");

  // The values name a class nothing registered: the values build gives them, the object build cannot.
  const curveData = createData();
  curveData.hull[0].modelTranslationCurvePath = "res:/translation.red";
  const curveSof = new EveSOF();
  assert.equal(curveSof.dataMgr.SetData(curveData), true);
  (await curveSof.SetObjectResourceResolver(() => ({ kind: "CjsCustomCurve", implements: ["ITriVectorFunction"], fields: {} })));
  assert.ok(rootNode(await curveSof.BuildValuesFromDNA("rifter:minmatar:minmatar")).modelTranslationCurve);
  await assert.rejects(curveSof.BuildFromDNA("rifter:minmatar:minmatar"), /no registered class CjsCustomCurve/);
});

test("SOF async builds isolate concurrent descriptor and existence results", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/child.red" })];
  data.hull[0].opaqueAreas = [{
    name: "hull",
    index: 0,
    count: 1,
    areaType: 0,
    shader: "ship.fx",
    textures: [{ name: "DiffuseMap", resFilePath: "res:/x/ship_d.dds" }],
    parameters: [],
  }];
  data.faction[0].resPathInsert = "insert";
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);

  let documentCall = 0;
  let existenceCall = 0;
  const documentResolvers = [];
  const existenceResolvers = [];
  installSofResMan(() => {
    const call = ++documentCall;
    return new Promise(resolve => documentResolvers.push(() => resolve(
      documentObject(modelValues("EveTransform", { name: `call-${call}`, children: [] })),
    )));
  });
  const sof = (await new EveSOF().Register({
    resources: {
      exists() {
        const call = ++existenceCall;
        return new Promise(resolve => existenceResolvers.push(() => resolve(call === 1)));
      },
    },
  }));
  (await sof.SetResourceExistsResolver(() => false));
  assert.equal(sof.dataMgr.SetData(data), true);

  const firstPending = sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  const secondPending = sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  await new Promise(setImmediate);
  assert.equal(documentResolvers.length, 2);
  assert.equal(existenceResolvers.length, 2);

  sof.allowFileCaching = false;
  (await sof.SetChildResourceResolver(() => ({
    kind: "EveTransform",
    target: "children",
    fields: { name: "latest-sync", children: [] },
  })));
  documentResolvers[1]();
  existenceResolvers[1]();
  const second = await secondPending;
  documentResolvers[0]();
  existenceResolvers[0]();
  const first = await firstPending;
  assert.deepEqual([first, second].map(document => {
    const root = rootNode(document);
    return referencedNode(document, root.children[0]).name;
  }), ["call-1", "call-2"]);
  assert.deepEqual([first, second].map(document => findTextureResourcePath(document, "DiffuseMap")), [
    "res:/x/insert/ship_insert_d.dds",
    "res:/x/ship_d.dds",
  ]);
  assert.equal(documentCall, 2);
  assert.equal(existenceCall, 2);
  assert.equal(sof.allowFileCaching, false);
  (await sof.Register({ resources: { exists: null } }));
  const postBuild = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  assert.equal(findTextureResourcePath(postBuild, "DiffuseMap"), "res:/x/ship_d.dds");
  assert.equal(referencedNode(postBuild, rootNode(postBuild).children[0]).name, "latest-sync");
});

test("SOF async dependency failures are stable and null remains optional", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/optional.red" })];
  data.hull[0].controllers = [hullController({ path: "RES:\\BROKEN.RED" })];
  const cause = new Error("adapter failed");
  // resMan answers a document it cannot load with null, having logged it, as Carbon's LoadObject does
  // (BlueResMan.cpp:754-759, 788-793); the build goes on without it (EveSOF.cpp:2257-2264).
  installSofResMan(() => null);
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const built = rootNode(await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  assert.equal(built.controllers.length, 0);
  assert.deepEqual(built.children, []);

  data.hull[0].controllers = [];
  installSofResMan(() => null);
  const optional = new EveSOF();
  assert.equal(optional.dataMgr.SetData(data), true);
  assert.deepEqual(rootNode(await optional.BuildValuesFromDNA("rifter:minmatar:minmatar")).children, []);

  installSofResMan(() => { throw cause; });
  const dataLoad = (await new EveSOF().Register({ dataPath: "RES:\\SOF\\BROKEN.BLACK" }));
  await assert.rejects(dataLoad.LoadData(), error => {
    assert.equal(error.code, "EVE_SOF_RESOURCE_RESOLUTION_FAILED");
    assert.equal(error.path, "res:/sof/broken.black");
    assert.equal(error.role, "sofData");
    assert.equal(error.cause, cause);
    return true;
  });
  installSofResMan(() => sofCatalogue(createData()));
  assert.equal(await dataLoad.LoadData(), true);

  const existsData = configureTestTextureInsert(createData());
  const existsFailure = (await new EveSOF().Register({
    resources: { exists: async () => { throw cause; } },
  }));
  assert.equal(existsFailure.dataMgr.SetData(existsData), true);
  await assert.rejects(existsFailure.BuildValuesFromDNA("rifter:minmatar:minmatar"), error => {
    assert.equal(error.code, "EVE_SOF_RESOURCE_RESOLUTION_FAILED");
    assert.equal(error.path, "res:/x/insert/ship_insert_d.dds");
    assert.equal(error.role, "exists");
    assert.equal(error.cause, cause);
    return true;
  });
});

test("SOF async collection skips hidden, build-filtered, and unplaced-layout dependencies", async () => {
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].childSets = [
    childSet({ visibilityGroup: "primary", items: [{ redFilePath: "res:/selected.red" }] }),
    childSet({ visibilityGroup: "hidden", items: [{ redFilePath: "res:/hidden.red" }] }),
  ];
  data.hull[0].controllers = [hullController({
    path: "res:/filtered-controller.red",
    buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
  })];
  data.hull[1].childSets = [childSet({ items: [{ redFilePath: "res:/unplaced.red" }] })];
  data.hull[0].locatorSets = [locatorSet({ name: "empty", locators: [] })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.layout = [layoutRecord({
    name: "skip",
    seed: 1,
    placements: [{ name: "unplaced", locatorSetName: "empty", descriptor: { hull: "rifter2" } }],
  })];

  const requests = installSofResMan(() => documentObject(modelValues("EveTransform", { children: [] }))).requests;
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?skip");
  assert.deepEqual(requests, ["res:/selected.red"]);
});

test("synchronous existence resolution rejects promise results", async () => {
  const data = createData();
  data.hull[0].opaqueAreas = [{
    name: "hull",
    index: 0,
    count: 1,
    areaType: 0,
    shader: "ship.fx",
    textures: [{ name: "DiffuseMap", resFilePath: "res:/x/ship_d.dds" }],
    parameters: [],
  }];
  data.faction[0].resPathInsert = "insert";
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  (await sof.SetResourceExistsResolver(() => Promise.resolve(true)));
  (await assert.rejects(async () => (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar")), /must be synchronous/));

});

test("runtime-SOF async boundary introduces no engine or format-layer imports", () => {
  const specifiers = [];
  const importDeclarations = [];
  for (const file of collectJavaScriptFiles(new URL("../../../src/sof/", import.meta.url)))
  {
    const source = readFileSync(file, "utf8");
    importDeclarations.push(...source.match(/^\s*import\b.*;$/gmu) ?? []);
    for (const match of source.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)(["'])([^"']+)\1/gmu))
    {
      specifiers.push(match[2]);
    }
  }
  // SOF has no manifest of its own since it moved into runtime (9af536160);
  // runtime's package dependencies belong to every layer, so only SOF's own
  // imports are checked.
  // The Black format reader is the sole sanctioned resource edge. Resource
  // management, Trinity, audio, and engine layers remain outside SOF.
  const allowed = new Set(["#blue/formats/black"]);
  const forbidden = /(?:^#(?:resource|trinity|audio|engine)(?:\/|$))|(?:^|[/@_-])(?:engine|runtime-(?:engine|trinity|resource|audio)|webgl|webgpu|shader-format|format-shader|dxbc|hlsl)(?:$|[/_-])/iu;
  assert.deepEqual(specifiers.filter(specifier => forbidden.test(specifier) && !allowed.has(specifier)), []);
  assert.doesNotMatch(importDeclarations.join("\n"), /\b(?:CjsLibrary|BlueResMan)\b/u);
});

test("a child resolver returning a carbon.document is refused", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/nested-transform.red" })];
  const document = {
    schema: "carbon.document",
    version: 1,
    roots: [{ name: "default", ref: { $ref: 40 } }],
    nodes: [{ id: 40, kind: "EveTransform", fields: { children: [] } }],
  };
  for (const descriptor of [ document, { document, target: "children" } ])
  {
    const sof = new EveSOF();
    assert.equal(sof.dataMgr.SetData(data), true);
    (await sof.SetChildResourceResolver(() => descriptor));
    (await assert.rejects(async () => (await sof.BuildValues("rifter", "minmatar", "minmatar")), /requires a root kind/));
  }
});

test("SOF imports self-describing child model values with placement and remapped identity", async () => {
  const data = createData();
  data.hull[0].children = [
    hullChild({ redFilePath: "res:/direct-values.red", translation: [1, 2, 3] }),
    hullChild({ redFilePath: "res:/wrapped-values.red", translation: [9, 8, 7], scaling: [2, 3, 4] }),
  ];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  (await sof.SetChildResourceResolver(path => {
    if (path === "res:/direct-values.red")
    {
      return { _type: "EveTransform", name: "direct", children: [] };
    }
    return {
      values: {
        _type: "EveTransform",
        _id: "wrapped-root",
        $ref: "ordinary-model-field",
        name: "wrapped",
        children: [
          { _ref: "shared-child" },
          {
            _type: "EveTransform",
            _id: "shared-child",
            name: "shared",
            children: [{ _ref: "shared-child" }],
          },
        ],
        settings: {
          label: "ordinary-record",
          literalDocumentReference: { $ref: 999 },
        },
        cycle: { _ref: "wrapped-root" },
      },
      target: "children",
      raw: { compatibilityOverlay: true },
    };
  }));

  const values = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const direct = values.children[0];
  const wrapped = values.children[1];
  assert.equal(direct._type, "EveTransform");
  assert.equal(direct.name, "direct");
  assert.deepEqual(direct.translation, [1, 2, 3]);
  assert.equal(wrapped._type, "EveTransform");
  assert.deepEqual(wrapped.translation, [9, 8, 7]);
  assert.deepEqual(wrapped.scaling, [2, 3, 4]);
  assert.equal(wrapped.$ref, "ordinary-model-field");
  assert.deepEqual(wrapped.settings, {
    label: "ordinary-record",
    literalDocumentReference: { $ref: 999 },
  });
  assert.equal(wrapped.compatibilityOverlay, true);
  assert.notEqual(wrapped._id, undefined);
  assert.deepEqual(wrapped.cycle, { _ref: wrapped._id });
  assert.equal(wrapped.children[0]._type, "EveTransform");
  assert.notEqual(wrapped.children[0]._id, undefined);
  assert.deepEqual(wrapped.children[0].children[0], { _ref: wrapped.children[0]._id });
  assert.deepEqual(wrapped.children[1], { _ref: wrapped.children[0]._id });
});

test("SOF prefers a direct model-values discriminator over document-shaped ordinary fields", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/document-shaped-values.red" })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  (await sof.SetChildResourceResolver(() => ({
    _type: "EveTransform",
    name: "values-win",
    schema: "carbon.document",
    roots: [],
    nodes: [],
  })));

  const values = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  assert.equal(values.children[0]._type, "EveTransform");
  assert.equal(values.children[0].name, "values-win");
  assert.equal(values.children[0].schema, "carbon.document");
  assert.deepEqual(values.children[0].roots, []);
  assert.deepEqual(values.children[0].nodes, []);
});

test("SOF rejects malformed self-describing model-values fragments", async () => {
  const build = async fragment => {
    const data = createData();
    data.hull[0].children = [hullChild({ redFilePath: "res:/invalid-values.red" })];
    const sof = new EveSOF();
    assert.equal(sof.dataMgr.SetData(data), true);
    (await sof.SetChildResourceResolver(() => ({ values: fragment, target: "children" })));
    return async () => (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  };

  await assert.rejects((await build({ _ref: 1 })), /self-describing root with _type/);
  await assert.rejects((await build({ _type: "EveTransform", children: [{ _ref: 7 }] })), /_ref 7 does not exist/);
  await assert.rejects((await build({
    _type: "EveTransform",
    children: [
      { _type: "EveTransform", _id: 2 },
      { _type: "EveTransform", _id: 2 },
    ],
  })), /duplicate _id 2/);
  await assert.rejects((await build({ _type: "EveTransform", children: [{ _id: 3 }] })), /_type on every identified model/);
  await assert.rejects((await build({ _type: "EveTransform", children: [{ _ref: 4, extra: true }] })), /must contain only _ref/);
  await assert.rejects((await build({ _type: "EveTransform", children: [{ _ref: 4, _guid: 9, extra: true }] })), /must contain only _ref/);
  await assert.rejects((await build({ _type: "EveTransform", children: [{ _ref: 4, _guid: 9 }] })), /_ref 4 does not exist/);
  await assert.rejects((await build(Object.create({ _type: "EveTransform" }))), /self-describing root with _type/);
});

test("SOF async values builds inline the documents resMan loads, as model values", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/child-values.red" })];
  data.hull[0].controllers = [hullController({ path: "res:/controller-values.red" })];
  data.hull[0].modelRotationCurvePath = "res:/rotation-values.red";
  data.hull[0].modelTranslationCurvePath = "res:/translation-values.red";
  const documents = new Map([
    ["res:/child-values.red", modelValues("EveTransform", { name: "values-child", children: [] })],
    ["res:/controller-values.red", modelValues("Tr2Controller", { name: "values-controller" })],
    ["res:/rotation-values.red", modelValues("Tr2RotationAdapter", {})],
    ["res:/translation-values.red", modelValues("Tr2TranslationAdapter", {})],
  ]);
  const requests = installSofResMan(path => documentObject(documents.get(path))).requests;
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);

  const values = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  assert.deepEqual(requests.sort(), [ ...documents.keys() ].sort());
  assert.equal(values.children[0]._type, "EveTransform");
  assert.equal(values.children[0].name, "values-child");
  assert.equal(values.controllers[0]._type, "Tr2Controller");
  assert.equal(values.controllers[0].name, "values-controller");
  assert.equal(values.modelRotationCurve._type, "Tr2RotationAdapter");
  assert.equal(values.modelTranslationCurve._type, "Tr2TranslationAdapter");
});

test("legacy child animations bind through self-describing model-values fragments", async () => {
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/particles-values.red", id: 4 })];
  data.hull[0].animations = [hullAnimation({ name: "rate", id: 4, startRate: 1, endRate: 9 })];
  const fragment = {
    _type: "EveChildContainer",
    objects: [{
      _type: "EveChildParticleSystem",
      particleEmitters: [
        { _type: "Tr2DynamicEmitter", rate: 0 },
        { _type: "Tr2GpuUniqueEmitter", rate: 0 },
      ],
    }],
  };
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  (await sof.SetChildResourceResolver(() => ({ values: fragment, target: "effectChildren" })));
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  const curveSet = referencedNode(document, root.curveSets[0]);
  assert.equal(curveSet.curves.length, 1);
  assert.equal(curveSet.bindings.length, 1);
  const binding = referencedNode(document, curveSet.bindings[0]);
  assert.equal(binding.sourceAttribute, "currentValue");
  assert.equal(binding.destinationAttribute, "rate");
  assert.equal(referencedNode(document, binding.destinationObject)._type, "Tr2DynamicEmitter");
});

test("SOF emitter fronts retain the magnitude of the authored quaternion", async () => {
  const data = createData();
  const q = Math.SQRT1_2;
  const rotations = [[0, 0, 0, 1], [0, 0, 0, 0], [0, q, 0, q], [0, 180, 0, 1]];
  data.hull[0].soundEmitters = rotations.map((rotation, i) => hullSoundEmitter({
    name: `emitter${i}`, position: [1, 2, 3], rotation,
  }));
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const values = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  const expected = [[0, 0, 1], [0, 0, 0], [1, 0, 0], [360, 0, -32399]];
  for (let i = 0; i < expected.length; i++) {
    const front = values.observers[i].front;
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(front[j] - expected[i][j]) < 1e-6, `emitter${i} front[${j}]`);
  }

  // Local Y quarter turn sends +Z to +X, then the parent's Z quarter turn sends +X to +Y.
  const owner = { observers: [] };
  const parent = [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, 4, 0, 10, 20, 30, 1];
  sof.SetupAudio(owner, { GetHullSoundEmitters: () => data.hull[0].soundEmitters }, parent);
  assert.deepEqual(owner.observers[2].position, [4, 22, 42]);
  const front = owner.observers[2].front;
  assert.ok(Math.abs(front[0]) < 1e-6 && Math.abs(front[1] - 1) < 1e-6 && Math.abs(front[2]) < 1e-6);
});

test("SOF emits first-hull audio, filtered controllers, and model curve resources", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].soundEmitters = [hullSoundEmitter({
    name: "engine",
    prefix: "ship_",
    position: [1, 2, 3],
    rotation: [0, 1, 0, 0],
    attenuationScalingFactor: 2.5,
  })];
  data.hull[0].controllers = [
    hullController({ path: "res:/standalone-controller.red" }),
    hullController({ path: "res:/placement-controller.red", buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT }),
  ];
  data.hull[0].modelRotationCurvePath = "res:/rotation.red";
  data.hull[0].modelTranslationCurvePath = "res:/translation.red";
  data.hull[0].animations = [hullAnimation({
    name: "authored-rotation",
    startRotationTime: 0,
    endRotationTime: 1,
    startRotationValue: [0, 0, 0, 1],
    endRotationValue: [0, 0, 1, 0],
  })];
  data.hull[1].soundEmitters = [hullSoundEmitter({ name: "ignored" })];
  data.hull[1].controllers = [hullController({ path: "res:/ignored.red" })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter:minmatar:minmatar"));
  assert.equal(dna.GetHullSoundEmitters().length, 1);
  assert.equal(dna.GetHullControllers()[0].buildFilter, 0xffffffff);
  assert.equal(dna.GetModelRotationCurvePath(), "res:/rotation.red");
  assert.equal(dna.GetModelTranslationCurvePath(), "res:/translation.red");

  const resolved = [];
  (await sof.SetObjectResourceResolver((path, context) => {
    resolved.push([path, context.role]);
    if (context.role === "controller") return { kind: "Tr2ControllerReference", fields: { path } };
    if (context.role === "modelRotationCurve") return { kind: "Tr2RotationAdapter", fields: {} };
    return { kind: "Tr2TranslationAdapter", fields: {} };
  }));
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  assert.deepEqual(resolved, [
    ["res:/standalone-controller.red", "controller"],
    ["res:/rotation.red", "modelRotationCurve"],
    ["res:/translation.red", "modelTranslationCurve"],
  ]);
  assert.equal(root.observers.length, 1);
  assert.equal(root.controllers.length, 1);
  const observer = referencedNode(document, root.observers[0]);
  assert.deepEqual(observer.position, [1, 2, 3]);
  assert(Math.abs(observer.front[0]) < 1e-6);
  assert(Math.abs(observer.front[1]) < 1e-6);
  assert(Math.abs(observer.front[2] + 1) < 1e-6);
  // The emitter is a declared node in the observer's own slot, with no audio
  // construction side channel in `raw`.
  const emitter = referencedNode(document, observer.observer);
  assert.equal(emitter._type, "AudEmitter");
  assert.deepEqual(fieldsOf(emitter), {
    name: "engine",
    eventPrefix: "ship_",
    scalingFactor: 2.5,
  });
  // The emitter's position is READ: Carbon gives it by Initialize(name, prefix, position) (EveSOF.cpp:2309), which
  // BuildObjectFromValues makes with the observer's position.
  assert.equal(observer.raw, undefined);
  assert.equal(referencedNode(document, root.controllers[0])._type, "Tr2ControllerReference");
  assert.equal(referencedNode(document, root.modelRotationCurve)._type, "Tr2RotationAdapter");
  assert.equal(referencedNode(document, root.modelTranslationCurve)._type, "Tr2TranslationAdapter");
  const animationSet = referencedNode(document, root.curveSets[0]);
  const animationBinding = referencedNode(document, animationSet.bindings[0]);
  assert.notEqual(referencedNode(document, animationBinding.destinationObject), referencedNode(document, root.modelRotationCurve));

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.observers[0].constructor), "TriObserverLocal");
  assert.equal(getRegisteredClassName(hydrated.root.observers[0].observer.constructor), "AudEmitter");
  assert.equal(hydrated.root.observers[0].observer.eventPrefix, "ship_");
  assert.equal(getRegisteredClassName(hydrated.root.modelRotationCurve.constructor), "Tr2RotationAdapter");
  assert.equal(getRegisteredClassName(hydrated.root.modelTranslationCurve.constructor), "Tr2TranslationAdapter");
});

test("SOF keeps a controller left at the primary group and filters one with its own group (CE-397 fixed)", async () => {
  // EveSOF.cpp:2252: Carbon tests every controller against the faction's groups, and a controller's group defaults to
  // "primary" (EveSOFData.cpp:300-302), so a skin whose faction does not list "primary" loses its controllers. Shipped
  // cases: amarrpolice lists only "police"; goldrush_ore_a lists "goldrush", "rorqual_fx" and "goldrush_typea".
  const data = createData();
  data.hull[0].controllers = [
    hullController({ path: "res:/primary-controller.red" }),
    hullController({ path: "res:/winter-controller.red", visibilityGroup: "winter_2026" }),
  ];
  const built = async groups => {
    data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: groups.map(str => ({ str })) });
    const sof = new EveSOF();
    assert.equal(sof.dataMgr.SetData(data), true);
    const resolved = [];
    (await sof.SetObjectResourceResolver((path, context) => {
      if (context.role === "controller") resolved.push(path);
      return { kind: "Tr2ControllerReference", fields: { path } };
    }));
    await sof.BuildValues("rifter", "minmatar", "minmatar");
    return resolved;
  };

  assert.deepEqual(await built([ "primary" ]), [ "res:/primary-controller.red" ]);
  // amarrpolice and goldrush_ore_a: Carbon builds no controller; ours keeps the default one.
  assert.deepEqual(await built([ "police" ]), [ "res:/primary-controller.red" ]);
  assert.deepEqual(await built([ "goldrush", "rorqual_fx", "goldrush_typea" ]), [ "res:/primary-controller.red" ]);
  // A controller with its own group still needs a faction that lists it.
  const both = [ "res:/primary-controller.red", "res:/winter-controller.red" ];
  assert.deepEqual(await built([ "primary", "winter_2026" ]), both);
  assert.deepEqual(await built([ "winter_2026" ]), both);
  assert.deepEqual(await built([]), [ "res:/primary-controller.red" ]);
});

test("SOF object resource resolution is explicit and synchronous", async () => {
  const data = createData();
  data.hull[0].controllers = [hullController({ path: "res:/controller.red" })];
  data.hull[0].modelRotationCurvePath = "res:/missing-rotation.red";
  data.hull[0].animations = [hullAnimation({
    name: "fallback",
    startRotationTime: 0,
    endRotationTime: 1,
    startRotationValue: [0, 0, 0, 1],
    endRotationValue: [0, 0, 1, 0],
  })];
  const requests = installSofResMan(() => null).requests;
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const unresolvedDocument = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const unresolved = rootNode(unresolvedDocument);
  // Without a configured resolver the documents load through resMan; one it cannot load is skipped, as
  // Carbon's null LoadObject is (EveSOF.cpp:2257), and the authored animation still builds the curve.
  assert.deepEqual(requests.sort(), ["res:/controller.red", "res:/missing-rotation.red"]);
  assert.equal(unresolved.controllers.length, 0);
  assert.equal(typeof referencedNode(unresolvedDocument, unresolved.modelRotationCurve)._type, "string");
  assert.equal((await sof.CreateDna("rifter:minmatar:minmatar")).GetModelTranslationCurvePath(), null);
  (await assert.rejects(async () => (await sof.SetObjectResourceResolver(false)), /function or null/));
  (await sof.SetObjectResourceResolver(() => Promise.resolve(null)));
  (await assert.rejects(async () => (await sof.BuildValues("rifter", "minmatar", "minmatar")), /must be synchronous/));
});

test("SOF emits and hydrates Carbon decal sets with uint32 static indices", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const buffer = new EveSOFDataDecalIndexBuffer();
  buffer.AddIndex(0);
  buffer.AddIndex(1);
  buffer.AddIndex(70000);
  assert.equal(buffer.indexBuffer instanceof Uint32Array, true);
  assert.deepEqual(buffer.GetIndices(), [0, 1, 70000]);

  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].opaqueAreas = [{
    name: "Hull",
    index: 9,
    count: 1,
    areaType: 0,
    shader: "ship.fx",
    textures: [{ name: "ParentMap", resFilePath: "res:/parent.dds" }],
    parameters: [],
  }];
  data.hull[0].decalSets = [decalSet({
    name: "discarded",
    visibilityGroup: "primary",
    items: [{
      name: "discarded-item",
      usage: EveSOFDataHullDecalSetItem.Usage.USAGE_GLOWCYLINDRICAL,
      position: [1, 2, 3],
      rotation: [0, 0, 0, 1],
      scaling: [4, 5, 6],
      boneIndex: 7,
      meshIndex: 9,
      glowColorType: 17,
      logoType: EveSOFDataLogoSet.LogoType.TYPE_PRIMARY,
      textures: [
        { name: "AMap", resFilePath: "res:/old.dds" },
        { name: "AMap", resFilePath: "res:/item.dds" },
      ],
      parameters: [
        { _type: "EveSOFDataParameter", name: "P", value: [1, 2, 3, 4] },
        { _type: "EveSOFDataParameter", name: "P", value: [5, 6, 7, 8] },
      ],
      indexBuffers: [{ indexBuffer: new Uint32Array([0, 1, 70000]) }],
      multiHullIndexBuffers: [],
    }, {
      usage: EveSOFDataHullDecalSetItem.Usage.USAGE_LOGO,
      logoType: EveSOFDataLogoSet.LogoType.TYPE_PRIMARY,
      indexBuffers: [{ indexBuffer: new Uint32Array([3, 4, 5]) }],
      multiHullIndexBuffers: [],
    }],
  })];
  data.faction[0].colorSet = factionColorSet({ Killmark: [0.25, 0.5, 0.75, 1] });
  data.faction[0].logoSet = factionLogoSet({
    Primary: {
      textures: [{ name: "LogoMap", resFilePath: "res:/logo.dds" }],
    },
  });
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.generic.areaShaderLocation = "res:/area";
  data.generic.decalShaderLocation = "res:/decal";
  data.generic.shaderPrefix = "static_";
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);
  data.generic.decalShaders = [{
    shader: "decalglowcylindricv5.fx",
    parameters: [],
    defaultTextures: [
      { name: "AMap", resFilePath: "res:/default-loses.dds" },
      { name: "DefaultMap", resFilePath: "res:/default.dds" },
    ],
    parentTextures: [{ str: "ParentMap" }],
    additive: true,
  }].map(genericDecalShader);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const decalNode = referencedNode(document, rootNode(document).decals[0]);
  assert.deepEqual(decalNode.position, [1, 2, 3]);
  assert.equal(decalNode.parentBoneIndex, 7);
  assert.equal(decalNode.minScreenSize, 10);
  assert.deepEqual(decalNode.staticIndexBuffers, [[0, 1, 70000]]);
  const effect = referencedNode(document, decalNode.decalEffect);
  assert.equal(effect.effectFilePath, "res:/decal/static_decalglowcylindricv5.fx");
  assert.deepEqual(effect.constParameters.map(ref => fieldsOf(referencedNode(document, ref))), [
    { name: "DecalGlowColor", value: [0.25, 0.5, 0.75, 1] },
    { name: "P", value: [5, 6, 7, 8] },
  ]);
  assert.deepEqual(effect.resources.map(ref => fieldsOf(referencedNode(document, ref))), [
    { name: "AMap", resourcePath: "res:/item.dds" },
    { name: "DefaultMap", resourcePath: "res:/default.dds" },
    { name: "ParentMap", resourcePath: "res:/parent.dds" },
  ]);
  const logoDecalNode = referencedNode(document, rootNode(document).decals[1]);
  const logoEffect = referencedNode(document, logoDecalNode.decalEffect);
  assert.deepEqual(logoEffect.resources.map(ref => fieldsOf(referencedNode(document, ref))), [{
    name: "LogoMap",
    resourcePath: "res:/logo.dds",
  }]);

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  const decal = hydrated.root.decals[0];
  assert.deepEqual(decal.GetStaticIndexBuffers(), [[0, 1, 70000]]);
  assert.deepEqual(Array.from(decal.GetPosition(vec3.create())), [1, 2, 3]);
  assert.equal(decal.batchType, 1);
});

test("SOF selects multi-hull decal indices by the lowercased combined geometry path", async () => {
  const data = createData();
  data.hull[0].decalSets = [decalSet({
    visibilityGroup: "primary",
    items: [
      {
        usage: EveSOFDataHullDecalSetItem.Usage.USAGE_STANDARD,
        indexBuffers: [{ indexBuffer: new Uint32Array([1, 2, 3]) }],
        multiHullIndexBuffers: [{
          combinedGeometryResPath: "res:/model/r2.gr2",
          indexBuffers: [{ indexBuffer: new Uint32Array([9, 8, 7]) }],
        }],
      },
      {
        usage: EveSOFDataHullDecalSetItem.Usage.USAGE_STANDARD,
        indexBuffers: [{ indexBuffer: new Uint32Array([4, 5, 6]) }],
        multiHullIndexBuffers: [{
          combinedGeometryResPath: "RES:/MODEL/R2.GR2",
          indexBuffers: [{ indexBuffer: new Uint32Array([6, 5, 4]) }],
        }],
      },
    ],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.generic.decalShaderLocation = "res:/decal";
  data.generic.decalShaders = [];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter;rifter2:minmatar:minmatar"));
  const decals = rootNode(document).decals.map(ref => referencedNode(document, ref));
  assert.deepEqual(decals[0].staticIndexBuffers, [[9, 8, 7]]);
  assert.deepEqual(decals[1].staticIndexBuffers, []);
});

test("SOF emits and hydrates Carbon sprite sets with SOF6 light metadata", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].locatorSets = [locatorSet({
    name: "next_subsystem",
    locators: [{ position: [10, 0, 0] }],
  })];
  data.hull[0].spriteSets = [spriteSet({
    skinned: true,
    visibilityGroup: "primary",
    items: [
      {
        position: [1, 0, 0],
        intensity: 2,
        saturation: 0,
        colorType: 0,
        blinkRate: 0.25,
        blinkPhase: 0.5,
        minScale: 2,
        maxScale: 6,
        boneIndex: 3,
      },
      {
        position: [2, 0, 0],
        colorType: 0,
        light: {
          translation: [0.5, 1, 0],
          rotation: [0, 0, 0, 1],
          saturation: 0,
          intensity: 4,
          innerScaleMultiplier: 2,
          outerScaleMultiplier: 5,
          noiseAmplitude: 0.2,
          noiseFrequency: 3,
          noiseOctaves: 2,
          lightProfilePath: "res:/profile.red",
        },
      },
    ],
  }), spriteSet({
    visibilityGroup: "hidden",
    items: [{ position: [99, 0, 0], colorType: 0 }],
  })];
  data.hull[1].spriteSets = [spriteSet({
    visibilityGroup: "primary",
    items: [{ position: [1, 0, 0], colorType: 0 }],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 0, 0, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter;rifter2:minmatar:minmatar"));
  assert.equal(EveSOFDataMgr.getVisibilityGroupHash(dna.GetHullSpriteSets(0)[0].visibilityGroup) > 0, true);
  const document = (await sof.BuildValuesFromDNA("rifter;rifter2:minmatar:minmatar"));
  const attachments = rootNode(document).attachments.map(ref => referencedNode(document, ref));
  assert.equal(attachments.length, 2);
  assert.deepEqual(attachments.map(node => node._type), ["EveSpriteSet", "EveSpriteSet"]);
  assert.equal(attachments[0].skinned, true);
  assert.equal(referencedNode(document, attachments[0].effect), referencedNode(document, attachments[1].effect));
  const effect = referencedNode(document, attachments[0].effect);
  assert.equal(effect.effectFilePath, "res:/graphics/effect/managed/space/spaceobject/fx/blinkinglightspool.fx");

  const first = referencedNode(document, attachments[0].sprites[0]);
  assert.deepEqual(first.position, [1, 0, 0]);
  assert.ok(Math.abs(first.color[0] - 0.598) < 1e-12);
  assert.ok(Math.abs(first.color[1] - 0.598) < 1e-12);
  assert.ok(Math.abs(first.color[2] - 0.598) < 1e-12);
  assert.equal(first.color[3], 2);
  const secondHull = referencedNode(document, attachments[1].sprites[0]);
  assert.deepEqual(secondHull.position, [11, 0, 0]);

  assert.equal(attachments[0].lights.length, 1);
  const spriteLight = referencedNode(document, attachments[0].lights[0]);
  assert.equal(spriteLight._type, "EveSpriteLight");
  assert.equal(spriteLight.index, 1);
  assert.equal(spriteLight.lightProfilePath, "res:/profile.red");
  assert.deepEqual(spriteLight.lightData.position, [2.5, 1, 0]);
  assert.equal(spriteLight.lightData.radius, 5);
  assert.equal(spriteLight.lightData.innerRadius, 2);
  assert.equal(spriteLight.lightData.brightness, 4);

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].constructor), "EveSpriteSet");
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].constructor), "EveSpriteLight");
  assert.equal(hydrated.root.attachments[0].lights[0].index, 1);
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].lightData.constructor), "LightData");
  assert.equal(hydrated.root.attachments[0].lights[0].lightData.position.constructor.name, "Float32Array");
  assert.deepEqual(Array.from(hydrated.root.attachments[1].sprites[0].position), [11, 0, 0]);
});

test("SOF emits and hydrates Carbon SOF6 spotlight sets with public typed lights", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  assert.equal(new EveSOFDataHullSpotlightSet().visibilityGroup, "primary");
  assert.equal(new EveSOFDataHullSpotlightSetItem().colorType, 12);

  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].locatorSets = [locatorSet({
    name: "next_subsystem",
    locators: [{ position: [10, 0, 0] }],
  })];
  data.hull[0].spotlightSets = [spotlightSet({
    skinned: true,
    zOffset: 0.25,
    visibilityGroup: "primary",
    coneTextureResPath: "res:/cone.dds",
    glowTextureResPath: "res:/glow.dds",
    items: [{
      colorType: 12,
      transform: [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        1, 0, 0, 1,
      ],
    }, {
      colorType: 12,
      boneIndex: 4,
      boosterGainInfluence: true,
      coneIntensity: 2,
      flareIntensity: 3,
      spriteIntensity: 4,
      saturation: 0.5,
      spriteScale: [5, 6, 7],
      transform: [
        2, 0, 0, 0,
        0, 4, 0, 0,
        0, 0, 8, 0,
        3, 0, 0, 1,
      ],
      light: {
        translation: [0, 2, 0],
        saturation: 0.5,
        intensity: 4,
        innerAngleMultiplier: 0.5,
        outerAngleMultiplier: 1.5,
        innerScaleMultiplier: 2,
        outerScaleMultiplier: 3,
        noiseAmplitude: 0.2,
        noiseFrequency: 5,
        noiseOctaves: 3,
        lightProfilePath: "res:/spotlight.profile",
      },
    }],
  }), spotlightSet({
    visibilityGroup: "hidden",
    items: [{ colorType: 12 }],
  })];
  data.hull[1].spotlightSets = [spotlightSet({
    visibilityGroup: "primary",
    coneTextureResPath: "res:/cone2.dds",
    glowTextureResPath: "res:/glow2.dds",
    items: [{
      colorType: 12,
      transform: [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        1, 0, 0, 1,
      ],
    }],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Hull: [2, 1, 0, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter;rifter2:minmatar:minmatar"));
  assert.equal(dna.GetHullSpotlightSets(0)[0].items[0].colorType, 12);
  const document = (await sof.BuildValuesFromDNA("rifter;rifter2:minmatar:minmatar"));
  const attachments = rootNode(document).attachments.map(ref => referencedNode(document, ref));
  assert.deepEqual(attachments.map(node => node._type), ["EveSpotlightSet", "EveSpotlightSet"]);
  assert.equal(attachments[0].skinned, true);
  assert.notDeepEqual(attachments[0].coneEffect, attachments[1].coneEffect);

  const coneEffect = referencedNode(document, attachments[0].coneEffect);
  const glowEffect = referencedNode(document, attachments[0].glowEffect);
  assert.equal(coneEffect.effectFilePath, "res:/graphics/effect/managed/space/spaceobject/fx/spotlightconepool.fx");
  assert.equal(glowEffect.effectFilePath, "res:/graphics/effect/managed/space/spaceobject/fx/spotlightglowpool.fx");
  assert.deepEqual(fieldsOf(referencedNode(document, coneEffect.resources[0])), {
    name: "TextureMap",
    resourcePath: "res:/cone.dds",
  });
  assert.deepEqual(fieldsOf(referencedNode(document, glowEffect.resources[0])), {
    name: "TextureMap",
    resourcePath: "res:/glow.dds",
  });
  assert.deepEqual(fieldsOf(referencedNode(document, coneEffect.constParameters[0])), {
    name: "zOffset",
    value: [0.25, 0.25, 0.25, 0.25],
  });

  const item = referencedNode(document, attachments[0].spotlightItems[1]);
  assert.deepEqual(item.spriteScale, [5, 6, 7]);
  assert.deepEqual(item.coneColor, [1, 0.8125, 0.625, 2]);
  assert.deepEqual(item.flareColor, [3, 2.25, 1.5, 3]);
  assert.ok(Math.abs(item.spriteColor[0] - 3) < 1e-12);
  assert.ok(Math.abs(item.spriteColor[1] - 2.325) < 1e-12);
  assert.ok(Math.abs(item.spriteColor[2] - 1.65) < 1e-12);
  assert.equal(item.spriteColor[3], 4);
  const secondHullItem = referencedNode(document, attachments[1].spotlightItems[0]);
  assert.deepEqual(secondHullItem.transform.slice(12, 15), [11, 0, 0],
    "EveSOF.cpp:1120-1121, CE-356 fixed: the hull offset applies once");

  assert.equal(attachments[0].lights.length, 1);
  const spotlightLight = referencedNode(document, attachments[0].lights[0]);
  const baseAngle = Math.atan(4 / 16) * 180 / Math.PI;
  assert.equal(spotlightLight._type, "EveSpotlightLight");
  assert.equal(spotlightLight.index, 1);
  assert.equal(spotlightLight.boosterGainInfluence, true);
  assert.equal(spotlightLight.lightProfilePath, "res:/spotlight.profile");
  assert.deepEqual(spotlightLight.lightData.position, [3, 2, 0]);
  assert.ok(Math.abs(spotlightLight.lightData.innerAngle - baseAngle * 0.5) < 1e-12);
  assert.ok(Math.abs(spotlightLight.lightData.outerAngle - baseAngle * 1.5) < 1e-12);
  assert.equal(spotlightLight.lightData.innerRadius, 16);
  assert.equal(spotlightLight.lightData.radius, 24);
  assert.equal(spotlightLight.lightData.brightness, 8);
  assert.equal(spotlightLight.lightData.texturePath, "res:/spotlight.profile");

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].constructor), "EveSpotlightSet");
  assert.equal(hydrated.root.attachments[0].spotlightItems.length, 2);
  assert.equal(hydrated.root.attachments[0].lights.length, 1);
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].constructor), "EveSpotlightLight");
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].lightData.constructor), "LightData");
  assert.equal(hydrated.root.attachments[0].lights[0].lightData.rotation.constructor.name, "Float32Array");
});

test("SOF legacy spotlight sets use faction groups without SOF6 visibility filtering", async () => {
  const data = createData();
  data.hull[0].spotlightSets = [spotlightSet({
    visibilityGroup: "not-enabled",
    items: [{ groupIndex: 99 }, {
      groupIndex: 7,
      coneIntensity: 2,
      flareIntensity: 3,
      spriteIntensity: 4,
    }],
  })];
  data.faction[0].spotlightSets = [{
    groupIndex: 7,
    coneColor: [1, 2, 3, 4],
    flareColor: [2, 3, 4, 5],
    spriteColor: [3, 4, 5, 6],
  }].map(factionSpotlightSet);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter:minmatar:minmatar"));
  assert.deepEqual(dna.GetFactionSpotlightSetData(7).coneColor, [1, 2, 3, 4]);
  assert.equal(dna.GetFactionSpotlightSetData(-1), null);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const attachment = referencedNode(document, rootNode(document).attachments[0]);
  assert.equal(attachment._type, "EveSpotlightSet");
  assert.equal(attachment.spotlightItems.length, 1);
  const item = referencedNode(document, attachment.spotlightItems[0]);
  assert.deepEqual(item.coneColor, [2, 4, 6, 8]);
  assert.deepEqual(item.flareColor, [6, 9, 12, 15]);
  assert.deepEqual(item.spriteColor, [12, 16, 20, 24]);
  assert.deepEqual(attachment.lights, []);
});

test("SOF emits and hydrates Carbon SOF6 plane sets with public typed blink and light state", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  assert.deepEqual(EveSOFDataHullPlaneSet.Usage, {
    USAGE_STANDARD: 0,
    USAGE_SPACE_VIDEO: 2,
    USAGE_HANGAR_VIDEO: 3,
    USAGE_HAZE: 5,
  });
  assert.equal(new EveSOFDataHullPlaneSet().visibilityGroup, "primary");

  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].locatorSets = [locatorSet({
    name: "next_subsystem",
    locators: [{ position: [10, 0, 0] }],
  })];
  data.hull[0].planeSets = [planeSet({
    usage: EveSOFDataHullPlaneSet.Usage.USAGE_HAZE,
    skinned: true,
    visibilityGroup: "primary",
    atlasSize: 4,
    atlasAspectRatio: [2.7, 3.9],
    layer1MapResPath: "res:/layer1.dds",
    layer2MapResPath: "res:/layer2.dds",
    maskMapResPath: "res:/mask.dds",
    items: [Object.assign(new EveSOFDataHullPlaneSetItem(), {
      position: [1, 0, 0],
      scaling: [2, 3, 4],
      colorType: 0,
      intensity: 2,
      saturation: 0,
      boneIndex: 5,
      maskMapAtlasIndex: 7,
      blinkRate: 0.25,
      blinkPhase: 0.5,
      blinkMode: 1,
      lights: [{
        translation: [0, 1, 0],
        rotation: [0, 0, 0, 1],
        saturation: 0,
        intensity: 5,
        innerScaleMultiplier: 2,
        outerScaleMultiplier: 3,
        lightProfilePath: "res:/plane.profile",
      }],
    })],
  }), planeSet({
    visibilityGroup: "hidden",
    items: [{ colorType: 0 }],
  })];
  data.hull[1].planeSets = [planeSet({
    visibilityGroup: "primary",
    items: [{ position: [1, 0, 0], colorType: 0 }],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 0, 0, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter;rifter2:minmatar:minmatar"));
  assert.equal(dna.GetHullPlaneSets(0)[0].items[0].dutyCycle, 1);
  const document = (await sof.BuildValuesFromDNA("rifter;rifter2:minmatar:minmatar"));
  const attachments = rootNode(document).attachments.map(ref => referencedNode(document, ref));
  assert.deepEqual(attachments.map(node => node._type), ["EvePlaneSet", "EvePlaneSet"]);
  assert.equal(attachments[0].skinned, true);
  assert.equal(attachments[0].pickBufferID, 0);
  const effect = referencedNode(document, attachments[0].effect);
  assert.equal(effect.effectFilePath, "res:/graphics/effect/managed/space/spaceobject/fx/skinned_planeglow.fx");
  assert.deepEqual(fieldsOf(referencedNode(document, effect.constParameters[0])), {
    name: "PlaneData",
    value: [1, 4, 2, 3],
  });
  assert.deepEqual(effect.resources.map(ref => fieldsOf(referencedNode(document, ref))), [{
    name: "Layer1Map",
    resourcePath: "res:/layer1.dds",
  }, {
    name: "Layer2Map",
    resourcePath: "res:/layer2.dds",
  }, {
    name: "MaskMap",
    resourcePath: "res:/mask.dds",
  }]);
  const item = referencedNode(document, attachments[0].planes[0]);
  assert.deepEqual(item.position, [1, 0, 0]);
  assert.deepEqual(item.blinkData, [0.25, 0.5, 1, 1]);
  assert.ok(Math.abs(item.color[0] - 0.598) < 1e-12);
  assert.ok(Math.abs(item.color[1] - 0.598) < 1e-12);
  assert.ok(Math.abs(item.color[2] - 0.598) < 1e-12);
  assert.equal(item.color[3], 2);
  const nextHullItem = referencedNode(document, attachments[1].planes[0]);
  assert.deepEqual(nextHullItem.position, [11, 0, 0]);

  assert.equal(attachments[0].imageMapParameter, null);
  assert.equal(referencedNode(document, attachments[0].layerMap1Parameter), referencedNode(document, effect.resources[0]));
  assert.equal(referencedNode(document, attachments[0].layerMap2Parameter), referencedNode(document, effect.resources[1]));
  assert.equal(referencedNode(document, attachments[0].maskMapParameter), referencedNode(document, effect.resources[2]));
  assert.equal(attachments[0].lights.length, 1);
  const planeLight = referencedNode(document, attachments[0].lights[0]);
  assert.equal(planeLight._type, "EvePlaneLight");
  assert.equal(planeLight.index, 0);
  assert.equal(planeLight.blinkPhase, 0.5);
  assert.equal(planeLight.blinkRate, 0.25);
  assert.equal(planeLight.lightProfilePath, "res:/plane.profile");
  assert.deepEqual(planeLight.lightData.position, [1, 1, 0]);
  assert.equal(planeLight.lightData.innerRadius, 8);
  assert.equal(planeLight.lightData.radius, 12);
  assert.equal(planeLight.lightData.brightness, 5);

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].constructor), "EvePlaneSet");
  assert.deepEqual(Array.from(hydrated.root.attachments[0].planes[0].blinkData), [0.25, 0.5, 1, 1]);
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].constructor), "EvePlaneLight");
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].lightData.constructor), "LightData");
  assert.equal(hydrated.root.attachments[0].lights[0].lightData.position.constructor.name, "Float32Array");
});

test("SOF legacy hangar-video plane sets use faction colors without SOF6 visibility filtering", async () => {
  const data = createData();
  data.hull[0].planeSets = [planeSet({
    usage: EveSOFDataHullPlaneSet.Usage.USAGE_HANGAR_VIDEO,
    visibilityGroup: "not-enabled",
    items: [{ groupIndex: 7, color: [1, 1, 1, 1] }],
  })];
  data.faction[0].planeSets = [{ groupIndex: 7, color: [2, 3, 4, 5] }].map(factionPlaneSet);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter:minmatar:minmatar"));
  assert.deepEqual(dna.GetFactionPlaneSetData(7).color, [2, 3, 4, 5]);
  assert.equal(dna.GetFactionPlaneSetData(-1), null);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const attachment = referencedNode(document, rootNode(document).attachments[0]);
  assert.equal(attachment._type, "EvePlaneSet");
  assert.equal(attachment.pickBufferID, 100);
  const effect = referencedNode(document, attachment.effect);
  assert.equal(effect.effectFilePath, "res:/graphics/effect/managed/space/spaceobject/fx/planehologram.fx");
  assert.deepEqual(fieldsOf(referencedNode(document, effect.resources[0])), {
    name: "ImageMap",
    resourcePath: "dynamic:/hangarvideos",
  });
  const item = referencedNode(document, attachment.planes[0]);
  assert.deepEqual(item.color, [2, 3, 4, 5]);
  assert.deepEqual(attachment.lights, []);
});

test("SOF emits Carbon sprite-line sets with shared effects and per-sprite SOF6 lights", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].spriteSets = [spriteSet({
    visibilityGroup: "primary",
    items: [{ position: [0, 0, 0], colorType: 0 }],
  })];
  data.hull[0].spriteLineSets = [spriteLineSet({
    skinned: true,
    visibilityGroup: "primary",
    items: [{ scaling: [1, 1, 1], colorType: 0 }, {
      position: [2, 0, 0],
      scaling: [3, 1, 1],
      spacing: 2,
      colorType: 0,
      intensity: 2,
      saturation: 0,
      blinkRate: 0.25,
      blinkPhase: 0.5,
      blinkPhaseShift: 0.1,
      minScale: 2,
      maxScale: 6,
      boneIndex: 4,
      light: {
        translation: [0.5, 0, 0],
        saturation: 0,
        intensity: 5,
        innerScaleMultiplier: 2,
        outerScaleMultiplier: 3,
        lightProfilePath: "res:/line.profile",
      },
    }],
  }), spriteLineSet({
    visibilityGroup: "hidden",
    items: [{ colorType: 0 }],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 0, 0, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter:minmatar:minmatar"));
  assert.equal(EveSOFDataMgr.getVisibilityGroupHash(dna.GetHullSpriteLineSets(0)[0].visibilityGroup) > 0, true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const attachments = rootNode(document).attachments.map(ref => referencedNode(document, ref));
  assert.deepEqual(attachments.map(node => node._type), ["EveSpriteSet", "EveSpriteLineSet"]);
  assert.equal(referencedNode(document, attachments[0].effect), referencedNode(document, attachments[1].effect));
  assert.equal(attachments[1].skinned, true);
  assert.equal(attachments[1].spriteLines.length, 2);
  const line = referencedNode(document, attachments[1].spriteLines[1]);
  assert.deepEqual(line.position, [2, 0, 0]);
  assert.deepEqual(line.scaling, [3, 1, 1]);
  assert.ok(Math.abs(line.color[0] - 0.598) < 1e-12);
  assert.ok(Math.abs(line.color[1] - 0.598) < 1e-12);
  assert.ok(Math.abs(line.color[2] - 0.598) < 1e-12);
  assert.equal(line.color[3], 2);

  const lights = attachments[1].lights.map(ref => referencedNode(document, ref));
  assert.equal(lights.length, 3);
  assert.deepEqual(lights.map(light => light._type), ["EveSpriteLight", "EveSpriteLight", "EveSpriteLight"]);
  assert.deepEqual(lights.map(light => light.index), [1, 1, 1]);
  // blinkPhase + blinkPhaseShift * index, the item record keeping its shift as Carbon's float.
  assert.deepEqual(lights.map(light => light.blinkPhase), [0, 1, 2].map(index => 0.5 + Math.fround(0.1) * index));
  // EveSOF.cpp:1424-1427, CE-28 fixed: each light sits at its sprite and every light has the same rotation.
  assert.deepEqual(lights.map(light => light.lightData.position), [
    [2.5, 0, 0],
    [4.5, 0, 0],
    [6.5, 0, 0],
  ]);
  assert.deepEqual(lights[2].lightData.rotation, lights[0].lightData.rotation);
  assert.equal(lights[0].lightData.innerRadius, 2);
  assert.equal(lights[0].lightData.radius, 3);
  assert.equal(lights[0].lightProfilePath, "res:/line.profile");

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.attachments[1].constructor), "EveSpriteLineSet");
  assert.equal(hydrated.root.attachments[1].lights.length, 3);
  assert.equal(getRegisteredClassName(hydrated.root.attachments[1].lights[0].constructor), "EveSpriteLight");
});

test("SOF applies sprite-line visibility filtering to legacy hulls", async () => {
  const data = createData();
  data.hull[0].spriteLineSets = [spriteLineSet({
    visibilityGroup: "hidden",
    items: [{ colorType: 0 }],
  })];
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 1, 1, 1] });
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  assert.deepEqual(rootNode(document).attachments, []);
});

test("SOF emits and operationally hydrates Carbon haze sets with SOF6 lights", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  assert.deepEqual(EveSOFDataHullHazeSet.HazeType, {
    TYPE_SPHERICAL: 0,
    TYPE_HALFSPHERICAL: 1,
  });

  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].hazeSets = [hazeSet({
    hazeType: EveSOFDataHullHazeSet.HazeType.TYPE_SPHERICAL,
    // visibilityGroup deliberately absent: only a missing value defaults to
    // "primary"; an authored empty string is its own group (Carbon hashes it).
    items: [{
      colorType: 0,
      boneIndex: 7,
      position: [1, 2, 3],
      rotation: [0, 0, 0, 1],
      scaling: [2, 4, 3],
      hazeBrightness: 2,
      hazeFalloff: 8,
      sourceSize: 0.5,
      sourceBrightness: 3,
      boosterGainInfluence: true,
      saturation: 0,
      lights: [{
        translation: [1, 0, 0],
        rotation: [0, 0, 0, 1],
        saturation: 0,
        intensity: 5,
        innerScaleMultiplier: 1,
        outerScaleMultiplier: 2,
        lightProfilePath: "res:/haze.profile",
      }],
    }],
  }), hazeSet({
    hazeType: EveSOFDataHullHazeSet.HazeType.TYPE_SPHERICAL,
    visibilityGroup: "primary",
    items: [],
  }), hazeSet({
    hazeType: EveSOFDataHullHazeSet.HazeType.TYPE_HALFSPHERICAL,
    skinned: true,
    visibilityGroup: "primary",
    items: [],
  }), hazeSet({
    hazeType: EveSOFDataHullHazeSet.HazeType.TYPE_SPHERICAL,
    visibilityGroup: "hidden",
    items: [{}],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [0.2, 0.6, 1, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", sof.dataMgr);
  assert.equal(EveSOFDataMgr.getVisibilityGroupHash(dna.GetHullHazeSets(0)[0].visibilityGroup) > 0, true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const attachments = rootNode(document).attachments.map(ref => referencedNode(document, ref));
  assert.deepEqual(attachments.map(node => node._type), ["EveHazeSet", "EveHazeSet", "EveHazeSet"]);
  assert.equal(referencedNode(document, attachments[0].effect), referencedNode(document, attachments[1].effect));
  const sphericalEffect = referencedNode(document, attachments[0].effect);
  assert.equal(sphericalEffect.effectFilePath, "res:/graphics/effect/managed/space/spaceobject/fx/hazespherical.fx");
  const halfEffect = referencedNode(document, attachments[2].effect);
  assert.equal(halfEffect.effectFilePath, "res:/graphics/effect/managed/space/spaceobject/fx/hazehalfspherical.fx");

  const haze = referencedNode(document, attachments[0].hazes[0]);
  assert.deepEqual(haze.position, [1, 2, 3]);
  assert.deepEqual(haze.scaling, [2, 4, 3]);
  assert.deepEqual(haze.hazeData, [8, 0.5, 3, 1]);
  assert.equal(haze.boneIndex, 7);
  // The colour set holds float32 colours.
  const intensity = Math.fround(0.2) * 0.299 + Math.fround(0.6) * 0.587 + 0.114;
  const grey = intensity * 2;
  assert.ok(Math.abs(haze.color[0] - grey) < 1e-12);
  assert.ok(Math.abs(haze.color[1] - grey) < 1e-12);
  assert.ok(Math.abs(haze.color[2] - grey) < 1e-12);
  assert.equal(haze.color[3], 2);

  const lights = attachments[0].lights.map(ref => referencedNode(document, ref));
  assert.equal(lights.length, 1);
  assert.equal(lights[0]._type, "EveHazeSetLight");
  assert.deepEqual(lights[0].lightData.position, [2, 2, 3]);
  assert.deepEqual(lights[0].lightData.color, [intensity, intensity, intensity, 1]);
  assert.equal(lights[0].lightData.innerRadius, 4);
  assert.equal(lights[0].lightData.radius, 8);
  assert.equal(lights[0].lightData.brightness, 5);
  assert.equal(lights[0].index, 0);
  assert.equal(lights[0].boosterGainInfluence, true);
  assert.equal(lights[0].lightProfilePath, "res:/haze.profile");

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  // Each haze set is initialized once as it is made. The values door makes the registered class, so the spy
  // wraps that class's Initialize for this hydration only.
  const initialized = [];
  const initialize = trinity.EveHazeSet.prototype.Initialize;
  trinity.EveHazeSet.prototype.Initialize = function()
  {
    initialized.push(this);
    return initialize.call(this);
  };
  let hydrated;
  try
  {
    assertValueKeys(document);
    hydrated = { root: await sof.BuildObjectFromValues(document) };
  }
  finally
  {
    trinity.EveHazeSet.prototype.Initialize = initialize;
  }
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].constructor), "EveHazeSet");
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].hazes[0].constructor), "EveHazeSetItem");
  assert.equal(initialized.length, 3);
  initialized.forEach((set, index) => assert.equal(set, hydrated.root.attachments[index]));
  assert.equal(hydrated.root.attachments[0].lights.length, 1);
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].constructor), "EveHazeSetLight");
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].lightData.constructor), "LightData");
  assert.equal(hydrated.root.attachments[0].lights[0].lightData.color.constructor.name, "Float32Array");
});

test("SOF applies haze visibility filtering to legacy hulls", async () => {
  const data = createData();
  data.hull[0].hazeSets = [hazeSet({
    visibilityGroup: "hidden",
    items: [{ colorType: 0 }],
  })];
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 1, 1, 1] });
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  assert.deepEqual(rootNode(document).attachments, []);
});

test("SOF emits and hydrates legacy banners with external texture bindings", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].banners = [banner({
    usage: EveSOFDataHullBanner.Usage.HORIZONTAL_BANNER,
    visibilityGroup: "primary",
    boneIndex: 5,
    position: [1, 2, 3],
    rotation: [0, 0, 0, 1],
    scaling: [2, 4, 3],
    angleX: 0.25,
    angleY: 0.5,
    lightOverride: {
      radiusMultiplier: 2,
      innerRadiusMultiplier: 0.25,
      brightness: 3,
      noiseAmplitude: 0.5,
      noiseFrequency: 4,
      noiceOctaves: 6,
      saturation: 0.75,
    },
  }), banner({
    usage: EveSOFDataHullBanner.Usage.ALLIANCE_LOGO,
    visibilityGroup: "hidden",
  }), banner({
    usage: EveSOFDataHullBanner.Usage.HORIZONTAL_BANNER,
    visibilityGroup: "primary",
    position: [4, 5, 6],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.generic.bannerShader = genericShader({
    shader: "res:/banner.fx",
    defaultParameters: [
      { name: "Zed", value: [9, 8, 7, 6] },
      { name: "Alpha", value: [1, 2, 3, 4] },
    ],
    defaultTextures: [
      { name: "ZMap", resFilePath: "res:/z.dds" },
      { name: "AMap", resFilePath: "res:/a.dds" },
    ],
  });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const root = rootNode(document);
  assert.equal(root.attachments.length, 1);
  assert.equal(root.externalParameters.length, 1);
  const set = referencedNode(document, root.attachments[0]);
  assert.equal(set._type, "EveBannerSet");
  assert.equal(set.key, EveSOFDataHullBanner.Usage.HORIZONTAL_BANNER);
  assert.equal(set.banners.length, 2);
  const first = referencedNode(document, set.banners[0]);
  assert.deepEqual(first.position, [1, 2, 3]);
  assert.deepEqual(first.scaling, [2, 4, 3]);

  const effect = referencedNode(document, set.effect);
  assert.equal(effect.effectFilePath, "res:/banner.fx");
  assert.deepEqual(effect.constParameters.map(ref => referencedNode(document, ref).name), ["Alpha", "Zed"]);
  assert.deepEqual(effect.resources.map(ref => referencedNode(document, ref).name), ["AMap", "ZMap", "ImageMap"]);
  const imageMapRef = effect.resources[2];
  const external = referencedNode(document, root.externalParameters[0]);
  assert.equal(external.name, "HorizontalBannerResPath");
  assert.equal(referencedNode(document, external.destinationObject), referencedNode(document, imageMapRef));
  assert.equal(external.destinationAttribute, "resourcePath");

  const lights = set.lights.map(ref => referencedNode(document, ref));
  assert.deepEqual(lights.map(light => light._type), ["EveBannerLight", "EveBannerLight"]);
  assert.deepEqual(lights.map(light => light.index), [0, 1]);
  assert.equal(lights[0].lightData.radius, 8);
  assert.equal(lights[0].lightData.innerRadius, 2);
  assert.equal(lights[0].lightData.noiseOctaves, 6);
  assert.equal(lights[0].saturation, 0.75);

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(hydrated.root.externalParameters[0].destinationObject, hydrated.root.attachments[0].effect.resources[2]);
  assert.equal(hydrated.root.attachments[0].lights.length, 2);
  assert.equal(getRegisteredClassName(hydrated.root.attachments[0].lights[0].constructor), "EveBannerLight");
});

test("SOF6 banner sets group usages numerically and preserve optional lights", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].bannerSets = [bannerSet({
    visibilityGroup: "primary",
    banners: [{
      usage: EveSOFDataHullBannerSetItem.Usage.HORIZONTAL_BANNER,
      position: [2, 0, 0],
      scaling: [1, 3, 2],
      light: {
        translation: [1, 0, 0],
        rotation: [0, 0, 0, 1],
        innerScaleMultiplier: 1,
        outerScaleMultiplier: 2,
        intensity: 4,
        saturation: 0.5,
        lightProfilePath: "res:/banner.profile",
      },
    }, {
      usage: EveSOFDataHullBannerSetItem.Usage.ALLIANCE_LOGO,
      position: [1, 0, 0],
    }],
  }), bannerSet({
    visibilityGroup: "hidden",
    banners: [{ usage: 0 }],
  }), bannerSet({
    visibilityGroup: "primary",
    banners: [],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.generic.bannerShader = genericShader({ shader: "res:/banner6.fx", defaultParameters: [], defaultTextures: [] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const root = rootNode(document);
  const sets = root.attachments.map(ref => referencedNode(document, ref));
  assert.deepEqual(sets.map(set => set.key), [
    EveSOFDataHullBannerSetItem.Usage.ALLIANCE_LOGO,
    EveSOFDataHullBannerSetItem.Usage.HORIZONTAL_BANNER,
  ]);
  assert.deepEqual(root.externalParameters.map(ref => referencedNode(document, ref).name), [
    "AllianceLogoResPath",
    "HorizontalBannerResPath",
  ]);
  const lights = sets[1].lights.map(ref => referencedNode(document, ref));
  assert.equal(lights.length, 1);
  assert.equal(lights[0]._type, "EveBannerLight");
  assert.equal(lights[0].index, 0);
  assert.deepEqual(lights[0].lightData.position, [3, 0, 0]);
  assert.equal(lights[0].lightData.innerRadius, 3);
  assert.equal(lights[0].lightData.radius, 6);
  assert.equal(lights[0].lightData.brightness, 4);
  assert.equal(lights[0].lightProfilePath, "res:/banner.profile");

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(hydrated.root.attachments[1].lights.length, 1);
  assert.equal(getRegisteredClassName(hydrated.root.attachments[1].lights[0].constructor), "EveBannerLight");
});

test("SOF emits and hydrates visible Carbon hull light types with cumulative hull offsets", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  assert.deepEqual(EveSOFDataHullLightSetItem.LightType, {
    POINT_LIGHT: 0,
    TEXTURED_POINT_LIGHT: 1,
    SPOT_LIGHT: 2,
  });

  const data = createData();
  data.hull[0].sof6 = true;
  const textured = Object.assign(new EveSOFDataHullLightSetTexturedPointLight(), {
    position: [2, 0, 0],
    lightColor: 18,
    texturePath: "res:/light.dds",
  });
  const spot = Object.assign(new EveSOFDataHullLightSetSpotLight(), {
    position: [3, 0, 0],
    rotation: [0, 0, 0, 1],
    lightColor: 18,
    innerAngle: 0.4,
    outerAngle: 0.8,
  });
  data.hull[0].locatorSets = [locatorSet({
    name: "next_subsystem",
    locators: [{ position: [10, 0, 0] }],
  })];
  data.hull[0].lightSets = [lightSet({
    visibilityGroup: "primary",
    items: [
      {
        type: EveSOFDataHullLightSetItem.LightType.POINT_LIGHT,
        position: [1, 2, 3],
        radius: 4,
        innerRadius: 2,
        brightness: 5,
        noiseAmplitude: 0.25,
        noiseFrequency: 3,
        noiseOctaves: 2,
        lightColor: 18,
        boneIndex: 7,
        flags: 9,
      },
      textured,
      spot,
    ],
  }), lightSet({
    visibilityGroup: "hidden",
    items: [{ type: 0, lightColor: 18 }],
  })];
  data.hull[1].lightSets = [lightSet({
    visibilityGroup: "primary",
    items: [{ type: 0, position: [1, 0, 0], lightColor: 18 }],
  })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ PrimaryLight: [0.25, 0.5, 0.75, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter;rifter2:minmatar:minmatar"));
  const lights = rootNode(document).lights.map(ref => referencedNode(document, ref));
  assert.deepEqual(lights.map(node => node._type), [
    "Tr2PointLight",
    "Tr2TexturedPointLight",
    "Tr2SpotLight",
    "Tr2PointLight",
  ]);
  // No light's exposure holds type or isDynamic (Tr2Light_Blue.cpp maps none, and the point and spot
  // tables end without a chain), so the values leave them to each class's constructor, as Carbon's do.
  assert.equal(lights.some(node => Object.hasOwn(node, "type") || Object.hasOwn(node, "isDynamic")), false);

  // Hull lights carry Carbon's Blue rows by name; the light's accessors write
  // them into its embedded LightData. No nested lightData bag.
  const pointFields = fieldsOf(lights[0]);
  assert.equal(Object.hasOwn(pointFields, "lightData"), false, "hull lights emit the flattened Blue shape");
  assert.deepEqual(pointFields.position, [1, 2, 3]);
  assert.deepEqual(pointFields.color, [0.25, 0.5, 0.75, 1]);
  assert.equal(pointFields.radius, 4);
  assert.equal(pointFields.flags, 9);
  assert.equal(pointFields.boneIndex, 7);
  assert.equal(Object.hasOwn(pointFields, "innerAngle"), false, "point lights do not persist spot angles");
  assert.equal(Object.hasOwn(pointFields, "texturePath"), false, "point lights do not persist a texture path");
  const texturedFields = fieldsOf(lights[1]);
  assert.equal(texturedFields.texturePath, "res:/light.dds");
  const spotFields = fieldsOf(lights[2]);
  assert.equal(spotFields.innerAngle, 0.4);
  assert.equal(spotFields.outerAngle, 0.8);
  const secondHullFields = fieldsOf(lights[3]);
  assert.deepEqual(secondHullFields.position, [11, 0, 0]);

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.deepEqual(hydrated.root.lights.map(light => light.type), [1, 1, 2, 1]);
  assert.equal(getRegisteredClassName(hydrated.root.lights[0].GetLightData().constructor), "LightData");
  assert.deepEqual(Array.from(hydrated.root.lights[0].GetLightData().position), [1, 2, 3]);
  assert.equal(hydrated.root.lights[1].isDynamic, true);
});

test("SOF emits and hydrates Carbon impact overlays and preserves the HULL shield quirk", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].impactEffectType = EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_ELLIPSOID;
  data.hull[0].locatorSets = [locatorSet({
    name: "damage",
    locators: [
      { position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1] },
      { position: [2, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1] },
    ],
  })];
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.shaderPrefix = "static_";
  data.generic.damage = genericDamage({
    flickerPerlinSpeed: 1.25,
    flickerPerlinAlpha: 1.5,
    flickerPerlinBeta: 2.5,
    flickerPerlinN: 4,
    armorParticleRate: 10,
    armorParticleAngle: 0.2,
    armorParticleMinMaxSpeed: [3, 7],
    armorParticleMinMaxLifeTime: [0.5, 2],
    armorParticleSizes: [1, 2, 3, 0.25],
    armorParticleColor0: [1, 0, 0, 1],
    armorParticleColor1: [0, 1, 0, 0.75],
    armorParticleColor2: [0, 0, 1, 0.5],
    armorParticleColor3: [1, 1, 1, 0],
    armorParticleTextureIndex: 6,
    armorParticleVelocityStretchRotation: 0.3,
    armorParticleDrag: 0.4,
    armorParticleTurbulenceAmplitude: 0.5,
    armorParticleTurbulenceFrequency: 8,
    armorParticleColorMidPoint: 0.6,
    armorShader: "armor.fx",
    shieldShaderEllipsoid: "shield_ellipsoid.fx",
    shieldShaderHull: "shield_hull.fx",
    shieldGeometryResFilePath: "res:/shield.gr2",
  });
  data.generic.hullDamage = genericHullDamage({
    hullParticleRate: 11,
    hullParticleAngle: 0.7,
    hullParticleInnerAngle: 0.1,
    hullParticleColorMidpoint: 0.65,
    hullParticleMinMaxSpeed: [4, 9],
    hullParticleMinMaxLifeTime: [0.25, 3],
    hullParticleSizes: [2, 3, 4, 0.5],
    hullParticleColor0: [0.1, 0.2, 0.3, 1],
    hullParticleColor1: [0.2, 0.3, 0.4, 0.8],
    hullParticleColor2: [0.3, 0.4, 0.5, 0.6],
    hullParticleColor3: [0.4, 0.5, 0.6, 0.4],
    hullParticleTextureIndex: 7,
    hullParticleVelocityStretchRotation: 0.8,
    hullParticleDrag: 0.9,
    hullParticleTurbulenceAmplitude: 1.1,
    hullParticleTurbulenceFrequency: 12,
  });
  data.race[0].damage = raceDamage({
    armorImpactParameters: [{ name: "ArmorP", value: [1, 2, 3, 4] }],
    armorImpactTextures: [{ name: "ArmorMap", resFilePath: "res:/armor.dds" }],
    shieldImpactParameters: [{ name: "ShieldP", value: [5, 6, 7, 8] }],
    shieldImpactTextures: [{ name: "ShieldMap", resFilePath: "res:/shield.dds" }],
  });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const overlayNode = referencedNode(document, rootNode(document).impactOverlay);
  const shieldMesh = referencedNode(document, overlayNode.mesh);
  assert.equal(shieldMesh.geometryResPath, "res:/shield.gr2");
  const shieldArea = referencedNode(document, shieldMesh.additiveAreas[0]);
  const shieldEffect = referencedNode(document, shieldArea.effect);
  assert.equal(shieldEffect.effectFilePath, "res:/effect/shield_ellipsoid.fx");
  const armorEffect = referencedNode(document, overlayNode.armorDamageShader);
  assert.equal(armorEffect.effectFilePath, "res:/effect/static_armor.fx");
  const armorEmitterNode = referencedNode(document, overlayNode.armorImpactEmitter);
  assert.equal(armorEmitterNode.rate, 10);
  assert.equal(armorEmitterNode.textureIndex, 6);
  assert.deepEqual(armorEmitterNode.sizes, [1, 2, 3]);
  assert.equal(armorEmitterNode.raw, undefined);
  const hullEmitterNode = referencedNode(document, overlayNode.hullImpactEmitter);
  // The damage records hold C++ floats.
  assert.equal(hullEmitterNode.innerAngle, Math.fround(0.1));
  assert.equal(hullEmitterNode.colorMidpoint, Math.fround(0.65));
  assert.equal(hullEmitterNode.raw, undefined);
  const flicker = referencedNode(document, overlayNode.hullDamageFlickerCurve);
  assert.deepEqual(fieldsOf(flicker), { alpha: 1.5, beta: 2.5, N: 4, speed: 1.25, offset: 1, scale: 0 });

  const trinity = await import(new URL("../../../npm/dist/trinity/index.js", import.meta.url));
  const audioTrinity = await import(new URL("../../../npm/dist/audio/trinity/index.js", import.meta.url));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  const overlay = hydrated.root.impactOverlay;
  assert.equal(overlay.GetDamageOverlay().GetHullDamageFlickerCurve().N, 4);
  assert.equal(overlay.GetDamageOverlay().damageLocatorCount, 2, "Carbon keeps the count on the damage overlay");
  assert.equal(overlay.HasShieldEllipsoid(), true);
  assert.equal(overlay.mesh.geometryResPath, "res:/shield.gr2");
  assert.equal(overlay.armorImpactEmitter.minSpeed, 3);
  assert.deepEqual(Array.from(overlay.armorImpactEmitter.color2), [0, 0, 1, 0.5]);
  assert.notEqual(overlay.shieldHardening, overlay.shieldBoosting);
  assert.notEqual(overlay.armorRepairing, overlay.hullRepairing);

  // The first contributing part supplies the overlay on a live host without one.
  const host = await sof.BuildFromDNA("rifter2:minmatar:minmatar");
  assert.equal(host.impactOverlay, null);
  const placement = [[1, 1, 1], [0, 0, 0, 1], [0, 0, 0]];
  assert.equal(await sof.BuildChild(host, "rifter:minmatar:minmatar", 7, ...placement), true);
  assert.equal(host.impactOverlay.GetDamageOverlay().damageLocatorCount, 2);
  assert.equal(host.impactOverlay.HasShieldEllipsoid(), true);
  const firstOverlay = host.impactOverlay;
  assert.equal(await sof.BuildChild(host, "rifter2:minmatar:minmatar", 8, ...placement), true);
  assert.equal(host.impactOverlay, firstOverlay);
  assert.equal(host.impactOverlay.GetDamageOverlay().damageLocatorCount, 2);
  assert.equal(host.impactOverlay.HasShieldEllipsoid(), true);

  const hullData = createData();
  hullData.hull[0].impactEffectType = EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_HULL;
  hullData.generic.areaShaderLocation = "res:/effect";
  hullData.generic.shaderPrefix = "static_";
  hullData.generic.damage = data.generic.damage;
  hullData.generic.hullDamage = data.generic.hullDamage;
  const hullSof = new EveSOF();
  assert.equal(hullSof.dataMgr.SetData(hullData), true);
  const hullDocument = (await hullSof.BuildValues("rifter", "minmatar", "minmatar"));
  const hullOverlay = referencedNode(hullDocument, rootNode(hullDocument).impactOverlay);
  assert.equal(hullOverlay.mesh, null);
  // Carbon sets the shield shape by impactOverlay->Set (EveSOF.cpp:2781), not as a member.
  assert.equal(Object.hasOwn(hullOverlay, "shieldIsEllipsoid"), false);
  assert.equal((await hullSof.BuildObjectFromValues(hullDocument)).impactOverlay.HasShieldEllipsoid(), false);

  const noneSof = new EveSOF();
  assert.equal(noneSof.dataMgr.SetData(createData()), true);
  assert.equal(rootNode((await noneSof.BuildValues("rifter", "minmatar", "minmatar"))).impactOverlay, null);
});

test("EveSOFDataMgr normalizes impact damage records and DNA selectors", () => {
  const data = createData();
  const armorColor0 = [1, 0, 0, 1];
  data.hull[0].impactEffectType = EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_ELLIPSOID;
  data.generic.damage = genericDamage({
    flickerPerlinSpeed: 1.25,
    flickerPerlinAlpha: 1.5,
    flickerPerlinBeta: 2.5,
    flickerPerlinN: 4,
    armorParticleRate: 10,
    armorParticleAngle: 0.2,
    armorParticleMinMaxSpeed: [3, 7],
    armorParticleMinMaxLifeTime: [0.5, 2],
    armorParticleSizes: [1, 2, 3, 0.25],
    armorParticleColor0: armorColor0,
    armorParticleColor1: [0, 1, 0, 0.75],
    armorParticleColor2: [0, 0, 1, 0.5],
    armorParticleColor3: [1, 1, 1, 0],
    armorParticleTextureIndex: 6,
    armorParticleVelocityStretchRotation: 0.3,
    armorParticleDrag: 0.4,
    armorParticleTurbulenceAmplitude: 0.5,
    armorParticleTurbulenceFrequency: 8,
    armorParticleColorMidPoint: 0.6,
    armorShader: "armor.fx",
    shieldShaderEllipsoid: "shield_ellipsoid.fx",
    shieldShaderHull: "shield_hull.fx",
    shieldGeometryResFilePath: "res:/shield.gr2",
  });
  data.generic.hullDamage = genericHullDamage({
    hullParticleRate: 11,
    hullParticleAngle: 0.7,
    hullParticleInnerAngle: 0.1,
    hullParticleColorMidpoint: 0.65,
    hullParticleMinMaxSpeed: [4, 9],
    hullParticleMinMaxLifeTime: [0.25, 3],
    hullParticleSizes: [2, 3, 4, 0.5],
    hullParticleColor0: [0.1, 0.2, 0.3, 1],
    hullParticleColor1: [0.2, 0.3, 0.4, 0.8],
    hullParticleColor2: [0.3, 0.4, 0.5, 0.6],
    hullParticleColor3: [0.4, 0.5, 0.6, 0.4],
    hullParticleTextureIndex: 7,
    hullParticleVelocityStretchRotation: 0.8,
    hullParticleDrag: 0.9,
    hullParticleTurbulenceAmplitude: 1.1,
    hullParticleTurbulenceFrequency: 12,
  });
  data.race[0].damage = raceDamage({
    armorImpactParameters: [
      { name: "ArmorB", value: [9, 10, 11, 12] },
      { name: "ArmorA", value: [1, 2, 3, 4] },
      { name: "ArmorA", value: [5, 6, 7, 8] },
    ],
    armorImpactTextures: [{ name: "ArmorMap", resFilePath: "res:/armor.dds" }],
    shieldImpactParameters: [{ name: "ShieldA", value: [13, 14, 15, 16] }],
    shieldImpactTextures: [{ name: "ShieldMap", resFilePath: "res:/shield.dds" }],
  });

  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  armorColor0[0] = 99;
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", manager);

  const damage = dna.GetGenericDamageData();
  assert.equal(damage.flickerPerlinSpeed, 1.25);
  assert.equal(damage.armorParticleColorMidPoint, Math.fround(0.6));
  assert.deepEqual(damage.armorParticleColors[0], [1, 0, 0, 1]);
  assert.equal(damage.armorParticleColors.length, 4);
  assert.equal(damage.shieldGeometryResFilePath, "res:/shield.gr2");
  const hullDamage = dna.GetGenericHullDamageData();
  assert.equal(hullDamage.hullParticleColorMidpoint, Math.fround(0.65));
  assert.deepEqual(hullDamage.hullParticleMinMaxSpeed, [4, 9]);
  assert.equal(hullDamage.hullParticleColors.length, 4);

  const raceDamageData = dna.GetRaceDamageData();
  assert.deepEqual([...raceDamageData.armorDamageParameters.keys()], ["ArmorA", "ArmorB"]);
  assert.deepEqual(raceDamageData.armorDamageParameters.get("ArmorA"), [5, 6, 7, 8]);
  assert.deepEqual(raceDamageData.armorDamageTextures.get("ArmorMap"), { resFilePath: "res:/armor.dds" });
  assert.deepEqual(raceDamageData.shieldDamageParameters.get("ShieldA"), [13, 14, 15, 16]);
  assert.deepEqual(raceDamageData.shieldDamageTextures.get("ShieldMap"), { resFilePath: "res:/shield.dds" });
  assert.equal(dna.GetImpactEffectType(), EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_ELLIPSOID);
  assert.equal(dna.GetImpactShieldShader(), "shield_ellipsoid.fx");

  dna.hullDatas[0].impactEffectType = EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_HULL;
  assert.equal(dna.GetImpactShieldShader(), "shield_hull.fx");
  dna.hullDatas[0].impactEffectType = EveSOFDataHull.ImpactEffectType.IMPACTEFFECT_NONE;
  assert.equal(dna.GetImpactShieldShader(), null);
});

test("absent impact damage sources produce Carbon value records", () => {
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", createManager());
  assert.deepEqual(dna.GetGenericDamageData().armorParticleColors, [
    [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0],
  ]);
  assert.equal(dna.GetGenericDamageData().armorParticleTurbulenceFrequency, 0);
  assert.equal(dna.GetGenericHullDamageData().hullParticleColorMidpoint, 0);
  assert.equal(dna.GetRaceDamageData().shieldDamageTextures.size, 0);
});

test("EveSOFDNA duplicate commands use the last occurrence", () => {
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar:class?ship:class?extension", createManager());
  assert.equal(dna.ValidateContent(), true);
  assert.equal(dna.GetBuildClass(), 4);
});

test("EveSOFDNA safely rejects malformed and unknown commands", () => {
  const manager = createManager();
  for (const value of [
    "rifter:minmatar",
    "rifter:minmatar:minmatar:broken",
    "rifter:minmatar:minmatar:broken?value",
    "rifter:minmatar:minmatar:experimental?value",
  ])
  {
    const dna = new EveSOFDNA();
    dna.Setup(value, manager);
    assert.equal(dna.ValidateContent(), false, value);
  }
});

test("EveSOFDNA validates as Carbon's ValidateContent does, its defects included", () => {
  const manager = createManager();
  const validate = value =>
  {
    const dna = new EveSOFDNA();
    dna.Setup(value, manager);
    return dna.ValidateContent();
  };
  // CE-362: the variant is looked up only when the argument count is not 1.
  assert.equal(validate("rifter:minmatar:minmatar:variant?missing"), true);
  assert.equal(validate("rifter:minmatar:minmatar:variant?transparent;extra"), true);
  assert.equal(validate("rifter:minmatar:minmatar:variant?missing;extra"), false);
  // CE-461: a "none" material leaves the other unchecked.
  assert.equal(validate("rifter:minmatar:minmatar:pattern?stripes;missing;none"), true);
  assert.equal(validate("rifter:minmatar:minmatar:pattern?stripes;missing;paint"), false);
  // Commands are checked in name order: class before layout.
  assert.equal(validate("rifter:minmatar:minmatar:layout?cargo;missing:class?invalid"), false);
  assert.equal(validate("rifter:minmatar:minmatar:layout?cargo;missing"), false);
  // CE-363: a valid layout ends the check, so the commands after it go unchecked.
  assert.equal(validate("rifter:minmatar:minmatar:layout?cargo:material?missing;none"), true);
});

test("EveSOFDNA descriptor setup inherits parent selections deterministically", () => {
  const manager = createManager();
  const parent = new EveSOFDNA();
  parent.Setup("rifter:minmatar:minmatar:material?rust;none:layout?cargo", manager);

  const child = new EveSOFDNA();
  child.Setup__Descriptor("antennae", {
    hull: "rifter2",
    faction: "",
    race: "",
    material1: "paint",
    material2: "",
    material3: "",
    material4: "",
    layout: "antennae",
    pattern: "stripes",
  }, parent, manager);

  assert.equal(child.IsValid(), true);
  // CE-350: the descriptor's pattern becomes an empty pattern command that selects no pattern data.
  assert.equal(child.GetDnaString(), "rifter2:minmatar:minmatar:layout?antennae:material?paint;none:pattern");
  assert.equal(child.GetPatternApplicationData(), null);
  // Bug (EveSOFDNA.cpp:191-204; Carbon known defect CE-363): the valid layout returns before the empty pattern
  // command after it is checked.
  assert.equal(child.ValidateContent(), true);
});

test("EveSOF emits the minimal GPU-free Trinity graph slice", async () => {
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(createData()), true);

  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const graph = rootNode(document);
  const mesh = referencedNode(document, graph.mesh);
  assert.equal(document.schema, undefined);
  assert.equal(graph._type, "EveShip2");
  assert.equal(graph.dna, "rifter:minmatar:minmatar");
  assert.deepEqual(graph.boundingSphereCenter, [1, 2, 3]);
  assert.equal(graph.boundingSphereRadius, 4);
  assert.deepEqual(graph.shapeEllipsoidCenter, [5, 6, 7]);
  assert.equal(graph.castShadow, true);
  assert.equal(graph.reflectionMode, 3);
  assert.equal(mesh._type, "Tr2Mesh");
  assert.equal(mesh.geometryResPath, "res:/model/rifter.gr2");
  assert.equal("meshResPath" in fieldsOf(mesh), false);
  assert.deepEqual(graph.effectChildren, []);
  assert.equal((await sof.ValidateDNA("rifter:minmatar:minmatar")), true);
  assert.equal((await sof.BuildValuesFromDNA("missing:minmatar:minmatar")), null);
});

test("EveSOF stamps Carbon mesh-area shadow, depth, and LOD state", async () => {
  // FillMeshAreaVector runtime state (Carbon EveSOF.cpp:576-592,668-672,
  // 2149-2153): opaque areas cast shadows, decals follow the injected
  // alphaCutoutShadowsEnabled setting (Carbon default false), other batch
  // types never cast; depth generation comes from the generic shader data;
  // distortion areas are limited to TR2_LOD_HIGH.
  const makeData = () => {
    const data = createData();
    const area = (name, index, shader) => ({
      name, index, count: 1, areaType: index, shader, textures: [], parameters: [],
    });
    data.hull[0].opaqueAreas = [area("hull", 0, "ship.fx")];
    data.hull[0].decalAreas = [area("decal", 1, "ship.fx")];
    data.hull[0].transparentAreas = [area("glass", 2, "glass.fx")];
    data.hull[0].distortionAreas = [area("warp", 3, "ship.fx")];
    data.generic.areaShaderLocation = "res:/effect";
    const shaderData = shader => ({
      shader, parameters: [], defaultParameters: [], defaultTextures: [],
      doGenerateDepthArea: shader === "glass.fx", transparencyTextureName: "",
    });
    data.generic.areaShaders = [shaderData("ship.fx"), shaderData("glass.fx")].map(genericShader);
    return data;
  };

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(makeData()), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const mesh = referencedNode(document, rootNode(document).mesh);
  const areaFields = (list, index = 0) => fieldsOf(referencedNode(document, mesh[list][index]));

  const opaque = areaFields("opaqueAreas", 0);
  assert.equal(opaque.castsShadows, true);
  assert.equal(opaque.generateDepthArea, false);
  assert.equal(opaque.minLod, -1);
  // Decal areas append to the opaque vector; the setting defaults to false.
  const decal = areaFields("opaqueAreas", 1);
  assert.equal(decal.castsShadows, false);
  const glass = areaFields("transparentAreas");
  assert.equal(glass.castsShadows, false);
  assert.equal(glass.generateDepthArea, true);
  assert.equal(glass.minLod, -1);
  const warp = areaFields("distortionAreas");
  assert.equal(warp.castsShadows, false);
  assert.equal(warp.minLod, 2);
  // Carbon depth clones copy the transparent source area's runtime state.
  const depth = areaFields("depthAreas");
  assert.equal(depth.castsShadows, false);
  assert.equal(depth.generateDepthArea, true);

  const enabled = (await new EveSOF().Register({ alphaCutoutShadowsEnabled: true }));
  assert.equal(enabled.dataMgr.SetData(makeData()), true);
  const enabledDocument = (await enabled.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const enabledMesh = referencedNode(enabledDocument, rootNode(enabledDocument).mesh);
  const enabledDecal = fieldsOf(referencedNode(enabledDocument, enabledMesh.opaqueAreas[1]));
  assert.equal(enabledDecal.castsShadows, true);
  assert.equal(referencedNode(enabledDocument, enabledMesh.opaqueAreas[0]).castsShadows, true);
});

test("EveSOF composes multi-hull bounds, mesh indices, and locator graphs", async () => {
  const data = createData();
  const identity = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
  data.hull[0].boundingSphere = [0, 0, 0, 2];
  data.hull[0].locatorTurrets = [{ name: "turret_a", transform: [...identity.slice(0, 12), 1, 2, 3, 1] }];
  data.hull[0].locatorSets = [
    locatorSet({ name: "zeta", locators: [{ position: [0, 1, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 1 }] }),
    locatorSet({ name: "alpha", locators: [{ position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 2 }] }),
    locatorSet({ name: "next_subsystem", locators: [{ position: [10, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 }] }),
  ];
  data.hull[1].boundingSphere = [0, 0, 0, 1];
  data.hull[1].audioPosition = [2, 3, 4];
  data.hull[1].locatorTurrets = [{ name: "turret_b", transform: [...identity.slice(0, 12), 4, 5, 6, 1] }];
  data.hull[1].locatorSets = [
    locatorSet({ name: "alpha", locators: [{ position: [2, 0, 0], rotation: [0, 0, 0, 1], scaling: [2, 2, 2], boneIndex: 3 }] }),
  ];
  for (const hull of data.hull)
  {
    hull.opaqueAreas = [{
      name: "Hull",
      index: 0,
      count: 1,
      areaType: 0,
      blockedMaterials: 0,
      shader: "ship.fx",
      textures: [],
      parameters: [],
    }];
  }
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter;rifter2:minmatar:minmatar"));
  assert.deepEqual(dna.GetHullLocatorSetNames(0), ["alpha", "next_subsystem", "zeta"]);
  assert.equal(dna.GetLocatorCount("alpha"), 2);
  assert.deepEqual(dna.GetHullNextSubsystemOffset(0), [10, 0, 0]);
  assert.equal(dna.GetHullAudioPosition(0), null);
  assert.deepEqual(dna.GetHullBoundingSphere(), [4.5, 0, 0, 6.5]);

  const document = (await sof.BuildValuesFromDNA("rifter;rifter2:minmatar:minmatar"));
  const graph = rootNode(document);
  const mesh = referencedNode(document, graph.mesh);
  assert.deepEqual([graph.boundingSphereCenter, graph.boundingSphereRadius], [[4.5, 0, 0], 6.5]);
  assert.deepEqual(
    graph.locators.map(ref => referencedNode(document, ref).transform.slice(12, 15)),
    [[1, 2, 3], [14, 5, 6], [12, 3, 4]],
  );
  assert.deepEqual(
    graph.locators.map(ref => referencedNode(document, ref).name),
    ["turret_a", "turret_b", "locator_audio_booster"],
  );
  const alpha = graph.locatorSets
    .map(ref => referencedNode(document, ref))
    .find(node => node.name === "alpha");
  assert.deepEqual(
    alpha.locators.map(ref => referencedNode(document, ref).position),
    [[1, 0, 0], [12, 0, 0]],
  );
  assert.deepEqual(
    mesh.opaqueAreas.map(ref => referencedNode(document, ref).index),
    [0, 1],
  );
});

test("a multi-hull sphere takes a later hull's that encloses it (CE-385 fixed, Sphere_inline.h:83-87)", async () => {
  const data = createData();
  data.hull[0].boundingSphere = [0, 0, 0, 10];
  data.hull[1].boundingSphere = [0, 0, 0, 50];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter;rifter2:minmatar:minmatar"));
  assert.deepEqual(dna.GetHullBoundingSphere(), [0, 0, 0, 50], "Carbon keeps the smaller sphere; the port takes the one that holds both");

  data.hull[0].boundingSphere = [0, 0, 0, 50];
  data.hull[1].boundingSphere = [0, 0, 0, 10];
  assert.equal(sof.dataMgr.SetData(data), true);
  assert.deepEqual((await sof.CreateDna("rifter;rifter2:minmatar:minmatar")).GetHullBoundingSphere(), [0, 0, 0, 50]);
});

test("EveSOF emits mesh areas, effects, parameters, resources, and depth clones", async () => {
  const data = createData();
  data.hull[0].opaqueAreas = [{
    name: "Hull",
    index: 2,
    count: 3,
    areaType: 0,
    blockedMaterials: 0,
    shader: "ship.fx",
    textures: [{ name: "AlbedoMap", resFilePath: "res:/hull.dds" }],
    parameters: [documentObject({ _type: "EveSOFDataParameter", name: "Mtl1Diffuse", value: [1, 1, 1, 1] })],
  }];
  data.hull[0].transparentAreas = [{
    name: "Glass",
    index: 5,
    count: 1,
    areaType: 1,
    blockedMaterials: 0,
    shader: "glass.fx",
    textures: [{ name: "AlbedoMap", resFilePath: "res:/glass.dds" }],
    parameters: [],
  }];
  data.material[0] = material({ name: data.material[0].name, parameters: [{ name: "Diffuse", value: [9, 8, 7, 6] }] });
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.shaderPrefix = "static_";
  data.generic.shaderPrefixAnimated = "skinned_";
  data.generic.areaShaders = [
    {
      shader: "ship.fx",
      parameters: [{ str: "Mtl1Diffuse" }],
      defaultParameters: [{ name: "Default", value: [2, 2, 2, 2] }],
      defaultTextures: [
        { name: "AlbedoMap", resFilePath: "res:/default.dds" },
        { name: "NormalMap", resFilePath: "res:/normal.dds" },
      ],
      doGenerateDepthArea: false,
      transparencyTextureName: "AlbedoMap",
    },
    {
      shader: "glass.fx",
      parameters: [],
      defaultParameters: [],
      defaultTextures: [],
      doGenerateDepthArea: true,
      transparencyTextureName: "AlbedoMap",
    },
    {
      shader: "depthonlyv5.fx",
      parameters: [],
      defaultParameters: [],
      defaultTextures: [],
      doGenerateDepthArea: false,
      transparencyTextureName: "AlbedoMap",
    },
  ].map(genericShader);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:material?rust;none"));
  const mesh = referencedNode(document, rootNode(document).mesh);

  assert.equal(mesh.opaqueAreas.length, 1);
  assert.equal(mesh.transparentAreas.length, 1);
  assert.equal(mesh.depthAreas.length, 1);
  const hullArea = referencedNode(document, mesh.opaqueAreas[0]);
  const hullEffect = referencedNode(document, hullArea.effect);
  assert.equal(hullEffect.effectFilePath, "res:/effect/static_ship.fx");
  assert.deepEqual(
    hullEffect.constParameters.map(ref => referencedNode(document, ref).value),
    [[9, 8, 7, 6], [2, 2, 2, 2]],
  );
  const resources = hullEffect.resources.map(ref => fieldsOf(referencedNode(document, ref)));
  assert.deepEqual(resources, [
    { name: "AlbedoMap", resourcePath: "res:/hull.dds" },
    { name: "NormalMap", resourcePath: "res:/normal.dds" },
  ]);
  const transparentArea = referencedNode(document, mesh.transparentAreas[0]);
  const transparentEffect = referencedNode(document, transparentArea.effect);
  assert.deepEqual(fieldsOf(referencedNode(document, transparentEffect.options[0])), {
    name: "SPACE_OBJECT_TRANSPARENCY",
    value: "SOT_TRANSPARENT",
  });
  const depthArea = referencedNode(document, mesh.depthAreas[0]);
  const depthEffect = referencedNode(document, depthArea.effect);
  assert.equal(depthEffect.effectFilePath, "res:/effect/static_depthonlyv5.fx");
  assert.equal(depthEffect.resources.length, 1);
  assert.equal(referencedNode(document, depthEffect.resources[0]).resourcePath, "res:/glass.dds");
});

test("EveSOF routes all five Carbon hull-area batches", async () => {
  const data = createData();
  const categories = [
    ["opaqueAreas", "opaque.fx"],
    ["decalAreas", "decal.fx"],
    ["transparentAreas", "transparent.fx"],
    ["additiveAreas", "additive.fx"],
    ["distortionAreas", "distortion.fx"],
  ];
  categories.forEach(([field, shader], index) => {
    data.hull[0][field] = [{
      name: field,
      index,
      count: 1,
      areaType: 0,
      blockedMaterials: 0,
      shader,
      textures: [],
      parameters: [],
    }];
  });
  data.generic.areaShaders = categories.map(([, shader]) => ({
    shader,
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  })).map(genericShader);
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const mesh = referencedNode(document, rootNode(document).mesh);

  assert.equal(mesh.opaqueAreas.length, 2);
  assert.equal(mesh.transparentAreas.length, 1);
  assert.equal(mesh.additiveAreas.length, 1);
  assert.equal(mesh.distortionAreas.length, 1);
  const opaqueEffect = referencedNode(document, referencedNode(document, mesh.opaqueAreas[0]).effect);
  const decalEffect = referencedNode(document, referencedNode(document, mesh.opaqueAreas[1]).effect);
  assert.equal(referencedNode(document, opaqueEffect.options[0]).value, "SOT_OPAQUE");
  assert.equal(referencedNode(document, decalEffect.options[0]).value, "SOT_CLIP");
});

test("EveSOFDataMgr and EveSOFDNA resolve legacy and SOF6 pattern applications", async () => {
  const data = createData();
  const layer = {
    materialSource: 0,
    projectionTypeU: 1,
    projectionTypeV: 2,
    textureName: "PatternMask",
    textureResFilePath: "res:/pattern.dds",
    isTargetMtl1: true,
    isTargetMtl2: false,
    isTargetMtl3: true,
    isTargetMtl4: false,
  };
  const transform = {
    position: [1, 2, 3],
    scaling: [4, 5, 6],
    rotation: [0, 0, 0, 1],
    isMirrored: true,
  };
  data.pattern = [patternRecord({
    name: "legacy",
    sof6: false,
    layer1: layer,
    layer2: null,
    projections: [{ name: "rifter", transformLayer1: transform, transformLayer2: null }],
    applicationGroups: [],
  })];
  data.faction[0].defaultPattern = patternLayerRecord(layer);
  data.hull[0].defaultPattern = { transformLayer1: transform, transformLayer2: null };
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);

  const explicit = new EveSOFDNA();
  explicit.Setup("rifter:minmatar:minmatar:pattern?legacy;none;none", manager);
  const application = explicit.GetPatternApplicationData();
  assert.equal(explicit.GetPatternLayerCount(), 2);
  assert.deepEqual(explicit.GetPatternProjectionData(application, 0), {
    enabled: true,
    position: [1, 2, 3],
    scaling: [4, 5, 6],
    rotation: [0, 0, 0, 1],
    isMirrored: true,
  });
  assert.deepEqual(explicit.GetMaterialTargets(explicit.GetPatternLayerData(application, 0)), [1, 0, 1, 0]);
  assert.equal(explicit.IsPatternLayerApplicableToArea(explicit.GetPatternLayerData(application, 0), 0), true);
  // Bug (EveSOFDNA.cpp:1644-1648; Carbon known defect CE-365): a layer equal to the count reads past the end; past it,
  // null.
  assert.throws(() => explicit.GetPatternLayerData(application, 2), TypeError);
  assert.equal(explicit.GetPatternLayerData(application, 3), null);

  const fallback = new EveSOFDNA();
  fallback.Setup("rifter:minmatar:minmatar", manager);
  assert.equal(fallback.GetPatternLayerCount(), 1);
  assert.equal(fallback.GetPatternApplicationData().layerAndProjection.length, 1);
  const invalid = new EveSOFDNA();
  invalid.Setup("rifter:minmatar:minmatar:pattern?missing;none;none", manager);
  // CE-348: a missing pattern keeps the hull default's layer count with no application data.
  assert.equal(invalid.GetPatternLayerCount(), 1);
  assert.equal(invalid.GetPatternApplicationData(), null);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:pattern?legacy;none;none"));
  const masks = rootNode(document).customMasks.map(ref => referencedNode(document, ref));
  assert.equal(masks.length, 1);
  assert.deepEqual(fieldsOf(masks[0]), {
    position: [1, 2, 3],
    scaling: [4, 5, 6],
    rotation: [0, 0, 0, 1],
    isMirrored: true,
    clampU: true,
    clampV: false,
    materialIndex: 0,
    targetMaterials: [1, 0, 1, 0],
  });
});

test("EveSOF emits SOF6 PPT resources and Carbon sampler overrides", async () => {
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].opaqueAreas = [{
    name: "Hull",
    index: 0,
    count: 1,
    areaType: 0,
    blockedMaterials: 0,
    shader: "ship.fx",
    textures: [{ name: "PatternMask", resFilePath: "res:/hull-wins.dds" }],
    parameters: [],
  }];
  data.faction[0].defaultPatternName = "sof6";
  data.pattern = [patternRecord({
    name: "sof6",
    sof6: true,
    layer1: {
      materialSource: 0,
      textureName: "PatternMask",
      textureResFilePath: "res:/pattern.dds",
      isTargetMtl1: true,
      isTargetMtl2: true,
      isTargetMtl3: true,
      isTargetMtl4: true,
    },
    layer2: null,
    projections: [],
    applicationGroups: [{
      name: "ships",
      layer1Properties: {
        projectionTypeU: 1,
        projectionTypeV: 2,
        Primary: true,
        Glass: false,
        Sails: true,
        Reactor: true,
        Darkhull: true,
        Rock: true,
        Monument: true,
        Ornament: true,
        SimplePrimary: true,
        isTargetMtl1: true,
        isTargetMtl2: false,
        isTargetMtl3: false,
        isTargetMtl4: true,
      },
      layer2Properties: null,
      projections: [{
        name: "rifter",
        transformLayer1: { position: [0, 0, 0], scaling: [1, 1, 1], rotation: [0, 0, 0, 1], isMirrored: false },
        transformLayer2: null,
      }],
    }],
  })];
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [{ name: "PatternMask", resFilePath: "res:/default.dds" }],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const effect = referencedNode(
    document,
    referencedNode(document, referencedNode(document, rootNode(document).mesh).opaqueAreas[0]).effect,
  );
  assert.deepEqual(
    effect.options.map(ref => referencedNode(document, ref).value),
    ["SOT_OPAQUE", "SOPPT_ENABLED"],
  );
  assert.deepEqual(effect.resources.map(ref => fieldsOf(referencedNode(document, ref))), [
    { name: "PatternMask", resourcePath: "res:/hull-wins.dds" },
  ]);
  assert.deepEqual(fieldsOf(referencedNode(document, effect.samplerOverrides[0])), {
    name: "PatternMaskSampler",
    addressU: 3,
    addressV: 4,
    addressW: 1,
    filter: 3,
    mipFilter: 2,
    lodBias: 0,
    maxMipLevel: 0,
    maxAnisotropy: 4,
  });
  const customMask = referencedNode(document, rootNode(document).customMasks[0]);
  assert.deepEqual(fieldsOf(customMask), {
    position: [0, 0, 0],
    scaling: [1, 1, 1],
    rotation: [0, 0, 0, 1],
    isMirrored: false,
    clampU: true,
    clampV: false,
    materialIndex: 0,
    targetMaterials: [1, 0, 0, 1],
  });
  if (hasHydrationConsumerBundles)
  {
    const trinity = await import(trinityConsumerEntry);
    const audioTrinity = await import(audioTrinityConsumerEntry);
    assertValueKeys(document);
    const hydrated = { root: await sof.BuildObjectFromValues(document) };
    const sampler = hydrated.root.mesh.opaqueAreas[0].effect.samplerOverrides[0];
    assert.equal(getRegisteredClassName(sampler.constructor), "Tr2SamplerOverride");
    assert.equal(sampler.addressU, 3);
    assert.equal(sampler.addressW, 1);
    assert.equal(sampler.maxAnisotropy, 4);
    assert.equal(getRegisteredClassName(hydrated.root.customMasks[0].constructor), "EveCustomMask");
    assert.deepEqual(Array.from(hydrated.root.customMasks[0].targetMaterials), [1, 0, 0, 1]);
  }
});

test("EveSOF emits and hydrates Carbon's extension-root placement branch", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].buildClass = EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION;
  data.hull[0].geometryResFilePath = "res:/model/solo-extension.gr2";
  data.hull[0].castShadow = true;
  data.hull[0].opaqueAreas = [];
  data.hull[0].instancedMeshes = [instancedMesh({
    geometryResPath: "res:/model/authored-instance.gr2",
    shader: "",
    instances: [{
      rotation: [0, 0, 0, 1],
      scaling: [1, 1, 1],
      translation: [4, 5, 6],
      boneIndex: 2,
    }],
  })];
  data.hull[0].locatorSets = [locatorSet({
    name: "nested-ordinary",
    locators: [{ position: [10, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 3 }],
  }), locatorSet({
    name: "nested-shared",
    locators: [{ position: [0, 10, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 4 }],
  })];
  data.hull[1].geometryResFilePath = "res:/model/nested-extension.gr2";
  data.hull[1].isSkinned = false;
  data.hull[1].opaqueAreas = [{
    name: "Nested Hull",
    index: 0,
    count: 1,
    areaType: 0,
    blockedMaterials: 0,
    shader: "nested.fx",
    textures: [],
    parameters: [],
  }];
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.shaderPrefix = "static_";
  data.generic.areaShaders = [{
    shader: "nested.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);
  data.layout = [layoutRecord({
    name: "extension-layout",
    seed: 1,
    placements: [{
      name: "nested-ordinary",
      locatorSetName: "nested-ordinary",
      descriptor: { hull: "rifter2" },
      isInstanced: false,
      isShared: false,
      extendsBoundingSphere: false,
      extendsShieldEllipsoid: false,
    }, {
      name: "nested-shared",
      locatorSetName: "nested-shared",
      descriptor: { hull: "rifter2" },
      isInstanced: true,
      isShared: true,
      extendsBoundingSphere: false,
      extendsShieldEllipsoid: false,
    }],
  })];
  data.faction[0].colorSet = factionColorSet({
    Primary: [1, 0, 0, 1],
    PrimaryHologram: [22, 122, 222, 1],
    PrimarySpotlight: [36, 136, 236, 1],
    PrimaryDockedFX: [0, 1, 0, 1],
  });
  data.pattern = [patternRecord({
    name: "legacy",
    sof6: false,
    layer1: { textureName: "PatternMask", textureResFilePath: "res:/pattern.dds" },
    layer2: null,
    projections: [{
      name: "rifter",
      transformLayer1: { position: [0, 0, 0], scaling: [1, 1, 1], rotation: [0, 0, 0, 1] },
      transformLayer2: null,
    }],
    applicationGroups: [],
  })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA(
    "rifter:minmatar:minmatar:pattern?legacy;none;none:layout?extension-layout",
  ));
  const root = rootNode(document);
  assert.equal(root._type, "EveMobile");
  assert.deepEqual(root.customMasks, []);
  assert.deepEqual(root.decals, []);
  assert.deepEqual(root.attachments, []);
  assert.deepEqual(root.controllers, []);
  assert.deepEqual(root.observers, []);
  assert.deepEqual(root.shapeEllipsoidCenter, [0, 0, 0]);
  assert.deepEqual(root.shapeEllipsoidRadius, [-1, -1, -1]);
  assert.equal(root.dynamicBoundingSphereEnabled, false);
  assert.equal(root.castShadow, false);
  assert.equal(root.isAnimated, false);
  assert.equal(root.reflectionMode, 3);
  // Carbon sets the inherited colours by SetInheritProperties with the DNA's colour set (EveSOF.cpp:240), not as a
  // member, so the values carry none; BuildObjectFromValues makes the call.
  assert.equal(Object.hasOwn(root, "inheritProperties"), false);
  const rootMesh = referencedNode(document, root.mesh);
  assert.equal(rootMesh._type, "Tr2Mesh");
  assert.deepEqual(fieldsOf(rootMesh), {});
  assert.deepEqual(root.effectChildren.map(ref => referencedNode(document, ref).name), [
    "Instanced Meshes",
    "SharedInstancedMeshes",
    "Extension Container",
  ]);
  const extensionContainer = referencedNode(document, root.effectChildren.at(-1));
  assert.equal(extensionContainer._type, "EveChildContainer");
  assert.equal(extensionContainer.name, "Extension Container");
  assert.equal(extensionContainer.alwaysOn, true);
  assert.equal(extensionContainer.origin, 1);
  assert.equal(extensionContainer.isPlacementRoot, true);
  assert.equal(extensionContainer.objects.length, 2);
  const hull = referencedNode(document, extensionContainer.objects[0]);
  assert.equal(hull._type, "EveChildMesh");
  assert.equal(hull.name, "Hull");
  assert.equal(hull.castShadow, true);
  assert.equal(hull.staticTransform, true);
  assert.equal(referencedNode(document, hull.mesh).geometryResPath, "res:/model/solo-extension.gr2");
  // The fake placement's hull: SetupWithStaticTransform at the centre, and the build's first part tag
  // (EveSOF.cpp:4003-4006).
  assert.deepEqual(Array.from(hull.translation), [0, 0, 0]);
  assert.equal(hull.partTag, 1);
  assert.equal(referencedNode(document, extensionContainer.objects[1]).name, "Hull");

  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.constructor), "EveMobile");
  assert.equal(hydrated.root.mesh.geometryResPath, "");
  assert.deepEqual(hydrated.root.effectChildren.map(child => child.name), [
    "Instanced Meshes",
    "SharedInstancedMeshes",
    "Extension Container",
  ]);
  const hydratedExtension = hydrated.root.effectChildren.at(-1);
  assert.equal(hydratedExtension.origin, 1);
  assert.equal(hydratedExtension.objects[0].name, "Hull");
  assert.equal(hydratedExtension.objects[0].mesh.geometryResPath, "res:/model/solo-extension.gr2");
  assert.equal(hydratedExtension.objects[1].mesh.geometryResPath, "res:/model/nested-extension.gr2");
  assert.equal(hydrated.root.effectChildren[1].GetMeshCount(), 1);
  assert.equal(hydratedExtension.isPlacementRoot, true);
  const inheritedColors = hydrated.root.inheritProperties.GetProperties();
  const expectedColors = (await sof.CreateDna(document.dna)).GetColorSet();
  assert.equal(inheritedColors.length, 44);
  assert.deepEqual(Array.from(inheritedColors[0]), [1, 0, 0, 1]);
  for (let colorIndex = 0; colorIndex < expectedColors.length; colorIndex++) {
    assert.equal(inheritedColors[colorIndex].length, 4);
    for (let component = 0; component < 4; component++) {
      assert.ok(
        Math.abs(inheritedColors[colorIndex][component] - expectedColors[colorIndex][component]) <= 1e-6,
        `inherit color ${colorIndex}[${component}]`,
      );
    }
  }
  assert.deepEqual(Array.from(inheritedColors[22]), [22, 122, 222, 1]);
  assert.deepEqual(Array.from(inheritedColors[36]), [36, 136, 236, 1]);
});

test("EveSOF degrades missing generic shaders to partial meshes with diagnostics", async () => {
  // Carbon never aborts the build on a missing generic shader record: it
  // logs, returns zero for that source vector (keeping areas it already
  // appended), and continues with the remaining batches and hulls
  // (EveSOF.cpp:500-515,564-569,2131-2156).
  const data = createData();
  const area = (name, index, shader) => ({
    name, index, count: 1, areaType: 0, blockedMaterials: 0, shader, textures: [], parameters: [],
  });
  data.hull[0].opaqueAreas = [area("Good", 0, "ship.fx"), area("Broken", 1, "missing.fx")];
  data.hull[0].transparentAreas = [area("Glass", 2, "glass.fx")];
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.areaShaders = [
    {
      shader: "ship.fx", parameters: [], defaultParameters: [], defaultTextures: [],
      doGenerateDepthArea: false, transparencyTextureName: "",
    },
    {
      shader: "glass.fx", parameters: [], defaultParameters: [], defaultTextures: [],
      doGenerateDepthArea: true, transparencyTextureName: "",
    },
  ].map(genericShader);
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  assert.ok(document, "build continues despite the missing shader record");
  const mesh = referencedNode(document, rootNode(document).mesh);
  // The area appended before the failure stays; the failed source stops there.
  assert.equal(mesh.opaqueAreas.length, 1);
  assert.equal(referencedNode(document, mesh.opaqueAreas[0]).name, "Good");
  // Later batch types still fill, including their depth clones.
  assert.equal(mesh.transparentAreas.length, 1);
  assert.equal(mesh.depthAreas.length, 1);
  assert.deepEqual((await sof.GetBuildDiagnostics()), [{
    code: "missing-generic-shader",
    batchType: TriBatchType.TRIBATCHTYPE_OPAQUE,
    hullIndex: 0,
    shader: "missing.fx",
    area: "Broken",
  }]);
  // A clean rebuild resets the diagnostics.
  data.hull[0].opaqueAreas = [area("Good", 0, "ship.fx")];
  const clean = new EveSOF();
  assert.equal(clean.dataMgr.SetData(data), true);
  assert.ok((await clean.BuildValues("rifter", "minmatar", "minmatar")));
  assert.deepEqual((await clean.GetBuildDiagnostics()), []);
});

test("EveSOF extension builds continue when a placed hull shader is missing", async () => {
  const data = createData();
  data.hull[0].buildClass = EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION;
  data.hull[0].opaqueAreas = [{
    name: "Broken",
    index: 0,
    count: 1,
    areaType: 0,
    blockedMaterials: 0,
    shader: "missing.fx",
    textures: [],
    parameters: [],
  }];
  data.generic.areaShaders = [];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  assert.ok(document, "Carbon-aligned extension build degrades instead of aborting");
  assert.equal(
    (await sof.GetBuildDiagnostics()).some(entry => entry.code === "missing-generic-shader"),
    true,
  );
});

test("EveSOF gives the root its transform children and an extension's effects a Solo container", async () => {
  const data = createData();
  data.hull[0].buildClass = EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION;
  data.hull[0].children = [hullChild({
    redFilePath: "res:/direct-transform.red",
    translation: [7, 8, 9],
    buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
  }), hullChild({
    redFilePath: "res:/unowned-effect.red",
    buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
  })];
  const sof = new EveSOF();
  (await sof.SetChildResourceResolver(path => path === "res:/direct-transform.red" ? {
    kind: "EveTransform",
    target: "children",
    fields: { children: [], particleEmitters: [] },
  } : path === "res:/unowned-effect.red" ? {
    kind: "EveChildMesh",
    target: "effectChildren",
    fields: { name: "unowned-effect", mesh: null, decals: [], attachments: [], lights: [] },
  } : null));
  assert.equal(sof.dataMgr.SetData(data), true);

  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  const extension = referencedNode(document, root.effectChildren.at(-1));
  assert.equal(root.children.length, 1);
  assert.deepEqual(referencedNode(document, root.children[0]).translation, [7, 8, 9]);
  // Carbon trinity f55e70f2: the placement's container joins as soon as it holds something (EveSOF.cpp:4200-4206).
  assert.deepEqual(extension.objects.map(ref => referencedNode(document, ref).name), ["Hull", "Solo Placement"]);
  const solo = referencedNode(document, extension.objects[1]);
  assert.deepEqual(solo.objects.map(ref => referencedNode(document, ref).name), ["unowned-effect"]);
});

test("EveSOF routes animated extension children through Solo Placement", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].buildClass = EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION;
  data.hull[0].isSkinned = true;
  data.hull[0].children = [hullChild({
    redFilePath: "res:/extension-child.red",
    buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
  }), hullChild({
    redFilePath: "res:/extension-transform.red",
    translation: [3, 4, 5],
    buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
  })];
  data.hull[0].animations = [hullAnimation({
    name: "extension-animation",
    startRotationTime: 0,
    endRotationTime: 1,
    startRotationValue: [0, 0, 0, 1],
    endRotationValue: [0, 0, 1, 0],
  })];
  data.hull[0].controllers = [hullController({
    path: "res:/extension-controller.red",
    buildFilter: EveSOFDataHull.BuildFilter.NON_INSTANCED_PLACEMENT,
  })];
  data.hull[0].soundEmitters = [hullSoundEmitter({
    name: "extension-audio",
    prefix: "extension_",
    position: [2, 3, 4],
    rotation: [0, 0, 0, 1],
  })];

  const sof = new EveSOF();
  (await sof.SetChildResourceResolver(path => {
    if (path === "res:/extension-child.red") return {
      kind: "EveChildMesh",
      target: "effectChildren",
      fields: { name: "legacy-extension-effect", mesh: null, decals: [], attachments: [], lights: [] },
    };
    if (path === "res:/extension-transform.red") return {
      kind: "EveTransform",
      target: "children",
      fields: { name: "legacy-extension-transform", children: [], particleEmitters: [] },
    };
    return null;
  }));
  (await sof.SetObjectResourceResolver((path, context) => (
    path === "res:/extension-controller.red" && context.role === "controller"
      ? { kind: "Tr2ControllerReference", fields: { path } }
      : null
  )));
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  const extension = referencedNode(document, root.effectChildren.at(-1));
  assert.equal(extension.name, "Extension Container");
  assert.equal(extension.objects.length, 1);
  const solo = referencedNode(document, extension.objects[0]);
  assert.equal(solo._type, "EveChildContainer");
  assert.equal(solo.name, "Solo Placement");
  assert.equal(solo.objects.length, 2);
  assert.equal(referencedNode(document, solo.objects[0]).name, "Hull");
  assert.equal(referencedNode(document, solo.objects[1]).name, "legacy-extension-effect");
  assert.equal(solo.controllers.length, 1);
  assert.equal(solo.observers.length, 1);
  assert.equal(solo.curveSets.length, 0);
  assert.equal(root.children.length, 1);
  assert.equal(referencedNode(document, root.children[0]).name, "legacy-extension-transform");
  assert.deepEqual(referencedNode(document, root.children[0]).translation, [3, 4, 5]);
  assert.equal(root.curveSets.length, 1);
  assert.equal(referencedNode(document, root.curveSets[0]).name, "extension-animation");
  assert.equal(referencedNode(document, root.modelRotationCurve)._type, "Tr2RotationAdapter");
  assert.equal(referencedNode(document, solo.animationOwner), referencedNode(document, solo.objects[0]));

  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  const hydratedSolo = hydrated.root.effectChildren.at(-1).objects[0];
  assert.equal(hydratedSolo.animationOwner, hydratedSolo.objects[0]);
  assert.equal(hydratedSolo.objects[1].name, "legacy-extension-effect");
  assert.equal(hydratedSolo.controllers.length, 1);
  assert.equal(getRegisteredClassName(hydrated.root.children[0].constructor), "EveTransform");
  assert.equal(hydrated.root.curveSets[0].name, "extension-animation");
  assert.equal(getRegisteredClassName(hydrated.root.modelRotationCurve.constructor), "Tr2RotationAdapter");
  assert.equal(getRegisteredClassName(hydratedSolo.observers[0].observer.constructor), "AudEmitter");
  assert.equal(hydratedSolo.observers[0].observer.eventPrefix, "extension_");
});

test("EveSOFDNA resolves explicit and faction material parameters in Carbon order", () => {
  const data = createData();
  data.material.push(
    material({ name: "explicit", parameters: [{ name: "Diffuse", value: [1, 0, 0, 1] }] }),
    material({ name: "faction", parameters: [{ name: "Diffuse", value: [0, 1, 0, 1] }] }),
  );
  data.faction[0].areaTypes = factionAreaTypes({
    Primary: { material1: "faction", material2: "", material3: "", material4: "", colorType: 0 },
  });
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar:material?explicit;none", manager);
  const hullParameters = new Map([["Mtl1Diffuse", [0, 0, 1, 1]]]);

  assert.deepEqual(dna.GetMeshAreaParameter(0, "Mtl1Diffuse", hullParameters, 0), [1, 0, 0, 1]);
  assert.deepEqual(dna.GetMeshAreaParameter(0, "Mtl1Diffuse", hullParameters, 1), [0, 1, 0, 1]);
  assert.deepEqual(dna.GetMeshAreaParameter(0, "Unknown", hullParameters, 0), null);
});

test("EveSOFDNA remaps turret material slots through faction usage", () => {
  const data = createData();
  data.generic.turretAreaType = EveSOFDataArea.AreaType.TYPE_PRIMARY;
  data.material.push(
    material({ name: "explicit0", parameters: [{ name: "Diffuse", value: [1, 0, 0, 1] }] }),
    material({ name: "explicit1", parameters: [{ name: "Diffuse", value: [0, 1, 0, 1] }] }),
    material({ name: "faction1", parameters: [{ name: "Diffuse", value: [0, 0, 1, 1] }] }),
  );
  data.faction[0].materialUsageMtl1 = 1;
  data.faction[0].areaTypes = factionAreaTypes({
    Primary: { material1: "", material2: "faction1", material3: "", material4: "", colorType: 0 },
  });
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);

  const explicit = new EveSOFDNA();
  explicit.Setup("rifter:minmatar:minmatar:material?explicit0;explicit1", manager);
  assert.equal(explicit.IsValid(), true);
  assert.deepEqual(explicit.GetFactionTurretParameters("Mtl1Diffuse"), [0, 1, 0, 1]);

  const faction = new EveSOFDNA();
  faction.Setup("rifter:minmatar:minmatar", manager);
  assert.equal(faction.IsValid(), true);
  assert.deepEqual(faction.GetFactionTurretParameters("Mtl1Diffuse"), [0, 0, 1, 1]);
  assert.equal(faction.GetFactionTurretParameters("Unknown"), null);
});

test("EveSOF applies faction and DNA turret materials to both effect parameter paths", async () => {
  const data = createData();
  data.generic.turretAreaType = EveSOFDataArea.AreaType.TYPE_PRIMARY;
  data.material.push(
    material({ name: "explicit0", parameters: [{ name: "Diffuse", value: [1, 0, 0, 1] }] }),
    material({ name: "explicit1", parameters: [{ name: "Diffuse", value: [0, 1, 0, 1] }] }),
    material({ name: "faction1", parameters: [{ name: "Diffuse", value: [0, 0, 1, 1] }] }),
  );
  data.faction[0].materialUsageMtl1 = 1;
  data.faction[0].areaTypes = factionAreaTypes({
    Primary: { material1: "", material2: "faction1", material3: "", material4: "", colorType: 0 },
  });
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);

  let starts = 0;
  let ends = 0;
  const constantSet = new EveTurretSet();
  const constantEffect = new Tr2Effect();
  const constantParameter = new Tr2ConstantEffectParameter();
  constantParameter.name = "Mtl1Diffuse";
  constantEffect.constParameters = [constantParameter];
  const startUpdate = constantEffect.StartUpdate.bind(constantEffect);
  const endUpdate = constantEffect.EndUpdate.bind(constantEffect);
  constantEffect.StartUpdate = () => { starts++; startUpdate(); };
  constantEffect.EndUpdate = () => { ends++; endUpdate(); };
  constantSet.turretEffect = constantEffect;
  assert.equal(constantSet.GetShader(), constantEffect);

  (await sof.SetupTurretMaterialFromFaction(constantSet, "minmatar"));
  assert.deepEqual(Array.from(constantParameter.value), [0, 0, 1, 1]);
  assert.equal(starts, 1);
  assert.equal(ends, 1);

  const dynamicSet = new EveTurretSet();
  const dynamicEffect = new Tr2Effect();
  const dynamicParameter = new Tr2Vector4Parameter();
  dynamicParameter.name = "Mtl1Diffuse";
  dynamicEffect.parameters = [dynamicParameter];
  dynamicSet.turretEffect = dynamicEffect;
  (await sof.SetupTurretMaterialFromDNA(
    dynamicSet,
    "rifter:minmatar:minmatar:material?explicit0;explicit1",
  ));
  assert.deepEqual(Array.from(dynamicParameter.value), [0, 1, 0, 1]);

  dynamicParameter.SetValue([1, 1, 1, 1]);
  (await sof.SetupTurretMaterialFromDNA(dynamicSet, "invalid"));
  assert.deepEqual(Array.from(dynamicParameter.value), [1, 1, 1, 1]);

  (await assert.rejects(
    async () => (await sof.SetupTurretMaterialFromFaction({}, "minmatar")),
    TypeError,
  ));
});

test("faction turret materials read generic turretAreaType for ship and child turrets (Carbon bc9cb374)", async () => {
  const createTurretData = () => {
    const data = createData();
    data.material.push(
      material({ name: "primary1", parameters: [{ name: "Diffuse", value: [0, 0, 1, 1] }] }),
      material({ name: "turret1", parameters: [{ name: "Diffuse", value: [1, 1, 0, 1] }] }),
    );
    data.faction[0].materialUsageMtl1 = 1;
    data.faction[0].areaTypes = factionAreaTypes({
      Primary: { material1: "", material2: "primary1", material3: "", material4: "", colorType: 0 },
      Turret: { material1: "", material2: "turret1", material3: "", material4: "", colorType: 0 },
    });
    return data;
  };
  const createConstantEffect = () => {
    const effect = new Tr2Effect();
    const parameter = new Tr2ConstantEffectParameter();
    parameter.name = "Mtl1Diffuse";
    effect.constParameters = [parameter];
    return { effect, parameter };
  };

  const data = createTurretData();
  data.generic.turretAreaType = EveSOFDataArea.AreaType.TYPE_TURRET;
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);

  const shipSet = new EveTurretSet();
  const ship = createConstantEffect();
  shipSet.turretEffect = ship.effect;
  (await sof.SetupTurretMaterialFromFaction(shipSet, "minmatar"));
  assert.deepEqual(Array.from(ship.parameter.value), [1, 1, 0, 1], "ship turret reads the turret area");

  // Child turret: every OPAQUE area material, and only those.
  const turret = new EveChildTurret();
  const mesh = new Tr2Mesh();
  const opaque = new Tr2MeshArea();
  const opaqueEffect = createConstantEffect();
  opaque.effect = opaqueEffect.effect;
  mesh.opaqueAreas.push(opaque);
  const transparent = new Tr2MeshArea();
  const transparentEffect = createConstantEffect();
  transparent.effect = transparentEffect.effect;
  mesh.transparentAreas.push(transparent);
  turret.mesh = mesh;
  const untouched = Array.from(transparentEffect.parameter.value);
  (await sof.SetupChildTurretMaterialFromFaction(turret, "minmatar"));
  assert.deepEqual(Array.from(opaqueEffect.parameter.value), [1, 1, 0, 1]);
  assert.deepEqual(Array.from(transparentEffect.parameter.value), untouched);

  // Carbon's early returns: unknown faction, null turret, no mesh.
  opaqueEffect.parameter.value.set([9, 9, 9, 9]);
  (await sof.SetupChildTurretMaterialFromFaction(turret, "missing"));
  (await sof.SetupChildTurretMaterialFromFaction(null, "minmatar"));
  (await sof.SetupChildTurretMaterialFromFaction(new EveChildTurret(), "minmatar"));
  assert.deepEqual(Array.from(opaqueEffect.parameter.value), [9, 9, 9, 9]);

  // Negative control: the generic record's default turret area type is Primary.
  const defaults = createTurretData();
  const defaultSof = new EveSOF();
  assert.equal(defaultSof.dataMgr.SetData(defaults), true);
  const defaultSet = new EveTurretSet();
  const fallback = createConstantEffect();
  defaultSet.turretEffect = fallback.effect;
  (await defaultSof.SetupTurretMaterialFromFaction(defaultSet, "minmatar"));
  assert.deepEqual(Array.from(fallback.parameter.value), [0, 0, 1, 1]);
});

test("EveSOFDNA texture inserts require an explicit resource-existence resolver", () => {
  const data = createData();
  data.faction[0].resPathInsert = "amarr";
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", manager);
  const original = "res:/x/ship_d.dds";
  const candidate = "res:/x/amarr/ship_amarr_d.dds";

  assert.equal(dna.ModifyTextureResPath(original), original);
  assert.equal(dna.ModifyTextureResPath(original, path => path === candidate), candidate);
  const disabled = new EveSOFDNA();
  disabled.Setup("rifter:minmatar:minmatar:respathinsert?none", manager);
  assert.equal(disabled.ModifyTextureResPath(original, () => true), original);
});

test("instanced-mesh value defaults and parent enum objects match Carbon", () => {
  const data = new EveSOFDataInstancedMesh();
  assert.equal(data.displayModifier, 5);
  assert.equal(EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_ALL, 5);
  assert.deepEqual(Array.from(new EveSofDataMeshInstance().scaling), [1, 1, 1]);

  const graphics = new EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings();
  assert.equal(graphics.displayFilter, 5);
  assert.equal(graphics.constructor.DisplayQualityModifier.ONLY_REFLECTIONS, 6);
});

test("EveSOFDataInstancedMesh.getData packs Carbon instanced meshes into detached data", () => {
  const data = createData();
  const authored = instancedMesh({
    name: "antenna",
    lowestLodVisible: 2,
    displayModifier: 5,
    geometryResPath: "res:/model/antenna.gr2",
    shader: "instance.fx",
    textures: [
      { name: "ZMap", resFilePath: "res:/z.dds" },
      { name: "AMap", resFilePath: "res:/old-a.dds" },
      { name: "AMap", resFilePath: "res:/a.dds" },
    ],
    instances: [{
      rotation: [0, 0, 0, 1],
      scaling: [2, 3, 4],
      translation: [5, 6, 7],
      boneIndex: 9,
    }],
  });
  data.hull[0].instancedMeshes = [authored];
  data.hull[1].instancedMeshes = [instancedMesh({ name: "second-hull", instances: [] })];
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const projected = EveSOFDataInstancedMesh.getData(manager.GetHullData("rifter").instancedMeshes[0]);
  const instance = projected.instances[0];
  assert.deepEqual(instance.transform0, [2, 0, 0, 5]);
  assert.deepEqual(instance.transform1, [0, 3, 0, 6]);
  assert.deepEqual(instance.transform2, [0, 0, 4, 7]);
  assert.deepEqual(instance.lastTransform0, instance.transform0);
  assert.notEqual(instance.lastTransform0, instance.transform0);
  assert.equal(instance.boneIndex, 9);
  assert.deepEqual([...projected.textures.keys()], ["AMap", "ZMap"]);
  assert.equal(projected.textures.get("AMap").resFilePath, "res:/a.dds");
  assert.deepEqual(projected.bounds, { min: [1, -3, -9], max: [9, 15, 23] });

  authored.instances[0].translation[0] = 99;
  authored.textures[2].resFilePath = "res:/mutated.dds";
  assert.equal(instance.transform0[3], 5);
  assert.equal(projected.textures.get("AMap").resFilePath, "res:/a.dds");

  const dna = new EveSOFDNA();
  dna.Setup("rifter;rifter2:minmatar:minmatar", manager);
  assert.equal(dna.GetHullInstancedMeshes()[0].name, "antenna");
});

test("SOF emits and hydrates Carbon instanced attachments with public CPU instance data", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].castShadow = true;
  data.hull[0].instancedMeshes = [instancedMesh({
    name: "unused-authored-name",
    lowestLodVisible: 2,
    displayModifier: 0,
    geometryResPath: "res:/model/antenna.gr2",
    shader: "instance.fx",
    textures: [
      { name: "SharedMap", resFilePath: "res:/x/shared_d.dds" },
      { name: "ZMap", resFilePath: "res:/x/z_d.dds" },
    ],
    instances: [
      { rotation: [0, 0, 0, 1], scaling: [2, 3, 4], translation: [5, 6, 7], boneIndex: 9 },
      { rotation: [0, 0, 0, 1], scaling: [1, 1, 1], translation: [-1, 8, 2], boneIndex: 3 },
    ],
  }), instancedMesh({
    name: "empty-but-container-still-exists",
    instances: [],
  })];
  data.faction[0].resPathInsert = "insert";
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.areaShaders = [{
    shader: "instance.fx",
    parameters: [],
    defaultParameters: [{ name: "General", value: [1, 2, 3, 4] }],
    defaultTextures: [
      { name: "AMap", resFilePath: "res:/generic/a.dds" },
      { name: "SharedMap", resFilePath: "res:/generic/shared.dds" },
    ],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);

  const sof = new EveSOF();
  (await sof.SetResourceExistsResolver(path => path.includes("/insert/")));
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  const root = rootNode(document);
  assert.equal(root.effectChildren.length, 1);
  const mainContainer = referencedNode(document, root.effectChildren[0]);
  assert.equal(mainContainer._type, "EveChildContainer");
  assert.equal(mainContainer.name, "Instanced Meshes");
  assert.equal(mainContainer.objects.length, 1);
  const quality = referencedNode(document, mainContainer.objects[0]);
  assert.equal(quality.name, "Shader Quality Controlled Instanced Mesh");
  assert.equal(quality.displayFilter, 0);
  const child = referencedNode(document, quality.objects[0]);
  assert.equal(child.name, "");
  assert.equal(child.minScreenSize, 2.5);
  assert.equal(child.castShadow, true);
  assert.equal(child.lowestLodVisible, 2);

  const mesh = referencedNode(document, child.mesh);
  assert.equal(mesh._type, "Tr2InstancedMesh");
  assert.equal(mesh.geometryResPath, "res:/model/antenna.gr2");
  assert.equal(mesh.boundsMethod, 2);
  assert.equal(mesh.maxInstanceSize, 4);
  assert.equal(mesh.opaqueAreas.length, 1);
  assert.equal(mesh.instanceGeometryResPath, undefined);
  const runtimeData = referencedNode(document, mesh.instanceGeometryResource);
  assert.equal(runtimeData.layout.length, 7);
  assert.equal(runtimeData.layout[6].type, "BYTE_4");
  assert.equal(runtimeData.explicitBoundingBox, true);
  assert.deepEqual(runtimeData.aabbMin, [-1, 6, 2]);
  assert.deepEqual(runtimeData.aabbMax, [5, 8, 7]);
  assert.deepEqual(runtimeData.rows[0].transform0, [2, 0, 0, 5]);
  assert.deepEqual(child.instanceTransforms[0], [
    2, 0, 0, 0,
    0, 3, 0, 0,
    0, 0, 4, 0,
    5, 6, 7, 1,
  ]);

  const area = referencedNode(document, mesh.opaqueAreas[0]);
  const effect = referencedNode(document, area.effect);
  assert.equal(area.name, "hull");
  assert.equal(effect.effectFilePath, "res:/effect/instance.fx");
  assert.deepEqual(effect.options.map(ref => fieldsOf(referencedNode(document, ref))), [{
    name: "SPACE_OBJECT_INSTANCED_ATTACHMENT",
    value: "SOIA_ENABLED",
  }]);
  assert.deepEqual(effect.resources.map(ref => fieldsOf(referencedNode(document, ref))), [
    { name: "SharedMap", resourcePath: "res:/x/insert/shared_insert_d.dds" },
    { name: "ZMap", resourcePath: "res:/x/insert/z_insert_d.dds" },
    { name: "AMap", resourcePath: "res:/generic/a.dds" },
  ]);

  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  const hydratedQuality = hydrated.root.effectChildren[0].objects[0];
  const hydratedChild = hydratedQuality.objects[0];
  assert.equal(hydratedChild.mesh.instanceGeometryResPath, "", "CPU instance rows have no geometry-provider path");
  assert.equal(hydratedChild.mesh.geometryResPath, "res:/model/antenna.gr2");
  assert.equal(getRegisteredClassName(hydratedChild.mesh.opaqueAreas[0].constructor), "Tr2MeshArea");
  const hydratedRuntimeData = hydratedChild.mesh.instanceGeometryResource;
  assert.equal(hydratedChild.mesh.GetInstanceGeometryResource(), hydratedRuntimeData);
  hydratedChild.mesh.Initialize();
  assert.equal(hydratedChild.mesh.GetInstanceGeometryResource(), hydratedRuntimeData);
  assert.equal(hydratedRuntimeData.GetCount(), 2);
  assert.equal(hydratedRuntimeData.GetStride(), 100);
  assert.equal(hydratedRuntimeData.GetLayout().items.length, 7);
  assert.deepEqual(hydratedRuntimeData.GetItemElement(0, 0), [2, 0, 0, 5]);
  assert.equal(hydratedRuntimeData.GetItemElement(0, 6), 9);
  assert.deepEqual(Array.from(hydratedRuntimeData.aabbMin), [-1, 6, 2]);
  assert.deepEqual(Array.from(hydratedRuntimeData.aabbMax), [5, 8, 7]);
  // The SOF publishes the rows with UpdateData after setting them, as Carbon's does (EveSOF.cpp:2339).
  assert.equal(hydratedRuntimeData.dirty, false);
  assert.equal(hydratedRuntimeData.dataRevision, 1);
  assert.equal(hydratedChild.GetInstanceTransforms().length, 2);
});

test("SOF projects, emits, and hydrates multi-hull Carbon boosters", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].booster = hullBooster({
    alwaysOn: true,
    hasTrails: false,
    items: [{
      transform: [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        1, 2, 3, 1,
      ],
      functionality: [0.1, 0.2, 0.3, 0.4],
      hasTrail: false,
      atlasIndex0: 4,
      atlasIndex1: 5,
      lightScale: 1.5,
    }],
  });
  data.hull[0].locatorSets = [locatorSet({
    name: "next_subsystem",
    locators: [{ position: [10, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 }],
  })];
  data.hull[1].booster = hullBooster({
    alwaysOn: false,
    hasTrails: true,
    driveName: "ThrustCustom",
    effectPath: "res:/booster/custom.fx",
    parameters: [
      { _type: "EveSOFDataParameterFloat", name: "CustomScalar", value: 3 },
      { _type: "EveSOFDataParameter", name: "CustomColor", value: [1, 2, 3, 4] },
    ],
    textures: [{ name: "CustomMap", resFilePath: "res:/booster/custom.dds" }],
    items: [{
      transform: [
        2, 0, 0, 0,
        0, 3, 0, 0,
        0, 0, 4, 0,
        4, 5, 6, 1,
      ],
      functionality: [1, 1, 1, 1],
      hasTrail: true,
      atlasIndex0: 6,
      atlasIndex1: 7,
      lightScale: 2,
    }],
  });
  const shape = (speed, color) => ({
    noiseFunction: 9,
    noiseSpeed: speed,
    noiseAmplitureStart: [1, 2, 3, 4],
    noiseAmplitureEnd: [5, 6, 7, 8],
    noiseFrequency: [9, 10, 11, 12],
    color,
  });
  data.race[0].booster = raceBooster({
    scale: [2, 3, 4, 5],
    glowScale: 6,
    glowColor: [0.1, 0.2, 0.3, 0.4],
    warpGlowColor: [0.5, 0.6, 0.7, 0.8],
    symHaloScale: 7,
    haloScaleX: 8,
    haloScaleY: 9,
    haloColor: [0.2, 0.3, 0.4, 0.5],
    warpHalpColor: [0.6, 0.7, 0.8, 0.9],
    trailColor: [0.3, 0.4, 0.5, 0.6],
    trailSize: [10, 11, 12, 13],
    shape0: shape(1, [1, 0, 0, 1]),
    shape1: shape(2, [0, 1, 0, 1]),
    warpShape0: shape(3, [0, 0, 1, 1]),
    warpShape1: shape(4, [1, 1, 0, 1]),
    shapeAtlasResPath: "res:/booster/shape.dds",
    gradient0ResPath: "res:/booster/g0.dds",
    gradient1ResPath: "res:/booster/g1.dds",
    shapeAtlasHeight: 16,
    shapeAtlasCount: 32,
    lightOffset: 14,
    lightRadius: 15,
    lightWarpRadius: 16,
    lightFlickerAmplitude: 17,
    lightFlickerFrequency: 18,
    lightColor: [0.4, 0.5, 0.6, 0.7],
    lightWarpColor: [0.7, 0.8, 0.9, 1],
  });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = (await sof.CreateDna("rifter;rifter2:minmatar:minmatar"));
  assert.equal(dna.GetHullBoosterCount(), 2);
  // The race booster record keeps Carbon's float Vector4.
  assert.deepEqual(dna.GetRaceBoosterData().warpHaloColor, [0.6, 0.7, 0.8, 0.9].map(Math.fround));
  assert.equal(dna.GetHullBoosterData(1).items[0].atlasIndex1, 7);
  // Per-hull booster overrides (Carbon EveSOFData.h:1088-1092) project
  // through; the scalar parameter broadcasts like the typed GetValue does,
  // and hulls without overrides project empty defaults.
  const hullBoosterData = dna.GetHullBoosterData(1);
  assert.equal(hullBoosterData.driveName, "ThrustCustom");
  assert.equal(hullBoosterData.effectPath, "res:/booster/custom.fx");
  assert.deepEqual(hullBoosterData.parameters.get("CustomScalar"), [3, 3, 3, 3]);
  assert.deepEqual(hullBoosterData.parameters.get("CustomColor"), [1, 2, 3, 4]);
  assert.deepEqual(hullBoosterData.textures.get("CustomMap"), { resFilePath: "res:/booster/custom.dds" });
  assert.equal(dna.GetHullBoosterData(0).driveName, "");
  assert.equal(dna.GetHullBoosterData(0).effectPath, "");
  assert.equal(dna.GetHullBoosterData(0).parameters.size, 0);

  data.race[0].booster.glowColor[0] = 99;
  assert.equal(dna.GetRaceBoosterData().glowColor[0], Math.fround(0.1));
  // The hull booster data is built from the record on each call and holds copies, so editing it leaves the record.
  dna.GetHullBoosterData(0).items[0].transform[12] = 99;
  assert.equal(dna.GetHullBoosterData(0).items[0].transform[12], 1);

  const document = (await sof.BuildValuesFromDNA("rifter;rifter2:minmatar:minmatar"));
  const root = rootNode(document);
  const booster = referencedNode(document, root.boosters);
  assert.equal(booster._type, "EveBoosterSet2");
  assert.equal(booster.alwaysOn, false);
  assert.equal(booster.glowScale, 6);
  assert.deepEqual(booster.warpHaloColor, [0.6, 0.7, 0.8, 0.9].map(Math.fround));
  assert.equal(booster._singleBoosters.length, 2);
  const singleBoosters = booster._singleBoosters.map(ref => referencedNode(document, ref));
  assert.deepEqual(singleBoosters.map(node => node._type), ["EveBoosterSet2::SingleBoosterData", "EveBoosterSet2::SingleBoosterData"]);
  assert.deepEqual(singleBoosters[1].transform.slice(12, 15), [14, 5, 6]);
  // Only the second hull item has a trail.
  const trailData = referencedNode(document, booster.trails).trailData.map(ref => referencedNode(document, ref));
  assert.deepEqual(trailData.map(node => node._type), ["EveTrailsSet::SingleTrailData"]);
  assert.deepEqual(
    root.locators
      .map(ref => referencedNode(document, ref))
      .filter(node => node.name.startsWith("locator_booster_"))
      .map(node => [node.name, node.transform.slice(12, 15)]),
    [
      ["locator_booster_1", [1, 2, 3]],
      ["locator_booster_2", [14, 5, 6]],
    ],
  );
  const boosterLocatorSet = root.locatorSets
    .map(ref => referencedNode(document, ref))
    .find(node => node.name === "boosters");
  assert.deepEqual(
    boosterLocatorSet.locators.map(ref => referencedNode(document, ref).position),
    [[1, 2, 3], [14, 5, 6]],
  );
  assert.deepEqual(
    boosterLocatorSet.locators.map(ref => referencedNode(document, ref).scale),
    [[1, 1, 1], [2, 3, 4]],
    "EveSOF.cpp:3036-3040, CE-372 fixed: each booster locator takes its booster's scale",
  );
  assert.equal(referencedNode(document, booster.trails)._type, "EveTrailsSet");
  const nearEffect = referencedNode(document, booster.effect);
  assert.deepEqual(fieldsOf(referencedNode(document, nearEffect.options[0])), {
    name: "BOOSTER_LOD",
    value: "BOOSTER_LOD_HIGH",
  });
  assert.deepEqual(
    nearEffect.constParameters.slice(-2).map(ref => fieldsOf(referencedNode(document, ref))),
    [
      { name: "ShapeAtlasSize", value: [16, 32, 0, 0] },
      { name: "BoosterScale", value: [2, 3, 4, 5] },
    ],
  );

  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };
  assert.equal(getRegisteredClassName(hydrated.root.boosters.constructor), "EveBoosterSet2");
  assert.equal(getRegisteredClassName(hydrated.root.boosters.effect.constructor), "Tr2Effect");
  assert.equal(getRegisteredClassName(hydrated.root.boosters.glows.constructor), "EveSpriteSet");
  assert.equal(hydrated.root.boosters._singleBoosters.length, 2);
  assert.equal(getRegisteredClassName(hydrated.root.boosters._singleBoosters[0].constructor), "EveBoosterSet2::SingleBoosterData");
  const boosterData = hydrated.root.boosters.GetBoosterData();
  assert.equal(boosterData.length, 2);
  assert.deepEqual(Array.from(boosterData[0].transform).slice(12, 15), [1, 2, 3]);
  assert.deepEqual(Array.from(boosterData[1].transform).slice(12, 15), [14, 5, 6]);
  assert.deepEqual(Array.from(boosterData[1].functionality), [1, 1, 1, 1]);
  assert.equal(hydrated.root.boosters.trails.GetTrailData().length, 1);
  assert.equal(boosterData[1].atlasIndex0, 6);
  assert.equal(boosterData[1].atlasIndex1, 7);
  assert.equal(hydrated.root.boosters.glows.GetSprites().length, 6);
  assert.equal(hydrated.root.boosters.trails.GetTrailData().length, 1);
  assert.equal(hydrated.root.boosters.maxSize, 3);
});

function rootNode(values)
{
  return values;
}

/** A nested model value, or the model a `{ _ref }` names by `_id`. */
function referencedNode(values, ref)
{
  if (!ref || typeof ref !== "object" || !Object.hasOwn(ref, "_ref")) return ref;
  return valueModels(values).find(model => model._id === ref._ref);
}

/** The layout container's child meshes named "Hull", in the order the layouts made them. */
function layoutHulls(values)
{
  const layouts = values.effectChildren.map(ref => referencedNode(values, ref))
    .find(node => node._type === "EveChildContainer" && node.name === "layouts");
  return valueModels(layouts).filter(node => node._type === "EveChildMesh" && node.name === "Hull");
}

/** Every model (object with `_type`) in a values graph, root first. */
function valueModels(values)
{
  const models = [];
  const visit = value =>
  {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== "object") return;
    if (Object.hasOwn(value, "_type")) models.push(value);
    Object.values(value).forEach(visit);
  };
  visit(values);
  return models;
}

/**
 * Asserts that every key of every model in a values graph is the JavaScript key of a member row of its `_type`, as
 * the values doors read them; a key that names only a property, or a Carbon name that differs from the key, would be
 * dropped or refused. Structure-list records are checked by their list.
 */
function assertValueKeys(values)
{
  const mask = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER;
  for (const model of valueModels(values))
  {
    const info = ClassInfo.exposeToBlue(getRegisteredConstructor(model._type));
    if (info.structureDefinition !== null) continue;
    // The keys SetValues takes: PERSIST rows by exposed name, a fixed slot by its element key (GraphUpdater).
    const keys = new Set(info.GetEntries(EDITFLAGS.PERSIST, mask).map(row => row.index >= 0 ? row.key : row.name));
    for (const key of Object.keys(model))
    {
      // Interim keys set by call once the object exists: a child's
      // partTag, and instance data's layout and rows.
      const interim = key === "partTag" || (model._type === "Tr2RuntimeInstanceData" && (key === "layout" || key === "rows"));
      assert.ok(VALUES_CONTROL_KEYS.has(key) || keys.has(key) || interim, `${model._type}.${key} is not a member key`);
    }
  }
}

/** The values keys that are not members: class, shared identity and session identity. */
const VALUES_CONTROL_KEYS = new Set([ "_type", "_id", "_ref", "_guid" ]);

/** A model's own values, without its `_type` and `_id`. */
function fieldsOf(model)
{
  const { _type, _id, ...fields } = model;
  return fields;
}

function modelValues(kind, fields, raw = null)
{
  return { _type: kind, ...fields, ...(raw ?? {}) };
}

function normalizeTestResourcePath(value)
{
  return String(value ?? "").trim().replace(/\\/gu, "/").replace(/\/+/gu, "/").toLowerCase();
}

function findTextureResourcePath(values, name)
{
  const model = valueModels(values).find(entry => entry.name === name && "resourcePath" in entry);
  return model === undefined ? null : model.resourcePath ?? null;
}

function configureTestTextureInsert(data)
{
  data.hull[0].opaqueAreas = [{
    name: "hull",
    index: 0,
    count: 1,
    areaType: 0,
    shader: "ship.fx",
    textures: [{ name: "DiffuseMap", resFilePath: "res:/x/ship_d.dds" }],
    parameters: [],
  }];
  data.faction[0].resPathInsert = "insert";
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);
  return data;
}

function collectJavaScriptFiles(directory)
{
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true }))
  {
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, directory);
    if (entry.isDirectory()) files.push(...collectJavaScriptFiles(child));
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(child);
  }
  return files.sort((left, right) => left.href.localeCompare(right.href));
}

function assertValueRefsResolve(values)
{
  const ids = new Set(valueModels(values).filter(model => model._id !== undefined).map(model => model._id));
  const visit = value =>
  {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== "object") return;
    if (Object.hasOwn(value, "_ref"))
    {
      assert.equal(ids.has(value._ref), true, `missing values ref ${value._ref}`);
      return;
    }
    Object.values(value).forEach(visit);
  };
  visit(values);
}

test("SOF values hydrate through the sibling Trinity and audio consumers", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  const data = createData();
  data.hull[0].opaqueAreas = [{
    name: "Hull",
    index: 0,
    count: 1,
    areaType: 0,
    blockedMaterials: 0,
    shader: "ship.fx",
    textures: [{ name: "AlbedoMap", resFilePath: "res:/hull.dds" }],
    parameters: [],
  }];
  data.hull[0].locatorTurrets = [{
    name: "turret",
    transform: [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      1, 2, 3, 1,
    ],
  }];
  data.hull[0].locatorSets = [locatorSet({
    name: "damage",
    locators: [{ position: [4, 5, 6], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 7 }],
  })];
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.areaShaders = [{
    shader: "ship.fx",
    parameters: [],
    defaultParameters: [{ name: "General", value: [1, 2, 3, 4] }],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "AlbedoMap",
  }].map(genericShader);
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValues("rifter", "minmatar", "minmatar"));
  assertValueKeys(document);
  const hydrated = { root: await sof.BuildObjectFromValues(document) };

  assert.equal(getRegisteredClassName(hydrated.root.constructor), "EveShip2");
  assert.equal(getRegisteredClassName(hydrated.root.mesh.constructor), "Tr2Mesh");
  assert.equal(getRegisteredClassName(hydrated.root.mesh.opaqueAreas[0].constructor), "Tr2MeshArea");
  assert.equal(getRegisteredClassName(hydrated.root.mesh.opaqueAreas[0].effect.constructor), "Tr2Effect");
  assert.equal(getRegisteredClassName(hydrated.root.locators[0].constructor), "EveLocator2");
  assert.equal(getRegisteredClassName(hydrated.root.locatorSets[0].constructor), "EveLocatorSets");
  assert.equal(getRegisteredClassName(hydrated.root.locatorSets[0].locators[0].constructor), "Locator");
  assert.deepEqual(Array.from(hydrated.root.locatorSets[0].locators[0].position), [4, 5, 6]);
});

test("DNA parent-bound accessors copy Carbon parent values", () => {
  const manager = createManager();
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", manager);

  const sphere = dna.GetParentBoundingSphere();
  assert.deepEqual(sphere, [1, 2, 3, 4]);
  sphere[0] = 99;
  assert.deepEqual(dna.GetParentBoundingSphere(), [1, 2, 3, 4]);

  const ellipsoid = dna.GetParentHullShapeEllipsoid();
  assert.deepEqual(Array.from(ellipsoid.center), [5, 6, 7]);
  assert.deepEqual(Array.from(ellipsoid.radius), [8, 9, 10]);
  ellipsoid.center[0] = 42;
  assert.equal(dna.GetParentHullShapeEllipsoid().center[0], 42);

  const sibling = new EveSOFDNA();
  sibling.Setup("rifter:minmatar:minmatar", manager);
  assert.deepEqual(Array.from(sibling.GetParentHullShapeEllipsoid().center), [5, 6, 7]);

  dna.SetParentBoundingSphere([9, 9, 9, 9]);
  const info = { center: [1, 1, 1], radius: [2, 2, 2] };
  dna.SetParentShapeEllipsoidInfo(info);
  info.center[0] = 77;
  assert.deepEqual(dna.GetParentBoundingSphere(), [9, 9, 9, 9]);
  assert.deepEqual(Array.from(dna.GetParentHullShapeEllipsoid().center), [1, 1, 1]);

  assert.equal(dna.GetDecalShader(), 0);
  assert.equal(dna.IsHullUsingDecalSets(), false);
});

test("banners only attach to space-object roots, never layout children", async () => {
  const data = createData();
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.generic.bannerShader = genericShader({ shader: "res:/banner.fx", defaultParameters: [], defaultTextures: [] });
  data.hull[0].banners = [banner({ usage: 3, visibilityGroup: "primary" })];
  data.hull[0].locatorSets = [locatorSet({
    name: "spots",
    locators: [{ position: [1, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 }],
  })];
  data.hull[1].geometryResFilePath = "res:/model/child.gr2";
  data.hull[1].banners = [banner({ usage: 3, visibilityGroup: "primary" })];
  data.hull[1].bannerSets = [bannerSet({ visibilityGroup: "primary", banners: [{ usage: 3 }] })];
  data.layout = [layoutRecord({
    name: "graph",
    seed: 1,
    placements: [{
      name: "child",
      locatorSetName: "spots",
      descriptor: { hull: "rifter2" },
      isInstanced: false,
      isShared: false,
      extendsBoundingSphere: false,
      extendsShieldEllipsoid: false,
    }],
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?graph"));
  const root = rootNode(document);
  const bannerSets = valueModels(document).filter(node => node._type === "EveBannerSet");
  assert.equal(bannerSets.length, 1);
  assert.ok(root.attachments.some(ref => referencedNode(document, ref)._type === "EveBannerSet"));
});

test("editor mode records Carbon placement metadata on layout children", async () => {
  const makeData = () =>
  {
    const data = createData();
    data.hull[0].locatorSets = [locatorSet({
      name: "ordinary",
      locators: [{ position: [1, 2, 3], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 }],
    }), locatorSet({
      name: "instanced",
      locators: [
        { position: [5, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 6 },
        { position: [7, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 8 },
      ],
    })];
    data.generic.areaShaderLocation = "res:/effect";
    data.generic.shaderPrefix = "static_";
    data.generic.areaShaders = [{
      shader: "child.fx",
      parameters: [],
      defaultParameters: [],
      defaultTextures: [],
      doGenerateDepthArea: false,
      transparencyTextureName: "",
    }].map(genericShader);
    data.hull[1].geometryResFilePath = "res:/model/child.gr2";
    data.hull[1].isSkinned = false;
    data.hull[1].opaqueAreas = [{
      name: "Child Hull",
      index: 0,
      count: 1,
      areaType: 0,
      blockedMaterials: 0,
      shader: "child.fx",
      textures: [],
      parameters: [],
    }];
    data.layout = [layoutRecord({
      name: "graph",
      seed: 1,
      placements: [{
        name: "ordinary",
        locatorSetName: "ordinary",
        descriptor: { hull: "rifter2" },
        isInstanced: false,
        isShared: false,
        extendsBoundingSphere: false,
        extendsShieldEllipsoid: false,
      }, {
        name: "instanced",
        locatorSetName: "instanced",
        descriptor: { hull: "rifter2" },
        isInstanced: true,
        isShared: false,
        extendsBoundingSphere: false,
        extendsShieldEllipsoid: false,
      }],
    })];
    return data;
  };

  const layoutChildren = document =>
  {
    const root = rootNode(document);
    const layouts = root.effectChildren
      .map(ref => referencedNode(document, ref))
      .find(node => node._type === "EveChildContainer" && node.name === "layouts");
    assert.ok(layouts);
    return layouts.objects.map(ref => referencedNode(document, ref));
  };

  const editor = (await new EveSOF().Register({ editorMode: true }));
  assert.equal(editor.dataMgr.SetData(makeData()), true);
  const document = (await editor.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?graph"));
  const children = layoutChildren(document);
  const ordinary = children.find(node => node.name === "Hull");
  const instanced = children.find(node => node.name === "Instanced Hull");
  assert.ok(ordinary);
  assert.ok(instanced);
  // Carbon EveSOF.cpp:4008-4014 and 4146-4152: the object metadata, as the values' __bluemetadata__ bag.
  const ordinaryMetadata = ordinary.__bluemetadata__, instancedMetadata = instanced.__bluemetadata__;
  assert.ok(ordinaryMetadata.SofDna.startsWith("rifter2:minmatar:minmatar"));
  assert.equal(ordinaryMetadata.SofParentHullName, "rifter");
  assert.equal(ordinaryMetadata.SofLocatorSetName, "ordinary");
  assert.equal(ordinaryMetadata.SofLocatorIndex, "0");
  assert.ok(instancedMetadata.SofDna.startsWith("rifter2:minmatar:minmatar"));
  assert.equal(instancedMetadata.SofParentHullName, "rifter");
  assert.equal(instancedMetadata.SofLocatorSetName, "instanced");
  assert.equal("SofLocatorIndex" in instancedMetadata, false);
  for (const node of [ ordinary, instanced ]) assert.equal("sofDna" in fieldsOf(node), false, "no member carries it");

  if (hasHydrationConsumerBundles)
  {
    // Built as objects, the metadata is the children's BeObjectMetadata, which GetSofSourceLocator reads
    // (EveChildMesh.cpp:1936-1971).
    const built = await editor.BuildFromDNA("rifter:minmatar:minmatar:layout?graph");
    const layouts = Array.from(built.effectChildren).find(child => child.name === "layouts");
    const hull = Array.from(layouts.objects).find(child => child.name === "Hull");
    assert.deepEqual({ ...BeObjectMetadata.GetMetadata(hull) }, ordinaryMetadata);
    assert.deepEqual(hull.GetSofSourceLocator(0), [ "rifter", "ordinary", 0 ]);
  }

  const plain = new EveSOF();
  assert.equal(plain.dataMgr.SetData(makeData()), true);
  const plainChildren = layoutChildren((await plain.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?graph")));
  for (const child of plainChildren)
  {
    assert.equal("__bluemetadata__" in child, false, "no metadata outside editor mode");
  }
});

// SOF must remain independently importable from Trinity. Manifest and source
// layering alone had stayed green while BuildValuesFromDNA could not run unless
// its caller handed in the entire Trinity class library -- the requirement was
// satisfied in spelling and broken in effect. This test states the executable
// property instead: values build with nothing supplied. It must not be given a
// registry, so it fails the moment a Trinity class library becomes a required
// input again.
test("values build with no registry, because SOF emits JSON and JSON needs no classes", async () => {
  const data = createData();
  data.hull[0].soundEmitters = [hullSoundEmitter({
    name: "engine",
    prefix: "ship_",
    position: [1, 2, 3],
    rotation: [0, 1, 0, 0],
    attenuationScalingFactor: 2.5,
  })];
  data.hull[0].spriteSets = [
    spriteSet({ visibilityGroup: "primary", items: [{ position: [1, 0, 0], colorType: 0 }] }),
    spriteSet({ visibilityGroup: "primary", items: [{ position: [2, 0, 0], colorType: 0 }] }),
  ];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 0, 0, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);

  const values = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));

  assert.equal(values._type, "EveShip2");
  assert.equal(values.schema, undefined);
  assert.equal(values.nodes, undefined);

  // No node-table vocabulary survives the projection, at any depth.
  const text = JSON.stringify(values);
  for (const leaked of [ "\"kind\"", "\"$ref\"", "\"fields\"", "\"raw\"" ])
  {
    assert.equal(text.includes(leaked), false, `values leaked ${leaked} from the document form`);
  }

  // Shared topology still resolves without any class deciding it.
  const spriteSets = values.attachments.filter(item => item._type === "EveSpriteSet");
  assert.equal(spriteSets.length, 2);
  assert.notEqual(spriteSets[0].effect._id, undefined);
  assert.deepEqual(spriteSets[1].effect, { _ref: spriteSets[0].effect._id });

  // A class name is written as data; nothing resolves it here.
  assert.equal(values.observers[0].observer._type, "AudEmitter");
  assert.equal(values.observers[0].observer.eventPrefix, "ship_");
});

test("values build can opt into defaults from caller-registered class families", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(createData()), true);

  const sparse = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const expanded = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar", {
    populateDefaults: true,
  }));

  assert.equal(Object.hasOwn(sparse, "name"), false);
  assert.equal(Object.hasOwn(sparse, "display"), false);
  assert.equal(expanded.name, "");
  assert.equal(expanded.display, true);
  assert.equal(expanded.dna, "rifter:minmatar:minmatar");
  assert.equal(expanded.mesh._type, "Tr2Mesh");
  // Only persisted members are written: Tr2Mesh.display is READWRITE, not PERSIST.
  assert.equal(Object.hasOwn(expanded.mesh, "display"), false);

  (await assert.rejects(
    async () => (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar", {
      populateDefaults: "yes",
    })),
    /populateDefaults option must be a boolean/,
  ));
});

test("CE-517 a fresh part shield encloses just the transformed hull box", async () => {
  const sof = new EveSOF();
  const data = createData();
  // mcado_xl_02a with a representative integer centre. Carbon includes zero, extending [3108, 13108]
  // to [0, 13108] and pulling the shield centre down to 6554 (EveSOF.cpp:487-490).
  data.hull[1].shapeEllipsoidCenter = [0, 8108, 0];
  data.hull[1].shapeEllipsoidRadius = [5000, 5000, 5000];
  assert.equal(sof.dataMgr.SetData(data), true);
  const owner = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  for (const y of [8108, -8108, 0]) {
    const part = await sof.BuildChildValues(owner, "rifter2:minmatar:minmatar", 7,
      [1, 1, 1], [0, 0, 0, 1], [0, y - 8108, 0]);
    assert.deepEqual(part.shapeEllipsoidCenter, [0, y, 0]);
    assert.deepEqual(part.shapeEllipsoidRadius, [5000, 5000, 5000].map(value => value * Math.sqrt(3)));
  }
});

test("CE-517 a layout with an empty shield starts at the first box and grows with the next", async () => {
  const data = createData();
  Object.assign(data.hull[0], {
    shapeEllipsoidCenter: [0, 0, 0],
    shapeEllipsoidRadius: [0, 0, 0],
    locatorSets: [locatorSet({
      name: "ports",
      locators: [10, 14].map(x => ({
        position: [x, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1,
      })),
    })],
  });
  Object.assign(data.hull[1], {
    shapeEllipsoidCenter: [0, 0, 0],
    shapeEllipsoidRadius: [1, 2, 3],
  });
  data.layout = [layoutRecord({
    name: "offset",
    placements: [{
      name: "port",
      locatorSetName: "ports",
      descriptor: { hull: "rifter2" },
      extendsShieldEllipsoid: true,
    }],
  })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const root = rootNode(await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?offset"));
  // The two boxes span [9, 15]. Carbon also includes zero, giving [0, 15].
  assert.deepEqual(root.shapeEllipsoidCenter, [12, 0, 0]);
  assert.deepEqual(root.shapeEllipsoidRadius, [3, 2, 3].map(value => value * Math.sqrt(3)));

  // A real incoming point at zero still extends an existing shield. The parent's inner box spans [5, 7].
  data.hull[0].shapeEllipsoidCenter = [6, 0, 0];
  data.hull[0].shapeEllipsoidRadius = [Math.sqrt(3), Math.sqrt(3), Math.sqrt(3)];
  data.hull[0].locatorSets = [locatorSet({
    name: "ports",
    locators: [{ position: [0, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 }],
  })];
  data.hull[1].shapeEllipsoidRadius = [0, 0, 0];
  data.hull[1].boundingSphere = [0, 0, 0, 0];
  const pointSof = new EveSOF();
  assert.equal(pointSof.dataMgr.SetData(data), true);
  const point = rootNode(await pointSof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?offset"));
  assert.ok(Math.abs(point.shapeEllipsoidCenter[0] - 3.5) < 1e-6);
  assert.ok(Math.abs(point.shapeEllipsoidRadius[0] - 3.5 * Math.sqrt(3)) < 1e-6);
});

test("BuildChild composes modular values with transformed bounds and part tags", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].boundingSphere = [1, 2, 3, 4];
  data.hull[0].locatorSets = [locatorSet({
    name: "damage",
    locators: [{
      position: [1, 0, 0],
      rotation: [0, 0, 0, 1],
      scaling: [1, 2, 3],
      boneIndex: 7,
    }],
  })];
  data.hull[0].opaqueAreas = [{
    name: "Hull",
    index: 0,
    count: 1,
    areaType: 0,
    blockedMaterials: 0,
    shader: "modular.fx",
    textures: [],
    parameters: [],
  }];
  data.generic.areaShaderLocation = "res:/effect";
  data.generic.shaderPrefix = "static_";
  data.generic.areaShaders = [{
    shader: "modular.fx",
    parameters: [],
    defaultParameters: [],
    defaultTextures: [],
    doGenerateDepthArea: false,
    transparencyTextureName: "",
  }].map(genericShader);

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const owner = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const before = JSON.parse(JSON.stringify(owner));
  // This rotation turns x to y, y to z and z to x, and every term is exact in float.
  const scale = [2, 3, 4], rotation = [0.5, 0.5, 0.5, 0.5], translation = [10, 20, 30];
  const transform = [
    0, 2, 0, 0,
    0, 0, 3, 0,
    4, 0, 0, 0,
    10, 20, 30, 1,
  ];

  const composed = (await sof.BuildChildValues(
    owner,
    "rifter:minmatar:minmatar",
    23,
    scale,
    rotation,
    translation,
  ));
  assert.deepEqual(owner, before, "the immutable values helper leaves its input unchanged");
  assert.deepEqual(composed.boundingSphereCenter, [22, 22, 36]);
  assert.equal(composed.boundingSphereRadius, 16);

  const shared = composed.effectChildren.find(child => child._type === "EveChildInstancedMeshes");
  assert.ok(shared);
  assert.equal(shared.meshes.length, 1);
  assert.deepEqual(shared.meshes[0].partTags, [23]);
  assert.deepEqual(shared.meshes[0].instances[0].transform, transform);
  // Carbon trinity 108ab454: the part's locators travel hull-local on its
  // shared mesh and the object merges them per instance; the root set gains
  // nothing.
  const rootDamage = composed.locatorSets.find(set => set.name === "damage");
  const ownerDamage = owner.locatorSets.find(set => set.name === "damage");
  assert.deepEqual(rootDamage, ownerDamage);
  const partDamage = shared.meshes[0].ownedLocatorSets.find(set => set.name === "damage");
  assert.ok(partDamage);
  assert.deepEqual(partDamage.locators[0].position, [1, 0, 0]);
  assert.equal(partDamage.locators[0].boneIndex, 7);
  assert.ok(shared.meshes[0].armorDamageShader, "a part with damage locators gets its own armour shader");

  const mutable = JSON.parse(JSON.stringify(owner));
  assert.equal((await sof.BuildChild(mutable, "rifter:minmatar:minmatar", 23, scale, rotation, translation)), true);
  assert.deepEqual(mutable, composed);

  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);
  assertValueKeys(owner);
  const liveOwner = getRegisteredConstructor(owner._type).from(JSON.parse(JSON.stringify(owner)));
  assert.equal((await sof.BuildChild(
    liveOwner,
    "rifter:minmatar:minmatar",
    23,
    scale,
    rotation,
    translation,
  )), true);
  const liveValues = liveOwner.GetValues();
  const liveShared = liveValues.effectChildren.find(child => child._type === "EveChildInstancedMeshes");
  assert.deepEqual(liveShared.meshes[0].partTags, [23]);
  assert.deepEqual(liveValues.boundingSphereCenter, [22, 22, 36]);

  // EveSOF.cpp:462-476: the part goes through AddMesh, which sets the flags the mesh manager's passes ask for, and a
  // second part like the first joins its mesh (EveChildInstancedMeshes.cpp:531-606).
  const liveChild = Array.from(liveOwner.effectChildren).find(child => getRegisteredClassName(child.constructor) === "EveChildInstancedMeshes");
  const liveMesh = liveChild.meshes[0];
  assert.ok(DrawsOpaque(liveMesh));
  assert.equal((await sof.BuildChild(liveOwner, "rifter:minmatar:minmatar", 24, scale, rotation, translation)), true);
  assert.equal(liveChild.meshes.length, 1);
  assert.equal(liveChild.meshes[0], liveMesh);
  assert.deepEqual(Array.from(liveMesh.partTags), [23, 24]);
  assert.deepEqual(liveMesh.instances.map(instance => instance.sphereIndex), [0, 1]);

  const unchanged = JSON.parse(JSON.stringify(mutable));
  assert.equal((await sof.BuildChild(mutable, "missing:minmatar:minmatar", 24, scale, rotation, translation)), false);
  assert.deepEqual(mutable, unchanged);
  (await assert.rejects(
    async () => (await sof.BuildChildValues(owner, "rifter:minmatar:minmatar", -1, scale, rotation, translation)),
    /unsigned 32-bit integer/,
  ));
});

test("BuildChild places animated and nested layout children in one modular placement container", async () => {
  const data = createData();
  Object.assign(data.hull[1], {
    geometryResFilePath: "res:/model/animated-extension.gr2",
    boundingSphere: [0, 0, 0, 1],
    shapeEllipsoidCenter: [0, 0, 0],
    shapeEllipsoidRadius: [1, 1, 1],
    castShadow: true,
    isSkinned: true,
    opaqueAreas: [],
    locatorSets: [locatorSet({
      name: "nested",
      locators: [{
        position: [2, 0, 0],
        rotation: [0, 0, 0, 1],
        scaling: [1, 1, 1],
        boneIndex: -1,
      }],
    })],
  });
  data.layout = [layoutRecord({
    name: "modular",
    placements: [{
      name: "nested",
      locatorSetName: "nested",
      descriptor: { hull: "rifter" },
      isInstanced: false,
      isShared: false,
    }],
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const owner = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const composed = (await sof.BuildChildValues(
    owner,
    "rifter2:minmatar:minmatar:layout?modular",
    91,
    [1, 1, 1],
    [0, 0, 0, 1],
    [5, 6, 7],
  ));
  const placement = composed.effectChildren.find(child => (
    child._type === "EveChildContainer" && child.name === "rifter2"
  ));
  assert.ok(placement);
  // The container places the part, so what it holds is placed inside it (EveSOF.cpp:371, :520).
  assert.deepEqual(placement.translation, [5, 6, 7]);
  assert.deepEqual(placement.localTransform, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1]);
  assert.equal(placement.objects.length, 2);
  assert.deepEqual(placement.objects[1].translation, [2, 0, 0]);
});

test("BuildChild builds a part's attachments, sounds and effects inside its placed container", async () => {
  const data = createData();
  Object.assign(data.hull[1], {
    sof6: true,
    isSkinned: false,
    boundingSphere: [0, 0, 0, 1],
    opaqueAreas: [],
    planeSets: [planeSet({ visibilityGroup: "primary", items: [{ position: [1, 0, 0], colorType: 0 }] })],
    soundEmitters: [hullSoundEmitter({ name: "hum", prefix: "", position: [0, 2, 0], rotation: [0, 0, 0, 1], attenuationScalingFactor: 1 })],
    childSets: [childSet({
      visibilityGroup: "primary",
      items: [
        { redFilePath: "res:/effect.red", translation: [0, 0, 3], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], buildFilter: 7 },
        { redFilePath: "res:/transform.red", translation: [0, 0, 3], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], buildFilter: 7 },
      ],
    })],
  });
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 0, 0, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  await sof.SetChildResourceResolver(path => path === "res:/transform.red" ? { kind: "EveTransform" } : { kind: "EveChildContainer" });
  const owner = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const composed = (await sof.BuildChildValues(
    owner,
    "rifter2:minmatar:minmatar",
    91,
    [1, 1, 1],
    [0, 0, 0, 1],
    [5, 6, 7],
  ));
  const placement = composed.effectChildren.find(child => child._type === "EveChildContainer" && child.name === "rifter2");
  assert.deepEqual(placement.attachments[0].planes[0].position, [1, 0, 0]);
  assert.deepEqual(placement.observers[0].position, [0, 2, 0]);
  assert.deepEqual(placement.objects[0].translation, [0, 0, 3]);
  // An EveTransform child joins the space object, so it takes the whole placement (EveSOF.cpp:2175-2192).
  assert.deepEqual(composed.children[0].translation, [5, 6, 10]);
  assert.deepEqual(composed.boundingSphereCenter, [5, 6, 7]);
});

test("a mirrored placement keeps its mirroring apart from a proper rotation", async () => {
  const data = createData();
  data.hull[0].locatorSets = [locatorSet({
    name: "mirrored",
    locators: [{ position: [10, 0, 0], rotation: [0, 0, 0, 1], scaling: [-1, 1, 1], boneIndex: -1 }],
  })];
  Object.assign(data.hull[1], {
    sof6: true,
    boundingSphere: [0, 0, 0, 1],
    planeSets: [planeSet({ visibilityGroup: "primary", items: [{ position: [1, 2, 3], colorType: 0 }] })],
    spriteLineSets: [spriteLineSet({ visibilityGroup: "primary", items: [{ position: [1, 2, 3], scaling: [1, 1, 1], spacing: 2, colorType: 0 }] })],
    spotlightSets: [spotlightSet({
      visibilityGroup: "primary",
      items: [{
        colorType: 0,
        transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        light: { translation: [2, 3, 4], innerScaleMultiplier: 1, outerScaleMultiplier: 1 },
      }],
    })],
  });
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 0, 0, 1] });
  data.layout = [layoutRecord({
    name: "mirrored",
    placements: [{ name: "part", locatorSetName: "mirrored", descriptor: { hull: "rifter2" }, isInstanced: true, isShared: false }],
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const values = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?mirrored"));
  const layouts = values.effectChildren.find(child => child._type === "EveChildContainer" && Array.isArray(child.attachments) && child.attachments.length > 0);
  const Set = type => layouts.attachments.find(attachment => attachment._type === type);

  // Axis 0 is un-mirrored, so the planes keep their rotation (EveSOF.cpp:1273).
  // Adding zero turns a negative zero into zero.
  assert.deepEqual(Set("EvePlaneSet").planes[0].position, [9, 2, 3]);
  assert.deepEqual(Set("EvePlaneSet").planes[0].rotation.map(value => value + 0), [0, 0, 0, 1]);
  // Sprite lines un-mirror axis 1 (EveSOF.cpp:1394): their x axis turns round.
  assert.deepEqual(Set("EveSpriteLineSet").spriteLines[0].rotation.map(Math.abs), [0, 0, 1, 0]);
  // A mirrored spotlight's light is offset the other way along x (EveSOF.cpp:1149-1152).
  assert.deepEqual(Set("EveSpotlightSet").lights[0].lightData.position, [8, 3, 4]);
});

/** Data whose second hull carries one effect child and nothing that moves, so its placements need no container otherwise. */
function createEffectLayoutData()
{
  const data = createData();
  data.hull[0].locatorSets = [locatorSet({
    name: "pads",
    locators: [
      { position: [10, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 },
      { position: [20, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: -1 },
    ],
  })];
  Object.assign(data.hull[1], {
    isSkinned: false,
    sof6: false,
    boundingSphere: [0, 0, 0, 1],
    children: [hullChild({ redFilePath: "res:/effect.red", translation: [0, 0, 3], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], buildFilter: 7, groupIndex: -1, id: -1 })],
  });
  return data;
}

test("a layout placement keeps its effects when nothing else needs its container", async () => {
  // Carbon trinity f55e70f2: every placement container that holds something joins the layout (EveSOF.cpp:4200-4206).
  for (const placement of [{ isInstanced: false, isShared: false }, { isInstanced: true, isShared: true }])
  {
    const data = createEffectLayoutData();
    data.layout = [layoutRecord({ name: "effects", placements: [{ name: "pad", locatorSetName: "pads", descriptor: { hull: "rifter2" }, ...placement }] })];
    const sof = new EveSOF();
    assert.equal(sof.dataMgr.SetData(data), true);
    await sof.SetChildResourceResolver(() => ({ kind: "EveChildParticleSystem" }));

    const values = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?effects"));

    const layouts = values.effectChildren.find(child => child.name === "layouts");
    const containers = layouts.objects.filter(child => child._type === "EveChildContainer");
    assert.deepEqual(containers.map(container => container.name), ["pad", "pad"]);
    assert.deepEqual(containers.map(container => container.objects.map(child => child.translation)), [[[10, 0, 3]], [[20, 0, 3]]]);
  }
});

test("a layout placement whose sphere encloses the hull's replaces it (CE-385 fixed, EveSOF.cpp:4048)", async () => {
  const data = createEffectLayoutData();
  data.hull[0].boundingSphere = [0, 0, 0, 1];
  data.hull[1].boundingSphere = [0, 0, 0, 30];
  data.layout = [layoutRecord({ name: "effects", placements: [{
    name: "pad",
    locatorSetName: "pads",
    descriptor: { hull: "rifter2" },
    isInstanced: false,
    isShared: false,
    extendsBoundingSphere: true,
  }] })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  await sof.SetChildResourceResolver(() => ({ kind: "EveChildParticleSystem" }));

  const values = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar:layout?effects"));

  // The placement at x 10, radius 30, encloses the hull's and replaces it, where Carbon keeps the hull's; the one at
  // x 20 then grows it to centre x 15, radius 35.
  assert.deepEqual(values.boundingSphereCenter, [15, 0, 0]);
  assert.equal(values.boundingSphereRadius, 35);
});

test("an extension root keeps its effects when nothing else needs its container", async () => {
  const data = createEffectLayoutData();
  data.hull[1].buildClass = EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION;
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  await sof.SetChildResourceResolver(() => ({ kind: "EveChildParticleSystem" }));

  const values = (await sof.BuildValuesFromDNA("rifter2:minmatar:minmatar"));

  const extension = values.effectChildren.find(child => child.name === "Extension Container");
  assert.deepEqual(extension.objects.map(child => child.name), ["Hull", "Solo Placement"]);
  assert.deepEqual(extension.objects[1].objects[0].translation, [0, 0, 3]);
});

test("BuildValuesFromDNA and BuildChild preserve shared identity on plain and hydrated owners", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].sof6 = true;
  data.hull[0].spriteSets = [
    spriteSet({ visibilityGroup: "primary", items: [{ position: [1, 0, 0], colorType: 0 }] }),
    spriteSet({ visibilityGroup: "primary", items: [{ position: [2, 0, 0], colorType: 0 }] }),
  ];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.faction[0].colorSet = factionColorSet({ Primary: [1, 0, 0, 1] });

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);

  const values = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));

  // Model values, the shape GetValues expects: no node table, and no model was
  // constructed to produce it.
  assert.equal(values.schema, undefined);
  assert.equal(values.nodes, undefined);
  assert.equal(values.roots, undefined);
  assert.equal(values._type, "EveShip2");

  // The result survives an ordinary JSON transport hop.
  const transported = JSON.parse(JSON.stringify(values));

  // The shared sprite pool effect stays one object via _id/_ref.
  const spriteSets = transported.attachments.filter(item => item._type === "EveSpriteSet");
  assert.equal(spriteSets.length, 2);
  assert.notEqual(spriteSets[0].effect._id, undefined);
  assert.deepEqual(spriteSets[1].effect, { _ref: spriteSets[0].effect._id });

  // Hydrating the values restores the shared identity.
  assertValueKeys(transported);
  const fromValues = getRegisteredConstructor(transported._type).from(transported);
  const hydratedSets = fromValues.attachments.filter(item => getRegisteredClassName(item.constructor) === "EveSpriteSet");
  assert.equal(hydratedSets[0].effect, hydratedSets[1].effect);

  // GetValues includes a session GUID on the alias when BuildChild reads a live owner.
  const sets = fromValues.GetValues().attachments.filter(item => item._type === "EveSpriteSet");
  assert.deepEqual(sets[1].effect, { _ref: sets[0].effect._id, _guid: hydratedSets[0].effect.GetGuid() });
  const part = ["rifter:minmatar:minmatar", 7, [1, 1, 1], [0, 0, 0, 1], [0, 0, 0]];
  assert.equal(await sof.BuildChild(transported, ...part), true);
  assert.equal(await sof.BuildChild(fromValues, ...part), true);
  const updated = fromValues.attachments.filter(item => getRegisteredClassName(item.constructor) === "EveSpriteSet");
  assert.equal(updated[0].effect, hydratedSets[0].effect);
  assert.equal(updated[1].effect, updated[0].effect);
});

test("values projection carries the audio emitter as a declared node", {
  skip: !hasHydrationConsumerBundles,
}, async () => {
  const data = createData();
  data.hull[0].soundEmitters = [hullSoundEmitter({
    name: "engine",
    prefix: "ship_",
    position: [1, 2, 3],
    rotation: [0, 1, 0, 0],
    attenuationScalingFactor: 2.5,
  })];

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const trinity = await import(trinityConsumerEntry);
  const audioTrinity = await import(audioTrinityConsumerEntry);

  const values = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));

  // The emitter is declared data, so the values graph retains audio placement.
  assert.equal(values.observers.length, 1);
  assert.deepEqual(values.observers[0].position, [1, 2, 3]);
  assert.equal(values.observers[0].observer._type, "AudEmitter");
  assert.equal(values.observers[0].observer.eventPrefix, "ship_");
  assert.equal(JSON.stringify(values).includes("sofAudioEmitterSetup"), false);

  // The values hydrate to a live emitter.
  assertValueKeys(values);
  const fromValues = getRegisteredConstructor(values._type).from(JSON.parse(JSON.stringify(values)));
  assert.equal(getRegisteredClassName(fromValues.observers[0].observer.constructor), "AudEmitter");
  assert.equal(fromValues.observers[0].observer.eventPrefix, "ship_");

  // A newly added part gets the emitter's local start position before its first placement update.
  const host = await sof.BuildFromDNA("rifter2:minmatar:minmatar");
  const placement = [[1, 1, 1], [0, 0, 0, 1], [5, 6, 7]];
  assert.equal(await sof.BuildChild(host, "rifter:minmatar:minmatar", 7, ...placement), true);
  const first = host.effectChildren.find(child => child.GetPartTag() === 7);
  const emitter = first.observers[0].observer;
  assert.deepEqual(Array.from(emitter.position), [1, 2, 3]);
  assert.equal(emitter.eventPrefix, "ship_");
  assert.equal(emitter.scalingFactor, 1, "a disabled backend leaves the applied factor at its default");

  // Adding the next part must leave an existing emitter at its current position.
  emitter.position[1] = 123;
  assert.equal(await sof.BuildChild(host, "rifter:minmatar:minmatar", 8, ...placement), true);
  const second = host.effectChildren.find(child => child.GetPartTag() === 8);
  assert.deepEqual(Array.from(second.observers[0].observer.position), [1, 2, 3]);
  assert.equal(emitter.position[1], 123);
});

test("SOF separates requested and applied attenuation for new emitters", async t => {
  const { AudGameObjResource, AudManager, AudEmitter } = await import(audioTrinityConsumerEntry);
  const { CjsWwiseSoundEngineStub } = await import("../../../npm/dist/audio/CjsWwiseSoundEngineStub.js");
  const oldManager = AudGameObjResource.manager;
  const oldBackend = AudGameObjResource.backend;
  t.after(() => {
    AudGameObjResource.manager = oldManager;
    AudGameObjResource.backend = oldBackend;
  });
  const manager = AudGameObjResource.manager = new AudManager();
  const backend = AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  const data = createData();
  data.hull[0].soundEmitters = [hullSoundEmitter({
    name: "engine", prefix: "ship_", position: [1, 2, 3], rotation: [0, 0, 0, 1], attenuationScalingFactor: 300,
  })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = "rifter:minmatar:minmatar";
  const values = await sof.BuildValuesFromDNA(dna);
  const apply = t.mock.method(AudEmitter.prototype, "SetAttenuationScalingFactor");
  manager._state = "disabled";
  const disabled = (await sof.BuildObjectFromValues(values)).observers[0].observer;
  assert.equal(disabled.scalingFactor, 1);
  assert.equal(apply.mock.callCount(), 1);
  assert.deepEqual(apply.mock.calls[0].arguments, [300]);
  manager._state = "enabled";
  assert.equal(disabled.SetAttenuationScalingFactor(300), false, "still unregistered");
  assert.equal(disabled.scalingFactor, 1);

  const write = t.mock.method(backend, "SetScalingFactor", () => false);
  const rejected = (await sof.BuildObjectFromValues(values)).observers[0].observer;
  assert.equal(rejected.scalingFactor, 1);
  assert.deepEqual(write.mock.calls[0].arguments, [rejected.ID, 300]);
  write.mock.restore();
  const accepted = t.mock.method(backend, "SetScalingFactor");
  const host = await sof.BuildObjectFromValues(values);
  const parent = host.observers[0].observer;
  assert.equal(parent.scalingFactor, 300);
  assert.equal(values.observers[0].observer.scalingFactor, 300);
  assert.equal(accepted.mock.callCount(), 1);
  parent.SetPosition([0, 0, 1], [0, 1, 0], [4, 5, 6]);
  parent.UnregisterWwiseObject();
  parent.Wake();
  assert.deepEqual(accepted.mock.calls[1].arguments, [parent.ID, 300]);
  const init = t.mock.method(parent, "Initialize__WithParameters");
  assert.equal(await sof.BuildChild(host, dna, 7, [1, 1, 1], [0, 0, 0, 1], [5, 6, 7]), true);
  const part = host.effectChildren.find(child => child.GetPartTag() === 7);
  const nested = part.observers[0].observer;
  assert.equal(nested.scalingFactor, 300);
  assert.equal(accepted.mock.callCount(), 3);
  assert.deepEqual(accepted.mock.calls[2].arguments, [nested.ID, 300]);
  assert.equal(init.mock.callCount(), 0);
  assert.equal(host.observers[0].observer, parent);
  assert.deepEqual(Array.from(parent.position), [4, 5, 6]);

  // A loaded effect can reference the same observer. Only its owner issues the request.
  values.observers[0]._id = 9001;
  values.effectChildren.push({ _type: "EveChildContainer", observers: [{ _ref: 9001 }] });
  const shared = await sof.BuildObjectFromValues(values);
  assert.equal(shared.effectChildren.at(-1).observers[0], shared.observers[0]);
  assert.equal(accepted.mock.callCount(), 4);

  // AudGameObjResource_Blue.cpp:22 persists a loaded emitter's actual factor. Only the hull issues a request.
  manager._state = "disabled";
  const loadedData = createData();
  loadedData.hull[0].children = [hullChild({ redFilePath: "res:/audio.red" })];
  const loadedSof = new EveSOF();
  assert.equal(loadedSof.dataMgr.SetData(loadedData), true);
  await loadedSof.SetChildResourceResolver(() => ({
    _type: "EveChildContainer",
    observers: [{ _type: "TriObserverLocal", observer: { _type: "AudEmitter", name: "loaded", scalingFactor: 5 } }],
  }));
  const initialize = t.mock.method(AudEmitter.prototype, "Initialize__WithParameters");
  apply.mock.resetCalls();
  const stored = await loadedSof.BuildValuesFromDNA(dna);
  const loaded = await loadedSof.BuildObjectFromValues(JSON.parse(JSON.stringify(stored)));
  assert.equal(loaded.effectChildren[0].observers[0].observer.scalingFactor, 5);
  assert.equal(initialize.mock.callCount(), 0);
  assert.equal(apply.mock.callCount(), 0);
});

test("SOF builds load documents through resMan and diagnose failed resolution", async () => {
  // Without a configured resolver the build loads each document through resMan, as Carbon's EveSOF loads it
  // with BeResMan->LoadObject (EveSOF.cpp:2006, 2169); one resMan cannot load is skipped, as Carbon's null is.
  const data = createData();
  data.hull[0].children = [hullChild({ redFilePath: "res:/child.red", id: 3, translation: [1, 2, 3] })];
  data.hull[0].controllers = [hullController({ path: "res:/controller.red" })];
  data.hull[0].modelTranslationCurvePath = "res:/translation.red";
  const requests = installSofResMan(() => null).requests;
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const root = rootNode((await sof.BuildValues("rifter", "minmatar", "minmatar")));
  assert.deepEqual(requests.sort(), ["res:/child.red", "res:/controller.red", "res:/translation.red"]);
  assert.equal(root.children.length, 0);
  assert.equal(root.effectChildren.length, 0);
  assert.equal(root.controllers.length, 0);

  // A configured resolver that cannot resolve matches Carbon's logged
  // invalid-resource skip (EveSOF.cpp:1779-1783,2028-2031).
  const resolving = new EveSOF();
  assert.equal(resolving.dataMgr.SetData(data), true);
  (await resolving.SetChildResourceResolver(() => null));
  (await resolving.SetObjectResourceResolver(() => null));
  const resolved = rootNode((await resolving.BuildValues("rifter", "minmatar", "minmatar")));
  assert.equal(resolved.effectChildren.length, 0);
  assert.equal(resolved.controllers.length, 0);
  assert.deepEqual(
    (await resolving.GetBuildDiagnostics()).map(entry => entry.reason),
    ["not-resolved", "not-resolved", "not-resolved"],
  );
});

test("SOF resFileIndex registration wires the synchronous existence oracle", async () => {
  const sof = new EveSOF();
  (await assert.rejects(async () => (await sof.Register({ resFileIndex: 5 })), /resFileIndex/));
  const seen = [];
  (await sof.Register({ resFileIndex: path => { seen.push(path); return path.endsWith("_d.dds"); } }));
  // Built-in collections are accepted; richer tool-owned indexes adapt to a
  // predicate before they cross the SOF boundary.
  (await new EveSOF().Register({ resFileIndex: new Set(["res:/a.dds"]) }));
  (await new EveSOF().Register({ resFileIndex: new Map([["res:/a.dds", true]]) }));
  (await assert.rejects(async () => (await new EveSOF().Register({ resFileIndex: { Has: () => true } })), /resFileIndex/));
  (await new EveSOF().Register({ resFileIndex: null }));
  // A predicate reaches the resolver as given: a promise is refused rather than read as true, and only true exists.
  const promised = new EveSOF();
  (await promised.Register({ resFileIndex: async () => false }));
  assert.throws(() => promised._GetResourceExists()("res:/a.dds"), /synchronous/);
  const truthy = new EveSOF();
  (await truthy.Register({ resFileIndex: () => 1 }));
  assert.equal(truthy._GetResourceExists()("res:/a.dds"), false);
});

test("EveSOF.Create instantiates from the catalog object only", async () => {
  // The catalog is mandatory, and it is the object resMan builds from data.black: SOF never decodes bytes.
  (await assert.rejects(async () => (await EveSOF.Create()), /requires the sof catalog/));
  (await assert.rejects(async () => (await EveSOF.Create({})), /requires the sof catalog/));
  (await assert.rejects(async () => (await EveSOF.Create({ data: new Uint8Array([1, 2, 3, 4]) })), /not bytes: load data.black through resMan/));

  const makeData = () => {
    const data = createData();
    data.hull[0].opaqueAreas = [{
      name: "hull",
      index: 0,
      count: 1,
      areaType: 0,
      shader: "ship.fx",
      textures: [{ name: "DiffuseMap", resFilePath: "res:/x/ship_d.dds" }],
      parameters: [],
    }];
    data.faction[0].resPathInsert = "insert";
    data.generic.areaShaderLocation = "res:/effect";
    data.generic.areaShaders = [{
      shader: "ship.fx",
      parameters: [],
      defaultParameters: [],
      defaultTextures: [],
      doGenerateDepthArea: false,
      transparencyTextureName: "",
    }].map(genericShader);
    return data;
  };

  // No file list: existence asks the global BePaths, which, uncomposed, has
  // no file systems and truthfully answers "not here", so base paths emit.
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = message => warnings.push(String(message));
  let bare;
  try
  {
    bare = (await EveSOF.Create({ data: makeData() }));
  }
  finally
  {
    console.warn = originalWarn;
  }
  assert.equal(warnings.length, 0);
  const bareDocument = (await bare.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  assert.equal(findTextureResourcePath(bareDocument, "DiffuseMap"), "res:/x/ship_d.dds");

  // A plain (case-insensitive) file list is the whole existence oracle.
  const indexed = (await EveSOF.Create({
    data: makeData(),
    resFileIndex: ["RES:/X/INSERT/SHIP_INSERT_D.DDS"],
  }));
  const indexedDocument = (await indexed.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  assert.equal(findTextureResourcePath(indexedDocument, "DiffuseMap"), "res:/x/insert/ship_insert_d.dds");
});

test("resPathInsert existence goes through BePaths, as Carbon's FileExists does", async () => {
  // EveSOFDNA.cpp:11-14: FileExists asks BePaths. :944-1011: the faction's
  // insert applies when the DNA has no respathinsert clause, "none" suppresses
  // it, and an insert whose file is missing falls back to the base path.
  const makeData = factionInsert => {
    const data = createData();
    data.hull[0].opaqueAreas = [{
      name: "hull",
      index: 0,
      count: 1,
      areaType: 0,
      shader: "ship.fx",
      textures: [{ name: "DiffuseMap", resFilePath: "res:/x/ship_d.dds" }],
      parameters: [],
    }];
    data.faction[0].resPathInsert = factionInsert;
    data.generic.areaShaderLocation = "res:/effect";
    data.generic.areaShaders = [{
      shader: "ship.fx",
      parameters: [],
      defaultParameters: [],
      defaultTextures: [],
      doGenerateDepthArea: false,
      transparencyTextureName: "",
    }].map(genericShader);
    return data;
  };
  const files = new Set([ "res:/x/insert/ship_insert_d.dds", "res:/x/named/ship_named_d.dds" ]);
  const paths = { FileExists: path => files.has(path) };
  const diffuse = async (sof, dna) => findTextureResourcePath((await sof.BuildValuesFromDNA(dna)), "DiffuseMap");

  // A factory given its own paths service.
  const own = (await (await EveSOF.Create({ data: makeData("insert") })).Initialize({ paths }));
  assert.equal((await diffuse(own, "rifter:minmatar:minmatar")), "res:/x/insert/ship_insert_d.dds", "no clause: the faction's insert");
  assert.equal((await diffuse(own, "rifter:minmatar:minmatar:respathinsert?none")), "res:/x/ship_d.dds", "none suppresses it");
  assert.equal((await diffuse(own, "rifter:minmatar:minmatar:respathinsert?named")), "res:/x/named/ship_named_d.dds", "a named insert that exists applies");
  assert.equal((await diffuse(own, "rifter:minmatar:minmatar:respathinsert?missing")), "res:/x/ship_d.dds", "a missing insert falls back");

  // The default is the global BePaths: compose it with a file system.
  const fileSystem = new (class extends IBlueResFileSystem
  {
    static protocols = [ "res" ];
    static forms = [ BlueResFileSystemForm.BYTES ];
    FileExists(path) { return files.has(path); }
    IsDirectory() { return false; }
    GetDirectoryContents() {}
    async GetStreamFromPath() { return null; }
    ResolvePathW(path) { return path; }
  })();
  blue.paths.RegisterFileSystem(fileSystem);
  try
  {
    const global = (await EveSOF.Create({ data: makeData("insert") }));
    assert.equal((await diffuse(global, "rifter:minmatar:minmatar")), "res:/x/insert/ship_insert_d.dds", "global BePaths answers");
    assert.equal((await diffuse(global, "rifter:minmatar:minmatar:respathinsert?none")), "res:/x/ship_d.dds");
  }
  finally
  {
    blue.paths.UnregisterFileSystem(fileSystem);
  }

  // The temporary resFileIndex adapter still overrides paths.
  const adapted = (await (await EveSOF.Create({ data: makeData("insert"), resFileIndex: [] })).Initialize({ paths }));
  assert.equal((await diffuse(adapted, "rifter:minmatar:minmatar")), "res:/x/ship_d.dds", "resFileIndex overrides paths");
});

test("SOF stamps the injected buildTime on nested light data, and leaves hull lights to construction", async () => {
  // Carbon initializes m_lightData.startTime from GetCurrentTime() at build,
  // phase-offsetting noise flicker; the injected buildTime seam reproduces
  // that with a deterministic default of zero where SOF writes a light's data.
  // A hull light's startTime is in no exposure, so its constructor stamps it.
  const makeData = () => {
    const data = createData();
    data.hull[0].spriteSets = [spriteSet({
      name: "blinkers",
      visibilityGroup: "primary",
      skinned: false,
      items: [{
        name: "s1", groupIndex: -1, position: [1, 0, 0], blinkRate: 0.1, blinkPhase: 0,
        minScale: 1, maxScale: 1, falloff: 1, intensity: 1, color: [1, 1, 1, 1],
        light: { intensity: 2, outerScaleMultiplier: 2, innerScaleMultiplier: 1 },
      }],
    })];
    data.hull[0].lightSets = [lightSet({
      visibilityGroup: "primary",
      items: [{ name: "p1", type: 0, position: [0, 1, 0], radius: 5, brightness: 1, flags: 1 }],
    })];
    data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
    return data;
  };

  const findStartTimes = document => {
    const times = [];
    for (const node of valueModels(document))
    {
      if ("startTime" in node) times.push([node._type, node.startTime]);
      if (node.lightData && typeof node.lightData === "object" && "startTime" in node.lightData)
      {
        times.push([`${node._type}.lightData`, node.lightData.startTime]);
      }
    }
    return times;
  };

  const deterministic = new EveSOF();
  assert.equal(deterministic.dataMgr.SetData(makeData()), true);
  const zeroTimes = findStartTimes((await deterministic.BuildValuesFromDNA("rifter:minmatar:minmatar")));
  assert.equal(zeroTimes.some(([type]) => !type.endsWith(".lightData")), false, "hull lights carry no startTime");
  assert.ok(zeroTimes.every(([, value]) => value === 0));

  const clocked = (await new EveSOF().Register({ buildTime: 42.5 }));
  assert.equal(clocked.dataMgr.SetData(makeData()), true);
  const stamped = findStartTimes((await clocked.BuildValuesFromDNA("rifter:minmatar:minmatar")));
  assert.equal(stamped.length, zeroTimes.length);
  assert.ok(stamped.every(([, value]) => value === 42.5), JSON.stringify(stamped));
});

test("a faction's area materials, colors, and logos reach its FactionData", () => {
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData({
    hull: [hullRecord({ name: "rifter", opaqueAreas: [] })],
    race: [race({ name: "caldari" })],
    pattern: [],
    layout: [],
    generic: genericRecord({}),
    material: [
      material({
        name: "blue_darknavy_enamel",
        parameters: [
          { name: "DiffuseColor", value: [0.1, 0.2, 0.3, 1] },
          { name: "Gloss", value: [0.5, 0, 0, 0] },
        ],
      }),
    ],
    faction: [
      factionRecord({
        name: "caldarinavy",
        areaTypes: { Primary: { colorType: 4, material1: "blue_darknavy_enamel" } },
        colorSet: { Primary: [0.2, 0.3, 0.5, 1] },
        logoSet: { Primary: { textures: [{ name: "DecalAlbedoMap", resFilePath: "res:/logo_a.dds" }] } },
      }),
    ],
  }), true);

  const faction = EveSOFDataFaction.generateFactionData(manager.GetFactionData("caldarinavy"));
  assert.equal(faction.areaMaterials.materialNames.get("0:0"), "blue_darknavy_enamel");
  assert.equal(faction.areaMaterials.glowColor.get("0:GeneralGlowColor"), 4);
  // The colour set holds float32 colours.
  assert.deepEqual(faction.colorData.colors[0], [0.2, 0.3, 0.5, 1].map(Math.fround));
  assert.equal(
    faction.logoSetData.logos[0].textures.get("DecalAlbedoMap").resFilePath,
    "res:/logo_a.dds",
  );
});

test("mesh area parameters resolve faction materials into Mtl shader values", async () => {
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData({
    hull: [
      hullRecord({
        name: "rifter",
        geometryResFilePath: "res:/model/rifter.gr2",
        opaqueAreas: [
          Object.assign(new EveSOFDataHullArea(), { name: "area_hull", shader: "quadv5.fx", index: 0, count: 1, areaType: 0 }),
        ],
      }),
    ],
    faction: [
      factionRecord({ name: "minmatar", areaTypes: { Primary: { material1: "rust" } } }),
    ],
    race: [race({ name: "minmatar" })],
    material: [
      material({ name: "rust", parameters: [{ name: "DiffuseColor", value: [0.4, 0.2, 0.1, 1] }] }),
    ],
    generic: genericRecord({
      materialPrefixes: [{ str: "Mtl1" }, { str: "Mtl2" }],
      areaShaders: [{ shader: "quadv5.fx", parameters: [{ str: "Mtl1DiffuseColor" }] }],
    }),
  }), true);

  const document = (await sof.BuildValuesFromDNA("rifter:minmatar:minmatar"));
  const models = valueModels(document);
  const parameters = models
    .filter(node => node._type === "Tr2ConstantEffectParameter")
    .map(node => [node.name, node.value]);

  assert.ok(models.length > 0);
  assert.deepEqual(
    parameters.find(([name]) => name === "Mtl1DiffuseColor"),
    // The material record keeps Carbon's float Vector4.
    ["Mtl1DiffuseColor", [0.4, 0.2, 0.1, 1].map(Math.fround)],
  );
});

test("DNA visibility groups report what a faction turns on and off", async () => {
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData({
    hull: [
      hullRecord({
        name: "rifter",
        opaqueAreas: [],
        decalSets: [
          decalSet({ name: "standard", visibilityGroup: "primary", items: [] }),
          decalSet({ name: "holiday", visibilityGroup: "holiday_19", items: [] }),
        ],
        planeSets: [planeSet({ name: "glow", visibilityGroup: "police", items: [] })],
      }),
    ],
    faction: [
      factionRecord({
        name: "minmatar",
        visibilityGroupSet: { visibilityGroups: [{ str: "primary" }, { str: "unused" }] },
      }),
      factionRecord({ name: "police", visibilityGroupSet: { visibilityGroups: [{ str: "police" }] } }),
    ],
    race: [race({ name: "minmatar" })],
    material: [],
    pattern: [],
    layout: [],
    generic: genericRecord({}),
  }), true);

  const standard = (await sof.GetDnaVisibilityGroups("rifter:minmatar:minmatar"));
  assert.deepEqual(standard.declared, ["primary", "unused"]);
  assert.deepEqual(standard.authored, ["holiday_19", "police", "primary"]);
  assert.deepEqual(standard.visible, ["primary"]);
  assert.deepEqual(standard.hidden, ["holiday_19", "police"]);
  // Carbon's projected sets keep the visibility hash, not the authored set
  // name, so the report is keyed by collection and group.
  assert.deepEqual(
    standard.sets.map(set => [set.kind, set.visibilityGroup, set.visible]).sort(),
    [
      ["hullDecalSets", "holiday_19", false],
      ["hullDecalSets", "primary", true],
      ["planeSets", "police", false],
    ].sort(),
  );

  // The same hull under a faction that declares only "police" flips which sets build.
  const police = (await sof.GetDnaVisibilityGroups("rifter:police:minmatar"));
  assert.deepEqual(police.visible, ["police"]);
  assert.deepEqual(police.hidden, ["holiday_19", "primary"]);

  assert.equal((await sof.GetDnaVisibilityGroups("missing:minmatar:minmatar")), null);
});


test("typed EveSOFDataParameter subclasses flatten with Carbon's GetValue rules", async () => {
  const {
    EveSOFDataParameter,
    EveSOFDataParameterBool,
    EveSOFDataParameterColor,
    EveSOFDataParameterFloat,
    EveSOFDataParameterInt,
    EveSOFDataParameterVector2,
    EveSOFDataParameterVector3,
  } = await import("../../../npm/dist/sof/shared/index.js");

  const flatten = (Type, value) => {
    const parameter = new Type();
    parameter.name = "p";
    parameter.value = value;
    return Array.from(parameter.GetValue());
  };

  // Bool/Int/Float broadcast; Vector2 zero-pads z,w; Vector3 zero-pads w
  // (0, not 1); Color passes through (Carbon EveSOFData.cpp:85-102).
  assert.deepEqual(flatten(EveSOFDataParameterBool, true), [1, 1, 1, 1]);
  assert.deepEqual(flatten(EveSOFDataParameterBool, false), [0, 0, 0, 0]);
  assert.deepEqual(flatten(EveSOFDataParameterInt, 7), [7, 7, 7, 7]);
  assert.deepEqual(flatten(EveSOFDataParameterFloat, 2.5), [2.5, 2.5, 2.5, 2.5]);
  assert.deepEqual(flatten(EveSOFDataParameterVector2, [3, 4]), [3, 4, 0, 0]);
  assert.deepEqual(flatten(EveSOFDataParameterVector3, [3, 4, 5]), [3, 4, 5, 0]);
  assert.deepEqual(flatten(EveSOFDataParameterColor, [0.1, 0.2, 0.3, 0.4]),
    Array.from(new Float32Array([0.1, 0.2, 0.3, 0.4])));
  assert.deepEqual(flatten(EveSOFDataParameter, [1, 2, 3, 4]), [1, 2, 3, 4]);

  // Assign flows through the virtual GetValue, so a typed scalar lands as a
  // broadcast vec4 rather than a corrupt entry.
  const scalar = new EveSOFDataParameterFloat();
  scalar.name = "Intensity";
  scalar.value = 2;
  assert.deepEqual(scalar.Assign({}, "Pfx"), { PfxIntensity: [2, 2, 2, 2] });

  // Every subclass registers under its own class name for document hydration.
  for (const name of [
    "EveSOFDataParameterBool", "EveSOFDataParameterInt", "EveSOFDataParameterFloat",
    "EveSOFDataParameterVector2", "EveSOFDataParameterVector3", "EveSOFDataParameterColor",
  ])
  {
    assert.equal(typeof getRegisteredConstructor(name), "function", name);
  }
});


function childBoosterData() {
  const data = createData();
  data.hull[0].boundingSphere = [0, 0, 0, 4];
  data.hull[0].booster = hullBooster({
    alwaysOn: false,
    hasTrails: false,
    driveName: "",
    effectPath: "",
    items: [{
      transform: [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        1, 2, 3, 1,
      ],
      functionality: [0, 1, 1, 1],
      hasTrail: false,
      atlasIndex0: 6,
      atlasIndex1: 7,
      lightScale: 1.25,
    }],
  });
  const shape = (speed, color) => ({
    noiseFunction: 1,
    noiseSpeed: speed,
    noiseAmplitureStart: [1, 2, 3, 4],
    noiseAmplitureEnd: [5, 6, 7, 8],
    noiseFrequency: [9, 10, 11, 12],
    color,
  });
  data.race[0].booster = raceBooster({
    scale: [1, 1, 1, 1],
    glowScale: 2,
    glowColor: [0.1, 0.2, 0.3, 0.4],
    warpGlowColor: [0.5, 0.6, 0.7, 0.8],
    symHaloScale: 3,
    haloScaleX: 4,
    haloScaleY: 5,
    haloColor: [0.2, 0.3, 0.4, 0.5],
    trailColor: [0, 0, 0, 0],
    trailSize: [0, 0, 0, 0],
    shape0: shape(1, [1, 0, 0, 1]),
    shape1: shape(2, [0, 1, 0, 1]),
    warpShape0: shape(3, [0, 0, 1, 1]),
    warpShape1: shape(4, [1, 1, 0, 1]),
    shapeAtlasResPath: "res:/booster/shape.dds",
    gradient0ResPath: "res:/booster/g0.dds",
    gradient1ResPath: "res:/booster/g1.dds",
    shapeAtlasHeight: 8,
    shapeAtlasCount: 16,
    lightOffset: 1,
    lightRadius: 2,
    lightWarpRadius: 3,
    lightFlickerAmplitude: 0.5,
    lightFlickerFrequency: 4,
    lightColor: [1, 0, 0, 1],
    lightWarpColor: [0, 0, 1, 1],
  });
  return data;
}

test("SOF root boosters draw a light and flare per item and reuse the sprites on load", async () => {
  const data = childBoosterData();
  const item = data.hull[0].booster.items[0];
  data.hull[0].booster.items = [item, { ...item }];
  data.hull[0].children = [hullChild({ redFilePath: "res:/root-effect.red" })];
  const { requests } = installSofResMan(() => documentObject({ _type: "EveChildContainer" }));
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  random.crtSrand(1);
  const draws = Array.from({ length: 5 }, () => random.triFloatRandom01());
  random.crtSrand(1);
  const values = await sof.BuildValuesFromDNA("rifter:minmatar:minmatar");
  assert.deepEqual(requests, ["res:/root-effect.red"]);
  const host = await sof.BuildObjectFromValues(values);
  assert.equal(random.triFloatRandom01(), draws[4]);
  for (const set of [values.boosters, host.boosters]) {
    assert.equal(set.glows.sprites.length, 6);
    for (let i = 0; i < 2; i++) {
      assert.equal(set._singleBoosters[i].lightPhase, 128 * draws[i * 2]);
      assert.ok(Math.abs(set.glows.sprites[3 * i].blinkRate - 0.7 * draws[i * 2 + 1]) < 1e-7);
    }
  }
});

test("SOF child booster draws run once in light, wave, flare order", async () => {
  const data = childBoosterData();
  const item = data.hull[0].booster.items[0];
  data.hull[0].booster.items = Array.from({ length: 6 }, () => ({ ...item }));
  data.hull[0].children = [hullChild({ redFilePath: "res:/late-effect.red" })];
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const host = await sof.BuildFromDNA("rifter2:minmatar:minmatar");
  const placement = [[1, 1, 1], [0, 0, 0, 1], [5, 6, 7]];
  random.crtSrand(1);
  const draws = Array.from({ length: 19 }, () => random.triFloatRandom01());
  const dna = "rifter:minmatar:minmatar";
  const source = host.GetValues();
  // SetupEffects follows SetupChildBoosters. A document miss there must not draw phases twice.
  const { requests } = installSofResMan(() => documentObject({ _type: "EveChildContainer" }));
  random.crtSrand(1);
  const values = await sof.BuildChildValues(source, dna, 5, ...placement);
  assert.equal(random.triFloatRandom01(), draws[18]);
  assert.deepEqual(requests, ["res:/late-effect.red"]);
  const prepared = values.effectChildren.find(child => child.name === "rifter");
  const glow = prepared.objects.find(child => child.name === "Boosters").glows;
  assert.equal(glow.sprites.length, 18);
  random.crtSrand(1);
  assert.equal(await sof.BuildChild(host, dna, 5, ...placement), true);
  const container = host.effectChildren.find(child => child.GetPartTag() === 5);
  const set = container.objects.find(child => child.name === "Boosters");
  assert.equal(set._singleBoosters.length, 6);
  for (let i = 0; i < 6; i++) {
    const row = set._singleBoosters[i];
    assert.equal(row.lightPhase, 128 * draws[3 * i]);
    assert.equal(row.wavePhase, draws[3 * i + 1]);
    assert.ok(Math.abs(set.glows.sprites[3 * i].blinkRate - draws[3 * i + 2] * 0.7) < 1e-7);
  }
  assert.equal(set.glows.sprites.length, 18);
  assert.equal(random.triFloatRandom01(), draws[18]);
  const BoosterSet = getRegisteredConstructor("EveChildBoosterSet");
  const bare = new BoosterSet();
  random.crtSrand(1);
  bare.Add(item.transform, 0, 0);
  assert.equal(random.triFloatRandom01(), draws[2]);
});

test("BuildChildValues emits the child booster set into the placement container", async () => {
  const data = childBoosterData();

  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const owner = {
    _type: "EveSpaceObject2",
    kind: "EveSpaceObject2",
    effectChildren: [],
    locatorSets: [],
    boundingSphereCenter: [0, 0, 0],
    boundingSphereRadius: 0,
    shapeEllipsoidCenter: [0, 0, 0],
    shapeEllipsoidRadius: [0, 0, 0],
  };
  const composed = (await sof.BuildChildValues(owner, "rifter:minmatar:minmatar", 5, [1, 1, 1], [0, 0, 0, 1], [0, 0, 0]));
  const container = composed.effectChildren.find(child => child._type === "EveChildContainer");
  assert.ok(container, "hasBoosters forces the placement container");
  const boosterSet = container.objects.find(child => child._type === "EveChildBoosterSet");
  assert.ok(boosterSet, "the child booster set lands in the placement container");
  assert.equal(boosterSet.name, "Boosters");
  // Empty per-hull overrides fall back to the EveChildBoosterSet defaults.
  assert.equal(boosterSet.driveName, "ThrustMain");
  assert.equal(boosterSet.effect.effectFilePath,
    "res:/Graphics/Effect/Managed/Space/Booster/ChildBoosterVolumetric.fx");
  assert.equal(boosterSet.effectFar.effectFilePath,
    "res:/Graphics/Effect/Managed/Space/Booster/ChildBoosterVolumetric.fx");
  assert.equal(boosterSet.glowScale, 2);
  assert.equal(boosterSet.lightRadius, 2);
  assert.equal(boosterSet._singleBoosters.length, 1);
  assert.equal(boosterSet._singleBoosters[0]._type, "EveChildBoosterSet::SingleBoosterData");
  assert.deepEqual(boosterSet._singleBoosters[0].transform.slice(12, 15), [1, 2, 3]);
  assert.equal(boosterSet._singleBoosters[0].atlasIndex0, 6);
  assert.ok(boosterSet.glows, "one glow sprite set rides along");
});

// A .black record stores only the fields that differ from the class default,
// so an absent colour type is the constructor's value (EveSOFData.cpp:32,
// 356-357), not 0 (Primary). Falling back to Primary gave every hull area the
// faction's Primary colour as its glow - an ordinary colour, not the HDR one.
test("absent glow and heat colour types project to Carbon's defaults: Hull, Booster, Reactor", () => {
  const data = createData();
  data.faction = [
    factionRecord({ name: "gallentebase", areaTypes: { Primary: { material1: "rust" }, Glass: { colorType: 13 } } }),
  ];
  data.race = [race({ name: "gallente" })];
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);

  const faction = EveSOFDataFaction.generateFactionData(manager.GetFactionData("gallentebase")).areaMaterials.glowColor;
  assert.equal(faction.get("0:GeneralGlowColor"), 12, "primary area without colorType glows Hull");
  assert.equal(faction.get("1:GeneralGlowColor"), 13, "an authored colorType is kept");

  const raceGlow = manager.GetRaceData("gallente").areaMaterials.glowColor;
  assert.equal(raceGlow.get("0:GeneralHeatGlowColor"), 16, "primary heat defaults to Booster");
  assert.equal(raceGlow.get("3:GeneralHeatGlowColor"), 14, "reactor heat defaults to Reactor");
});

// EveSOFDataHull defaults m_castShadow to true (EveSOFData.cpp:347). A hull
// record without the field casts shadows; only an authored false turns it off.
test("a hull that leaves castShadow out casts shadows, as Carbon's default", () => {
  const data = createData();
  data.hull = [hullRecord({ name: "defaulted", opaqueAreas: [] }), hullRecord({ name: "authored", castShadow: false, opaqueAreas: [] })];
  data.faction = [factionRecord({ name: "minmatar" })];
  const manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);

  const defaulted = new EveSOFDNA();
  defaulted.Setup("defaulted:minmatar:minmatar", manager);
  assert.equal(defaulted.CastShadow(), true);

  const authored = new EveSOFDNA();
  authored.Setup("authored:minmatar:minmatar", manager);
  assert.equal(authored.CastShadow(), false);
});

test("SOF makes a banner set on a visible item even with no offsets, as Carbon does", async () => {
  const data = createData();
  data.hull[0].banners = [banner({ usage: EveSOFDataHullBanner.Usage.HORIZONTAL_BANNER, visibilityGroup: "primary" })];
  data.hull[0].bannerSets = [bannerSet({ visibilityGroup: "primary", banners: [{ usage: 3 }] })];
  data.faction[0].visibilityGroupSet = factionVisibilityGroupSet({ visibilityGroups: [{ str: "primary" }] });
  data.generic.bannerShader = genericShader({ shader: "res:/banner.fx", defaultParameters: [], defaultTextures: [] });
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(data), true);
  const dna = new EveSOFDNA();
  dna.Setup("rifter:minmatar:minmatar", sof.dataMgr);
  const fields = { attachments: [], externalParameters: [] };
  // The set is made on the first visible item, before its offsets (EveSOF.cpp:1607-1610, :1767-1770).
  sof.SetupBanners(fields, dna, []);
  sof.SetupBannerSets(fields, dna, []);
  assert.deepEqual(fields.attachments.map(set => [ set._type, set.banners.length, set.lights.length ]),
    [ [ "EveBannerSet", 0, 0 ], [ "EveBannerSet", 0, 0 ] ]);
  assert.equal(fields.externalParameters.length, 2);
});
