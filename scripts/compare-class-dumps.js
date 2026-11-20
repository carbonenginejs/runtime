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

/** @type {Normalisation[]} */
const NORMALISATIONS = [
  {
    name: "hiddenInherited leaves the record; the view of EveSOFDataHullLightSetTexturedPointLight, EveSOFDataHullExtensionBucket, EveChildInstanceMeshRenderer and EveSmartLightMesh regains the members their hideInherited lists hid (fields and defaults), and their exposed level lists its members in the bag's order",
    clause: "5d row, deleted: meta.hideInherited (C14, ruling R12): each class's exposure ends without EXPOSURE_CHAINTO (EveSOFData_Blue.cpp:1080-1095, EveSOFData_Blue2.cpp:312-319, EveChildInstanceMeshRenderer_Blue.cpp:18-50, EveSmartLightMesh_Blue.cpp:10-46), so the hidden members were never in its record; the view merges along extends until step 8b",
    apply(dump)
    {
      const hidden = {
        EveSOFDataHullLightSetTexturedPointLight: "lightColor",
        EveSOFDataHullExtensionBucket: "distributionConditions extendsBoundingSphere extendsShieldEllipsoid isShared isInstanced enabled distribution descriptor locatorSetName offset",
        EveChildInstanceMeshRenderer: "translation scaling rotation localTransform worldTransform staticTransform useSRT useStaticRotation useStaticScale reflectionMode transformModifiers castShadow decals animationUpdater attachments lights lowestLodVisible sortValueOffset sortValueScale currentInstanceScreenSize updateAnimation origin instanceTransforms sofDna sofParentHullName sofLocatorSetName sofLocatorIndex"
      };
      hidden.EveSmartLightMesh = hidden.EveChildInstanceMeshRenderer + " partTag distribution";
      for (const record of Object.values(dump.classes ?? {})) if (record && typeof record === "object") delete record.hiddenInherited;
      for (const [ className, keys ] of Object.entries(hidden))
      {
        const record = dump.classes?.[className];
        if (!record) continue;
        for (const key of keys.split(" "))
        {
          if (record.fields) delete record.fields[key];
          if (record.defaults) delete record.defaults[key];
        }
        for (const level of Array.isArray(record.exposed) ? record.exposed : []) for (const list of [ "members", "properties" ]) level[list]?.sort();
      }
    }
  },
  {
    name: "meta.invalidates becomes an @invalidates JSDoc tag: impl.invalidates leaves the methods of Tr2SkinnedModel, Tr2RuntimeInstanceData, EveDistanceField, EveSpaceObjectDecal and EveEllipseSet, and a method entry left with only its name goes",
    clause: "5d row, deleted: meta.invalidates/meta.note (to JSDoc) (C14)",
    apply(dump)
    {
      for (const record of Object.values(dump.classes ?? {}))
      {
        if (!record?.methods || typeof record.methods !== "object") continue;
        for (const [ key, method ] of Object.entries(record.methods))
        {
          if (!method?.impl || !("invalidates" in method.impl)) continue;
          delete method.impl.invalidates;
          if (!Object.keys(method.impl).length) delete method.impl;
          if (Object.keys(method).every(name => name === "name")) delete record.methods[key];
        }
      }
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
