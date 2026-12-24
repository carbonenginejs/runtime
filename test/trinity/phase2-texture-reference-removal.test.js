import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { Copier, DictReader, INotify, IInitialize } from "../../npm/dist/blue/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { Tr2TextureReference, ITr2TextureProvider, Tr2Event } from "../../npm/dist/trinity/core/index.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2TextureAL } from "../../npm/dist/trinityal/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
const { memberRows, propertyRows } = classRows(ClassInfo);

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
  assert.equal(BeClasses.DynamicCast(reference, ITr2TextureProvider), reference);
  assert.deepEqual([...exposedInterfaces(Tr2TextureReference)], [ExposureRoot, Tr2TextureReference, ITr2TextureProvider]);
  assert.equal(BeClasses.DynamicCast(reference, INotify), null);
  assert.equal(BeClasses.DynamicCast(reference, IInitialize), null);
  for (const name of ["UpdateValues", "OnEvent", "GetResources", "Initialize"])
    assert.equal(name in reference, false, name);
});

test("provider prerequisite declares only its two native abstract methods", () =>
{
  assert.deepEqual(Object.getOwnPropertyNames(ITr2TextureProvider.prototype), ["constructor", "GetTexture", "OnTextureChange"]);
  assert.deepEqual([...exposedInterfaces(ITr2TextureProvider)], []);
  assert.throws(() => new ITr2TextureProvider().GetTexture(), /must be implemented/);
  assert.throws(() => new ITr2TextureProvider().OnTextureChange(() => {}), /must be implemented/);
});

test("texture reference declarations expose live readonly properties in native order", () =>
{
  // Carbon holds the texture and the event by value (Tr2TextureReference.h:40-41): an embedded Tr2TextureAL, which
  // ends with the reference, and an embedded Tr2Event.
  assert.deepEqual(memberRows(Tr2TextureReference).map(field => [field.name, VarEntry.typeNameOf(field), (field.structClass ?? field.edgeType?.[0] ?? null)]), [["texture", "root", "Tr2TextureAL"], ["onTextureChange", "root", "Tr2Event"]]);
  assert.deepEqual(propertyRows(Tr2TextureReference).map(field => field.name), ["width", "height", "depth", "type", "mipCount", "format", "arraySize", "name"]);
  for (const field of propertyRows(Tr2TextureReference))
  {
    assert.equal(((field.editFlags & EDITFLAGS.READ) !== 0), true);
    assert.notEqual(((field.editFlags & EDITFLAGS.WRITE) !== 0), true);
    assert.notEqual(((field.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  }
  for (const field of memberRows(Tr2TextureReference)) assert.notEqual(((field.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  const reference = new Tr2TextureReference();
  assert.deepEqual(propertyRows(Tr2TextureReference).map(field => reference[field.name]), [0, 0, 0, 17, 0, 0, 1, ""]);
  const { value } = textureValue();
  reference.SetTexture(value);
  assert.deepEqual(propertyRows(Tr2TextureReference).map(field => reference[field.name]), [8, 4, 2, 3, 2, 87, 6, "fixture"]);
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
  const { value } = textureValue();
  reference.SetTexture(value);
  reference.GetTexture().Destroy();
  event.Broadcast();
  assert.deepEqual(calls, [true, false]);
  event.UnregisterListener(owner, owner.OnChange);
  event.Broadcast();
  assert.equal(calls.length, 2);
  // Carbon prohibits this (Tr2Event.h:11) only by an assert, compiled out of release with m_inBroadcast (:52-54, :96,
  // :107-110): nothing refuses an owner removing itself from its callback, and the owner-only form removes it (:97-101).
  const mutator = { OnChange() { event.UnregisterListener(this); } };
  event.RegisterListener(mutator, mutator.OnChange);
  event.Broadcast();
  assert.deepEqual(event.listeners, []);
  // The owner-only form's not-registered assert (:99-100) is compiled out too: nothing to remove is no error.
  event.UnregisterListener(mutator);
  assert.deepEqual(event.listeners, []);
  value.Destroy();
});

test("Tr2Event appends every registration and removes one per member or all per owner (Tr2Event.h:94-102, 126-141)", () =>
{
  const event = new Tr2Event(), owner = { calls: 0, OnChange() { this.calls++; } };
  event.RegisterListener(owner, owner.OnChange);
  event.RegisterListener(owner, owner.OnChange);
  event.Broadcast();
  assert.equal(owner.calls, 2);
  event.UnregisterListener(owner, owner.OnChange);
  event.Broadcast();
  assert.equal(owner.calls, 3);
  event.RegisterListener(owner, owner.OnChange);
  event.UnregisterListener(owner);
  event.Broadcast();
  assert.equal(owner.calls, 3);
  // Carbon known defect CE-469 (Tr2Event.h:134-141): an unmatched pair removes nothing, where Carbon erases end(),
  // undefined behaviour with nothing defined to reproduce; the other owner's entry stays.
  const other = { OnChange() {} };
  event.RegisterListener(other, other.OnChange);
  event.UnregisterListener(owner, owner.OnChange);
  assert.equal(event.listeners.length, 1);
});

test("a texture reference yields no Blue resources and copies no texture or listeners", () =>
{
  const reference = new Tr2TextureReference();
  // The texture is an embedded Tr2TextureAL and the event an embedded Tr2Event; neither is a resource.
  assert.deepEqual(blue.traversal.GetResources(reference, []), []);
  const copy = new Copier().CopyTo(reference);
  assert.equal(copy.GetTexture().IsValid(), false);
  assert.equal(copy.onTextureChange.constructor, Tr2Event);
  assert.deepEqual(copy.onTextureChange.listeners, []);
  const read = new DictReader().CreateObject({ _type: "Tr2TextureReference" });
  assert.equal(read.constructor, Tr2TextureReference);
  assert.equal(read.GetTexture().IsValid(), false);
  assert.throws(() => read.Save("unused"), /not implemented/);
});

test("effect owner reuses its provider and releases only its own AL value share", () =>
{
  const effect = new Tr2Effect(), first = textureValue(), second = textureValue();
  effect.SetParameter__TextureAL("InputTexture", first.value);
  const parameter = effect.GetResourceByName("InputTexture"), reference = parameter.GetTextureProvider();
  assert.equal(BeClasses.DynamicCast(reference, ITr2TextureProvider), reference);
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
