import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { AudGeometry, AudPosition, AudStaticDataRepository, ITr2AudGeometry, ITr2AudWorld } from "../../npm/dist/audio/index.js";
import { IBluePlacementObserver, IInitialize, INotify } from "../../npm/dist/blue/index.js";

import { exposedInterfaces } from "../support/exposedInterfaces.js";

test("audio geometry and position retain native nominal interfaces without model helpers", () =>
{
  const geometry = new AudGeometry();
  assert.equal(BeClasses.DynamicCast(geometry, ITr2AudGeometry), geometry);
  assert.equal(BeClasses.DynamicCast({ SetGeometry() {}, SetGeometryTransform() {}, RemoveGeometry() {} }, ITr2AudGeometry), null);
  assert.deepEqual([...exposedInterfaces(AudGeometry)], [ExposureRoot, AudGeometry, ITr2AudGeometry]);
  const position = new AudPosition();
  assert.equal(BeClasses.DynamicCast(position, IBluePlacementObserver), position);
  assert.equal(exposedInterfaces(AudPosition).has(INotify), false);
  assert.equal(exposedInterfaces(AudPosition).has(IInitialize), false);
  position.UpdatePlacement([1, 0, 0], [0, 1, 0], [4, 5, 6]);
  assert.deepEqual(Array.from(position.value.position), [4, 5, 6]);
  for (const value of [geometry, position, new AudStaticDataRepository()])
  {
    assert.equal("__state" in value, false);
  }
});

test("audio metadata initialization remains an explicit catalog operation", () =>
{
  assert.equal(exposedInterfaces(AudStaticDataRepository).has(IInitialize), false);
  const catalog = new AudStaticDataRepository();
  assert.equal(catalog._initialized, false);
  catalog.Initialize({ Events: {}, SoundBanks: {}, WemFileIDs: {} });
  assert.equal(catalog._initialized, true);
});

test("ITr2AudWorld declares SetSceneOrigin as Carbon's pure virtual (trinityaudioapi 27fa986)", () =>
{
  assert.throws(() => new (class extends ITr2AudWorld {})().SetSceneOrigin(1, 2, 3));
});
