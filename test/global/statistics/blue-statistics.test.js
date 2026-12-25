// blue.statistics, the door to Core's registry (blue/src/BlueStatistics.cpp, BlueStatistics_Blue.cpp), and its update at
// the end of Blue's pump (BlueOS.cpp:767-772). Carbon's entries unregister in their destructors; here each test
// unregisters what it made.
import test from "node:test";
import assert from "node:assert/strict";
import { blue, BlueOS, BlueStatistics, g_statistics, CcpStatisticsEntry, IBlueEvents } from "../../../npm/dist/blue/index.js";
import { CcpStatisticsType_t } from "../../../npm/dist/global/consts/ccpStatistics.js";
import { CcpStatistics } from "../../../npm/dist/global/statistics/CcpStatistics.js";
import { CcpStaticStatisticsEntry } from "../../../npm/dist/global/statistics/CcpStaticStatisticsEntry.js";
import { CcpMeanStatisticsEntry } from "../../../npm/dist/global/statistics/CcpMeanStatisticsEntry.js";
import { LogType, SetLogCounter, GetLogCounter } from "../../../npm/dist/global/logging/ccpLog.js";

const { CST_COUNTER_LOW, CST_TIME } = CcpStatisticsType_t;

/** A Core entry, unregistered when the test ends. */
function Entry(t, name, type = CST_COUNTER_LOW, description = name + " description")
{
    const entry = new CcpStaticStatisticsEntry(name, false, type, description);
    t.after(() => CcpStatistics.Unregister(entry));
    return entry;
}

/** A mean of a source, in both of Core's arrays (CE-319), taken out of both when the test ends. */
function Mean(t, name, source)
{
    const entry = new CcpMeanStatisticsEntry();
    entry.SetName(name);
    entry.SetSource(source);
    g_statistics.RegisterDerived(entry);
    t.after(() =>
    {
        g_statistics.UnregisterDerived(entry);
        CcpStatistics.Unregister(entry);
    });
    return entry;
}

test("blue.statistics is the one BlueStatistics, g_statistics", () =>
{
    assert.equal(blue.statistics, g_statistics);
    assert.equal(g_statistics.constructor, BlueStatistics);
});

test("GetStats, GetValues and GetDescriptions give Carbon's shapes, the entries then the derived ones", t =>
{
    const count = Entry(t, "Test/doorCount");
    const time = Entry(t, "Test/doorTime", CST_TIME);
    count.Add(3);
    time.Add__double(0.5);
    const mean = Mean(t, "Test/doorCount/Mean", count);
    CcpStatistics.Update();

    const stats = g_statistics.GetStats().filter(([ name ]) => name.startsWith("Test/door"));
    // Quirk (CE-319): the mean is in both arrays, so it is listed twice.
    assert.deepEqual(stats, [ [ "Test/doorCount", 3, 3 ], [ "Test/doorTime", 0.5, 0.5 ], [ "Test/doorCount/Mean", 3, 3 ],
        [ "Test/doorCount/Mean", 3, 3 ] ]);
    assert.deepEqual(g_statistics.GetValues()["Test/doorTime"], [ 0.5, 0.5 ]);
    assert.deepEqual(g_statistics.GetValues()["Test/doorCount/Mean"], [ mean.GetValue(), mean.GetPeak() ]);
    const descriptions = g_statistics.GetDescriptions();
    assert.deepEqual(descriptions["Test/doorCount"], [ "Test/doorCount description", "counterLow" ]);
    assert.deepEqual(descriptions["Test/doorTime"], [ "Test/doorTime description", "time" ]);
});

test("Find attaches a new script entry to the entry of a name, and finds nothing for an unknown name", t =>
{
    const count = Entry(t, "Test/findCount");
    count.Inc();
    const found = g_statistics.Find("Test/findCount");
    assert.equal(found.constructor, CcpStatisticsEntry);
    assert.notEqual(g_statistics.Find("Test/findCount"), found, "each call makes a new one");
    assert.equal(found.GetAttachedStat(), count);
    found.Inc();
    found.Add(2);
    assert.equal(count.GetPeak(), 4, "Inc and the double Add reach the entry");
    assert.equal(found.name, "Test/findCount");
    assert.equal(g_statistics.Find("Test/noSuchEntry"), null);
});

test("a script entry keeps its fields until Register makes its Core entry, and counts nothing before", t =>
{
    const entry = new CcpStatisticsEntry();
    entry.name = "Test/scriptEntry";
    entry.description = "made by a script";
    entry.type = CST_TIME;
    entry.resetPerFrame = true;
    entry.Inc();
    entry.Set(4);
    assert.equal(entry.value, 0);
    assert.equal(entry.peak, 0);
    assert.equal(g_statistics.Find("Test/scriptEntry"), null, "not registered until attached");

    g_statistics.Register(entry);
    const stat = entry.GetAttachedStat();
    t.after(() => CcpStatistics.Unregister(stat));
    assert.equal(g_statistics.Find("Test/scriptEntry").GetAttachedStat(), stat);
    // Bug (BlueStatistics.cpp:674-680; CE-320): SetDescription keeps nothing while unattached, so the description is lost.
    assert.equal(stat.GetDescription(), "");
    assert.equal(stat.GetType(), CST_TIME);
    assert.equal(stat.GetResetPerFrame(), true);

    entry.Set(0.25);
    stat.Capture();
    assert.equal(entry.value, 0.25, "Set is the double form: a time in seconds");
    entry.description = "changed";
    assert.equal(stat.GetDescription(), "changed");
});

