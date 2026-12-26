import assert from "node:assert/strict";
import test from "node:test";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { BeTimer } from "../../npm/dist/blue/exposure/BeTimer.js";
import { g_statistics } from "../../npm/dist/blue/index.js";
import { IRootReaderException } from "../../npm/dist/blue/format/IRootReaderException.js";
import { BlueTelemetryCategory } from "../../npm/dist/blue/services/BlueTelemetryCategory.js";
import { BlueResFileSystemLocal } from "../../npm/dist/blue/io/BlueResFileSystemLocal.js";
import { RegisterLogEcho, UnregisterLogEcho } from "../../npm/dist/global/logging/index.js";

test("BeTimer.GetTime answers Blue ticks, and LogTime prints its label (BlueUtil.cpp:102-120)", () =>
{
  const timer = new BeTimer();
  timer.mStart -= 2.5;
  const ticks = timer.GetTime();
  assert.ok(ticks >= 25000, `2.5 ms is at least 25000 ticks of 100 ns, got ${ticks}`);
  assert.equal(Number.isInteger(ticks), true);

  const logged = [];
  const echo = (channel, type, userData, message) => logged.push(`${channel.object}:${message}`);
  RegisterLogEcho(echo);
  timer.LogTime("probe");
  timer.LogTime();
  UnregisterLogEcho(echo);
  assert.equal(logged.some(line => /OS:probe: [\d.]+ ms\./.test(line)), true, logged.join("\n"));
  assert.equal(logged.some(line => /OS:ticks: [\d.]+ ms\./.test(line)), true, logged.join("\n"));
});

test("BlueClasses unregisters and looks up through UnregisterSingleClass and GetClassRegImpl (BlueClasses.cpp:282-294, :366-374)", t =>
{
  const removed = [];
  t.mock.method(BeClasses, "_UnregisterSingleClass", registration => removed.push(registration.name));
  BeClasses.UnregisterClasses([ { name: "First" }, { name: "Second" } ]);
  assert.deepEqual(removed, [ "First", "Second" ]);

  const looked = t.mock.method(BeClasses, "_GetClassRegImpl");
  assert.equal(BeClasses.GetClassRegistration("BlueResMan").name, "BlueResMan");
  assert.equal(looked.mock.callCount(), 1);
  assert.equal(BeClasses.GetClassRegistration("NoSuchClass"), null);
});

test("BlueStatistics' telemetry thread count reads and writes its field (BlueStatistics.cpp:483-491)", () =>
{
  const before = g_statistics.GetTelemetryMaxThreadCount();
  assert.equal(before, g_statistics.telemetryMaxThreadCount);
  g_statistics.SetTelemetryMaxThreadCount(32768);
  assert.equal(g_statistics.telemetryMaxThreadCount, 32768);
  g_statistics.SetTelemetryMaxThreadCount(before);
});

test("IRootReaderException.what is its message; what JavaScript lacks throws (IRootReader.h:38-41)", () =>
{
  assert.equal(new IRootReaderException("bad member").what(), "bad member");
  assert.throws(() => BlueTelemetryCategory.registerComparison(), /JavaScript has no Python type object/);
  assert.throws(() => new BlueResFileSystemLocal()._ExpandSearchPaths(), /a browser has no disk/);
});
