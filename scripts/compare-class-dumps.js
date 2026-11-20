#!/usr/bin/env node
// Compares two class dumps (scripts/dump-class-info.js or scripts/dump-schema-answers.js) and lists every path
// that differs. Exits 0 when they are equal after the normalisations below, 1 when they differ.
//
// Usage: node scripts/compare-class-dumps.js <before.json> <after.json> [--max N]
//
// NORMALISATIONS is the written list of what a step may change and still pass. Each entry names the graph-plan row
// 5d clause that allows it and is applied to both dumps before they are compared. Add one only with its clause,
// in the commit whose change needs it.
import { readFileSync } from "node:fs";

/**
 * @typedef {object} Normalisation
 * @property {string} name What it removes or rewrites.
 * @property {string} clause The 5d row clause that allows it.
 * @property {(dump: object) => void} apply Rewrites one dump in place.
 */

/**
 * Removes one member from a class's record or answers: its row, its name in name lists, its [owner, name, origin]
 * entry, and the edit and exposure facts its row gives it in `fields`.
 *
 * @param {object} record One class in a dump.
 * @param {string} name The member.
 * @returns {object} The record without the member.
 */
function withoutMember(record, name)
{
  if (Array.isArray(record))
  {
    return record
      .filter(item => item !== name && !(item && item.name === name && !Array.isArray(item)) && !(Array.isArray(item) && item[1] === name))
      .map(item => withoutMember(item, name));
  }
  if (record === null || typeof record !== "object") return record;

  const result = {};
  for (const key of Object.keys(record)) result[key] = withoutMember(record[key], name);
  if (result.fields && result.fields[name])
  {
    delete result.fields[name].edit;
    delete result.fields[name].exposure;
  }
  return result;
}

