import assert from "node:assert/strict";
import test from "node:test";
import * as Blue from "../../npm/dist/blue/index.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { ICacheable } from "../../npm/dist/blue/interfaces/ICacheable.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";

function stream()
{
    const object = BeClasses.CreateInstance("MemStream");
    assert.notEqual(object, null);
    return object;
}

test("Blue exposes the registered native memory stream and its interfaces", () =>
{
    assert.equal(typeof Blue.IBlueStream, "function");
    assert.equal(typeof Blue.IBlueMemStream, "function");
    const object = stream();
    assert.equal(object.constructor, Blue.MemStream);
    for (const iface of [ Blue.IBlueStream, Blue.IBlueMemStream, ICacheable ])
    {
        assert.equal(BeClasses.QueryThisInterface(object, iface, object.constructor, 1), object);
    }
});

test("MemStream starts empty and exposes the native size and position fields", () =>
{
    const object = stream();
    assert.equal(object.GetSize(), 0);
    assert.equal(object.GetPosition(), 0);
    assert.equal(object.GetMemoryUsage(), 0);
    assert.equal(object.IsMemoryUsageKnown(), true);
    const info = ClassInfo.exposeToBlue(object.constructor);
    assert.equal(info.GetEntries().find(row => row.name === "size").key, "size");
    assert.equal(info.GetEntries().find(row => row.name === "pos").key, "pos");
});

test("MemStream grows, reads to EOF and preserves an unwritten suffix", () =>
{
    const object = stream();
    assert.equal(object.Write(new Uint8Array([ 1, 2, 3, 4 ]), 4), 4);
    assert.equal(object.GetMemoryUsage(), 4);
    assert.equal(object.Seek(1, Blue.IBlueStream.SeekOrigin.SO_BEGIN), 1);
    assert.equal(object.Write(new Uint8Array([ 8 ]), 1), 1);
    assert.equal(object.GetSize(), 4);
    assert.equal(object.Seek(0, Blue.IBlueStream.SeekOrigin.SO_BEGIN), 0);
    const bytes = new Uint8Array(8);
    assert.equal(object.Read(bytes, -1), 4);
    assert.deepEqual(Array.from(bytes.subarray(0, 4)), [ 1, 8, 3, 4 ]);
    assert.equal(object.Read(bytes, 8), 0);
});

test("MemStream retains CE-262 provided-buffer growth without modifying the old bytes", () =>
{
    const object = stream();
    const borrowed = new Uint8Array([ 9 ]);
    assert.equal(object.SetBuffer(borrowed, 1), true);
    assert.equal(object.GetMemoryUsage(), 0);
    assert.equal(object.LockData(0), borrowed);
    object.UnlockData();
    object.Seek(1, Blue.IBlueStream.SeekOrigin.SO_BEGIN);
    assert.equal(object.Write(new Uint8Array([ 8 ]), 1), 1);
    assert.equal(object.GetMemoryUsage(), 2);
    const grown = object.LockData(2);
    assert.notEqual(grown, borrowed);
    assert.deepEqual(Array.from(grown), [ 9, 8 ]);
    assert.deepEqual(Array.from(borrowed), [ 9 ]);
    object.UnlockData();
});

test("MemStream retains CE-263 end subtraction and extends on a forward seek", () =>
{
    const object = stream();
    object.Write(new Uint8Array([ 1, 2, 3, 4 ]), 4);
    assert.equal(object.Seek(1, Blue.IBlueStream.SeekOrigin.SO_END), 3);
    assert.equal(object.Seek(2, Blue.IBlueStream.SeekOrigin.SO_CURRENT), 5);
    assert.equal(object.GetSize(), 5);
    assert.equal(object.GetMemoryUsage(), 8);
});

test("MemStream refuses resizing a locked buffer and clamps position after unlock", () =>
{
    const object = stream();
    object.Write(new Uint8Array([ 1, 2, 3, 4 ]), 4);
    object.LockData(4);
    assert.equal(object.SetSize(1), false);
    assert.equal(object.GetSize(), 4);
    assert.equal(object.GetPosition(), 4);
    assert.equal(object.UnlockData(), true);
    assert.equal(object.SetSize(1), true);
    assert.equal(object.GetSize(), 1);
    assert.equal(object.GetPosition(), 1);
});

test("MemStream SetBuffer replaces storage and resets position and lock", () =>
{
    const object = stream();
    object.Write(new Uint8Array([ 1, 2 ]), 2);
    object.LockData(2);
    assert.equal(object.SetBuffer(null, 3), true);
    assert.equal(object.GetPosition(), 0);
    assert.equal(object.GetSize(), 3);
    assert.equal(object.GetMemoryUsage(), 3);
    assert.equal(object.SetSize(2), true);
});

test("MemStream CopyFrom retains the native unimplemented refusal", () =>
{
    const object = stream();
    object.Write(new Uint8Array([ 6 ]), 1);
    assert.equal(object.CopyFrom(stream(), 1), -1);
    assert.equal(object.GetPosition(), 1);
    assert.equal(object.GetSize(), 1);
    assert.deepEqual(Array.from(object.LockData(0).subarray(0, 1)), [ 6 ]);
    object.UnlockData();
});

test("desMan ends a memory stream without mutating its borrowed buffer", async () =>
{
    const object = stream();
    const borrowed = new Uint8Array([ 3, 5 ]);
    object.SetBuffer(borrowed, 2);
    const manager = new CjsBlueDesMan();
    await manager.Initialize(Blue.blue);
    manager.FinalDelete(object);
    assert.equal(object.IsDestructed(), true);
    assert.deepEqual(Array.from(borrowed), [ 3, 5 ]);
});
