import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { AudioCurveSetDriver } from "../../npm/dist/audio/trinity/audio/AudioCurveSetDriver.js";
import { AudGameObjResource } from "../../npm/dist/audio/trinity/audio/AudGameObjResource.js";
import { AudManager } from "../../npm/dist/audio/trinity/audio/AudManager.js";
import { TriCurveSet } from "../../npm/dist/trinity/curves/TriCurveSet.js";
import { ICurveSetDriver } from "../../npm/dist/blue/interfaces/ICurveSetDriver.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
const { memberRows, propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

function withManager(manager, run)
{
    const previous = AudGameObjResource.manager;
    AudGameObjResource.manager = manager;
    try { return run(); }
    finally { AudGameObjResource.manager = previous; }
}

test("native driver bases and mappings require no model or values instance machinery", () =>
{
    withManager(null, () =>
    {
        const backend = AudGameObjResource.backend;
        const driver = new AudioCurveSetDriver();
        assert.equal(Object.getPrototypeOf(AudioCurveSetDriver.prototype), ICurveSetDriver.prototype);
        assert.equal(CjsGraph.cast(driver, ICurveSetDriver), driver);
        assert.equal(CjsGraph.cast(driver, IInitialize), driver);
        assert.deepEqual([...mappedInterfaces(AudioCurveSetDriver)], [ExposureRoot, AudioCurveSetDriver, ICurveSetDriver, IInitialize]);
        assert.equal(getRegisteredConstructor("AudioCurveSetDriver"), AudioCurveSetDriver);
        assert.equal(AudioCurveSetDriver.from, undefined);
        for (const member of ["__state", "GetValues", "SetValues", "UpdateValues", "Traverse"])
        {
            assert.equal(member in driver, false, member);
        }
        assert.equal(driver.name, "");
        assert.equal(driver.audioParameterName, "");
        assert.equal(driver.audioParameterValue, 0);
        assert.equal(driver.fallbackCurve, null);
        assert.equal(driver.isValid, false);
        driver.audioParameterName = "headless";
        assert.equal(driver.Initialize(), true);
        assert.equal(driver.GetCurveSetTime(4), 0);
        driver.Dispose();
        assert.equal(AudGameObjResource.backend, backend);
        assert.equal(AudGameObjResource.manager, null);
    });
});

test("Blue declarations retain native stored/live roles and wide-string types", () =>
{
    new AudioCurveSetDriver();
        assert.deepEqual(memberRows(AudioCurveSetDriver).map(field => field.name), [
        "name", "audioParameterName", "audioParameterValue", "fallbackCurve",
    ]);
    const stored = memberRows(AudioCurveSetDriver).find(field => field.name === "audioParameterName");
    const live = propertyRows(AudioCurveSetDriver).find(field => field.name === "audioParameterName");
    assert.equal(stored.key, "_audioParameterName");
    assert.equal(carbonTypeOfEntry(stored).kind, "wstring");
    assert.equal(((stored.flags & EDITFLAGS.PERSISTONLY) === EDITFLAGS.PERSISTONLY), true);
    assert.equal(live.key, "audioParameterName");
    assert.equal(carbonTypeOfEntry(live).kind, "wstring");
    assert.equal(((live.flags & EDITFLAGS.WRITE) !== 0), true);
    assert.equal(carbonTypeOfEntry(memberRows(AudioCurveSetDriver)[0]).kind, "wstring");
    assert.equal(carbonTypeOfEntry(memberRows(AudioCurveSetDriver)[2]).kind, "float32");
    assert.equal(carbonTypeOfEntry(memberRows(AudioCurveSetDriver)[3]).className, "ITriScalarFunction");
    const valid = propertyRows(AudioCurveSetDriver).find(field => field.name === "isValid");
    assert.equal(carbonTypeOfEntry(valid).kind, "boolean");
    assert.equal(((valid.flags & EDITFLAGS.READ) !== 0), true);
    assert.notEqual(((valid.flags & EDITFLAGS.WRITE) !== 0), true);
});

test("existing dictionary construction fills stored names before one initialization", () =>
{
    const manager = new AudManager();
    // Seed the native Disabled state without enabling a backend or loading banks.
    manager._state = "disabled";
    withManager(manager, () =>
    {
        const prototype = AudioCurveSetDriver.prototype;
        const setName = prototype.SetAudioParameterName;
        prototype.SetAudioParameterName = () => assert.fail("stored read called live setter");
        let driver;
        try
        {
            driver = new DictReader().CreateObject({
                _type: "AudioCurveSetDriver", name: "主推力", audioParameterName: "boost",
            });
        }
        finally { prototype.SetAudioParameterName = setName; }
        assert.equal(driver.constructor, AudioCurveSetDriver);
        assert.equal(driver.name, "主推力");
        assert.equal(driver.audioParameterName, "boost");
        assert.equal(manager.GetParameterInfo("boost").watchers, 1);
        driver.Initialize();
        assert.equal(manager.GetParameterInfo("boost").watchers, 1);
        driver.audioParameterName = "speed";
        assert.equal(manager.GetParameterInfo("boost"), null);
        assert.equal(manager.GetParameterInfo("speed").watchers, 1);
        driver.Dispose();
    });
});

test("deferred watchers register once and release through their original manager", () =>
{
    const first = new AudManager();
    const second = new AudManager();
    second._state = "disabled";
    withManager(first, () =>
    {
        const driver = new AudioCurveSetDriver();
        driver.audioParameterName = "boost";
        driver.Initialize();
        assert.equal(first.GetParameterInfo("boost"), null);
        first._state = "disabled";
        driver.Initialize();
        driver.Initialize();
        assert.equal(first.GetParameterInfo("boost").watchers, 1);
        AudGameObjResource.manager = second;
        driver.audioParameterName = "speed";
        assert.equal(first.GetParameterInfo("boost"), null);
        assert.equal(second.GetParameterInfo("speed").watchers, 1);
        driver.audioParameterName = "speed";
        assert.equal(second.GetParameterInfo("speed").watchers, 1);
        AudGameObjResource.manager = first;
        driver.Dispose();
        driver.Dispose();
        assert.equal(second.GetParameterInfo("speed"), null);
        driver.audioParameterName = "";
        assert.equal(first.GetParameterInfo(""), null);
    });
});

test("native fallback uses unchanged time and a missing record preserves cached values", () =>
{
    const manager = new AudManager();
    manager._state = "enabled";
    withManager(manager, () =>
    {
        const driver = new AudioCurveSetDriver();
        const sampled = [];
        driver.fallbackCurve = { GetValueAt(time) { sampled.push(time); return time * 2; } };
        driver.audioParameterName = "boost";
        assert.equal(driver.GetCurveSetTime(3.25), 6.5);
        const record = manager.GetParameterInfo("boost");
        record.parameterValue = 17;
        record.parameterExists = true;
        assert.equal(driver.GetCurveSetTime(4), 17);
        assert.equal(driver.isValid, true);
        assert.deepEqual(sampled, [3.25]);
        manager.UnregisterParameter("boost");
        assert.equal(driver.GetCurveSetTime(5), 17, "native retains cached value when record disappears");
        manager._state = "disabled";
        assert.equal(driver.GetCurveSetTime(6), 12);
        driver.fallbackCurve = null;
        assert.equal(driver.GetCurveSetTime(7), 17, "invalid without fallback returns the cache");
        driver.Dispose();
    });
});

test("copying stored names transfers the live destination from manager A to B without its setter", () =>
{
    const source = withManager(null, () =>
    {
        const driver = new AudioCurveSetDriver();
        driver.audioParameterName = "speed";
        return driver;
    });
    const managerA = new AudManager();
    const managerB = new AudManager();
    managerA._state = "disabled";
    managerB._state = "disabled";
    withManager(managerA, () =>
    {
        const destination = new AudioCurveSetDriver();
        destination.audioParameterName = "boost";
        assert.equal(managerA.GetParameterInfo("boost").watchers, 1);
        AudGameObjResource.manager = managerB;
        destination.SetAudioParameterName = () => assert.fail("copy must bypass the live setter");
        assert.equal(new Copier().CopyTo(source, destination), destination);
        assert.equal(destination.audioParameterName, "speed");
        assert.equal(managerA.GetParameterInfo("boost"), null);
        assert.equal(managerA.GetParameterInfo("speed"), null);
        assert.equal(managerB.GetParameterInfo("speed").watchers, 1);
        destination.Initialize();
        assert.equal(managerB.GetParameterInfo("speed").watchers, 1);
        source._audioParameterName = "";
        assert.equal(new Copier().CopyTo(source, destination), destination);
        assert.equal(destination.audioParameterName, "");
        assert.equal(managerB.GetParameterInfo("speed"), null);
        assert.equal(managerB.GetParameterInfo(""), null);
        destination.Dispose();
    });
});

test("TriCurveSet consumes the real model-free driver during its normal update", () =>
{
    withManager(null, () =>
    {
        const driver = new AudioCurveSetDriver();
        driver.fallbackCurve = { GetValueAt: time => time + 10 };
        const curves = new TriCurveSet();
        curves.driver = driver;
        curves.isPlaying = true;
        curves.Update(3);
        assert.equal(curves.scaledTime, 13);
        curves.Update(4);
        assert.equal(curves.scaledTime, 14);
    });
});

test("an installed broken collaborator throws instead of silently degrading to headless", () =>
{
    withManager({}, () =>
    {
        const driver = new AudioCurveSetDriver();
        assert.throws(() => driver.GetCurveSetTime(0), TypeError);
        assert.throws(() => { driver.audioParameterName = "boost"; }, TypeError);
    });
    withManager(null, () =>
    {
        const driver = new AudioCurveSetDriver();
        driver.fallbackCurve = {};
        assert.throws(() => driver.GetCurveSetTime(0), TypeError);
    });
    const manager = new AudManager();
    manager._state = "disabled";
    withManager(manager, () =>
    {
        const driver = new AudioCurveSetDriver();
        driver.audioParameterName = "boost";
        const unregister = manager.UnregisterParameter;
        manager.UnregisterParameter = undefined;
        assert.throws(() => driver.Dispose(), TypeError);
        manager.UnregisterParameter = unregister;
        driver.Dispose();
        assert.equal(manager.GetParameterInfo("boost"), null);
    });
});

test("native exposure ends at the driver instead of traversing the primary base table", () =>
{
    class UnrelatedExposure {}
    const record = Symbol.for("carbonenginejs.carbon.mappedInterfaces");
    const original = Object.getOwnPropertyDescriptor(ICurveSetDriver, record);
    try
    {
        CjsSchema.exposure.mapInterface(UnrelatedExposure)(ICurveSetDriver);
        assert.ok(mappedInterfaces(ICurveSetDriver).has(UnrelatedExposure));
        assert.deepEqual([...mappedInterfaces(AudioCurveSetDriver)], [ExposureRoot, AudioCurveSetDriver, ICurveSetDriver, IInitialize]);
        assert.equal(CjsGraph.cast(new AudioCurveSetDriver(), ICurveSetDriver).constructor, AudioCurveSetDriver);
    }
    finally
    {
        if (original) Object.defineProperty(ICurveSetDriver, record, original);
        else delete ICurveSetDriver[record];
    }
});
