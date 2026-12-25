import { Tr2DeviceResource } from "../../npm/dist/trinity/index.js";

import assert from "node:assert/strict";
import test from "node:test";

import { blue } from "../../npm/dist/blue/index.js";
import {
  trinity,
  Tr2RenderContext_GetMainThreadRenderContext,
  Tr2Renderer,
  TriDevice, TriCurveSet,
  Tr2GpuParticleSystem, EveSpaceScene, EveUpdateContext, EveShip2, Tr2Effect,
  Tr2OcclusionBuffer, Tr2VariableStore, GetGlobalGpuResourcePool, GpuResourceHandle
} from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub, ALResult } from "../../npm/dist/trinityal/index.js";
import { PixelFormat, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { MarkerTag } from "../support/markerTags.js";
import { InitializeTrinityStub } from "../support/trinityStub.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { withMethods } from "../support/withMethods.js";

/** Runs each level's _Destructor, most derived first, as C++ destruction does (RootRefLock::FinalDelete). Nothing else. */
function RunDestructors(object)
{
  for (const destructor of ClassInfo.exposeToBlue(object.constructor).compiled.teardown.destructors) destructor.call(object);
}

// The renderer clock and the device size read trinity.device.
InitializeTrinityStub();


/**
 * A device on the ambient context with a live stub backend, torn down after.
 *
 * The ambient context and `blue.os` are both process-wide, so anything that
 * creates a device has to put them back or the next test inherits a registered
 * device and a frame counter that already moved.
 */
function withDevice(body)
{
  const previousDevice = trinity.device;
  const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
  renderContext.SetRenderContextAL(new Tr2RenderContextALStub());

  const device = new TriDevice();
  trinity.device = device;

  try
  {
    body(device, renderContext);
  }
  finally
  {
    blue.os.UnregisterForTicks(device, TriDevice.TICK_COOKIE);
    trinity.device = previousDevice;
  }
}


test("CreateSimpleDevice brings a device up; Trinity, not the device, holds the tick", () =>
{
  withDevice((device) =>
  {
    assert.equal(device.DeviceExists(), false, "no backend device before creation");

    assert.equal(device.CreateSimpleDevice({ canvas: true }, 800, 600), true);

    assert.equal(device.DeviceExists(), true);
    assert.equal(device.width, 800);
    assert.equal(device.height, 600);

    // Carbon's CreateSimpleDevice ends by registering the device for ticks
    // (TriDevice.cpp:310); here Trinity registers and forwards the tick.
    assert.equal(blue.os.IsRegisteredForTicks(device), false);
    assert.equal(blue.os.IsRegisteredForTicks(trinity), true);
  });
});


test("creation fills the viewport and the present parameters from its arguments", () =>
{
  withDevice((device) =>
  {
    device.CreateSimpleDevice({ canvas: true }, 640, 480);

    assert.equal(device.viewport.width, 640);
    assert.equal(device.viewport.height, 480);
    assert.equal(device.viewport.minZ, 0);
    assert.equal(device.viewport.maxZ, 1);

    const pp = device.GetPresentParameters();
    assert.equal(pp.mode.width, 640);
    assert.equal(pp.mode.height, 480);
    assert.equal(pp.windowed, true);
    assert.equal(pp.software, false);

    // No backend here reports a variable refresh rate, and the device records
    // that rather than refusing to be created over it.
    assert.equal(pp.variableRefreshRateSupported, false);
  });
});


test("SetPresentParameters hands the render context the adapter and the present parameters", () =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const previous = context.GetRenderContextAL();
  const backend = new Tr2RenderContextALStub();
  const calls = [];
  backend.SetPresentParameters = (...args) => { calls.push(args); return ALResult.S_OK; };
  context.SetRenderContextAL(backend);
  try
  {
    const presentParameters = { software: false };
    assert.equal(new TriDevice().SetPresentParameters(2, presentParameters), true);
    assert.deepEqual(calls, [ [ 2, presentParameters ] ]);
  }
  finally
  {
    context.SetRenderContextAL(previous);
  }
});

