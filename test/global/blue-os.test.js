import assert from "node:assert/strict";
import test from "node:test";

// Everything comes from the built package, and deliberately from ONE copy of
// it: `blue` is a holder, so a test reaching it through two module instances
// would register a device on one holder and pump the other.
import { blue, BlueOS, IBlueEvents, IBlueOS, ISimTimeRebaseNotify } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { trinity, Tr2Renderer, TriDevice } from "../../npm/dist/trinity/index.js";


// A registrant has to BE an IBlueEvents, not merely own an OnTick - Carbon's
// RegisterForTicks takes `IBlueEvents*` and the type system refuses anything
// else, so the test builds real ones rather than duck-typed stand-ins.
class TestTicker extends IBlueEvents
{
  constructor(onTick) { super(); this.onTick = onTick; }
  OnTick(realTime, simTime, cookie) { return this.onTick(realTime, simTime, cookie); }
}


test("blue.os starts filled and answers its clock before anything composes it", () =>
{
  // The same argument as BluePaths: an unconfigured clock can answer
  // truthfully, where an unconfigured resource manager cannot.
  assert.ok(blue.os instanceof BlueOS);

  const first = blue.os.GetActualTime();
  // Blue ticks since the runtime epoch, 2026-01-01 UTC (CcpTime
  // BLUE_EPOCH_UNIX_MS): positive after it, and an exact Number until 2054. A
  // missing epoch offset (absolute FILETIME) or a seconds/ticks mix-up lands
  // orders of magnitude outside this range.
  assert.ok(first > 0, "after the runtime epoch");
  assert.ok(Number.isSafeInteger(first), "an exact Number, not absolute FILETIME");
  assert.ok(first < 157754496000000000, "before 2100");
});


test("the frame clock is cached and moves only when the pump runs", () =>
{
  const os = new BlueOS();
  const frame = os.GetCurrentFrameTime();

  // Busy-wait rather than sleep: the point is that real time passes while the
  // FRAME time does not.
  const until = BlueOS.monotonic() + 2;
  while (BlueOS.monotonic() < until) { /* spin */ }

  assert.ok(os.GetActualTime() > frame, "the wallclock moved");
  assert.equal(os.GetCurrentFrameTime(), frame, "the frame clock did not");

  os.PumpOS();
  assert.ok(os.GetCurrentFrameTime() > frame, "the pump moved it");
});


test("the pump drives a registrant and stops when it unregisters", () =>
{
  const os = new BlueOS();
  const seen = [];
  const ticker = new TestTicker((realTime, simTime, cookie) => seen.push([ realTime, simTime, cookie ]));

  os.RegisterForTicks(ticker, "Trinity");
  assert.equal(os.IsRegisteredForTicks(ticker), true);

  os.PumpOS();
  assert.equal(seen.length, 1);
  assert.equal(seen[0][2], "Trinity", "the cookie comes back");
  assert.equal(seen[0][0], seen[0][1], "simulation time equals real time with no load manager");

  // Registration is set membership, as Carbon's is - not a count.
  os.RegisterForTicks(ticker, "Trinity");
  os.PumpOS();
  assert.equal(seen.length, 2, "registering twice does not tick twice");

  os.UnregisterForTicks(ticker, "Trinity");
  os.PumpOS();
  assert.equal(seen.length, 2, "and nothing after unregistering");
});


test("the cookie is part of the registration, as it is in Carbon's signature", () =>
{
  const os = new BlueOS();
  let ticks = 0;
  const ticker = new TestTicker(() => ticks++);

  os.RegisterForTicks(ticker, "Trinity");
  os.UnregisterForTicks(ticker, "Something else");

  os.PumpOS();
  assert.equal(ticks, 1, "unregistering with the wrong cookie removes nothing");
});


test("a registrant that throws is reported through SetError and the others still tick (BluePython.cpp:1014-1023)", () =>
{
  const os = new BlueOS();
  let reached = false;

  os.RegisterForTicks(new TestTicker(() => { throw new Error("first"); }), "Failing");
  os.RegisterForTicks(new TestTicker(() => { reached = true; }), null);

  os.PumpOS();
  assert.equal(reached, true, "the second registrant still ticked");
  assert.match(os.GetError(0).description, /^Unhandled exception: Failing\n.*first/su);
  assert.equal(os.pumpTicksTotal, 1, "the pump finished");
});


test("a falsy thrown value is reported too", () =>
{
  const os = new BlueOS();
  os.RegisterForTicks(new TestTicker(() => { throw 0; }), "Zero");

  os.PumpOS();
  assert.equal(os.GetError(0).description, "Unhandled exception: Zero\n0");
});


