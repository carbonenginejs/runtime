import assert from "node:assert/strict";
import test from "node:test";
import { EveSOF, EveSOFDNA, EveSOFDataMgr } from "../../../npm/dist/sof/index.js";
import { EveSOFDataHullLightSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullLightSetItem.js";
import { EveSOFDataHullLightSetSpotLight } from "../../../npm/dist/sof/hull/EveSOFDataHullLightSetSpotLight.js";
import { readBlack } from "../../support/blackReader.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";
import { Tr2PointLight, Tr2TexturedPointLight, Tr2SpotLight } from "../../../npm/dist/trinity/index.js";
import { SofValuesBuilder } from "../../../npm/dist/sof/SofValuesBuilder.js";
import { clientResources } from "../../support/clientResources.js";
import { hullRecord, lightSet } from "../../support/sofResMan.js";

// The client's SOF data.black through BePaths; its bytes change per build, so none are pinned.
const sofData = await clientResources();

function buildLights(rawHull)
{
  const sof = new EveSOF();
  sof.dataMgr.UpdateHull("fixture", hullRecord(rawHull));
  const hull = sof.dataMgr.GetHullData("fixture");
  const dna = new EveSOFDNA();
  dna.hullDatas = [ hull ];
  dna.factionData = {
    visibilityData: new Set(hull.lightSets.map(value => EveSOFDataMgr.getVisibilityGroupHash(value.visibilityGroup))),
    colorData: { colors: Array.from({ length: 128 }, () => [ 1, 1, 1, 1 ]) }
  };
  const document = new SofValuesBuilder();
  const owner = { lights: [] };
  sof.SetupLights(document, owner, dna);
  const nodes = owner.lights.map(value => document.GetNode(value.$ref));
  const live = nodes.map(node => getRegisteredConstructor(node.kind).from(node.fields));
  return { hull, nodes, live };
}

test("plain decoded hull-light identities retain point, textured point and spot behavior", () =>
{
  const items = [
    { _type: "EveSOFDataHullLightSetItem" },
    { _type: "EveSOFDataHullLightSetTexturedPointLight" },
    { _type: "EveSOFDataHullLightSetSpotLight", innerAngle: 10, outerAngle: 25 },
    { _type: "EveSOFDataHullLightSetSpotLight", type: 0 },
    new EveSOFDataHullLightSetSpotLight()
  ];
  const { hull, nodes, live } = buildLights({ lightSets: [ lightSet({ items }) ] });
  assert.deepEqual(hull.lightSets[0].items.map(value => EveSOFDataHullLightSetItem.getData(value).type), [ 0, 1, 2, 2, 2 ],
    "EveSOFData.cpp:1014-1025: each class's constructor sets the type, which no authored key overrides");
  assert.deepEqual(nodes.map(node => node.kind), [ "Tr2PointLight", "Tr2TexturedPointLight", "Tr2SpotLight", "Tr2SpotLight", "Tr2SpotLight" ]);
  assert.deepEqual(live.map(value => value.type), [ 1, 1, 2, 2, 2 ], "EveSOF.cpp:2809-2825 selects runtime light classes");
  assert.deepEqual([ nodes[2].fields.innerAngle, nodes[2].fields.outerAngle ], [ 10, 25 ]);
  assert.deepEqual([ live[2].innerAngle, live[2].outerAngle ], [ 10, 25 ]);
});

test("real cl1_t1 retains its eight SPOT and eight POINT lights through projection and hydration", {
  skip: sofData.skip ?? false
}, async t =>
{
  const bytes = await sofData.Read("res:/dx9/model/spaceobjectfactory/data.black");
  // The catalogue as LoadObject builds it: SOF takes records.
  const data = readBlack(bytes);
  const rawHull = data.hull.find(value => value.name === "cl1_t1");
  assert.ok(rawHull);
  const raw = rawHull.lightSets.flatMap(value => value.items);
  const isSpot = value => getRegisteredClassName(value.constructor) === "EveSOFDataHullLightSetSpotLight";
  assert.equal(raw.filter(isSpot).length, 8);
  assert.equal(raw.length, 16);
  const { hull, nodes, live } = buildLights(rawHull);
  const projected = hull.lightSets.flatMap(value => value.items).map(EveSOFDataHullLightSetItem.getData);
  assert.equal(projected.filter(value => value.type === 2).length, 8, "EveSOFDataMgr.cpp:1006 retains each constructor-derived type");
  assert.equal(projected.filter(value => value.type === 0).length, 8);
  assert.equal(nodes.filter(value => value.kind === "Tr2SpotLight").length, 8);
  assert.equal(nodes.filter(value => value.kind === "Tr2PointLight").length, 8);
  assert.equal(live.filter(value => value.type === 2).length, 8);
  assert.equal(live.filter(value => value.type === 1).length, 8);
  for (let index = 0; index < raw.length; index += 1)
  {
    if (isSpot(raw[index]))
    {
      assert.equal(getRegisteredClassName(live[index].constructor), "Tr2SpotLight");
      assert.equal(live[index].innerAngle, raw[index].innerAngle);
      assert.equal(live[index].outerAngle, raw[index].outerAngle);
    }
  }
  t.diagnostic("cl1_t1: 8 SPOT + 8 POINT, all authored cone angles retained");
});