test("the script upscaling, raytracing and render-context methods follow Carbon (TriDevice.cpp:1108-1112, :1346-1403)", () =>
{
  withDevice((device, renderContext) =>
  {
    assert.equal(device.GetRenderContext(), renderContext);

    // SetUpscaling (cpp:1346-1352) stores the three values and marks a change only when one differs.
    device.SetUpscaling(device.upscalingTechnique, device.upscalingSetting, device.frameGeneration);
    assert.equal(device._upscalingChanged, false);
    device.SetUpscaling(2, 3, true);
    assert.equal(device._upscalingChanged, true);
    assert.deepEqual([ device.upscalingTechnique, device.upscalingSetting, device.frameGeneration ], [ 2, 3, true ]);

    // The stub creates no upscaling context, so the id is INVALID_CONTEXT_ID (cpp:1367-1372) and, with a technique
    // set, the render resolution is (-1, -1) (cpp:1384-1396).
    assert.equal(device.CreateUpscalingContext(64, 64, 0, 0, false), 0xffffffff);
    assert.deepEqual(Array.from(device.GetRenderResolution(0)), [ -1, -1 ]);

    // g_raytracingEnabled && caps.SupportsRaytracing() (cpp:1399-1403); the stub's caps answer false.
    assert.equal(TriDevice.raytracingEnabled, true);
    assert.equal(device.SupportsRaytracing(), false);
  });
});

test("a fullscreen device is refused, naming what is missing", () =>
{
  withDevice((device) =>
  {
    assert.throws(
      () => device.CreateSimpleDevice({ canvas: true }, 800, 600, TriDevice.DeviceScreenType.FULLSCREEN),
      /display-mode enumeration/u
    );
    assert.equal(blue.os.IsRegisteredForTicks(device), false, "and nothing was registered");
  });
});


test("SetPresentation adopts parameters; null tears down", () =>
{
  withDevice((device) =>
  {
    const accepted = device.SetPresentation(0, {
      mode: { width: 1024, height: 768 },
      outputWindow: { canvas: true }
    });

    assert.equal(accepted, true);
    assert.equal(device.width, 1024);
    assert.equal(device.height, 768);
    assert.equal(device.adapter, 0);
    assert.equal(blue.os.IsRegisteredForTicks(device), false, "Trinity holds the tick, not the device");

    // Carbon's null branch: the App saying it is done.
    assert.equal(device.SetPresentation(0, null), true);
    assert.equal(device.width, 0);
    assert.equal(device.height, 0);
    assert.equal(device.GetOutputWindow(), null);
  });
});


test("the pump runs the whole frame: update, present, then the frame body", () =>
{
  withDevice((device) =>
  {
    device.CreateSimpleDevice({ canvas: true }, 320, 240);

    const order = [];
    device.SetRenderJobs({
      RunUpdate: () => order.push("RunUpdate"),
      Run: () => order.push("Run")
    });
    device.AddPostUpdateCallback(() => order.push("postUpdate"));

    const before = Tr2Renderer.GetCurrentFrameCounter();
    blue.os.PumpOS();

    assert.equal(Tr2Renderer.GetCurrentFrameCounter(), before + 1, "one frame per pump");

    // TriDeviceStub.cpp:16-28. The update pass and the post-update callbacks
    // run first, then the PREVIOUS frame is presented, then Render draws the
    // new one - which is why Run comes last.
    assert.deepEqual(order, [ "RunUpdate", "postUpdate", "Run" ]);

    // A callback runs once (TriDevice.cpp:1192 queues it on a BlueCallbackMan).
    blue.os.PumpOS();
    assert.deepEqual(order.slice(3), [ "RunUpdate", "Run" ]);
  });
});


test("an invalidated device loses its render context; the tick stays Trinity's", () =>
{
  withDevice((device) =>
  {
    device.CreateSimpleDevice({ canvas: true }, 320, 240);

    const before = Tr2Renderer.GetCurrentFrameCounter();
    blue.os.PumpOS();
    assert.equal(Tr2Renderer.GetCurrentFrameCounter(), before + 1);

    device.InvalidateAndUnregisterForTicks();
    assert.equal(device.DeviceExists(), false, "the render context went with it");

    // Carbon unregisters the device here (TriDevice.cpp:690); Trinity owns the
    // tick and stops it in Shutdown, so the pump still reaches the device.
    blue.os.PumpOS();
    assert.equal(Tr2Renderer.GetCurrentFrameCounter(), before + 2);
  });
});