test("a pump called from inside a tick returns, and the pump counts after its ticks (BlueOS.cpp:674-679, :734)", () =>
{
  const os = new BlueOS();
  const counts = [];
  let ticks = 0;
  os.RegisterForTicks(new TestTicker(() =>
  {
    ticks++;
    counts.push(os.pumpTicksTotal);
    os.PumpOS();
  }), null);

  os.PumpOS();
  os.PumpOS();
  assert.equal(ticks, 2, "the nested pumps ticked nothing");
  assert.deepEqual(counts, [ 0, 1 ], "each tick sees the count before its own pump");
  assert.equal(os.pumpTicksTotal, 2);
});


test("a registrant an earlier tick removed is passed over, and one re-registered is ticked (BlueOS.cpp:2176-2184)", () =>
{
  const os = new BlueOS();
  const seen = [];
  const second = new TestTicker(() => seen.push("second"));
  const third = new TestTicker(() => seen.push("third"));
  os.RegisterForTicks(new TestTicker(() =>
  {
    seen.push("first");
    os.UnregisterForTicks(second, null);
    // Carbon matches a ticker by its callback and cookie (BlueOS.h:113), so a new registration of the same pair counts.
    os.UnregisterForTicks(third, "C");
    os.RegisterForTicks(third, "C");
  }), null);
  os.RegisterForTicks(second, null);
  os.RegisterForTicks(third, "C");

  os.PumpOS();
  assert.deepEqual(seen, [ "first", "third" ]);
});


test("a frame clock that throws does not stop later pumps", () =>
{
  const os = new BlueOS();
  let ticks = 0;
  let fail = true;
  os.RegisterForTicks(new TestTicker(() => ticks++), null);
  const time = os.GetActualTime();
  os.frameClock = { Sample() { if (fail) throw new Error("clock"); return [ time ]; } };

  assert.throws(() => os.PumpOS(), /clock/u, "the host clock's exception propagates");
  fail = false;
  os.PumpOS();
  assert.equal(ticks, 1, "the next pump still ran");
});


test("a registrant may unregister from inside its own tick", () =>
{
  const os = new BlueOS();
  let ticks = 0;
  const ticker = new TestTicker(() =>
  {
    ticks++;
    os.UnregisterForTicks(ticker, null);
  });

  os.RegisterForTicks(ticker, null);
  os.PumpOS();
  os.PumpOS();

  assert.equal(ticks, 1, "the list is iterated over a copy");
});


test("registering something without an OnTick is refused at the door", () =>
{
  const os = new BlueOS();
  assert.throws(() => os.RegisterForTicks({}), /IBlueEvents/u);

  // The point of the identity check: owning the method is not being the
  // interface, which is exactly what Carbon's signature enforces.
  assert.throws(() => os.RegisterForTicks({ OnTick() {} }), /IBlueEvents/u);
});

test("sim-time rebasing refuses: no TiDi sync reaches the browser", () =>
{
  const os = new BlueOS();
  assert.throws(() => os.RegisterForSimTimeRebase({}), /RegisterForSimTimeRebase: no TiDi sync/u);
  assert.throws(() => os.UnregisterForSimTimeRebase({}), /UnregisterForSimTimeRebase: no TiDi sync/u);
});


test("the half that is not ported refuses rather than answering wrongly", () =>
{
  const os = new BlueOS();

  // Inherited from IBlueOS, where compose.abstract installed the refusal.
  assert.throws(() => os.Startup(0), /IBlueOS\.Startup/u);

  assert.ok(os instanceof IBlueOS, "a single displaced interface is ordinary extends");
});


test("GetInfo returns the OS's own BeInfo members, live (BlueOS.cpp:1340-1343)", () =>
{
  const os = new BlueOS();
  os.PumpOS();
  os.PumpOS();

  const info = os.GetInfo();
  assert.equal(info, os);
  assert.equal(info.pumpTicksTotal, 2);
  assert.ok(info.realTime > 0);
  assert.equal(info.simTime, info.realTime);
  os.PumpOS();
  assert.equal(info.pumpTicksTotal, 3, "the record follows the pump");
});

test("BlueOS's BeInfo rows: framesTotal, the frame rate, sleeptime, overridefg, miniDump (BlueOS_Blue.cpp:175-274)", () =>
{
  const os = new BlueOS();
  const info = ClassInfo.exposeToBlue(BlueOS);
  assert.equal(info.GetEntry("framesTotal").key, "pumpTicksTotal");
  assert.equal(info.GetEntry("overridefg").key, "overrideFG");
  for (const name of [ "ioRunsTotal", "fps", "fpsRefreshRate", "lockFramerate", "sleeptime", "miniDump" ])
    assert.equal(info.GetEntry(name).key, name, name);

  assert.equal(os.sleeptime, 1, "Startup's value (BlueOS.cpp:797)");
  os.sleeptime = 5;
  assert.equal(os.GetSleepTime(), 5);
  assert.equal(os.buildno, -1, "the constructor's value (BlueOS.cpp:289)");
});