test("Unregister unregisters nothing (CE-318)", t =>
{
    const entry = new CcpStatisticsEntry();
    entry.name = "Test/unregistered";
    g_statistics.Register(entry);
    t.after(() => CcpStatistics.Unregister(entry.GetAttachedStat()));
    g_statistics.Unregister(entry);
    assert.notEqual(g_statistics.Find("Test/unregistered"), null);
});

test("ResetPeaks resets every peak; ResetDerived resets the derived entries and their peaks", t =>
{
    const count = Entry(t, "Test/resetCount");
    count.Add(5);
    count.Capture();
    const mean = Mean(t, "Test/resetCount/Mean", count);
    CcpStatistics.Update();
    assert.equal(mean.GetValue(), 5);

    g_statistics.ResetPeaks();
    assert.equal(count.GetPeak(), 0);
    assert.equal(mean.GetPeak(), 0);

    mean.Set__double(9);
    g_statistics.ResetDerived();
    assert.equal(mean.GetPeak(), 0);
    g_statistics.UnregisterDerived(mean);
    assert.equal(CcpStatistics.GetDerivedEntryArray().includes(mean), false);
});

test("GetSingleStat gives the value of a name, null for an unknown one, and refuses an empty name", t =>
{
    const count = Entry(t, "Test/single");
    count.Add(7);
    count.Capture();
    assert.equal(g_statistics.GetSingleStat("Test/single"), 7);
    assert.equal(g_statistics.GetSingleStat("Test/noSuchEntry"), null);
    assert.throws(() => g_statistics.GetSingleStat(""), TypeError);
});

test("an accumulator takes its entry's value every Update; null takes it away; an unknown name sets nothing", t =>
{
    const count = Entry(t, "Test/accumulated");
    const samples = [];
    const accumulator = { Add(value) { samples.push(value); } };
    t.after(() => g_statistics.SetAccumulator("Test/accumulated", null));

    g_statistics.SetAccumulator("Test/accumulated", accumulator);
    g_statistics.SetAccumulator("Test/noSuchEntry", accumulator);
    assert.equal(g_statistics.GetAccumulator("Test/accumulated"), accumulator);
    assert.equal(g_statistics.GetAccumulator("Test/noSuchEntry"), null);

    count.Add(2);
    g_statistics.Update();
    count.Add(3);
    g_statistics.Update();
    assert.deepEqual(samples, [ 2, 5 ]);

    g_statistics.SetAccumulator("Test/accumulated", null);
    g_statistics.Update();
    assert.deepEqual(samples, [ 2, 5 ]);
    assert.equal(g_statistics.GetAccumulator("Test/accumulated"), null);
});

test("BeginCapture to EndCapture records every entry's value per frame, by name in name order", t =>
{
    const b = Entry(t, "Test/capture/b");
    const a = Entry(t, "Test/capture/a");
    g_statistics.BeginCapture();
    a.Add(1);
    g_statistics.Update();
    a.Add(1);
    b.Add(4);
    g_statistics.Update();
    const captured = g_statistics.EndCapture();
    g_statistics.Update();

    const names = Object.keys(captured);
    assert.deepEqual(names, [ ...names ].sort(), "in name order");
    assert.deepEqual(captured["Test/capture/a"], [ 1, 2 ]);
    assert.deepEqual(captured["Test/capture/b"], [ 0, 4 ]);
    assert.equal(g_statistics.EndCapture()["Test/capture/a"].length, 2, "nothing is recorded after EndCapture");

    g_statistics.BeginCapture();
    assert.deepEqual(g_statistics.EndCapture(), {}, "BeginCapture starts from an empty record");
});

test("the end of PumpOS adds the frame's log counts to Blue's log entries and updates the statistics", t =>
{
    const os = new BlueOS();
    const warn = g_statistics.Find("Blue/logWarn").GetAttachedStat();
    const before = warn.GetValue();
    const frame = Entry(t, "Test/pumped");
    SetLogCounter(LogType.LOGTYPE_WARN, 2);
    frame.Add(6);

    os.PumpOS();
    assert.equal(warn.GetValue(), before + 2);
    assert.equal(GetLogCounter(LogType.LOGTYPE_WARN), 0, "the count starts again each frame");
    assert.equal(frame.GetValue(), 6, "the frame's statistics are captured");
    assert.deepEqual(g_statistics.GetDescriptions()["Blue/logErr"], [ "Count of error logs", "counterLow" ]);
});

test("PumpOS reports a tick's failure and still updates the statistics", t =>
{
    const os = new BlueOS();
    const frame = Entry(t, "Test/failedPump");
    os.RegisterForTicks(new class extends IBlueEvents { OnTick() { throw new Error("tick failed"); } }(), "Test");
    frame.Add(1);
    os.PumpOS();
    assert.match(os.GetError(0).description, /tick failed/u);
    assert.equal(frame.GetValue(), 1);
});
