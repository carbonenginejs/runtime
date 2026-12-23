// dynamic:/cloth/<mesh>/<source>: a shipped skirt's cloth data built in the browser through resMan, the same document
// the builder writes from the file; and the generic's cloth rows, empty by default.
import test from "node:test";
import assert from "node:assert/strict";
import { BlueResMan } from "../../../npm/dist/blue/index.js";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { CjsCharacterClothBuilder, CjsCharacterClothConstructor, CjsCharacterGeneric, Tr2ClothingRes } from "../../../npm/dist/character/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import { clientResources } from "../../support/clientResources.js";
import "../../support/frameLoop.js";

const resources = await clientResources();
const SKIRT = "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2";

/** resMan reading shipped content, for one test. */
async function Content(t)
{
  const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
  await configureResourceManager(resMan);
  t.after(() => resMan.Clear());
  return resMan;
}

/** Waits for a resource to finish loading. */
async function Settled(resource)
{
  for (let i = 0; i < 600 && resource.IsLoading(); i++) await new Promise(resolve => setTimeout(resolve, 50));
}

test("a dynamic:/cloth path builds the skirt's document in the browser, as the builder does from the file", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const resMan = await Content(t);
  const path = CjsCharacterClothConstructor.clothPath("SkirtShape", SKIRT);
  assert.equal(path, "dynamic:/cloth/SkirtShape/" + SKIRT);

  const resource = resMan.GetResource(path);
  assert.equal(resource.constructor, Tr2ClothingRes);
  await Settled(resource);
  assert.equal(resource.IsGood(), true);

  const json = CjsGr2Format.read(CjsGr2Format.readRaw(await resources.Read(SKIRT)), { emit: "json" });
  const source = CjsCharacterClothBuilder.sourceFromGranny(json, "SkirtShape");
  assert.ok(Math.abs(source.axis[1] - 0.98) < 0.01, "the axis is Hips' bind position");
  assert.deepEqual(resource.GetAsset(), CjsCharacterClothBuilder.build(source));
});

test("a dynamic:/cloth path naming a mesh the file lacks fails its load", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const resMan = await Content(t);
  const resource = resMan.GetResource(CjsCharacterClothConstructor.clothPath("NoSuchShape", SKIRT));
  await Settled(resource);
  assert.equal(resource.IsGood(), false);
  assert.equal(resource.GetAsset(), null);
});

test("a cloth path parses into its mesh and a .gr2 source, and nothing else does", () =>
{
  assert.deepEqual(CjsCharacterClothConstructor.parseQuery("SkirtShape/" + SKIRT), { mesh: "SkirtShape", path: SKIRT });
  assert.equal(CjsCharacterClothConstructor.parseQuery("SkirtShape"), null);
  assert.equal(CjsCharacterClothConstructor.parseQuery("SkirtShape/res:/a/b.black"), null);
});

test("the generic's cloth list is empty by default: no garment simulates until a row names it", () =>
{
  const generic = new CjsCharacterGeneric();
  assert.equal(generic.cloth.length, 0);
});
