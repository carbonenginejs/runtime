import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { IInitialize, INotify } from "../../npm/dist/blue/index.js";
import { Tr2Light, Tr2PointLight, Tr2SpotLight, Tr2TexturedPointLight, Tr2FactionLight, IEveInheritPropertiesOwner } from "../../npm/dist/trinity/index.js";

test("real chain point light reads into its embedded LightData and carries no values methods", () =>
{
  const values = JSON.parse(readFileSync(new URL("../support/pointLightAsset.json", import.meta.url), "utf8")).object;
  const flat = CjsGraph.from(values._type, values);
  assert.equal(flat.radius, 6666);
  assert.deepEqual(Array.from(flat.color), values.color);
  assert.equal(flat.GetLightData().radius, flat.radius);
  assert.equal(Object.hasOwn(CjsGraph.get(flat, { full: true, persistOnly: false }), "lightData"), false);
  assert.equal("GetValues" in flat, false);
  assert.equal("SetValues" in flat, false, "Carbon classes carry no values methods of ours");
  // lightData is not a member, so every values route naming it fails, as Carbon's reader throws on an
  // unknown attribute (IRootReader.cpp:57-69).
  assert.throws(() => CjsGraph.from("Tr2PointLight", { lightData: { radius: values.radius } }), /Unknown graph member: Tr2PointLight.lightData/);
  assert.throws(() => new DictReader({ liveLists: true }).ReadInto(new Tr2PointLight(), { lightData: { radius: values.radius } }, null), /lightData/);
  assert.deepEqual(mappedInterfaces(Tr2Light), new Set([ExposureRoot, Tr2Light]));
  for (const Type of [Tr2PointLight, Tr2SpotLight, Tr2TexturedPointLight])
    assert.deepEqual(mappedInterfaces(Type), new Set([ExposureRoot, Type, Tr2Light, IInitialize, INotify]));
  assert.deepEqual(mappedInterfaces(Tr2FactionLight), new Set([ExposureRoot, Tr2FactionLight, IEveInheritPropertiesOwner, Tr2Light, IInitialize, INotify]));
});
