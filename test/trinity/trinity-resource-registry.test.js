// CjsTrinity: Carbon's registry, the scene-content sweep, SetDevice, Initialize
// and Shutdown. Registering keeps one entry; UnregisterResource destructs; the
// sweep, run every sweep interval of Blue frame time, releases what is unused
// past the one rule and drops stale entries; the device is handed in and
// replaced only through SetDevice.
import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";

import { blue } from "../../npm/dist/blue/index.js";
import { CjsTrinity, trinity, TriDevice, CjsTriDeviceResources, TriStorageFlags, Tr2Renderer } from "../../npm/dist/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { cjs } from "../../npm/dist/core/index.js";

let previousResources, previousGenerations;
beforeEach(() => {
  previousResources = TriDevice.resources._resourcesRegistered;
  previousGenerations = TriDevice.resources._registeredGenerations;
  TriDevice.resources._resourcesRegistered = [];
  TriDevice.resources._registeredGenerations = [];
});
afterEach(() => {
  // The tests below use the one trinity; none leaves a device behind.
  trinity.device = null;
  TriDevice.resources._resourcesRegistered = previousResources;
  TriDevice.resources._registeredGenerations = previousGenerations;
});

/**
 * A stand-in device resource that counts its releases.
 *
 * @param {string} name A label for failures.
 * @returns {object} The resource.
 */
function resource(name)
{
  return {
    name, releases: 0, ReleaseResources() { this.releases++; },
    // Tr2DeviceResource's fields, which every registered resource declares.
    _neverPurge: false, _state: 0, _stamp: 0, _generation: 0, _registeredGeneration: -1, _retryAt: 0
  };
}

/**
 * A stand-in device that records what Trinity asks of it.
 *
 * @returns {object} The device.
 */
function device()
{
  return {
    prepared: 0, released: [], ticks: 0, initialized: 0,
    InitD3DDevice() { this.initialized++; },
    PrepareDeviceResources() { this.prepared++; },
    ReleaseDeviceResources(storage) { this.released.push(storage); },
    OnTick() { this.ticks++; }
  };
}

test("there is one trinity: a second construction throws", () =>
{
  assert.throws(() => new CjsTrinity(), /singleton/);
  assert.equal(CjsTrinity.instance, trinity);
});

test("Carbon's registry: registering twice keeps one entry, before any device", () =>
{
  const holder = trinity;
  const r = resource("r");
  TriDevice.RegisterResource(r);
  TriDevice.RegisterResource(r);
  assert.equal(holder.device, null);
  assert.deepEqual(TriDevice.GetResourcesRegistered(), [ r ]);
  assert.equal(Object.hasOwn(holder, "_resourcesRegistered"), false);
  assert.deepEqual(TriDevice.GetResourcesRegistered(), [ r ]);
  const active = new TriDevice();
  assert.deepEqual(active.GetResourcesRegistered(), [ r ]);
  active.UnregisterResource(r);
  assert.deepEqual(TriDevice.GetResourcesRegistered(), []);
});

test("SetDevice: the same device again does nothing", () =>
{
  const holder = trinity;
  const d = device();
  holder.SetDevice(d);
  holder.SetDevice(d);
  assert.equal(d.initialized, 1);
  assert.equal(d.prepared, 1);
  assert.deepEqual(d.released, []);
});

test("SetDevice: a swap releases from the old device, then takes up the device and prepares on the new", () =>
{
  const holder = trinity;
  const order = [];
  const first = device(), second = device();
  first.ReleaseDeviceResources = storage => order.push([ "release first", storage, holder.device === first ]);
  second.InitD3DDevice = () => order.push([ "init second", holder.device === second ]);
  second.PrepareDeviceResources = () => order.push([ "prepare second", holder.device === second ]);
  holder.SetDevice(first);
  holder.SetDevice(second);
  // TriDevice::CreateDevice ends with InitD3DDevice, then PrepareDeviceResources (TriDevice.cpp:299, :308).
  assert.deepEqual(order, [ [ "release first", TriStorageFlags.TRISTORAGE_ALL, true ], [ "init second", true ], [ "prepare second", true ] ]);
  assert.equal(holder.device, second);
});

test("SetDevice(null) throws: clearing is Shutdown's", () =>
{
  const holder = trinity;
  assert.throws(() => holder.SetDevice(null), /Shutdown clears it/);
});

test("Initialize runs Trinity's start-up; SetDevice takes the device", t =>
{
  const holder = trinity;
  const renderer = t.mock.method(Tr2Renderer, "initialize", () => {});
  assert.equal(holder.Initialize(), holder);
  for (const name of [ "BlitOriginal", "BlitCurrent", "g_texelSize" ]) assert.ok(holder.variableStore.FindVariable(name), `${name} is registered`);
  assert.equal(renderer.mock.callCount(), 1);
  assert.ok(holder.fontManager, "Initialize creates the font manager (trinity.cpp:290)");
  assert.equal(holder.device, null, "the device comes through SetDevice");
  assert.equal(blue.os.IsRegisteredForTicks(holder), true);
  const d = device();
  holder.SetDevice(d);
  assert.equal(d.prepared, 1, "what is already registered is prepared");
  holder.Shutdown();
  assert.equal(blue.os.IsRegisteredForTicks(holder), false);
  assert.deepEqual(d.released, [ TriStorageFlags.TRISTORAGE_ALL ]);
  assert.equal(holder.device, null);
  assert.equal(holder.fontManager, null);
});

test("the library builds the device for its backend's abstraction layer and starts trinity", async () =>
{
  assert.equal(trinity.device, null, "no device until the library starts");
  const library = cjs;
  const rule = CjsTriDeviceResources.resourceIdleRule, interval = CjsTriDeviceResources.resourceSweepInterval;
  await assert.rejects(library.Initialize({ library: { deviceResources: {} } }), /Unsupported configuration section: deviceResources/);
  await library.Initialize({ resourceIdleRule: 5, resourceSweepInterval: 20 });
  try
  {
    assert.notEqual(trinity.device, null);
    assert.equal(library.backend.al.constructor, Tr2RenderContextALStub);
    // The device is told the parameters the backend created the layer's device with (TriDevice.cpp:669-685), so a
    // device made again after a loss is made with them.
    assert.equal(trinity.device.GetPresentParameters(), library.backend.presentParameters);
    assert.deepEqual([ trinity.device.width, trinity.device.height ], [ 1, 1 ], "the stub's size without a canvas");
    assert.equal(trinity.device.DeviceExists(), true);
    assert.ok(trinity.fontManager);
    assert.ok(trinity.variableStore.FindVariable("Time"), "the renderer's globals are registered");
    assert.deepEqual([ CjsTriDeviceResources.resourceIdleRule, CjsTriDeviceResources.resourceSweepInterval ], [ 5, 20 ], "the sweep's settings configure it");
  }
  finally
  {
    CjsTriDeviceResources.resourceIdleRule = rule;
    CjsTriDeviceResources.resourceSweepInterval = interval;
    await library.Shutdown();
  }
  assert.equal(trinity.device, null, "Shutdown stops the Trinity the library started");
  assert.equal(trinity.fontManager, null);
});
