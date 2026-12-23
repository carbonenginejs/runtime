import assert from "node:assert/strict";
import test from "node:test";
import { TriValueBinding, Tr2FloatParameter } from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";

for (const weak of [false, true])
{
  test(`value-binding teardown unregisters a ${weak ? "weak" : "strong"} destination without detaching its peer`, () =>
  {
    const source = new Tr2FloatParameter(), destination = new Tr2FloatParameter();
    const owner = new TriValueBinding(), peer = new TriValueBinding();
    for (const binding of [owner, peer])
    {
      if (weak) binding.CreateWeakBinding(source, "value", destination, "value");
      else
      {
        binding.SetSource("value", source);
        binding.SetDestination("value", destination);
        binding.Initialize();
      }
      assert.equal(binding.IsValid(), true);
    }
    const first = new Float32Array(1), second = new Float32Array(1);
    destination.SetDestination(first, 4);
    assert.equal(owner._reroutedDestination, first);
    assert.equal(peer._reroutedDestination, first);
    blue.desMan.FinalDelete(owner);
    blue.desMan.FinalDelete(owner);
    destination.SetDestination(second, 4);
    assert.equal(owner._reroutedDestination, first);
    assert.equal(peer._reroutedDestination, second);
    assert.equal(owner.GetCurrentDestinationObject(), destination);
    blue.desMan.FinalDelete(peer);
  });
}

test("value-binding teardown accepts absent and non-reroutable endpoints", () =>
{
  const binding = new TriValueBinding();
  blue.desMan.FinalDelete(binding);
  binding.SetDestination("value", { value: 0 });
  blue.desMan.FinalDelete(binding);
  blue.desMan.FinalDelete(binding);
});
