import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { TriDevice, CjsTriDeviceResources, trinity, Tr2DeviceResource, Tr2Renderer, EveTrailsSet } from "../../npm/dist/trinity/index.js";
const SECOND = 10000000;
function setup(t) {
  const oldResources = TriDevice.resources;
  TriDevice.resources = new CjsTriDeviceResources(TriDevice);
  let now = 1000 * SECOND;
  const previousActiveTime = TriDevice.activeTime;
  TriDevice.activeTime = now;
  t.after(() => { TriDevice.activeTime = previousActiveTime; });
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  const device = new TriDevice();
  t.after(() => { TriDevice.resources = oldResources; });
  return { device, at: seconds => { now = (1000 + seconds) * SECOND; TriDevice.activeTime = now; } };
}
// A second-base device resource: Tr2DeviceResource's methods without its constructor, and its fields declared.
function resource(result = true) {
  const r = Object.assign(Object.create(Tr2DeviceResource.prototype), {
    _neverPurge: false, _state: 0, _stamp: 0, _generation: 0, _registeredGeneration: -1, _retryAt: 0
  });
  r.prepares = 0; r.releases = 0;
  r._OnPrepareResources = () => { r.prepares++; return result; };
  r.ReleaseResources = () => { r.releases++; };
  return r;
}
test("readiness renews and registers without preparing; device preparation makes it good", t => {
  const { device, at } = setup(t), r = resource();
  assert.equal(r.IsGood(), false); assert.equal(r.prepares, 0);
  assert.deepEqual(device.GetResourcesRegistered(), [r]);
  assert.equal(r.IsGood(), false); assert.equal(r.prepares, 0);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.IsGood(), true); assert.equal(r.prepares, 1);
  at(5); r.KeepAlive(); assert.equal(r._stamp, 1005 * SECOND);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.prepares, 1);
});
test("failed and throwing preparation back off without starving other resources", t => {
  const { device, at } = setup(t), bad = resource(false), throws = resource(), good = resource();
  throws._OnPrepareResources = () => { throws.prepares++; throw new Error("fixture"); };
  for (const r of [bad, throws, good]) r.KeepAlive();
  TriDevice.resources._PreparePendingResources(); TriDevice.resources._PreparePendingResources();
  assert.equal(bad.prepares, 1); assert.equal(throws.prepares, 1); assert.equal(good.IsGood(), true);
  at(1); TriDevice.resources._PreparePendingResources(); assert.equal(bad.prepares, 2); assert.equal(throws.prepares, 2);
});
test("idle expiry releases once; next use registers and waits for preparation", t => {
  const { device, at } = setup(t), r = resource();
  r.KeepAlive(); TriDevice.resources._PreparePendingResources(); at(CjsTriDeviceResources.resourceIdleRule + 1);
  TriDevice.resources.PurgeInactive(); TriDevice.resources.PurgeInactive(); assert.equal(r.releases, 1);
  assert.deepEqual(device.GetResourcesRegistered(), []); assert.equal(r._state, 0);
  assert.equal(r.IsGood(), false); assert.equal(r.prepares, 1);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.IsGood(), true); assert.equal(r.prepares, 2);
});
test("renewed and exempt infrastructure resources survive idle collection", t => {
  const { device, at } = setup(t), used = resource(), infrastructure = resource();
  infrastructure._neverPurge = true; used.KeepAlive(); infrastructure.KeepAlive();
  TriDevice.resources._PreparePendingResources(); at(CjsTriDeviceResources.resourceIdleRule + 1); used.IsGood(); TriDevice.resources.PurgeInactive();
  assert.equal(used.releases, 0); assert.equal(infrastructure.releases, 0);
});
test("unregistering releases the resource and drops its entry; its next use registers it again", t => {
  const { device } = setup(t), r = resource(); r.KeepAlive(); TriDevice.resources._PreparePendingResources();
  TriDevice.UnregisterResource(r);
  assert.equal(r.releases, 1); assert.equal(r._state, 0); assert.deepEqual(device.GetResourcesRegistered(), []);
  assert.equal(r.IsGood(), false); assert.deepEqual(device.GetResourcesRegistered(), [r]);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.prepares, 2); assert.equal(r.IsGood(), true);
});
test("trail destruction removes pending device registration immediately", t => {
  const { device } = setup(t), trails = new EveTrailsSet();
  trails.KeepAlive(); assert.ok(device.GetResourcesRegistered().includes(trails));
  trails.Destruct(); TriDevice.resources._PreparePendingResources();
  assert.equal(device.GetResourcesRegistered().includes(trails), false);
  assert.equal(trails.IsGood(), false);
});
test("preparation budget progresses fairly across ticks", t => {
  const { device } = setup(t); CjsTriDeviceResources.resourcePrepareBudget = 1;
  t.after(() => { CjsTriDeviceResources.resourcePrepareBudget = 32; });
  const a = resource(false), b = resource(), c = resource();
  for (const r of [a,b,c]) r.KeepAlive();
  TriDevice.resources._PreparePendingResources(); assert.deepEqual([a.prepares,b.prepares,c.prepares], [1,0,0]);
  TriDevice.resources._PreparePendingResources(); TriDevice.resources._PreparePendingResources();
  assert.deepEqual([a.prepares,b.prepares,c.prepares], [1,1,1]);
});
test("resource creation gate and unregistering during preparation are respected", t => {
  const { device } = setup(t), r = resource(); r.KeepAlive();
  Tr2Renderer.IsResourceCreationAllowed.mock.mockImplementation(() => false);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.prepares, 0);
  Tr2Renderer.IsResourceCreationAllowed.mock.mockImplementation(() => true);
  r.PrepareResources = () => { TriDevice.UnregisterResource(r); return true; };
  // The preparation never marks an entry its own callback unregistered.
  TriDevice.resources._PreparePendingResources(); assert.equal(r._state, 0); assert.deepEqual(device.GetResourcesRegistered(), []);
});
test("release callback can renew without its new registration being removed", t => {
  const { device, at } = setup(t), r = resource(); r.KeepAlive(); TriDevice.resources._PreparePendingResources();
  r.ReleaseResources = () => { r.releases++; r.KeepAlive(); };
  at(CjsTriDeviceResources.resourceIdleRule + 1); TriDevice.resources.PurgeInactive();
  assert.deepEqual(device.GetResourcesRegistered(), [r]); assert.equal(r.releases, 1);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.IsGood(), true);
});
test("OnTick prepares pending resources and performs the idle sweep", t => {
  const { device, at } = setup(t), r = resource();
  t.mock.method(device, "Update", () => {}); t.mock.method(device, "HandleRenderTick", () => {});
  r.KeepAlive(); device.OnTick(); assert.equal(r.prepares, 1);
  at(CjsTriDeviceResources.resourceSweepInterval + CjsTriDeviceResources.resourceIdleRule + 1);
  device.OnTick(); assert.equal(r.releases, 1); assert.deepEqual(device.GetResourcesRegistered(), []);
});
test("the idle rule and sweep interval are settings that the next tick reads", t => {
  const settings = Tr2Renderer.getSettings();
  for (const [ name, value ] of [ [ "resourceIdleRule", 30 ], [ "resourceSweepInterval", 60 ] ]) {
    assert.equal(settings.GetDefault(name), value, name);
    const info = settings.GetSettingInfo(name);
    assert.equal(info.category, "resources"); assert.equal(info.applies, "always"); assert.equal(info.carbon, false);
  }
  t.after(() => { settings.SetValue("resourceIdleRule", 30); settings.SetValue("resourceSweepInterval", 60); });
  const { device, at } = setup(t), r = resource();
  t.mock.method(device, "Update", () => {}); t.mock.method(device, "HandleRenderTick", () => {});
  r.KeepAlive(); device.OnTick(); assert.equal(r.prepares, 1);

  // Written through the registry, as a settings panel does: the defaults would sweep neither at 3 s nor at 5 s.
  settings.SetValue("resourceSweepInterval", 5); settings.SetValue("resourceIdleRule", 2);
  assert.equal(CjsTriDeviceResources.resourceSweepInterval, 5); assert.equal(CjsTriDeviceResources.resourceIdleRule, 2);
  at(3); device.OnTick(); assert.equal(r.releases, 0, "the sweep waits for the new interval");
  at(5); device.OnTick(); assert.equal(r.releases, 1, "the new idle rule releases it"); assert.deepEqual(device.GetResourcesRegistered(), []);
});
test("an idle rule of 0 or less turns the idle sweep off; a positive one still sweeps", t => {
  const { device, at } = setup(t), r = resource();
  t.after(() => { CjsTriDeviceResources.resourceIdleRule = 30; });
  r.KeepAlive(); TriDevice.resources._PreparePendingResources(); at(1000);
  for (const value of [ 0, -1 ]) {
    CjsTriDeviceResources.resourceIdleRule = value;
    assert.doesNotThrow(() => TriDevice.resources.PurgeInactive());
    assert.equal(r.releases, 0, `idle rule ${value}`); assert.deepEqual(device.GetResourcesRegistered(), [r]);
  }
  CjsTriDeviceResources.resourceIdleRule = 30;
  TriDevice.resources.PurgeInactive(); assert.equal(device.GetResourcesRegistered().length, 0, "a positive rule releases");
});
test("a sweep interval of 0 or less turns the tick's sweep off; a positive one still sweeps", t => {
  const { device, at } = setup(t), r = resource();
  t.after(() => { CjsTriDeviceResources.resourceSweepInterval = 60; });
  t.mock.method(device, "Update", () => {}); t.mock.method(device, "HandleRenderTick", () => {});
  r.KeepAlive(); device.OnTick(); at(1000);
  for (const value of [ 0, -1 ]) {
    CjsTriDeviceResources.resourceSweepInterval = value;
    assert.doesNotThrow(() => device.OnTick()); assert.equal(r.releases, 0, `sweep interval ${value}`);
  }
  CjsTriDeviceResources.resourceSweepInterval = 60;
  device.OnTick(); assert.equal(r.releases, 1, "a positive interval sweeps");
});
test("the tick walks only what is pending: a prepared resource leaves, and one whose later prepare fails comes back", t => {
  const { at } = setup(t), r = resource(), pending = TriDevice.resources._resourcesPending;
  r.KeepAlive(); assert.equal(pending.size, 1);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.prepares, 1); assert.equal(pending.size, 0);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.prepares, 1);
  r._OnPrepareResources = () => { r.prepares++; return false; };
  assert.equal(r.PrepareResources(), false); assert.equal(r.IsGood(), false); assert.equal(pending.size, 1);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.prepares, 3); assert.equal(pending.size, 1);
  TriDevice.resources._PreparePendingResources(); assert.equal(r.prepares, 3, "a failure waits its retry delay");
  r._OnPrepareResources = () => { r.prepares++; return true; };
  at(1); TriDevice.resources._PreparePendingResources(); assert.equal(r.IsGood(), true); assert.equal(pending.size, 0);
});
test("pending resources share the tick's budget round robin", t => {
  setup(t);
  const budget = CjsTriDeviceResources.resourcePrepareBudget, retry = CjsTriDeviceResources.resourcePrepareRetrySeconds;
  CjsTriDeviceResources.resourcePrepareBudget = 2; CjsTriDeviceResources.resourcePrepareRetrySeconds = 0;
  t.after(() => { CjsTriDeviceResources.resourcePrepareBudget = budget; CjsTriDeviceResources.resourcePrepareRetrySeconds = retry; });
  const order = [];
  for (const name of [ "a", "b", "c" ]) {
    const r = resource(false); r._OnPrepareResources = () => { order.push(name); return false; }; r.KeepAlive();
  }
  for (let tick = 0; tick < 3; tick++) TriDevice.resources._PreparePendingResources();
  assert.deepEqual(order, [ "a", "b", "c", "a", "b", "c" ]);
});
