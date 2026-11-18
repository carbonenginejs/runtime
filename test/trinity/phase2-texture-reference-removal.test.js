import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { Copier, DictReader, INotify, IInitialize } from "../../npm/dist/blue/index.js";
import { GetResources } from "../../npm/dist/blue/getResources.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { Tr2TextureReference, ITr2TextureProvider, Tr2Event } from "../../npm/dist/trinity/core/index.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2TextureAL } from "../../npm/dist/trinityal/index.js";

// Real AL value ownership against a small CPU-only implementation. No context,
// device, resource acquisition or network is started by this fixture.
function textureValue()
{
  const value = new Tr2TextureAL();
  const state = { destroyed: 0 };
  const desc = { GetWidth: () => 8, GetHeight: () => 4, GetDepth: () => 2,
    GetType: () => 3, GetMipCount: () => 2, GetFormat: () => 87, GetArraySize: () => 6 };
  value._texture = { owners: 1, implementation: { IsValid: () => state.destroyed === 0,
    GetDesc: () => desc, GetName: () => "fixture", Destroy: () => { state.destroyed += 1; } } };
  return { value, state };
}

test("texture reference has exact nominal provider and native self-provider query", () =>
{
  const reference = new Tr2TextureReference();
  assert.equal(Object.getPrototypeOf(Tr2TextureReference.prototype), ITr2TextureProvider.prototype);
  assert.equal(CjsGraph.cast(reference, ITr2TextureProvider), reference);
  assert.deepEqual([...mappedInterfaces(Tr2TextureReference)], [ExposureRoot, Tr2TextureReference, ITr2TextureProvider]);
  assert.equal(CjsGraph.cast(reference, INotify), null);
  assert.equal(CjsGraph.cast(reference, IInitialize), null);
  for (const name of ["SetValues", "UpdateValues", "OnEvent", "GetResources", "Traverse", "Initialize"])
    assert.equal(name in reference, false, name);
});

test("provider prerequisite declares only its two native abstract methods", () =>
{
  assert.deepEqual(Object.getOwnPropertyNames(ITr2TextureProvider.prototype), ["constructor", "GetTexture", "OnTextureChange"]);
  assert.deepEqual([...mappedInterfaces(ITr2TextureProvider)], [ExposureRoot]);
  assert.throws(() => new ITr2TextureProvider().GetTexture(), /must be implemented/);
  assert.throws(() => new ITr2TextureProvider().OnTextureChange(() => {}), /must be implemented/);
});

test("texture reference declarations expose live readonly properties in native order", () =>
{
  const info = CjsSchema.getSchema(Tr2TextureReference);
  // The Tr2TextureAL it holds is a plain field: nothing of the abstraction layer is declared to the graph.
  // Carbon holds the event by value (Tr2TextureReference.h:41): an embedded Tr2Event.
  assert.deepEqual(info.members.map(field => [field.name, field.type.kind, field.type.className]), [["onTextureChange", "root", "Tr2Event"]]);
  assert.deepEqual(info.properties.map(field => field.name), ["width", "height", "depth", "type", "mipCount", "format", "arraySize", "name"]);
  for (const field of info.properties)
  {
    assert.equal(field.edit.read, true);
    assert.notEqual(field.edit.write, true);
    assert.notEqual(field.edit.persist, true);
  }
  for (const field of info.members) assert.notEqual(field.edit?.persist, true);
  const reference = new Tr2TextureReference();
  assert.deepEqual(info.properties.map(field => reference[field.name]), [0, 0, 0, 17, 0, 0, 1, ""]);
  const { value } = textureValue();
  reference.SetTexture(value);
  assert.deepEqual(info.properties.map(field => reference[field.name]), [8, 4, 2, 3, 2, 87, 6, "fixture"]);
  assert.throws(() => { reference.width = 32; }, TypeError);
  reference.SetTexture(null);
  value.Destroy();
  assert.equal(reference.width, 0);
});

