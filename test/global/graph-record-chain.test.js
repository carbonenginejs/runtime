import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { meta, type } from "../../src/blue/schema/index.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";

for (const late of [ false ])
{
  test("explicit record chains admit a table-less parent registered before its child", () =>
  {
    class Base {}
    class Child extends Base {}
    class Root { items = []; }
    const baseName = `RecordChainBase${late}`, childName = `RecordChainChild${late}`;
    meta.define(baseName)(Base);
    meta.exposureChainTo(Base)(Child);
    meta.define(childName)(Child);
    meta.decorateField(Root, "items", type.object.embed.array(Base));
    meta.define({
      name: `RecordChainRoot${late}`,
      members: [
        [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ]
      ]
    })(Root);
    const childInfo = CjsGraph.getClassInfo(Child);
    const selection = CjsGraph.compileSelection({ matchClass: info => info === childInfo });
    const baseInfo = CjsGraph.getClassInfo(Base);
    assert.equal(CjsGraph.getClassInfo(Child), childInfo);
    assert.deepEqual([...baseInfo.compiled.interfaces], []);
    assert.equal(childInfo.compiled.interfaces.has(baseName), false);
    assert.equal(childInfo.parentClassInfo, baseInfo);
    const root = new Root();
    root.items.push(new Child());
    assert.equal(CjsGraph.traverse(root, () => {}), 2);
    assert.deepEqual(Select(root, selection), root.items);
    assert.deepEqual(Full(root, selection), root.items);
    const read = CjsGraph.from(Root, { items: [ { _type: childName } ] }, { allowedOrigins: ClassInfo.typedOrigins });
    assert.equal(Object.getPrototypeOf(read.items[0]), Child.prototype);
    assert.equal(new BlueClasses().QueryThisInterface(root.items[0], Base, Child, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
    assert.equal(childInfo.compiled.interfaces.has(baseName), false, "record admission does not publish a QI fact");
  });
}

test("native ancestry alone remains inadmissible even when the declared record has no self IID", () =>
{
  class Base {}
  class Native extends Base {}
  class Root { child = null; }
  meta.define({ name: "RecordChainNativeBase" })(Base);
  meta.define({ name: "RecordChainNativeOnly" })(Native);
  meta.decorateField(Root, "child", type.object.ref("RecordChainNativeBase"));
  meta.define({
    name: "RecordChainNativeRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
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
