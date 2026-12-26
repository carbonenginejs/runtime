// CjsSpaceInteriorStatics builds an Incarna static's detail meshes as space EveChildMesh children: each colour area on
// the space entry for its Incarna material, an opaque area taking its normal-depth area's inputs too (the Main inputs
// winning), texture inputs as resources and the rest as parameters, the static's placement on each mesh. In a cell of
// a space interior, the meshes take the interior's SH like any child mesh.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior, CjsSpaceInteriorCell, CjsSpaceInteriorStatics } from "../../../npm/dist/character/index.js";
import { EveSpaceScene } from "../../../npm/dist/trinity/index.js";
import { clientResources } from "../../support/clientResources.js";

// Game files are not committed; the load test reads one through tools-core's service and skips when it is not running.
const resources = await clientResources();

const vector = (name, value) => ({ _type: "Tr2Vector4Parameter", name, value });
const texture = (name, resourcePath) => ({ _type: "TriTextureParameter", name, resourcePath });
const material = (highLevelShaderName, defaultSituation, parameters) => ({ _type: "Tr2ShaderMaterial", highLevelShaderName, defaultSituation, parameters });

/** A static with one detail mesh: a detailed opaque area with its normal-depth area, and a detailed glass area. */
function Record()
{
  return {
    _type: "Tr2InteriorStatic",
    name: "piece",
    detailMeshes: [ {
      _type: "Tr2Mesh",
      name: "detail",
      geometryResPath: "res:/graphics/interior/piece.gr2",
      meshIndex: 2,
      opaquePrepassAreas: [ { _type: "Tr2MeshArea", name: "floor", index: 0, count: 1, effect: material("IncarnaDetailed", "", {
        MaterialDiffuseColor: vector("MaterialDiffuseColor", [ 0.25, 0.5, 0.75, 1 ]),
        OverlayMap: texture("OverlayMap", "res:/graphics/interior/overlay.dds"),
        DetailNormalMap: texture("DetailNormalMap", "")
      }) } ],
      depthNormalAreas: [ { _type: "Tr2MeshArea", name: "floor", index: 0, count: 1, effect: material("IncarnaDetailed_NormalDepth", "", {
        MaterialDiffuseColor: vector("MaterialDiffuseColor", [ 9, 9, 9, 9 ]),
        NormalMap: texture("NormalMap", "res:/graphics/interior/normal.dds")
      }) } ],
      transparentAreas: [ { _type: "Tr2MeshArea", name: "window", index: 1, count: 1, effect: material("IncarnaDetailedTransparent", "TwoSided SHLighting FlatNormal", {
        MaterialSpecularColor: vector("MaterialSpecularColor", [ 1, 1, 1, 1 ])
      }) } ]
    } ]
  };
}

test("every detail mesh of a static casts shadows as the flag the host passes says", () =>
{
  const record = Record();
  record.detailMeshes.push({ ...record.detailMeshes[0], name: "second" });
  for (const castShadow of [ true, false ])
  {
    const meshes = CjsSpaceInteriorStatics.buildMeshes(record, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], castShadow);
    assert.equal(meshes.length, 2);
    assert.deepEqual(meshes.map(mesh => mesh.castShadow), [ castShadow, castShadow ], String(castShadow));
  }
});

test("a static's detail mesh becomes a placed EveChildMesh whose areas draw on the space entries", () =>
{
  const [ mesh ] = CjsSpaceInteriorStatics.buildMeshes(Record(), [ 1, 2, 3 ], [ 0, 0, 0, 1 ], true);
  assert.deepEqual(Array.from(mesh.translation), [ 1, 2, 3 ]);
  assert.equal(mesh.castShadow, true);
  assert.equal(mesh.mesh.geometryResPath, "res:/graphics/interior/piece.gr2");
  assert.equal(mesh.mesh.meshIndex, 2);

  const [ floor ] = mesh.mesh.opaqueAreas, [ window ] = mesh.mesh.transparentAreas;
  assert.equal(floor.effect.effectFilePath, "res:/graphics/effect/cjs/interior/incarnadetailed.fx");
  assert.equal(window.effect.effectFilePath, "res:/graphics/effect/cjs/interior/incarnadetailedtransparent.fx");

  const diffuse = floor.effect.parameters.find(parameter => parameter.name === "MaterialDiffuseColor");
  assert.deepEqual(Array.from(diffuse.value), [ 0.25, 0.5, 0.75, 1 ], "the Main input wins over the normal-depth one");
  assert.deepEqual(floor.effect.resources.map(resource => resource.name).sort(), [ "NormalMap", "OverlayMap" ], "a texture with no path is left out");
});

test("a material without a space entry, or a situation its entry does not draw, is refused", () =>
{
  const unknown = Record();
  unknown.detailMeshes[0].opaquePrepassAreas[0].effect.highLevelShaderName = "IncarnaStaticCustomizable";
  assert.throws(() => CjsSpaceInteriorStatics.buildMeshes(unknown, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], true), /No space entry/);

  const situation = Record();
  situation.detailMeshes[0].transparentAreas[0].effect.defaultSituation = "";
  assert.throws(() => CjsSpaceInteriorStatics.buildMeshes(situation, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], true), /does not draw the situation/);
});

test("a static's meshes in a cell take their interior's SH", () =>
{
  const interior = new CjsSpaceInterior(), cell = new CjsSpaceInteriorCell(), scene = new EveSpaceScene();
  for (const mesh of CjsSpaceInteriorStatics.buildMeshes(Record(), [ 0, 0, 0 ], [ 0, 0, 0, 1 ], true)) cell.objects.Append(mesh);
  interior.AddToEffectChildrenList(cell);
  interior._shLightingCoefficients.fill(0.5);
  interior.UpdateSyncronous(scene.updateContext);
  interior.UpdateAsyncronous(scene.updateContext);
  assert.deepEqual(Array.from(cell.objects[0]._perObjectData.ps.Get("shLightingCoefficients")), new Array(28).fill(0.5));
});

test("a shipped static loads through Blue's paths into a record its meshes build from", { skip: resources.skip ?? false, timeout: 120000 }, async () =>
{
  const record = await CjsSpaceInteriorStatics.load("res:/graphics/interior/caldari/modular_walkway/walkway_05_cal.black");
  assert.equal(record._type, "Tr2InteriorStatic");

  const [ mesh ] = CjsSpaceInteriorStatics.buildMeshes(record, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], true);
  assert.equal(mesh.mesh.geometryResPath, "res:/Graphics/Interior/Caldari/Modular_Walkway/Walkway_05_Cal.gr2");
  assert.deepEqual(Array.from(mesh.mesh.opaqueAreas, area => area.effect.effectFilePath), new Array(5).fill("res:/graphics/effect/cjs/interior/incarnadetailed.fx"));
});
