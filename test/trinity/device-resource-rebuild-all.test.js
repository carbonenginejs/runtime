import assert from "node:assert/strict";
import test from "node:test";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { type } from "../../npm/dist/blue/exposure/index.js";
import { BeClasses, getClassRegistrations } from "../../npm/dist/blue/exposure/registry.js";
import { Tr2DeviceResource, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext, TriDevice } from "../../npm/dist/trinity/index.js";
import { Tr2BaseDeviceResourceAL, Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { TriStorageFlags } from "../../npm/dist/global/consts/graphics/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

/** Runs each level's _Destructor, most derived first, as C++ destruction does (RootRefLock::FinalDelete). Nothing else. */
function RunDestructors(object)
{
  for (const destructor of ClassInfo.exposeToBlue(object.constructor).compiled.teardown.destructors) destructor.call(object);
}

// The idle sweep releases TRISTORAGE_ALL, so everything it can
// reach must rebuild after ALL: OnPrepareResources creates what is missing (Tr2DeviceResource.h:47-62).
// Sweepable = registered with TriDevice after use and not _neverPurge. The sweep is mimicked directly
// (unregister, ReleaseResources(ALL)); the next use must prepare again with the same live AL object count.
await ImportAllDistModules();

/** Sweepable classes that cannot be prepared bare, with the reason. */
const SKIP = new Map([
  [ "Tr2DeviceResource", "the base itself; its _OnPrepareResources is abstract" ],
  [ "Tr2ReflectionProbe", "the stub has no compute stage; refusal and target rebuild are covered in swapchain-probe-device-resource.test.js" ],
  [ "EveLineSet", "bare set has no line effect, so it never prepares (before or after release)" ]
]);

/** Classes whose constructor takes what their release needs (Tr2Sprite2dDisplayList.cpp:52 dirties its owner). */
const BUILD = new Map([
  [ "Tr2Sprite2dDisplayList", Resource => new Resource({ SetDirty() {} }) ]
]);

/** Runs body on a fresh stub device and resource manager with resource creation allowed. */
function onStub(t, body)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  context.SetRenderContextAL(al);
  const previousManager = blue.resMan;
  blue.resMan = new BlueResMan();
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  try { return body(); }
  finally
  {
    blue.resMan = previousManager;
    context.SetRenderContextAL(previousAL);
  }
}

const candidates = getClassRegistrations().filter(({ type }) =>
  (type === Tr2DeviceResource || BeClasses.DynamicCast(type.prototype, Tr2DeviceResource) !== null) &&
  !(((ClassInfo.getData(type)?.flags ?? 0) & 1) !== 0));

test("discovery finds sweepable device resources, and every skip names one", () =>
{
  assert.ok(candidates.length > 40, `${candidates.length} device-resource classes`);
  for (const name of SKIP.keys()) assert.ok(candidates.some(entry => entry.name === name), `${name} is not a device resource`);
});

for (const { name, type: Resource } of candidates)
{
  test(`${name}: rebuilds after ReleaseResources(TRISTORAGE_ALL)`, { skip: SKIP.get(name) ?? false }, t => onStub(t, () =>
  {
    const build = BUILD.get(name);
    const resource = build ? build(Resource) : new Resource();
    try
    {
      resource.IsGood();
      if (resource._neverPurge || !TriDevice.GetResourcesRegistered().includes(resource))
      {
        t.diagnostic("not sweepable: _neverPurge or unregistered after use");
        return;
      }
      assert.equal(resource.PrepareResources(), true, "prepares bare");
      const prepared = Tr2BaseDeviceResourceAL.GetResourceCount();

      // A holder's unregister has the resource release everything (TRISTORAGE_ALL).
      TriDevice.UnregisterResource(resource);

      resource.IsGood();
      assert.ok(TriDevice.GetResourcesRegistered().includes(resource), "use registers it again");
      assert.equal(resource.PrepareResources(), true, "prepares again after ALL");
      assert.equal(Tr2BaseDeviceResourceAL.GetResourceCount(), prepared, "same live AL objects as the first prepare");
    }
    // A graph root ends through Destruct, and a resource, which refuses it, through its manager. A device
    // resource that is neither is ended by its holder's unregister.
    finally
    {
      if (typeof resource.Destruct !== "function") TriDevice.UnregisterResource(resource);
      else if (!resource.Destruct()) RunDestructors(resource);
    }
  }));
}
