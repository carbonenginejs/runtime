import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { CjsCharacterDataListForm } from "../../npm/dist/character/avatar/data/CjsCharacterDataListForm.js";
import { CjsCharacterDataListFormPositional } from "../../npm/dist/character/avatar/data/CjsCharacterDataListFormPositional.js";
import { CjsCharacterDataListFormRecords } from "../../npm/dist/character/avatar/data/CjsCharacterDataListFormRecords.js";
import { CjsCharacterLibraryConfiguration } from "../../npm/dist/character/avatar/data/CjsCharacterLibraryConfiguration.js";
import { CjsCharacterObjectBuilder } from "../../npm/dist/character/formats/CjsCharacterObjectBuilder.js";
// The shipped configuration validates every character source class, as the public builder entry does.
import "../../npm/dist/character/index.js";

test("real character list forms retain QI facts while their declared record chain admits both forms", () =>
{
  class Root { forms = []; }
  const base = CjsGraph.getClassInfo(CjsCharacterDataListForm);
  assert.deepEqual([...base.compiled.interfaces], []);
  const root = new Root();
  for (const Type of [ CjsCharacterDataListFormPositional, CjsCharacterDataListFormRecords ])
  {
    const info = CjsGraph.getClassInfo(Type), value = new Type();
    assert.equal(info.parentClassInfo, base);
    assert.equal(info._typeDeclaration.chainTo, CjsCharacterDataListForm);
    assert.equal(info.declared.chainTo, base.declared.name);
    assert.equal(info.compiled.interfaces.has(base.declared.name), false);
    assert.equal(new BlueClasses().QueryThisInterface(value, CjsCharacterDataListForm, Type, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
    root.forms.push(value);
  }
  CjsGraph.define(Root, { name: "CharacterListFormGraphRoot", members: [
    { name: "forms", type: "list", edge: { kind: "embed", collection: true, type: CjsCharacterDataListForm } }
  ] });
  const selection = CjsGraph.compileSelection({ matchClass: info => root.forms.some(value => value.constructor === info.ctor) });
  assert.equal(CjsGraph.traverse(root, () => {}), 3);
  assert.deepEqual(Select(root, selection), root.forms);
  assert.deepEqual(Full(root, selection), root.forms);
});

test("shipped character configuration constructs both forms and full/pruned selection agrees", () =>
{
  const config = CjsCharacterLibraryConfiguration.shippedGeneric();
  const forms = config.sourceListForms;
  assert.ok(forms.some(form => form.constructor === CjsCharacterDataListFormPositional));
  assert.ok(forms.some(form => form.constructor === CjsCharacterDataListFormRecords));
  const selection = CjsGraph.compileSelection({ matchClass: info => info.ctor === CjsCharacterDataListFormPositional || info.ctor === CjsCharacterDataListFormRecords });
  assert.deepEqual(Select(config, selection), forms);
  assert.deepEqual(Full(config, selection), forms);
});

test("the character builder reads a configured tuple after constructing the polymorphic list-form defaults", () =>
{
  const builder = new CjsCharacterObjectBuilder("!!python/tuple [hair/example, v1, ink, [5, 6]]", "types", "res:/test/record-chain.type", CjsCharacterLibraryConfiguration);
  const record = builder.CreateObject();
  assert.deepEqual([ record.partPath, record.variation, record.colorVariant, Array.from(record.bloodlineIDs) ], [ "hair/example", "v1", "ink", [ 5, 6 ] ]);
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