/** @type {Normalisation[]} */
const NORMALISATIONS = [
  {
    name: "boneMatrix rows on EveBannerLight, EveHazeSetLight, EvePlaneLight and EveSpriteLight",
    clause: "R7 (C2): members the SOF light FromSOF sets get a meta row before the caller moves to the graph",
    apply(dump)
    {
      for (const className of [ "EveBannerLight", "EveHazeSetLight", "EvePlaneLight", "EveSpriteLight" ])
      {
        if (dump.classes[className]) dump.classes[className] = withoutMember(dump.classes[className], "boneMatrix");
      }
    }
  },
  {
    name: "the facts C7 adds to ClassInfo: settings, ui, interface and unused on the record; enumType on every row and item row; macro and numOptional on pyMethodTable entries; type, signed and length on declared.layout fields",
    clause: "5d row (C7, bridge B1): ClassInfo holds every fact the schema record held",
    apply(dump)
    {
      const withoutEnumType = row =>
      {
        if (row === null || typeof row !== "object" || Array.isArray(row)) return;
        delete row.enumType;
        withoutEnumType(row.item);
      };
      for (const record of Object.values(dump.classes ?? {}))
      {
        if (record === null || typeof record !== "object" || !Array.isArray(record.memberTable)) continue;
        for (const key of [ "settings", "ui", "interface", "unused" ]) delete record[key];
        for (const row of record.memberTable) withoutEnumType(row);
        for (const method of record.pyMethodTable ?? [])
        {
          delete method.macro;
          delete method.numOptional;
        }
        for (const field of record.layout?.fields ?? [])
        {
          delete field.type;
          delete field.signed;
          delete field.length;
        }
      }
    }
  },
  {
    name: "the type facts C7b writes on a row and its item row: iid Color, Rotation, Matrix (Carbon's) and Path and Expression (ours; the lead's ruling for Expression) read as null; VARTYPE RAWSTRUCT 107, VALUES 108 and VALUESMAP 109 (ours) read as INVALID",
    clause: "graph-plan § 2.2, \"A type writes its row\": a VARTYPE (ours from 100), iid (Carbon's Color, Rotation, Matrix, the class; ours Path and Expression, the lead's ruling for Expression; or null) and length (C7b)",
    apply(dump)
    {
      const iids = new Set([ "Color", "Rotation", "Matrix", "Path", "Expression" ]), ours = new Set([ 107, 108, 109 ]);
      const normalise = row =>
      {
        if (row === null || typeof row !== "object" || Array.isArray(row)) return;
        if (iids.has(row.iid)) row.iid = null;
        if (ours.has(row.type)) row.type = 0;
        normalise(row.item);
      };
      for (const record of Object.values(dump.classes ?? {}))
      {
        if (record !== null && typeof record === "object" && Array.isArray(record.memberTable)) record.memberTable.forEach(normalise);
      }
    }
  },
  {
    name: "getProperty and setProperty on the 103 BLUE MAP_ATTRIBUTE rows over a JavaScript accessor read as null (C8a0)",
    clause: "Carbon's MAP_ATTRIBUTE writes its row through MAP_MEMBER, whose getter and setter are nullptr (BlueExposureMacros.h:142-155); only MAP_PROPERTY* rows hold accessors",
    apply(dump)
    {
      const rows = {
        AudUIPlayer: "eventSenderCallback",
        Tr2FloatParameter: "value",
        Tr2SkinnedObject: "highDetailModel lowDetailModel mediumDetailModel",
        TriMatrix: "_11 _12 _13 _14 _21 _22 _23 _24 _31 _32 _33 _34 _41 _42 _43 _44",
        EveChildExplosion: "generatedLocalExplosions",
        Tr2PointLight: "flags position rotation boneIndex radius innerRadius color brightness noiseAmplitude noiseFrequency noiseOctaves castsShadows isVolumetric",
        Tr2SpotLight: "flags position rotation boneIndex radius innerRadius innerAngle outerAngle color brightness noiseAmplitude noiseFrequency noiseOctaves castsShadows isVolumetric",
        Tr2TexturedPointLight: "flags position rotation boneIndex radius innerRadius color brightness noiseAmplitude noiseFrequency noiseOctaves texturePath castsShadows isVolumetric",
        Tr2FactionLight: "flags position rotation boneIndex radius innerRadius brightness innerAngle outerAngle noiseAmplitude noiseFrequency noiseOctaves castsShadows isVolumetric",
        EveSmartLightAttributeModifierExpressionBucket: "currentValue",
        EveSmartLightPointLight: "flags radius innerRadius brightness",
        EveSmartLightSpotLight: "innerAngle outerAngle",
        EveSmartLightMesh: "castShadows",
        Tr2DynamicBinding: "destination source",
        TriStepRenderLineGraph: "scaleChangeCallback",
        Tr2PresentParameters: "backBufferWidth backBufferHeight",
        Tr2FontMeasurer: "asc des",
        Tr2MainWindow: "onKeyDown onKeyUp onChar onMouseDown onMouseUp onMouseMove onMouseWheel onClose onFocusChange onWindowStateChange"
      };
      // A row is printed wherever a table lists it; the row's owner names its class.
      const visit = value =>
      {
        if (value === null || typeof value !== "object") return;
        if (Array.isArray(value)) { value.forEach(visit); return; }
        const owner = typeof value.owner === "string" ? value.owner.replace(/^<ClassInfo (.*)>$/u, "$1") : null;
        if (value.origin === "BLUE" && owner && rows[owner]?.split(" ").includes(value.name) && "getProperty" in value)
        {
          value.getProperty = null;
          value.setProperty = null;
        }
        for (const item of Object.values(value)) visit(item);
      };
      visit(dump.classes ?? {});
    }
  },
  {
    name: "declared.layout fields hold Carbon's m_dataType code in dataType and the schema type name in typeName; the name is moved back to dataType",
    clause: "5d layout: BlueStructureDefinition::m_dataType is a Be::BlueStructureDataType (blueexposure/include/IBlueStructureList.h:119, codes at :49-110), which YamlWriter writes (blue/src/YamlWriter.cpp:465)",
    apply(dump)
    {
      for (const record of Object.values(dump.classes ?? {}))
      {
        for (const field of record?.layout?.fields ?? [])
        {
          if (!Object.hasOwn(field, "typeName")) continue;
          field.dataType = field.typeName;
          delete field.typeName;
        }
      }
    }
  },
  {
    name: "be.method becomes Carbon's MAP_METHOD* bag rows on BlueClasses, BlueResMan, MotherLode, BlueOS and BluePaths (33 pyMethodTable entries and their methods' exposure), a @carbon JSDoc tag (the carbon.method stamp goes) or nothing on our own methods; BluePaths' cacheFileExistance is a bag row, so the view also lists _cacheFileExistance under fields and defaults",
    clause: "5d C13 (ruling R13, 5d-c14-prep.md Q2): a Blue-exposed method is a bag row (BlueClasses_Blue.cpp:314-437, BlueResMan_Blue.cpp:236-356, MotherLode_Blue.cpp:45-125, BlueOS_Blue.cpp:474, BluePaths_Blue.cpp:28-192); an unexposed Carbon method is a @carbon tag",
    apply(dump)
    {
      const rows = {
        BlueClasses: "GetClassTypes CreateInstance LiveCount LockCount GetWrapperList ProcessAllPendingDeletes Copy Find GetTypeInfo GetPersistedClassesReport",
        BlueResMan: "GetResource GetResourceW LoadObject SaveObject Wait WaitUrgent SetUrgentResourceLoads RegisterResourceConstructor UnregisterResourceConstructor",
        MotherLode: "GetKeys GetValues GetSize Insert Lookup Clear ClearCached Delete",
        BlueOS: "PumpOS",
        BluePaths: "IsDirectory FileExists FileExistsLocally UnregisterFileSystem IsFileSystemRegistered"
      };
      const tagged = {
        BlueResMan: "SaveObjectW ReserveBackgroundLoadMemory ReleaseBackgroundLoadMemory",
        BlueList: "GetSize Clear Replace GetInfo Insert Append Remove GetAt FindKey Swap Move Sort SetNotify GetAllItems AssignFrom AssignTo",
        IRoot: "ClassType QueryInterface Lock Unlock GetFlags GetRefCount GetRootObject _FinalDelete",
        CjsOverlay2D: "OnTick",
        TnyOutlineHelper: "Validate Execute"
      };
      for (const [ className, keys ] of Object.entries(rows))
      {
        const record = dump.classes?.[className];
        if (!record) continue;
        const names = new Set(keys.split(" "));
        // D1: the row's pyMethodTable entry. D2: the method's exposure, and what the row replaces of its inherited
        // declaration (ProcessAllPendingDeletes' abstract status from IBlueClasses).
        if (Array.isArray(record.pyMethodTable)) record.pyMethodTable = record.pyMethodTable.filter(entry => !names.has(entry.key));
        for (const key of names)
        {
          const method = record.methods?.[key];
          if (!method) continue;
          delete method.exposure;
          if (method.impl) delete method.impl.abstract;
        }
      }
      for (const [ className, keys ] of Object.entries(tagged))
      {
        const methods = dump.classes?.[className]?.methods;
        if (!methods) continue;
        for (const key of keys.split(" "))
        {
          if (!methods[key]) continue;
          delete methods[key].carbon;
          if (Object.keys(methods[key]).every(name => name === "name")) delete methods[key];
        }
      }
      const paths = dump.classes?.BluePaths;
      if (paths?.fields) delete paths.fields._cacheFileExistance;
      if (paths?.defaults) delete paths.defaults._cacheFileExistance;
    }
  },
  {
    name: "the count of dist modules imported",
    clause: "C4b: the old graph formats (CjsGraphFormat, graph/core, CjsBlueGraph, graphbinary) are deleted; they held no class records",
    apply(dump)
    {
      delete dump.modules;
    }
  }
];

