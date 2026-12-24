import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";

import { blue } from "../../npm/dist/blue/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";

import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { type, meta } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { CjsBlueTraversalPlan } from "../../npm/dist/blue/services/CjsBlueTraversalPlan.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
const { memberRows, rowsOf } = classRows(ClassInfo);
const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

// notOwned is a row ownership fact; the native type remains IROOTPTR.
// Reading, writing, copying and Carbon Find retain the same ref behavior.

class RefWeakLeaf extends IRoot
{
  value = 0;
}
meta.decorateField(RefWeakLeaf, "value", type.int32);
be.define({ name: "RefWeakLeaf", members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(RefWeakLeaf);

class OwnedHolder extends IRoot
{
  target = null;
}
meta.decorateField(OwnedHolder, "target", type.object.ref("RefWeakLeaf"));
be.define({ name: "RefWeakOwnedHolder", members: [
    [ be.ATTR, "target", be.PERSIST ]
  ] })(OwnedHolder);

class UnownedHolder extends IRoot
{
  target = null;
}
meta.decorateField(UnownedHolder, "target", type.object.ref("RefWeakLeaf"));
be.define({ name: "RefWeakUnownedHolder", notOwned: [ "target" ], members: [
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

test("notOwned preserves rootRef with separate row ownership", () =>
{
  assert.equal(VarEntry.typeNameOf(field(OwnedHolder)), "rootRef");
  assert.deepEqual(field(OwnedHolder).edgeType, [ "RefWeakLeaf" ]);
  assert.equal(VarEntry.typeNameOf(field(UnownedHolder)), "rootRef");
  assert.deepEqual(field(UnownedHolder).edgeType, [ "RefWeakLeaf" ]);
  assert.deepEqual([ field(OwnedHolder).edgeKind, field(UnownedHolder).edgeKind ], [ "ref", "ref" ]);
  assert.equal(field(OwnedHolder).notOwned, undefined);
  assert.equal(field(UnownedHolder).notOwned, true);
  assert.equal(field(UnownedHolder).type, field(OwnedHolder).type);
  assert.equal(field(UnownedHolder).variable, field(OwnedHolder).variable);
});

test("object.weak stays Carbon's weak reference", () =>
{
  class Weak { target = null; }
  meta.decorateField(Weak, "target", type.object.weak("RefWeakLeaf"));
  meta.define(Weak, { name: "RefWeakRealWeak" });

  assert.equal(VarEntry.typeNameOf(field(Weak)), "rootWeak");
  assert.deepEqual(field(Weak).edgeType, [ "RefWeakLeaf" ]);
});

test("a subclass that redeclares the member replaces the ownership fact", () =>
{
  class Redeclared extends UnownedHolder {}
  meta.decorateField(Redeclared, "target", type.object.ref("RefWeakLeaf"));
  be.define({ name: "RefWeakRedeclared", members: [
    [ be.ATTR, "target", be.PERSIST ]
  ] })(Redeclared);

  const merged = rowsOf(Redeclared).find(member => member.name === "target");
  assert.equal(merged.edgeKind, "ref");
  assert.equal(merged.notOwned, undefined);
});

test("values, reading and YAML writing match ref", () =>
{
  const [ owned, unowned ] = holders();

  // Two holders hold two targets, each with its own guid.
  assert.deepEqual(unnamed(unowned.GetValues({ skipGUIDs: true })), unnamed(owned.GetValues({ skipGUIDs: true })));
  assert.equal(
    new YamlWriter().WriteObjectToString(unowned).replace("RefWeakUnownedHolder", "holder"),
    new YamlWriter().WriteObjectToString(owned).replace("RefWeakOwnedHolder", "holder")
  );

  const source = { target: { _type: "RefWeakLeaf", value: 9 } };
  const [ ownedInto, unownedInto ] = [ new OwnedHolder(), new UnownedHolder() ];
  new DictReader().ReadIRoot(ownedInto, source);
  new DictReader().ReadIRoot(unownedInto, source);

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

test("our recursive walks skip notOwned even when ref edges are explicitly selected", () =>
{
  const member = Holder => ClassInfo.exposeToBlue(Holder).GetEntry("target", EDITFLAGS.PERSIST);
  assert.equal(member(OwnedHolder).edgeKind, "ref");
  assert.equal(member(UnownedHolder).edgeKind, "ref");
  assert.equal(member(UnownedHolder).notOwned, true);
  assert.equal(member(UnownedHolder).variable, member(OwnedHolder).variable);
  assert.deepEqual(member(UnownedHolder).edgeType, member(OwnedHolder).edgeType);

  const matchClass = info => info.ctor === RefWeakLeaf;
  const reachable = [ "embed", "ref" ];
  const owned = { mask: ALL, match: matchClass };
  const all = { mask: ALL, edges: reachable, match: matchClass };
  const walk = root =>
  {
    const visited = [];
    blue.traversal.Traverse(root, object => { visited.push(object); });
    return visited;
  };

  const [ ownedHolder, unownedHolder ] = holders();

  // Our recursive walk follows owned rows by default.
  assert.deepEqual(walk(ownedHolder), [ ownedHolder, ownedHolder.target ]);
  assert.deepEqual(walk(unownedHolder), [ unownedHolder ]);
  assert.deepEqual(Select(unownedHolder, owned), []);

  // Selecting ref explicitly does not bypass row ownership; Carbon Find above uses enumeration.
  assert.deepEqual(walk(unownedHolder), [ unownedHolder ]);
  assert.deepEqual(Select(unownedHolder, all), []);
});

/** The objects a plan matches, through a plan walk. */
function Select(root, plan)
{
  const found = [];
  blue.traversal.Walk(root, new CjsBlueTraversalPlan({ ...plan, visit: object => { found.push(object); } }));
  return found;
}
