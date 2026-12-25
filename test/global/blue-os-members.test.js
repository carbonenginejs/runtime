// BlueOS's members Carbon exposes (BlueOS_Blue.cpp:168-558): the time methods, SetTime, the simulation clock, the
// variable-ticking and plain attributes, and the startup arguments.
import assert from "node:assert/strict";
import test from "node:test";
import { BlueOS, CcpTime } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

/** The Blue ticks, on the runtime epoch, of a UTC date. */
const ticksAt = (year, month, day, hour, minute, second, ms) =>
  (Date.UTC(year, month - 1, day, hour, minute, second, ms) - CcpTime.BLUE_EPOCH_UNIX_MS) * 10000;

test("the time methods read the frame's clocks and convert Blue ticks (BlueOS.cpp:1347-1615)", () =>
{
  const os = new BlueOS();
  os.PumpOS();

  assert.equal(os.GetTime(), os.realTime);
  assert.equal(os.GetWallclockTime(), os.realTime);
  assert.equal(os.GetSimTime(), os.simTime);
  assert.ok(os.GetTime(1) >= os.realTime, "a non-zero benchmark reads the actual time");
  assert.ok(os.GetWallclockTimeNow() >= os.realTime);
  // blue db76c93: the system clock on the same epoch, without the smoothed frame clock.
  const before = BlueOS.timeNow(), system = os.GetSystemTimeNow();
  assert.ok(system >= before && system <= BlueOS.timeNow());

  assert.equal(os.TimeDiffInMs(0, 25999), 2, "truncated as C++'s integer division");
  assert.equal(os.TimeDiffInMs(25999, 0), -2);
  assert.equal(os.TimeDiffInUs(0, 25), 2);
  assert.equal(os.TimeFromDouble(1.5), 15000000);
  assert.equal(os.TimeAsDouble(15000000), 1.5);
  assert.equal(os.TimeAddSec(10, 0.5), 5000010);
  assert.throws(() => os.GetCpuTime(), /GetCpuTime no longer supported/u);

  const [ cycles, frequency ] = os.GetCycles();
  assert.ok(cycles >= 0);
  assert.equal(frequency, 1000);
});

