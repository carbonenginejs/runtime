import assert from "node:assert/strict";
import { test } from "node:test";
import { GraphMemberFlags, GraphOperation, VARTYPE } from "../../npm/dist/global/graph/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { blue } from "../../npm/dist/blue/index.js";
import { CjsGraph } from "../../npm/dist/global/graph/index.js";
import { getClassRegistrations } from "../../npm/dist/global/blueexposure/registry.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";

await ImportAllDistModules();

// What the readers read: each class's ClassInfo record (its persisted VarEntry rows).
const { ClassInfo } = await import("../../npm/dist/global/blueexposure/ClassInfo.js");
const { CjsSchema } = await import("../../npm/dist/blue/schema/CjsSchema.js");
const { declaredMemberType, declaredTypes } = (await import("../../npm/dist/global/blueexposure/VarEntry.js")).VarEntry;
const { IRootReaderBase } = await import("../../npm/dist/blue/format/IRootReaderBase.js");

/** The row a reader finds under each name: the nearest class's that is persisted or runtime-only. */
function persisted(type)
{
  const byName = Object.create(null);
  for (const member of CjsGraph.getClassInfo(type).compiled.members)
  {
    if ((member.flags & (EDITFLAGS.PERSIST | GraphMemberFlags.RUNTIMEONLY)) !== 0 && !Object.hasOwn(byName, member.name)) byName[member.name] = member;
  }
  return byName;
}

test("a persisted member the graph compiled is the readers' own row, not a copy", () =>
{
  const copies = [];
  let shared = 0;

  for (const { name, type } of getClassRegistrations())
  {
    const members = persisted(type);

    for (const [ member, entry ] of ClassInfo.exposeToBlue(type).entries)
    {
      if (members[member] === entry) shared++;
      else copies.push(`${name}.${member}`);
    }
  }

  assert.ok(shared > 4000, `shared ${shared}`);
  assert.deepEqual(copies.slice(0, 40), [], `${copies.length} are copies`);
});

test("a class defines its own rows only, and the chain walk gives the readers' flattened list", () =>
{
  const differences = [];
  let own = 0, inherited = 0;

  for (const { name, type } of getClassRegistrations())
  {
    const info = CjsGraph.getClassInfo(type);
    for (const row of info.compiled.ownMembers)
    {
      if (row.owner === info) own++;
      else differences.push(`${name}.${row.name}: defined by ${name}, owned by ${row.owner.classId}`);
    }

    // Each name once, the nearest class first: the readers' own selection.
    const names = [ ...new Set(info.compiled.members.map(member => member.name)) ];
    inherited += names.length - new Set(info.compiled.ownMembers.map(row => row.name)).size;
  }

  assert.ok(own > 4000, `own ${own}`);
  assert.ok(inherited > 1000, `inherited ${inherited}`);
  assert.deepEqual(differences.slice(0, 40), [], `${differences.length} differ`);
});

test("a name a class declares again is answered by its own row in every table, or by none", () =>
{
  // The readers take the nearest class's declaration and never fall back to the one it shadows. The
  // graph filters by flags before it resolves a name, so a shadowing row a table leaves out would
  // let the shadowed one through.
  const served = [];
  let shadowed = 0;
  const asks = [
    [ GraphOperation.GET, {} ], [ GraphOperation.GET, { persistOnly: true } ], [ GraphOperation.GET, { roundTrip: true } ],
    [ GraphOperation.GET, { persistOnly: true, roundTrip: true } ], [ GraphOperation.SET, {} ]
  ];

  for (const { name, type } of getClassRegistrations())
  {
    const info = CjsGraph.getClassInfo(type);

    for (const member of new Set(info.compiled.members.map(row => row.name)))
    {
      const candidates = info.compiled.members.filter(row => row.name === member);
      if (candidates.length < 2) continue;
      shadowed++;

      for (const [ operation, options ] of asks)
      {
        const row = CjsGraph._getMemberTable(info, operation, options).byName[member];
        if (row !== undefined && row !== candidates[0]) served.push(`${name}.${member}: ${JSON.stringify(options)} serves ${row.owner.classId}'s row`);
      }
    }
  }

  assert.ok(shadowed > 10, `shadowed ${shadowed}`);
  assert.deepEqual(served, []);
});

// The graph's compile runs after the schema's on every compile, so the row holds the graph's value.
