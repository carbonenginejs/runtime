import assert from "node:assert/strict";
import test from "node:test";
import { BitmapDimensions, HostBitmap, ImageIO } from "../../src/resource/imageio/index.js";
import { ClassInfo } from "../../src/blue/exposure/ClassInfo.js";
import * as CcpLog from "../../src/global/logging/ccpLog.js";

test("imageio defines none of its classes to Blue", () =>
{
    assert.equal(ClassInfo.hasData(BitmapDimensions), false);
    assert.equal(ClassInfo.hasData(HostBitmap), false);
});

test("imageio reports to the console until the runtime gives it CcpLog's Trinity channel", async () =>
{
    assert.equal(ImageIO.logger, console);
    await import("../../src/trinity/core/imageioDefinitions.js");

    const records = [];
    const sink = (channel, type, userData, message) => records.push({ channel, type, message });
    CcpLog.RegisterLogEcho(sink);
    try
    {
        assert.equal(new HostBitmap().Create(0, 4, 1, 28), false);
    }
    finally
    {
        CcpLog.UnregisterLogEcho(sink);
    }
    assert.equal(records.length, 1);
    assert.equal(records[0].type, CcpLog.LogType.LOGTYPE_WARN);
    assert.equal(records[0].channel.facility, "trinity");
    assert.equal(records[0].message, "HostBitmap::Create invalid parameters: 0 x 4, 1 mips, format 28");
});

test("Trinity defines the two its members name, with their fields outside the records", async () =>
{
    await import("../../src/trinity/core/imageioDefinitions.js");

    for (const Constructor of [ BitmapDimensions, HostBitmap ])
    {
        const info = ClassInfo.exposeToBlue(Constructor);
        assert.equal(info.classId, Constructor.name);
        assert.equal(info.storageMembers.length, 0);
        assert.equal(info.GetEntries().length, 0);
    }
});
