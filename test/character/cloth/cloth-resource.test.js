// Tr2ClothingRes and the cloth reader: a document the builder writes from a shipped skirt, served as a .json file and
// requested with "cloth", loads through resMan unchanged; another type or version fails its load.
import test from "node:test";
import assert from "node:assert/strict";
import { BlueAsyncRes, BlueResMan } from "../../../npm/dist/blue/index.js";
import { CjsClothFormat } from "../../../npm/dist/resource/formats/cloth/index.js";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { CjsCharacterClothBuilder, Tr2ClothingRes } from "../../../npm/dist/character/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import { prepareResourceFixture } from "../../support/resourceFixtures.js";
import { clientResources } from "../../support/clientResources.js";
import "../../support/frameLoop.js";

const resources = await clientResources();
const SKIRT = "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2";
const DOCUMENT = "res:/test/cloth/skirtmilf01.json";

/** The skirt's document, built from its mesh. */
async function SkirtDocument()
{
  const json = CjsGr2Format.read(CjsGr2Format.readRaw(await resources.Read(SKIRT)), { emit: "json" });
  const mesh = json.meshes.find(candidate => candidate.name === "SkirtShape");
  return CjsCharacterClothBuilder.build({
    positions: mesh.vertex.position,
    boneNames: mesh.boneBindings.map(binding => binding.name),
    boneIndices: mesh.vertex.blendIndice,
    boneWeights: mesh.vertex.blendWeight,
    axis: [ 0, 0.98, 0.0236 ]
  });
}

/** A resource loaded from bytes, as resMan would hand it. */
function Load(bytes)
{
  const resource = new Tr2ClothingRes();
  resource._dataStream = { form: "bytes", data: bytes };
  const result = resource._DoLoad();
  resource._dataStream = null;
  if (result === BlueAsyncRes.LoadingResult.LR_SUCCESS) prepareResourceFixture(resource);
  return { resource, result };
}

test("the builder's document round-trips through resMan as a .json file requested with cloth", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
  const bytes = new TextEncoder().encode(JSON.stringify(document));
  const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => path.toLowerCase() === DOCUMENT ? bytes : resources.Read(path) } });
  await configureResourceManager(resMan);
  t.after(() => resMan.Clear());

  const resource = resMan.GetResource(DOCUMENT, { ex: "cloth" });
  assert.equal(resource.constructor, Tr2ClothingRes);
  for (let i = 0; i < 600 && resource.IsLoading(); i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(resource.IsGood(), true);
  assert.deepEqual(resource.GetAsset(), document);
  assert.equal(resource.dataSize, bytes.byteLength);
});

test("BindToRig maps the document's bones to the animation's by name; a bone the list lacks maps to 0 (Tr2ClothingRes.cpp:269-288 at trinity dbc510a98~1)", () =>
{
  const document = {
    type: CjsClothFormat.documentType, version: CjsClothFormat.documentVersion,
    skinBones: [ "LeftUpLeg", "PelvisRoot" ], followBone: "Hips",
    capsules: [ { bones: [ "Hips", "Spine1" ], radii: [ 0.1, 0.1 ] }, { bones: [ "LeftUpLeg", "Missing" ], radii: [ 0.1, 0.1 ] } ],
    helperIndices: [], helperWeights: []
  };
  const { resource, result } = Load(new TextEncoder().encode(JSON.stringify(document)));
  assert.equal(result, BlueAsyncRes.LoadingResult.LR_SUCCESS);
  assert.equal(resource.GetNumBones(), 5, "each bone once: skin, follow, then the capsules'");
  assert.deepEqual([ 0, 1, 2, 3, 4 ].map(i => resource.GetBoneName(i)), [ "LeftUpLeg", "PelvisRoot", "Hips", "Spine1", "Missing" ]);
  assert.equal(resource.GetBoneName(5), "");

  const map = [];
  const animation = [ "Root", "Hips", "PelvisRoot", "Spine1", "LeftUpLeg" ];
  resource.BindToRig(animation, animation.length, map);
  assert.deepEqual(map, [ 4, 2, 1, 3, 0 ]);
});

test("the cloth reader refuses another type or version, and the load fails", () =>
{
  for (const document of [ { type: "carbonenginejs.other", version: 1 }, { type: CjsClothFormat.documentType, version: 2 } ])
  {
    const bytes = new TextEncoder().encode(JSON.stringify(document));
    assert.equal(CjsClothFormat.read(bytes), null);
    assert.equal(Load(bytes).result, BlueAsyncRes.LoadingResult.LR_FAILED);
  }
});
