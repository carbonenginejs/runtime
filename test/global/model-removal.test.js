import "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import * as schema from "../../npm/dist/blue/schema/index.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import "../../npm/dist/trinity/index.js";

test("the deleted model class, state, brand and registration cannot leak through the built package", () =>
{
  for (const name of ["CjsModel", "CjsModelState"])
  {
    assert.equal(getRegisteredConstructor(name), null);
    for (const prefix of ["src", "npm/dist"])
      assert.equal(existsSync(new URL("../../" + prefix + ["", "global", "model", ""].join("/") + name + ".js", import.meta.url)), false);
  }
  assert.equal("CJS_MODEL_BRAND" in schema, false);
  assert.equal("isModelInstance" in schema.CjsSchema, false);
});

const tables = {
  "EveCamera": [
    "EveCamera",
    "INotify"
  ],
  "EveDistanceField": [
    "EveDistanceField",
    "IListNotify",
    "INotify"
  ],
  "EveDistributionPlacementGeneratorParentLocators": [
    "EveDistributionPlacementGeneratorParentLocators",
    "IEveDistributionPlacementGenerators",
    "INotify"
  ],
  "EveDistributionSpawnerControllerTrigger": [
    "EveDistributionSpawnerControllerTrigger",
    "IEveDistributionSpawner",
    "INotify"
  ],
  "EveEllipseDefinition": [
    "EveEllipseDefinition",
    "INotify"
  ],
  "EveMultiEffectParameter": [
    "EveMultiEffectParameter",
    "INotify"
  ],
  "EveProceduralMethodAttributeMap": [
    "EveProceduralMethodAttributeMap",
    "IEveProceduralSelectionMethod",
    "INotify"
  ],
  "EveProceduralMethodCycling": [
    "EveProceduralMethodCycling",
    "IEveProceduralSelectionMethod",
    "INotify"
  ],
  "EveSphereVolume": [
    "EveSphereVolume",
    "IEveVolume",
    "INotify"
  ],
  "EveVirtualCameraBehaviourFloatBase": [
    "EveVirtualCameraBehaviourFloatBase",
    "INotify"
  ],
  "EveVirtualCameraBehaviourVector3Base": [
    "EveVirtualCameraBehaviourVector3Base",
    "INotify"
  ],
  "FollowASpline": [
    "FollowASpline",
    "IBehavior",
    "INotify"
  ],
  "Tr2Denoiser": [
    "Tr2Denoiser",
    "INotify"
  ],
  "Tr2ReflectionProbe": [
    "Tr2ReflectionProbe",
    "INotify"
  ],
  "Tr2ShadowMap": [
    "Tr2ShadowMap",
    "INotify"
  ],
  "EveEllipsoidVolume": [
    "EveEllipsoidVolume",
    "IEveVolume",
    "INotify"
  ],
  "SplineTunnelGroup": [
    "SplineTunnelGroup",
    "INotify"
  ]
};
test("native notification exposure survives removal of the implicit model callback", () =>
{
  for (const [name, expected] of Object.entries(tables))
  {
    const Constructor = getRegisteredConstructor(name);
    assert.ok(Constructor, name);
    assert.deepEqual([...mappedInterfaces(Constructor)].map(Type => getRegisteredClassName(Type)), expected.length ? ["IRoot", ...expected] : [], name);
  }
});