test("the device resource registry is prepared and released with the device", () =>
{
  const events = [];
  const resource = {
    PrepareResources: () => events.push("prepare"),
    ReleaseResources: (storage) => events.push([ "release", storage ]),
    // Tr2DeviceResource's fields, which every registered resource declares.
    _neverPurge: false, _state: 0, _stamp: 0, _generation: 0, _registeredGeneration: -1, _retryAt: 0
  };

  TriDevice.RegisterResource(resource, Infinity);
  assert.ok(TriDevice.GetResourcesRegistered().includes(resource));

  try
  {
    withDevice((device) =>
    {
      device.CreateSimpleDevice({ canvas: true }, 64, 64);
      assert.ok(events.includes("prepare"), "creation prepares registered resources");

      events.length = 0;
      device.InvalidateAndUnregisterForTicks();

      // TRISTORAGE_ALL, because the device itself is going away.
      assert.deepEqual(events, [ [ "release", 3 ] ]);
    });
  }
  finally
  {
    Tr2DeviceResource.prototype._Destructor.call(resource);
  }

  assert.equal(TriDevice.GetResourcesRegistered().includes(resource), false);
});


test("device release reaches the occlusion buffer, the global pool and the shadow publications; each owner lives on", () =>
{
  withDevice((device, renderContext) =>
  {
    device.CreateSimpleDevice({ canvas: true }, 64, 64);

    // Carbon's function-local statics (EveOccluder.cpp:59-63, Tr2GpuResourcePool.cpp:331-335). Both are
    // process-wide, so the test reads the state it finds rather than assuming a fresh one. AllocateOffset registers
    // the occlusion buffer (its first KeepAlive) and grows it when no slot is free. Its GPU-writable AL buffer is
    // never made on the stub, which refuses a buffer nothing can write (Tr2BufferALStub.Create), so only the
    // registry walk is checked for it here; the shadow texture below covers DestroyDeviceResources.
    const occlusion = Tr2OcclusionBuffer.getInstance();
    const offset = occlusion.AllocateOffset();
    const slots = [];
    for (let i = 0; i < occlusion.size; i += Tr2OcclusionBuffer.ELEMENT_SIZE) slots.push(i);
    assert.ok(slots.length > 0);
    occlusion.clear.length = 0;

    const pool = GetGlobalGpuResourcePool();
    pool.Free(pool.GetTempTexture__WidthHeight("t", 4, 4, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, Tr2GpuUsage.RENDER_TARGET));
    assert.ok(pool.DebugGetAllTempTextures().length > 0);

    // The store creates and keeps the shadow publications' references (Tr2VariableStore.cpp:219-237).
    const empty = () => new GpuResourceHandle();
    EveSpaceScene.registerWithVariableStore({
      shadowMap: empty(),
      cascadedShadowDepth: empty(),
      pointLightShadowMap: empty(),
      pointLightShadowDepth: empty()
    }, pool);
    const shadowReference = Tr2VariableStore.globalStore().FindVariable("EveSpaceSceneShadowMap").GetValue();
    const shadowTexture = shadowReference.GetTexture().TrinityALImpl_GetObject();
    assert.equal(shadowReference.GetTexture().IsValid(), true);

    const registered = TriDevice.GetResourcesRegistered();
    for (const resource of [ occlusion, pool ]) assert.ok(registered.includes(resource));

    device.InvalidateAndUnregisterForTicks();

    // ReleaseResources( TRISTORAGE_ALL ) on each (TriDevice.cpp:484, :515): the occlusion buffer requeues every
    // slot (EveOccluder.cpp:81-91), the pool drops its records (Tr2GpuResourcePool.cpp:314-323), and the shadow
    // texture goes with every other device object (DestroyDeviceResources, TriDevice.cpp:592).
    assert.deepEqual(occlusion.clear, slots);
    assert.equal(pool.DebugGetAllTempTextures().length, 0);
    assert.equal(shadowTexture.IsRegistered(), false);
    assert.equal(Tr2VariableStore.globalStore().FindVariable("EveSpaceSceneShadowMap").GetValue(), shadowReference);

    assert.equal(Tr2OcclusionBuffer.getInstance(), occlusion);
    assert.equal(GetGlobalGpuResourcePool(), pool);
    assert.equal(Tr2VariableStore.globalStore().FindVariable("FlareOcclusionBuffer").GetValue(), occlusion.buffer);
    occlusion.DestroyOffset(offset);
  });
});


test("OnSimClockRebase carries the device's simulation clock with the move", () =>
{
  const device = new TriDevice();
  device.OnTick(10000000, 10000000);
  assert.equal(device.simTime, 10000000);

  // The server moved simulation time forward by one second.
  device.OnSimClockRebase(10000000, 20000000);
  assert.equal(device.simTime, 20000000);
});


