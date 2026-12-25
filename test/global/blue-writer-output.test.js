import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRootWriter } from "../../npm/dist/blue/index.js";
import { CjsBlueResOutputMemory } from "../../npm/dist/blue/io/CjsBlueResOutputMemory.js";
import { BLUEERROR } from "../../npm/dist/blue/exposure/consts/index.js";

class RecordingWriter extends IRootWriter
{
    root = null;
    stream = null;
    answer = null;

    WriteObjectToStream(root, stream)
    {
        this.root = root;
        this.stream = stream;
        stream.Write(new Uint8Array([ 1, 2, 3 ]), 3);
        return this.answer;
    }
}

function register(context, output)
{
    blue.outputs.RegisterOutput(output);
    context.after(() => blue.outputs.UnregisterOutput(output));
    return output;
}

test("WriteObjectToFile publishes exact bytes and forwards the root", async context =>
{
    const memory = register(context, new CjsBlueResOutputMemory());
    const writer = new RecordingWriter();
    const root = {};
    assert.equal(await writer.WriteObjectToFile(root, "res:/writer-output/success.bin"), null);
    assert.equal(writer.root, root);
    assert.equal(writer._fileName, "res:/writer-output/success.bin");
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
    writer.stream.LockData(3)[0] = 9;
    writer.stream.UnlockData();
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
    assert.equal(writer.stream.SetSize(0), true);
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
});

test("WriteObjectToFile retains bytes and the format's error result", async context =>
{
    const memory = register(context, new CjsBlueResOutputMemory());
    const writer = new RecordingWriter();
    writer.answer = "selected format refusal";
    assert.equal(await writer.WriteObjectToFile({}, "res:/writer-output/error.bin"), writer.answer);
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
});

test("WriteObjectToFile awaits the existing output service", async context =>
{
    let release;
    const gate = new Promise(resolve =>
    {
        release = resolve;
    });
    class DelayedOutput extends CjsBlueResOutputMemory
    {
        async Write(path, bytes)
        {
            await gate;
            return super.Write(path, bytes);
        }
    }
    const memory = register(context, new DelayedOutput());
    const writer = new RecordingWriter();
    let completed = false;
    const work = writer.WriteObjectToFile({}, "res:/writer-output/await.bin");
    work.then(() =>
    {
        completed = true;
    });
    try
    {
        await Promise.resolve();
        assert.equal(completed, false);
        assert.equal(memory.Read(writer._fileName), null);
    }
    finally
    {
        release();
    }
    assert.equal(await work, null);
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
});

test("a path no output takes is Carbon's failed create: reported through SetError, \"Couldn't create file\" returned", async () =>
{
    blue.os.SetError(BLUEERROR.BECLEAR, null, "");
    const writer = new RecordingWriter();
    assert.equal(await writer.WriteObjectToFile({}, "missing-writer-output:/file.bin"), "Couldn't create file");
    assert.deepEqual([ blue.os.GetError(0).error, blue.os.GetError(0).description ], [
        BLUEERROR.BE32, "Create failed on \"missing-writer-output:/file.bin\""
    ]);
    blue.os.SetError(BLUEERROR.BECLEAR, null, "");
});
