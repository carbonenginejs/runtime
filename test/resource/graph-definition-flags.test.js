import assert from "node:assert/strict";
import test from "node:test";
import "../../src/blue/index.js";
import { exposure as be } from "../../src/global/blueexposure/be.js";
import { meta, type } from "../../src/blue/schema/index.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { CjsGraph, GraphMemberFlags } from "../../src/global/graph/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../../src/global/blueexposure/ClassInfoCompile.js";

class Parent {}
class Face {}
class Chained {}
class Thing extends Parent
{
  readable = 1;
  only = 2;
  load = 3;
  noted = 4;
  mask = 5;
  live = null;
}

meta.define(Parent, { name: "GraphFlagsParent", members: [] });
meta.define(Face, { name: "GraphFlagsFace", members: [] });
meta.define(Chained, { name: "GraphFlagsChained", members: [] });
for (const key of [ "readable", "only", "load", "noted", "mask" ]) meta.decorateField(Thing, key, type.int32);
meta.decorateField(Thing, "live", type.resource());
meta.define(Thing, { name: "GraphFlagsThing", inherit: [ Face ], chainTo: Chained, members: [
  [ be.ATTR, "readable", be.READ ],
  [ be.ATTR, "only", be.PERSISTONLY ],
  [ be.ATTR, "load", be.RPERSIST ],
  [ be.ATTR, "noted", be.READ | be.WRITE | be.PERSIST | be.NOTIFY ],
  [ be.ATTR, "mask", be.READWRITE | be.FLAGS ],
  [ be.ATTR, "live", be.PERSIST ]
] });

// Nothing here defines a class to the graph: each define above did, the bases before the class that names them.
const info = CjsGraph.getClassInfo(Thing);
const flagsOf = name => CjsGraph._FindEntry(info, name).flags;

test("a member's flags are Carbon's EDITFLAGS, with the bits that are ours above EDMASK", () =>
{
  assert.equal(flagsOf("readable"), EDITFLAGS.READ);
  assert.equal(flagsOf("only"), EDITFLAGS.PERSISTONLY);
  assert.equal(flagsOf("load"), EDITFLAGS.RPERSIST);
  assert.equal(flagsOf("noted"), EDITFLAGS.READWRITE | EDITFLAGS.PERSIST | EDITFLAGS.NOTIFY);
  assert.equal(flagsOf("mask"), EDITFLAGS.READWRITE | EDITFLAGS.FLAGS);
  assert.equal(flagsOf("live"), EDITFLAGS.PERSIST | GraphMemberFlags.RUNTIMEONLY);
  assert.equal(GraphMemberFlags.BINARY & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK | EDITFLAGS.EDMASK), 0);
});

test("PERSISTONLY stays readable, and RPERSIST loads without being written back", () =>
{
  const object = new Thing();

  assert.deepEqual(CjsGraph.get(object, { full: true, persistOnly: true }), { only: 2, noted: 4 });
  assert.deepEqual(CjsGraph.set(object, { load: 9, readable: 9 }), { load: 9 });
  assert.equal(object.load, 9);
  assert.equal(object.readable, 1, "READ alone takes no value");
  assert.equal(flagsOf("load") & EDITFLAGS.PERSIST, 0, "IRootReaderBase::FindEntry tests PERSIST alone");
});

test("the base list and the exposure chain are separate facts", () =>
{
  const info = CjsGraph.getClassInfo(Thing);
  assert.deepEqual([ Object.getPrototypeOf(Thing), ...info.baseList ], [ Parent, Face ]);
  assert.equal(info.parentClassInfo, CjsGraph.getClassInfo(Chained));
  assert.deepEqual(ClassInfoCompile.getExposureChain(CjsGraph.getClassInfo(Thing)), [ CjsGraph.getClassInfo(Thing), CjsGraph.getClassInfo(Chained) ],
    "member lookup follows the chain, never the base list");
});