test("Update advances playing curve sets and drops the finished ones", () =>
{
  const device = new TriDevice();
  const updated = [];

  const playing = Object.assign(new TriCurveSet(), {
    Update__RealTimeSimTime: (realTime, simTime) => updated.push([ "playing", realTime, simTime ]),
    IsPlaying: () => true
  });
  const finished = Object.assign(new TriCurveSet(), {
    Update__RealTimeSimTime: () => updated.push([ "finished" ]),
    IsPlaying: () => false
  });

  device.curveSets.push(playing, finished);
  device.Update(5, 7);

  // Both are updated, because Carbon updates before it prunes.
  assert.deepEqual(updated, [ [ "playing", 5, 7 ], [ "finished" ] ]);
  assert.deepEqual([ ...device.curveSets ], [ playing ], "and only the playing one survives");
});

test("device registry snapshots cannot mutate membership and retain their original contents", () =>
{
  const resource = {
    PrepareResources() {}, ReleaseResources() {},
    // Tr2DeviceResource's fields, which every registered resource declares.
    _neverPurge: false, _state: 0, _stamp: 0, _generation: 0, _registeredGeneration: -1, _retryAt: 0
  };
  TriDevice.RegisterResource(resource, Infinity);
  try
  {
    const before = TriDevice.GetResourcesRegistered();
    assert.ok(Array.isArray(before), "snapshot contract of native TriDevice.cpp:1061-1065");
    assert.ok(before.includes(resource));
    const independent = TriDevice.GetResourcesRegistered();
    independent.length = 0;
    assert.ok(TriDevice.GetResourcesRegistered().includes(resource), "editing a snapshot cannot unregister resources");
    Tr2DeviceResource.prototype._Destructor.call(resource);
    assert.ok(before.includes(resource), "existing snapshot is not live");
    assert.equal(TriDevice.GetResourcesRegistered().includes(resource), false);
  }
  finally { Tr2DeviceResource.prototype._Destructor.call(resource); }
});

test("particle final-owner Destruct detaches nine effect stores once and unregisters immediately", t =>
{
  const system = new Tr2GpuParticleSystem();
  const other = new Tr2GpuParticleSystem();
  const events = [];
  const slots = [ "emit", "update", "render", "clear", "setDrawParameters", "setSortParameters", "sort", "sortStep", "sortInner" ];
  for (const slot of slots)
  {
    system[slot] = withMethods(t, new Tr2Effect(), {
      StartUpdate() { events.push([ slot, "start" ]); },
      SetVariableStore(store) { events.push([ slot, "store", store ]); },
      EndUpdate() { events.push([ slot, "end" ]); }
    });
  }
  try
  {
    assert.ok(TriDevice.GetResourcesRegistered().includes(system));
    system.ReleaseResources(3);
    assert.ok(TriDevice.GetResourcesRegistered().includes(system), "cpp:180-198 device reset is not object destruction");
    assert.notEqual(system._variableStore, null);
    assert.equal(system.PrepareResources(), true, "an active resource remains preparable after reset");
    system.Destruct();
    assert.equal(TriDevice.GetResourcesRegistered().includes(system), false, "Tr2DeviceResource.cpp:15-18 base destructor unregisters");
    assert.ok(TriDevice.GetResourcesRegistered().includes(other), "unrelated resources stay registered");
    assert.equal(system._variableStore, null);
    assert.deepEqual(events, slots.flatMap(slot => [ [ slot, "start" ], [ slot, "store", null ], [ slot, "end" ] ]), "Tr2GpuParticleSystem.cpp:106-119 preserves every effect update boundary");
    system.Destruct();
    assert.equal(events.length, 27, "explicit teardown is idempotent");
  }
  finally
  {
    TriDevice.UnregisterResource(system);
    TriDevice.UnregisterResource(other);
  }
});


