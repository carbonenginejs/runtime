import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Mesh, Tr2MeshBase } from "../../npm/dist/trinity/index.js";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
const { methodRow } = classRows(ClassInfo, carbonTypeOfEntry);

test("Tr2Mesh maps the path-clearing wrapper as SetGeometryRes", () =>
{
  // Carbon: Tr2Mesh_Blue.cpp:76-81 maps PySetGeometryRes, not the native setter.
  const methods = ClassInfo.exposeToBlue(Tr2Mesh).pyMethodTable;
  const exposed = methods.filter(method => method.name === "SetGeometryRes");
  assert.equal(exposed.length, 1);
  assert.equal(exposed[0].key, "PySetGeometryRes");
  assert.equal(exposed[0].macro, "MAP_METHOD_AND_WRAP");

  const mesh = new Tr2Mesh();
  mesh.geometryResPath = "res:/authored.gr2";
  mesh[exposed[0].key](null);
  assert.equal(mesh.geometryResPath, "", "Tr2Mesh.cpp:202-206 clears the authored path");
});

test("Tr2Mesh maps its inherited area query without exposing it on Tr2MeshBase", () =>
{
  // Carbon: Tr2Mesh_Blue.cpp:83-89; the Python wrapper returns the live native list.
  const row = methodRow(Tr2Mesh, "GetAreas");
  assert.equal(row.macro, "MAP_METHOD");
  assert.equal(methodRow(Tr2MeshBase, "GetAreas"), null);
  assert.equal(Object.hasOwn(Tr2Mesh.prototype, "GetAreas"), false);
});