test("the pump drives Trinity's tick, which forwards to the device and advances the animation clock", () =>
{
  // Carbon's TriDevice hands ITSELF to BeOS->RegisterForTicks( this, TRINITY )
  // (TriDevice.cpp:310); here Trinity registers (trinity.Initialize) and
  // forwards the tick to its device, so the pump still moves the clock the
  // render path reads.
  const device = new TriDevice();
  const previousDevice = trinity.device;
  trinity.device = device;

  try
  {
    blue.os.RegisterForTicks(trinity, TriDevice.TICK_COOKIE);

    // The frame counter is process-wide (Carbon's g_currentFrameCounter), so the pumps are measured from here.
    const start = Tr2Renderer.GetCurrentFrameCounter();
    assert.equal(Tr2Renderer.GetAnimationTime(), 0);

    blue.os.PumpOS();
    assert.equal(Tr2Renderer.GetCurrentFrameCounter(), start + 1, "one frame per pump");

    blue.os.PumpOS();
    assert.equal(Tr2Renderer.GetCurrentFrameCounter(), start + 2);

    blue.os.UnregisterForTicks(trinity, TriDevice.TICK_COOKIE);
    blue.os.PumpOS();
    assert.equal(Tr2Renderer.GetCurrentFrameCounter(), start + 2, "and none after unregistering");
  }
  finally
  {
    blue.os.UnregisterForTicks(trinity, TriDevice.TICK_COOKIE);
    trinity.device = previousDevice;
  }
});


test("OnTick takes Be::Time, not seconds, and clamps the animation delta at one second", (t) =>
{
  const device = new TriDevice();
  // The device's render path reads the renderer clock through trinity.device.
  const previousDevice = trinity.device;
  trinity.device = device;
  t.after(() => { trinity.device = previousDevice; });

  const start = device.GetCurrentFrameCounter();

  // 100ns ticks: half a second, then another half.
  device.OnTick(5000000, 5000000);
  assert.equal(device.GetAnimationTime(), 0.5, "five million ticks is half a second");

  device.OnTick(10000000, 10000000);
  assert.equal(device.GetAnimationTime(), 1);

  // A stall. Carbon clamps the SECONDS delta at one (TriDevice.cpp:817-822) so
  // a hitch does not jump every animation forward.
  device.OnTick(1000000000, 1000000000);
  assert.equal(device.GetAnimationTime(), 2, "a ninety-second gap advances one second");

  // Time going backwards advances nothing rather than rewinding.
  device.OnTick(0, 0);
  assert.equal(device.GetAnimationTime(), 2);

  assert.equal(device.GetCurrentFrameCounter(), start + 4, "every tick is still a frame");
});

test("the constructor starts the slug and variable ticking, and the pump calls the empty EvaluateTimeDilation before its ticks (BlueOS.cpp:302-303, :640-645, :729)", t =>
{
  const initSlug = t.mock.method(BlueOS.prototype, "InitSlug");
  const initTicking = t.mock.method(BlueOS.prototype, "InitVariableTicking");
  const os = new BlueOS();
  assert.equal(initSlug.mock.callCount(), 1);
  assert.equal(initTicking.mock.callCount(), 1);
  initSlug.mock.restore();
  initTicking.mock.restore();

  os.slugTimeMaxMs = 5;
  os.isSlugTimeIncreasing = false;
  os.timeScaler = 2;
  os.useNominalDeltaT = true;
  os.InitSlug();
  os.InitVariableTicking();
  assert.deepEqual([ os.slugTimeMinMs, os.slugTimeMaxMs, os.slugTimeCurrentMs, os.slugTimeDeltaMs, os.isSlugTimeIncreasing ], [ 0, 0, 0, 1, true ]);
  assert.deepEqual([ os.nominalDeltaT_sec, os.useNominalDeltaT, os.useSmoothedDeltaT, os.timeScaler ], [ 0.033, false, false, 1 ]);

  const order = [];
  t.mock.method(os, "_PumpOSInternal", function () { order.push("internal"); });
  os.PumpOS();
  assert.deepEqual(order, [ "internal" ]);
  t.mock.restoreAll();

  order.length = 0;
  t.mock.method(os, "DoSlug", () => order.push("slug"));
  t.mock.method(os, "_EvaluateTimeDilation", () => order.push("dilation"));
  t.mock.method(os, "_TickTickers", () => order.push("tickers"));
  os.PumpOS();
  assert.deepEqual(order, [ "slug", "dilation", "tickers" ]);
  assert.equal(BlueOS.prototype._EvaluateTimeDilation.call(os), undefined);
});
