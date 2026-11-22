import assert from "node:assert/strict";
import test from "node:test";

import { blue } from "../../src/blue/index.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { YamlWriter } from "../../src/blue/formats/yaml/YamlWriter.js";
import { CjsSchema, type, meta } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getCarbonTypeDefinition } from "../../src/blue/schema/types/carbonTypes.js";
import { CjsGraph } from "../../src/global/graph/index.js";
import { exposure as be } from "#be";
const { memberRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);

// `type.object.ref.weak` is IROOTPTR in every way but one fact: the member does not own its target.
// Each test runs the same operation over `ref` and `ref.weak` and requires the same answer.

class RefWeakLeaf
{
  value = 0;
}
meta.decorateField(RefWeakLeaf, "value", type.int32);
CjsSchema.exposure.define({ name: "RefWeakLeaf", members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(RefWeakLeaf);

class OwnedHolder
{
  target = null;
}
meta.decorateField(OwnedHolder, "target", type.object.ref("RefWeakLeaf"));
CjsSchema.exposure.define({ name: "RefWeakOwnedHolder", members: [
    [ be.ATTR, "target", be.PERSIST ]
  ] })(OwnedHolder);

class UnownedHolder
{
  target = null;
}
meta.decorateField(UnownedHolder, "target", type.object.ref.weak("RefWeakLeaf"));
CjsSchema.exposure.define({ name: "RefWeakUnownedHolder", members: [
    [ be.ATTR, "target", be.PERSIST ]
  ] })(UnownedHolder);

/** The same graph under each holder class. */
function holders(value = 7)
{
  return [ OwnedHolder, UnownedHolder ].map(Holder =>
  {
    const holder = new Holder();
    holder.target = Object.assign(new RefWeakLeaf(), { value });
    return holder;
  });
}

const field = Holder => memberRows(Holder).find(member => member.name === "target");
const unnamed = values => ({ ...values, _type: "holder" });

test("ref.weak is the rootRef kind, with one more fact", () =>
{
  assert.deepEqual(carbonTypeOfEntry(field(OwnedHolder)), { kind: "rootRef", className: "RefWeakLeaf" });
  assert.deepEqual(carbonTypeOfEntry(field(UnownedHolder)), { kind: "rootRef", className: "RefWeakLeaf" });
  assert.deepEqual([ field(OwnedHolder).edgeKind, field(UnownedHolder).edgeKind ], [ "ref", "refWeak" ], "the one more fact: Destruct stops there");
  assert.deepEqual(getCarbonTypeDefinition(carbonTypeOfEntry(field(UnownedHolder))), getCarbonTypeDefinition(carbonTypeOfEntry(field(OwnedHolder))));
});

test("object.weak stays Carbon's weak reference", () =>
{
  class Weak { target = null; }
  meta.decorateField(Weak, "target", type.object.weak("RefWeakLeaf"));
  meta.define(Weak, { name: "RefWeakRealWeak" });

  assert.deepEqual(carbonTypeOfEntry(field(Weak)), { kind: "rootWeak", className: "RefWeakLeaf" });
});

test("a subclass that redeclares the member replaces the ownership fact", () =>
{
  class Redeclared extends UnownedHolder {}
  meta.decorateField(Redeclared, "target", type.object.ref("RefWeakLeaf"));
  CjsSchema.exposure.define({ name: "RefWeakRedeclared", members: [
    [ be.ATTR, "target", be.PERSIST ]
  ] })(Redeclared);

  const merged = rowsOf(Redeclared).find(member => member.name === "target");
  assert.equal(Object.hasOwn(carbonTypeOfEntry(merged), "owned"), false);
});

test("values, reading and YAML writing match ref", () =>
{
  const [ owned, unowned ] = holders();

  assert.deepEqual(unnamed(new DictWriter().WriteObject(unowned, {}, {})), unnamed(new DictWriter().WriteObject(owned, {}, {})));
  assert.deepEqual(
    unnamed(CjsGraph.get(unowned, { full: true, persistOnly: false })),
    unnamed(CjsGraph.get(owned, { full: true, persistOnly: false }))
  );
  assert.equal(
    new YamlWriter().WriteObjectToString(unowned).replace("RefWeakUnownedHolder", "holder"),
    new YamlWriter().WriteObjectToString(owned).replace("RefWeakOwnedHolder", "holder")
  );

  const source = { target: { _type: "RefWeakLeaf", value: 9 } };
  const [ ownedInto, unownedInto ] = [ new OwnedHolder(), new UnownedHolder() ];
  new DictReader().ReadInto(ownedInto, source);
  new DictReader().ReadInto(unownedInto, source);

  assert.ok(unownedInto.target instanceof RefWeakLeaf);
  assert.equal(unownedInto.target.value, ownedInto.target.value);
});

test("copying makes a new target, as ref does", () =>
{
  for (const holder of holders())
  {
    const copy = new holder.constructor();
    assert.ok(blue.classes.CopyTo(holder, copy));
    assert.notEqual(copy.target, holder.target);
    assert.equal(copy.target.value, 7);
  }
});

test("Find reaches the target, as ref does", () =>
{
  for (const holder of holders())
  {
    assert.deepEqual(blue.classes.Find(holder, "test.RefWeakLeaf"), [ holder.target ]);
  }
});

test("the graph holds the member on its own edge, which only a walk that asks for it follows", () =>
{
  const member = Holder => CjsGraph._FindEntry(CjsGraph.getClassInfo(Holder), "target");
  assert.equal(member(OwnedHolder).edgeKind, "ref");
  assert.equal(member(UnownedHolder).edgeKind, "refWeak");
  assert.equal(CjsGraph._handlerOf(member(UnownedHolder)), CjsGraph._handlerOf(member(OwnedHolder)));
  assert.deepEqual(member(UnownedHolder).edgeType, member(OwnedHolder).edgeType);

  const matchClass = info => info.ctor === RefWeakLeaf;
  const reachable = [ "embed", "ref", "refWeak" ];
  const owned = CjsGraph.compileSelection({ matchClass });
  const all = CjsGraph.compileSelection({ matchClass, edges: reachable });
  const walk = (root, options) =>
  {
    const visited = [];
    CjsGraph.traverse(root, object => { visited.push(object); }, options);
    return visited;
  };

  const [ ownedHolder, unownedHolder ] = holders();

  // An ownership walk, Destruct's: the default.
  assert.deepEqual(walk(ownedHolder), [ ownedHolder, ownedHolder.target ]);
  assert.deepEqual(walk(unownedHolder), [ unownedHolder ]);
  assert.deepEqual(Select(unownedHolder, owned), []);

  // A walk over everything reachable, Find's and a resource walk's, names the edge.
  assert.deepEqual(walk(unownedHolder, { edges: reachable }), [ unownedHolder, unownedHolder.target ]);
  assert.deepEqual(Select(unownedHolder, all), [ unownedHolder.target ]);
});

/** The objects a plan matches, through select. */
function Select(root, selection)
{
  const found = [];
  CjsGraph.select(root, selection, object => { found.push(object); });
  return found;
}