test("scene and context setters preserve a shared system until its final caller tears down", () =>
{
  const scene = new EveSpaceScene(), context = new EveUpdateContext();
  const shared = new Tr2GpuParticleSystem(), replacement = new Tr2GpuParticleSystem();
  const slots = ["emit", "update", "render", "clear", "setDrawParameters", "setSortParameters", "sort", "sortStep", "sortInner"];
  for (const slot of slots) { shared[slot] = new Tr2Effect(); shared.SetVariableStore(shared[slot]); }
  const store = shared._variableStore;
  const effects = slots.map(slot => shared[slot]);
  try
  {
    scene.SetGpuParticleSystem(shared); context.SetGpuParticleSystem(shared);
    scene.SetGpuParticleSystem(replacement);
    assert.ok(context.GetGpuParticleSystem() === shared, "EveUpdateContext.h:74 retains shared Tr2GpuParticleSystemPtr meaning");
    assert.ok(TriDevice.GetResourcesRegistered().includes(shared));assert.ok(shared._variableStore === store);
    for (const slot of slots) assert.ok(shared[slot].variableStore === store, "other owner's effects remain connected");
    scene.SetGpuParticleSystem(shared);context.SetGpuParticleSystem(replacement);
    assert.ok(scene.GetGpuParticleSystem() === shared, "EveSpaceScene.h:526 forwards the same shared assignment");
    assert.ok(TriDevice.GetResourcesRegistered().includes(shared));assert.ok(shared._variableStore === store);
    const oldHull = new EveShip2(), nextHull = new EveShip2();
    scene.objects.Append(oldHull);scene.objects.Append(nextHull);(scene.objects.indexOf(oldHull) !== -1 && scene.objects.Remove(scene.objects.indexOf(oldHull)));
    assert.ok(scene.GetGpuParticleSystem() === shared, "ordinary hull swap leaves scene-owned particles alive");
    assert.ok(TriDevice.GetResourcesRegistered().includes(shared));assert.ok(shared._variableStore === store);
    // This caller owns the only remaining scene reference. Mirror the existing
    // demo.dispose boundary after its rendering loop has been stopped.
    const finalSystem = scene.GetGpuParticleSystem();scene.SetGpuParticleSystem(null);
    assert.ok(TriDevice.GetResourcesRegistered().includes(finalSystem), "even final setter is assignment only");
    finalSystem.Destruct();
    assert.equal(scene.GetGpuParticleSystem(), null);assert.equal(TriDevice.GetResourcesRegistered().includes(shared), false);
    assert.equal(shared._variableStore, null);for (const effect of effects) assert.equal(effect.variableStore, null);
    assert.ok(context.GetGpuParticleSystem() === replacement && TriDevice.GetResourcesRegistered().includes(replacement), "other system remains owned and registered");
    assert.ok(slots.every(slot => shared[slot] === null) && effects.every(effect => effect.IsPendingDestruct()), "final owner detaches effect stores and lets go of its effects without ending them");
    finalSystem.Destruct();assert.equal(TriDevice.GetResourcesRegistered().includes(shared), false);
  }
  finally {scene.SetGpuParticleSystem(null);context.SetGpuParticleSystem(null);shared.Destruct();replacement.Destruct();}
});

test("TriDevice.minimumModelLOD is an accessor over Get/SetMinimumModelLOD (TriDevice.cpp:1501-1528)", async () =>
{
  const device = new TriDevice();
  assert.equal(device.GetMinimumModelLOD(), 0, "m_minimumModelLOD starts at 0 (TriDevice.cpp:176)");

  device.minimumModelLOD = 2;
  assert.equal(device.GetMinimumModelLOD(), 2);
  assert.equal(device.minimumModelLOD, 2);

  // A changed value reloads every registered geometry resource; an unchanged one does nothing.
  const { TriGeometryRes } = await import("../../npm/dist/trinity/resources/index.js");
  const geometry = new TriGeometryRes();
  const reloads = [];
  geometry.Reload = () => { reloads.push("reload"); return true; };
  TriDevice.RegisterResource(geometry, Infinity);
  try
  {
    device.SetMinimumModelLOD(2);
    assert.deepEqual(reloads, [], "unchanged: no reload");
    device.SetMinimumModelLOD(1);
    assert.deepEqual(reloads, [ "reload" ]);
    assert.equal(device.minimumModelLOD, 1);
  }
  finally
  {
    RunDestructors(geometry);
    // The value is process-wide, as Carbon's one device holds it; later loads in this file read it.
    device.SetMinimumModelLOD(0);
  }

  const property = ClassInfo.exposeToBlue(TriDevice).memberTable.filter(row => row.role === "property").find(entry => entry.name === "minimumModelLOD");
  // MAP_PROPERTY: a property row with a setter, READWRITE and not persisted.
  const { EDITFLAGS } = await import("../../npm/dist/blue/exposure/consts/index.js");
  assert.equal(property.isProperty, true);
  assert.equal(property.editFlags & (EDITFLAGS.READWRITE | EDITFLAGS.PERSIST), EDITFLAGS.READWRITE);
  // The value lives in minimumModelLOD.js, beside the device (an ES module import cycle), so the reader is adapted.
  assert.equal(MarkerTag("TriDevice", "GetMinimumModelLOD"), "adapted");
  assert.equal(MarkerTag("TriDevice", "SetMinimumModelLOD"), "adapted");
});