const [ beforePath, afterPath ] = process.argv.slice(2).filter(arg => !arg.startsWith("--"));
const maxIndex = process.argv.indexOf("--max");
const max = maxIndex >= 0 ? Number(process.argv[maxIndex + 1]) : 200;
if (!beforePath || !afterPath)
{
  console.error("Usage: node scripts/compare-class-dumps.js <before.json> <after.json> [--max N]");
  process.exit(2);
}

const before = JSON.parse(readFileSync(beforePath, "utf8"));
const after = JSON.parse(readFileSync(afterPath, "utf8"));
for (const normalisation of NORMALISATIONS)
{
  normalisation.apply(before);
  normalisation.apply(after);
  console.log("normalised:", normalisation.name, "-", normalisation.clause);
}

const differences = [];

/** Collects the paths at which two JSON values differ. */
function diff(a, b, path)
{
  if (a === b) return;
  const objects = a !== null && b !== null && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b);
  if (!objects)
  {
    differences.push(path + ": " + JSON.stringify(a)?.slice(0, 120) + " -> " + JSON.stringify(b)?.slice(0, 120));
    return;
  }
  if (Array.isArray(a) && a.length !== b.length) differences.push(path + ": length " + a.length + " -> " + b.length);
  for (const key of new Set([ ...Object.keys(a), ...Object.keys(b) ]))
  {
    if (!(key in b)) differences.push(path + "." + key + ": removed");
    else if (!(key in a)) differences.push(path + "." + key + ": added");
    else diff(a[key], b[key], path + "." + key);
  }
}

diff(before, after, "$");
for (const line of differences.slice(0, max)) console.log(line);
if (differences.length > max) console.log("... and", differences.length - max, "more");
console.log(differences.length ? "DIFFER: " + differences.length + " paths" : "EQUAL");
process.exit(differences.length ? 1 : 0);
