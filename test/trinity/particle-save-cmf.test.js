// Tr2ParticleSystem.SaveToCMF (Particle/Tr2ParticleSystem.cpp:1371-1471): the live particles as one point-list mesh, one
// FLOAT32 element per declared element in Carbon's map order, with CE-453 (byte offsets) and CE-455 (a density per
// TexCoord channel) fixed. The file goes to Blue's outputs and is read back with the CMF reader.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../npm/dist/trinity/index.js";
import { Tr2ParticleElementDeclaration, Tr2ParticleSystem, Tr2RuntimeInstanceData } from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { CjsBlueResOutputMemory } from "../../npm/dist/blue/io/CjsBlueResOutputMemory.js";
import { CjsCmfFormat } from "../../npm/dist/resource/formats/cmf/index.js";

const { POSITION, VELOCITY, CUSTOM } = Tr2ParticleElementDeclaration.Type;

function declaration(elementType, customName = "", dimension = 1, usageIndex = 0)
{
  const element = new Tr2ParticleElementDeclaration();
  element.elementType = elementType;
  element.customName = customName;
  element.dimension = dimension;
  element.usageIndex = usageIndex;
  return element;
}

test("SaveToCMF writes the particles in Carbon's element order with byte offsets and a density per UV channel", async t =>
{
  const output = new CjsBlueResOutputMemory();
  blue.outputs.RegisterOutput(output);
  t.after(() => blue.outputs.UnregisterOutput(output));

  // Declared out of order: Carbon's map orders POSITION, VELOCITY, then custom elements by name.
  const system = new Tr2ParticleSystem();
  system.name = "sparks";
  system.maxParticleCount = 2;
  system.elements.push(declaration(VELOCITY), declaration(CUSTOM, "zeta", 1, 1), declaration(POSITION), declaration(CUSTOM, "alpha", 2, 0));
  assert.equal(system.UpdateElementDeclaration(), true);
  system.aliveCount = 2;
  const fill = (name, i, values) =>
  {
    const element = system.GetElement(name);
    element.buffer.set(values, i * element.instanceStride + element.startOffset);
  };
  for (let i = 0; i < 2; i++)
  {
    fill(POSITION, i, [ 10 * i + 1, 10 * i + 2, 10 * i + 3 ]);
    fill(VELOCITY, i, [ 10 * i + 4, 10 * i + 5, 10 * i + 6 ]);
    fill("alpha", i, [ 10 * i + 7, 10 * i + 8 ]);
    fill("zeta", i, [ 10 * i + 9 ]);
  }

  await system.SaveToCMF("res:/out/sparks.cmf");

  const graph = CjsCmfFormat.readRaw(output.Read("res:/out/sparks.cmf"));
  const mesh = graph.meshes[0];
  assert.equal(mesh.name, "sparks");
  assert.equal(mesh.topology, "PointList");
  assert.deepEqual(mesh.decl.map(e => [ e.usage, e.usageIndex, e.type, e.elementCount, e.offset ]), [
    [ "Position", 0, "Float32", 3, 0 ],
    [ "Normal", 0, "Float32", 3, 12 ],
    [ "TexCoord", 0, "Float32", 2, 24 ],
    [ "TexCoord", 1, "Float32", 1, 32 ]
  ]);
  assert.equal(mesh.lods[0].vb.stride, 36);
  assert.equal(mesh.lods[0].vb.size, 72);
  assert.deepEqual(Array.from(mesh.uvDensities), [ 0, 0 ]);
});

test("SaveToCMF does nothing for an invalid system", () =>
{
  const system = new Tr2ParticleSystem();
  assert.equal(system.SaveToCMF("res:/out/none.cmf"), undefined);
});

test("Tr2RuntimeInstanceData.SaveToCMF writes its rows as a point list with a density per UV channel (CE-457, CE-455)", async t =>
{
  const output = new CjsBlueResOutputMemory();
  blue.outputs.RegisterOutput(output);
  t.after(() => blue.outputs.UnregisterOutput(output));
  const data = new Tr2RuntimeInstanceData();
  data.name = "rows";
  data.SetElementLayout([
    { usage: "POSITION", usageIndex: 0, type: "FLOAT32_3", name: "position" },
    { usage: "TEXCOORD", usageIndex: 1, type: "FLOAT32_1", name: "heat" }
  ]);
  data.SetData([ [ [ 1, 2, 3 ], 4 ], [ [ 5, 6, 7 ], 8 ] ]);

  await data.SaveToCMF("res:/out/rows.cmf");

  const mesh = CjsCmfFormat.readRaw(output.Read("res:/out/rows.cmf")).meshes[0];
  assert.equal(mesh.name, "rows");
  assert.equal(mesh.topology, "PointList", "Carbon leaves it a TriangleList with no index buffer");
  assert.deepEqual(mesh.decl.map(e => [ e.usage, e.usageIndex, e.elementCount, e.offset ]), [ [ "Position", 0, 3, 0 ], [ "TexCoord", 1, 1, 12 ] ]);
  assert.equal(mesh.lods[0].vb.stride, 16);
  assert.equal(mesh.lods[0].vb.size, 32);
  assert.deepEqual(Array.from(mesh.uvDensities), [ 0, 0 ]);
});