test("texture replacement copies before release and preserves caller ownership", () =>
{
  const { value, state } = textureValue(), reference = new Tr2TextureReference();
  reference.SetTexture(value);
  const old = reference.GetTexture();
  assert.notEqual(old, value);
  assert.equal(old.Equals(value), true);
  reference.SetTexture(old);
  assert.equal(old.IsValid(), false);
  assert.equal(reference.GetTexture().IsValid(), true);
  assert.equal(state.destroyed, 0);
  value.Destroy();
  assert.equal(reference.GetTexture().IsValid(), true);
  reference.SetTexture(null);
  assert.equal(state.destroyed, 1);
  reference.SetTexture(null);
  assert.equal(state.destroyed, 1);
});

test("texture reference exposes native mutable storage and Tr2Event broadcasts", () =>
{
  const reference = new Tr2TextureReference(), calls = [];
  const owner = { OnChange() { calls.push(reference.GetTexture().IsValid()); } };
  const event = reference.OnTextureChange();
  assert.equal(event, reference.OnTextureChange());
  event.RegisterListener(owner, owner.OnChange);
  assert.throws(() => event.RegisterListener(owner, owner.OnChange), /already registered/);
  const { value } = textureValue();
  reference.SetTexture(value);
  reference.GetTexture().Destroy();
  event.Broadcast();
  assert.deepEqual(calls, [true, false]);
  event.UnregisterListener(owner, owner.OnChange);
  event.Broadcast();
  assert.equal(calls.length, 2);
  const mutator = { OnChange() { event.UnregisterListener(this); } };
  event.RegisterListener(mutator, mutator.OnChange);
  assert.throws(() => event.Broadcast(), /while broadcasting/);
  event.UnregisterListener(mutator);
  value.Destroy();
});

test("a texture reference yields no Blue resources and copies no texture or listeners", () =>
{
  const reference = new Tr2TextureReference();
  // The texture is a plain field, never walked; the event is an embedded Tr2Event, which is not a resource.
  reference.texture = new (class { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; })();
  assert.deepEqual(GetResources(reference, []), []);
  const copy = new Copier().CopyTo(reference);
  assert.equal(copy.GetTexture().IsValid(), false);
  assert.equal(copy.onTextureChange.constructor, Tr2Event);
  assert.deepEqual(copy.onTextureChange.listeners, []);
  const read = new DictReader({ declarations: true }).CreateObject({ _type: "Tr2TextureReference" });
  assert.equal(read.constructor, Tr2TextureReference);
  assert.equal(read.GetTexture().IsValid(), false);
  assert.throws(() => read.Save("unused"), /not implemented/);
});

test("effect owner reuses its provider and releases only its own AL value share", () =>
{
  const effect = new Tr2Effect(), first = textureValue(), second = textureValue();
  effect.SetParameter__TextureAL("InputTexture", first.value);
  const parameter = effect.GetResourceByName("InputTexture"), reference = parameter.GetTextureProvider();
  assert.equal(CjsGraph.cast(reference, ITr2TextureProvider), reference);
  const events = [];
  const listener = { Changed() { events.push(reference.GetTexture().IsValid()); } };
  reference.OnTextureChange().RegisterListener(listener, listener.Changed);
  first.value.Destroy();
  effect.SetParameter__TextureAL("InputTexture", second.value);
  assert.equal(parameter.GetTextureProvider(), reference);
  assert.equal(first.state.destroyed, 1);
  assert.equal(events.length, 1);
  assert.equal(events[0], true);
  effect.ClearAllResources();
  assert.equal(reference.GetTexture().IsValid(), false);
  assert.equal(events.at(-1), false);
  assert.equal(second.state.destroyed, 0);
  assert.equal(second.value.IsValid(), true);
  second.value.Destroy();
  assert.equal(second.state.destroyed, 1);
  effect.Destruct();
});
