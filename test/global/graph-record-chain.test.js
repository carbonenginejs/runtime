import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { meta } from "../../src/blue/schema/index.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";

for (const late of [ false, true ])
{
  test(`explicit record chains admit a table-less parent registered ${late ? "after" : "before"} its child`, () =>
  {
    class Base {}
    class Child extends Base {}
    class Root { items = []; }
    const baseName = `RecordChainBase${late}`, childName = `RecordChainChild${late}`;
    if (!late) meta.define(baseName)(Base);
    meta.exposureChainTo(Base)(Child);
    meta.define(childName)(Child);
    CjsGraph.define(Root, { name: `RecordChainRoot${late}`, members: [
      { name: "items", type: "list", edge: { kind: "embed", type: Base, collection: true } }
    ] });
    if (late)
    {
      // The parent is held by reference until compile; using the child before it is defined fails there.
      const held = ClassInfo.getData(Child);
      assert.equal(held._typeDeclaration.chainTo, Base);
      assert.equal(held.declared.chainTo, null);
      assert.throws(() => CjsGraph.getClassInfo(Child), /Missing class definition for exposure parent/);
      meta.define(baseName)(Base);
    }
    const childInfo = CjsGraph.getClassInfo(Child);
    const selection = CjsGraph.compileSelection({ matchClass: info => info === childInfo });
    const baseInfo = CjsGraph.getClassInfo(Base);
    assert.equal(CjsGraph.getClassInfo(Child), childInfo);
    assert.deepEqual([...baseInfo.interfaces], []);
    assert.equal(childInfo.interfaces.has(baseName), false);
    assert.equal(childInfo.declared.chainTo, baseName);
    assert.equal(childInfo.parentClassInfo, baseInfo);
    const root = new Root();
    root.items.push(new Child());
    assert.equal(CjsGraph.traverse(root, () => {}), 2);
    assert.deepEqual(Select(root, selection), root.items);
    assert.deepEqual(Full(root, selection), root.items);
    const read = CjsGraph.from(Root, { items: [ { _type: childName } ] }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.equal(Object.getPrototypeOf(read.items[0]), Child.prototype);
    assert.equal(new BlueClasses().QueryThisInterface(root.items[0], Base, Child, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
    assert.equal(childInfo.interfaces.has(baseName), false, "record admission does not publish a QI fact");
  });
}

test("record-chain selection tracks transitive chains, redefinitions and a target gaining its own IID", () =>
{
  class Base {}
  class Middle {}
  class Child {}
  class Root { child = null; }
  CjsGraph.define(Base, { name: "RecordChainChangingBase" });
  CjsGraph._defineType(Base, { name: "RecordChainChangingBase", interfaces: [] });
  CjsGraph.define(Middle, { name: "RecordChainMiddle", chainTo: "RecordChainChangingBase" });
  CjsGraph._defineType(Middle, { name: "RecordChainMiddle", interfaces: [] });
  CjsGraph.define(Child, { name: "RecordChainChangingChild", chainTo: "RecordChainMiddle" });
  CjsGraph._defineType(Child, { name: "RecordChainChangingChild", interfaces: [] });
  CjsGraph.define(Root, { name: "RecordChainChangingRoot", members: [
    { name: "child", type: "rootRef", edge: { kind: "ref", type: Base } }
  ] });
  const root = new Root();
  root.child = new Child();
  const selection = CjsGraph.compileSelection({ matchClass: info => info.ctor === Child });
  const accepts = () =>
  {
    assert.deepEqual(Select(root, selection), [ root.child ]);
    assert.deepEqual(Full(root, selection), [ root.child ]);
  };
  const rejects = () =>
  {
    assert.throws(() => CjsGraph.traverse(root, () => {}), /not assignable/);
    assert.deepEqual(Select(root, selection), []);
    assert.throws(() => Full(root, selection), /not assignable/);
  };
  accepts();
  CjsGraph.define(Middle, { name: "RecordChainMiddle" });
  rejects();
  CjsGraph.define(Middle, { name: "RecordChainMiddle", chainTo: "RecordChainChangingBase" });
  accepts();
  CjsGraph._defineType(Base, { name: "RecordChainChangingBase", interfaces: [ "RecordChainChangingBase" ] });
  rejects();
  CjsGraph._defineType(Child, { name: "RecordChainChangingChild", interfaces: [ "RecordChainChangingBase" ] });
  accepts();
});

test("native ancestry alone remains inadmissible even when the declared record has no self IID", () =>
{
  class Base {}
  class Native extends Base {}
  class Root { child = null; }
  CjsGraph.define(Base, { name: "RecordChainNativeBase" });
  CjsGraph._defineType(Base, { interfaces: [] });
  CjsGraph.define(Native, { name: "RecordChainNativeOnly" });
  CjsGraph._defineType(Native, { interfaces: [] });
  CjsGraph.define(Root, { name: "RecordChainNativeRoot", members: [
    { name: "child", type: "rootRef", edge: { kind: "ref", type: Base } }
  ] });
  const root = new Root();
  root.child = new Native();
  assert.equal(CjsGraph.cast(root.child, Base), root.child);
  assert.throws(() => CjsGraph.traverse(root, () => {}), /not assignable/);
  const selection = CjsGraph.compileSelection({ matchClass: info => info.ctor === Native });
  assert.deepEqual(Select(root, selection), []);
  assert.throws(() => Full(root, selection), /not assignable/);
});

/** The objects a plan matches, through select. */
function Select(root, selection)
{
  const found = [];
  CjsGraph.select(root, selection, object => { found.push(object); });
  return found;
}

/** The objects a plan matches, by a full traverse over the plan's edges and members: what select must equal. */
function Full(root, selection)
{
  const found = [];
  CjsGraph.traverse(root, (object, info) => { if (selection.matchClass(info)) found.push(object); }, selection);
  return found;
}
