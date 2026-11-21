import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import assert from "node:assert/strict";
import test from "node:test";
import { IPrioritizedObject } from "../../npm/dist/audio/trinity/audio/IPrioritizedObject.js";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

const methods = [
  "GetID", "GetPosition", "SetDistanceSqFromListener", "CalculateCullingWeight",
  "GetCullingWeight", "IsCulled", "Wake", "Cull"
];

test("IPrioritizedObject requires all eight native operations without adding model methods", () =>
{
  assert.deepEqual(Object.getOwnPropertyNames(IPrioritizedObject.prototype), [ "constructor", ...methods ]);
  const instance = new IPrioritizedObject();
  for (const method of methods)
  {
    assert.throws(() => instance[method](123), /must be implemented/u);
  }
  assert.equal("SetValues" in instance, false);
  assert.equal("Initialize" in instance, false);
  assert.equal(getRegisteredConstructor("IPrioritizedObject"), null);
  assert.equal(mappedInterfaces(IPrioritizedObject).size, 0);
});

test("IPrioritizedObject composes inheritance without fabricating a Blue exposure map", () =>
{
  class PrioritizedObject
  {
    static className = "PrioritizedObject";

    GetID() { return 7; }
    GetPosition() { return new Float32Array([ 1, 2, 3 ]); }
    SetDistanceSqFromListener(distanceSq) { this.distanceSq = distanceSq; }
    CalculateCullingWeight(now) { this.weight = now + this.distanceSq; }
    GetCullingWeight() { return this.weight; }
    IsCulled() { return this.culled; }
    Wake() { this.culled = false; }
    Cull() { this.culled = true; }
  }
  const getID = PrioritizedObject.prototype.GetID;
  CjsSchema.exposure.inherit(IPrioritizedObject)(PrioritizedObject, { kind: "class" }); CjsSchema.meta.define({ name: "PrioritizedObject" })(PrioritizedObject);
  const object = new PrioritizedObject();
  assert.equal(PrioritizedObject.prototype.GetID, getID);
  assert.equal(CjsGraph.cast(object, IPrioritizedObject), object);
  assert.equal(mappedInterfaces(PrioritizedObject).has(IPrioritizedObject), false);
  assert.equal(object.GetID(), 7);
  object.SetDistanceSqFromListener(9);
  object.CalculateCullingWeight(20);
  assert.equal(object.GetCullingWeight(), 29);
  object.Cull();
  assert.equal(object.IsCulled(), true);
  object.Wake();
  assert.equal(object.IsCulled(), false);
});