test("GetTimeParts and GetTimeFromParts convert through the calendar on the runtime epoch (BlueOS.cpp:1540-1608)", () =>
{
  const os = new BlueOS();
  const time = ticksAt(2026, 12, 24, 13, 45, 30, 250);

  // 2026-12-24 is a Thursday, day 4.
  assert.deepEqual(os.GetTimeParts(time), [ 2026, 12, 4, 24, 13, 45, 30, 250 ]);
  assert.equal(os.GetTimeFromParts(2026, 12, 24, 13, 45, 30, 250), time);
  assert.throws(() => os.GetTimeFromParts(1960, 1, 1, 0, 0, 0, 0), /Couldn't convert time\./u, "before 1970, as timegm");
});

test("SetTime moves the actual and real time, and the simulation time by the difference (BlueOS.cpp:1062-1094)", () =>
{
  const os = new BlueOS();
  const rebased = [];
  os.frameClock = { Sample: () => [ os.GetActualTime() ], Rebase: () => rebased.push(true) };
  const target = os.realTime + 50000000;
  const sim = os.simTime;

  os.SetTime(target);
  assert.equal(os.realTime, target);
  assert.equal(os.simTime, sim + 50000000);
  assert.ok(os.GetActualTime() - target < 10000000, "the actual time continues from the time set");
  assert.deepEqual(rebased, [ true ]);
});

test("advanceTimeInPump false leaves the frame's times to SetTime, and externalTime counts time outside the pump (BlueOS.cpp:701-713)", () =>
{
  const os = new BlueOS();
  const info = ClassInfo.exposeToBlue(BlueOS);
  assert.equal(info.GetEntry("advanceTimeInPump").key, "advanceTimeInPump");
  assert.equal(os.externalTime, 0);

  os.PumpOS();
  os.PumpOS();
  assert.ok(os.externalTime >= 0);

  os.advanceTimeInPump = false;
  os.SetTime(os.realTime + 10000);
  const real = os.realTime;
  os.PumpOS();
  assert.equal(os.realTime, real, "the pump did not move the time");
});

test("EnableSimDilation runs the simulation clock off the real one from its offset sync base (BlueOS.cpp:561-603, 1617-1636)", () =>
{
  const os = new BlueOS();
  const info = ClassInfo.exposeToBlue(BlueOS);
  assert.equal(info.GetEntry("desiredSimDilation").key, "dilationSyncFactor");
  assert.equal(info.GetEntry("minSimDilation").key, "minSimDilation");
  assert.equal(os.minSimDilation, 0.1);
  assert.equal(os.dilationOverloadThreshold, 100000000);

  os.PumpOS();
  assert.equal(os.simTime, os.realTime, "locked to the real clock");

  const offset = 1000000000;
  const base = os._dilationSyncBaseSimTime;
  os.EnableSimDilation(offset);
  os.EnableSimDilation(offset);
  assert.equal(os._dilationSyncBaseSimTime, base + offset, "only the first call moves the clock");

  os.PumpOS();
  assert.equal(os.simTime, Math.trunc(base + offset + (os.realTime - os._dilationSyncBaseWallclockTime) * os.simDilation));
  os.RegisterClientIDForSimTimeUpdates(7);
  os.UnregisterClientIDForSimTimeUpdates(7);
});

test("the plain attributes and the startup arguments (BlueOS_Blue.cpp:222-308, 507-537)", () =>
{
  const os = new BlueOS();
  const info = ClassInfo.exposeToBlue(BlueOS);
  assert.equal(info.GetEntry("nominalDeltaT_sec").key, "nominalDeltaT_sec");
  assert.equal(info.GetEntry("debuglevel").key, "debuglevel");
  for (const name of [ "useNominalDeltaT", "useSmoothedDeltaT", "timeScaler", "languageID", "useRDTSC", "desiredFrameTimeMilliseconds" ])
    assert.equal(info.GetEntry(name).key, name, name);

  assert.equal(os.GetLanguageId(), "EN");
  assert.equal(os.desiredFrameTimeMilliseconds, 10);
  os.desiredFrameTimeMilliseconds = 16;
  assert.equal(os.GetDesiredFrameTimeMilliseconds(), 16);
  assert.equal(os.CarbonIoFastWakeup(true), false);
  assert.equal(os.CarbonIoManualWakeup(true), false);

  os.useNominalDeltaT = true;
  os.nominalDeltaT_sec = 0.5;
  os.timeScaler = 2;
  const times = { actualTime: 0, deltaT_sec: 0 };
  os.ComputeTimeValues(times);
  assert.equal(times.deltaT_sec, 1);

  const args = [ "exefile.exe", "/config=fast", "/nosound", "plain=1=2" ];
  os.SetStartupArgs(args);
  assert.equal(os.GetStartupArgs(), args);
  assert.equal(os.GetStartupArgValue("config"), "fast");
  assert.equal(os.HasStartupArg("nosound"), true);
  assert.equal(os.GetStartupArgValue("nosound"), "");
  assert.equal(os.GetStartupArgValue("plain"), "1=2", "split at the first =");
  assert.equal(os.HasStartupArg("exefile.exe"), false, "the first argument is the program");
  assert.equal(os.GetStartupArgValue("missing"), "");
});

test("what a page cannot do: the slug computes without sleeping, and the process calls do nothing (BlueOS_Blue.cpp:218-539)", () =>
{
  const os = new BlueOS();
  const info = ClassInfo.exposeToBlue(BlueOS);
  for (const name of [ "slugTimeMinMs", "slugTimeMaxMs", "pid", "frameTimeTimeout" ])
    assert.equal(info.GetEntry(name).key, name, name);

  // BlueOS.cpp:451-471: up by 1000 times the delta to the maximum, then back down.
  os.slugTimeMaxMs = 2000;
  os.DoSlug(1.5);
  assert.equal(os.slugTimeCurrentMs, 1500);
  os.DoSlug(1);
  assert.equal(os.slugTimeCurrentMs, 2000);
  assert.equal(os.isSlugTimeIncreasing, false);
  os.DoSlug(0.5);
  assert.equal(os.slugTimeCurrentMs, 1500);

  assert.equal(os.pid, 0);
  os.frameTimeTimeout = 5000;
  assert.equal(os.GetFrameTimeTimeout(), 5000);
  assert.deepEqual(os.GetExeFilePids(), []);
  assert.equal(os.SetAppTitle("x"), undefined);
  assert.equal(os.ShellExecute("res:/x.txt"), undefined);
  assert.equal(os.Terminate(3), undefined);
  assert.equal(os.ShowErrorMessageBox("t", "m"), undefined);
});
