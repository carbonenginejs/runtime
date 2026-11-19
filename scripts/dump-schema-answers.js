#!/usr/bin/env node
// D2, the schema answers: what CjsSchema's read statics answer for every registered class, as JSON, for a
// before/after comparison (graph-plan row 5d). It pairs with scripts/dump-decorator-metadata.js, which writes
// getSchema itself, and loads classes as that script does. Compare two dumps with scripts/compare-class-dumps.js.
//
// Usage: node scripts/dump-schema-answers.js <out.json>
// Reads npm/dist, or the build named by CJS_DIST (test/support/allDistClasses.js), so hold BUILD.lock for npm/dist.
// Per class: getField for each getSchema field name, getMethod for each getSchema method name, the names
// getDictionaryDeclarations selects, the getExposedDeclarations levels by name, getClassName and its getConstructor
// round trip, getCapabilities and getDefaults. Then the getSettings list, in definition order.
import { writeFileSync } from "node:fs";
import { ImportAllDistModules, ImportDist } from "../test/support/allDistClasses.js";
import { ToJson, Attempt } from "./lib/dump-json.js";

const out = process.argv[2];
if (!out)
{
  console.error("Usage: node scripts/dump-schema-answers.js <out.json>");
  process.exit(2);
}

// getDefaults constructs each class once. A few constructors read the clock (BlueOS's start and actual time, so a
// light's startTime and Tr2CurveRandomAxisRotation's seed-zero rotations) or Math.random, so these are fixed for the
// dump; and a few start GPU work that rejects with no device, which is counted and ignored.
let seed = 1;
Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
Date.now = () => 1767225600000;
performance.now = () => 0;
let rejections = 0;
process.on("unhandledRejection", () => rejections++);

const modules = await ImportAllDistModules();
const { CjsSchema } = await ImportDist("blue/schema/CjsSchema.js");
const { getClassRegistrations } = await ImportDist("global/blueexposure/registry.js");

/** Functions by registered name, else by JS name. */
function replace(value)
{
  if (typeof value !== "function") return undefined;
  return "<fn " + (Attempt(() => CjsSchema.getClassName(value)) ?? value.name ?? "?") + ">";
}

const json = value => ToJson(value, replace);
const names = list => list.map(item => item.name);

const classes = {};
for (const { name, type } of getClassRegistrations().sort((a, b) => a.name < b.name ? -1 : 1))
{
  classes[name] = Attempt(() =>
  {
    const schema = CjsSchema.getSchema(type);
    const className = CjsSchema.getClassName(type);
    return {
      className,
      roundTrip: Attempt(() => CjsSchema.getConstructor(className) === type),
      fields: Object.fromEntries(schema.fields.map(f => [ f.name, json(Attempt(() => CjsSchema.getField(type, f.name))) ])),
      methods: Object.fromEntries((schema.methods ?? []).map(m => [ m.name, json(Attempt(() => CjsSchema.getMethod(type, m.name))) ])),
      dictionary: Attempt(() => names(CjsSchema.getDictionaryDeclarations(type).fields)),
      exposed: Attempt(() => CjsSchema.getExposedDeclarations(type).map(level =>
        ({ type: json(level.type), members: names(level.members), properties: names(level.properties) }))),
      capabilities: json(Attempt(() => CjsSchema.getCapabilities(type))),
      defaults: json(Attempt(() => CjsSchema.getDefaults(type)))
    };
  });
}

const settings = CjsSchema.getSettings().map(s =>
  json({ owner: s.owner, name: s.name, key: s.key, applies: s.applies, enum: s.enum, values: s.values, carbon: s.carbon, category: s.category }));
writeFileSync(out, JSON.stringify({ modules, classes, settings }, null, 1));
await new Promise(resolve => setTimeout(resolve, 0));
console.log("modules", modules, "classes", Object.keys(classes).length, "settings", settings.length, "ignored rejections", rejections);
process.exit(0);
