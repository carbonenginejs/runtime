import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/trinity/index.js";
import "../../npm/dist/sof/index.js";
import { blue, BlackWriter, BlueResMan, YamlReader, YamlWriter } from "../../npm/dist/blue/index.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { CjsBlueResOutputMemory } from "../../npm/dist/blue/io/CjsBlueResOutputMemory.js";
import { BLUEERROR } from "../../npm/dist/blue/exposure/consts/index.js";
import { Tr2Effect } from "../../npm/dist/trinity/index.js";
import { CjsByteWriter } from "../../npm/dist/resource/format/CjsByteWriter.js";
import { StubResMan } from "../support/stubResMan.js";
import { clientResources } from "../support/clientResources.js";

const resources = await clientResources();

/** Blue's outputs keep the test's writes in memory, and Blue's error log starts empty, for one test. */
function setup(t)
{
    const memory = new CjsBlueResOutputMemory();
    blue.outputs.RegisterOutput(memory);
    blue.os.SetError(BLUEERROR.BECLEAR, null, "");
    const previous = blue.resMan;
    blue.resMan = new StubResMan();
    t.after(() =>
    {
        blue.outputs.UnregisterOutput(memory);
        blue.os.SetError(BLUEERROR.BECLEAR, null, "");
        blue.resMan = previous;
    });
    return { memory, resMan: new BlueResMan() };
}

/** An object's Black bytes, written straight to a stream. */
function blackBytes(object)
{
    const out = new CjsByteWriter();
    new BlackWriter().WriteObjectToStream(object, { Write(bytes, size) { out.bytes(bytes.subarray(0, size)); return size; } });
    return out.toBytes();
}

/** An effect with a path, for the writers to write. */
function effect()
{
    const object = new Tr2Effect();
    object.effectFilePath = "res:/graphics/effect/managed/space/spaceobject/v5/quad/quadv5.fx";
    return object;
}

test("a .black name goes to the Black writer and any other to the YAML writer, through Blue's outputs", async t =>
{
    const { memory, resMan } = setup(t);
    const object = effect();

    assert.equal(await resMan.SaveObjectW(object, "res:/saved/effect.black"), true);
    assert.deepEqual(memory.Read("res:/saved/effect.black"), blackBytes(object));

    const text = new YamlWriter().WriteObjectToString(object);
    for (const path of [ "res:/saved/effect.red", "res:/saved/effect.yaml", "res:/saved/effect.BLACK" ])
    {
        assert.equal(await resMan.SaveObjectW(object, path), true);
        assert.equal(new TextDecoder().decode(memory.Read(path)), text, `${path} is YAML`);
    }

    assert.equal(await resMan.SaveObject(object, "res:/saved/again.red"), true, "SaveObject calls SaveObjectW");
    assert.equal(new TextDecoder().decode(memory.Read("res:/saved/again.red")), text);
});

test("a missing name, or one with no extension, writes nothing and is reported through SetError", async t =>
{
    const { memory, resMan } = setup(t);

    assert.equal(await resMan.SaveObjectW(effect(), null), false);
    assert.equal(await resMan.SaveObjectW(effect(), "res:/saved/effect"), false);
    assert.equal(memory.Read("res:/saved/effect"), null);
    assert.deepEqual([ blue.os.GetError(0).error, blue.os.GetError(0).description, blue.os.GetError(1).description ], [
        BLUEERROR.BEDEF,
        "BlueResMan::SaveObjectW: missing filename",
        "BlueResMan::SaveObjectW: invalid filename, missing extension (\"res:/saved/effect\")"
    ]);
    assert.equal(blue.os.GetError(2), null);
});

test("a path no output takes writes nothing, and SaveObjectW answers false as Carbon's failed create", async t =>
{
    const { resMan } = setup(t);
    assert.equal(await resMan.SaveObjectW(effect(), "nowhere:/saved/effect.black"), false);
    assert.equal(blue.os.GetError(0).description, "Create failed on \"nowhere:/saved/effect.black\"");
});

test("BlueOS keeps reported errors until a flush or clear, skips one report when told, and formats the log newest first", t =>
{
    setup(t);
    blue.os.SetError(BLUEERROR.BEDEF, null, "first: %d", 1);
    blue.os.SetError(BLUEERROR.BEDEF, null, "second\nline two");
    blue.os.turnOffSetError = true;
    blue.os.SetError(BLUEERROR.BEDEF, null, "skipped");
    assert.equal(blue.os.turnOffSetError, false);

    const [ first, second ] = [ blue.os.GetError(0), blue.os.GetError(1) ];
    assert.deepEqual([ first.description, second.description, blue.os.GetError(2) ], [ "first: 1", "second\nline two", null ]);
    assert.equal(second.timestamp, first.timestamp + 1);
    assert.equal(blue.os.FormatError(),
        `\n${second.timestamp} : in unknown source: second\n    line two\n${first.timestamp} : in unknown source: first: 1\n`);

    blue.os.SetError(BLUEERROR.BEFLUSH, null, "");
    assert.equal(blue.os.GetError(0), null, "a flush clears the log");
    assert.equal(blue.os.FormatError(), "");
});

const SHIPPED = [
    "res:/dx9/model/ship/iconpreview/previewturretship.black",
    "res:/dx9/model/ship/angel/battlecruiser/angbc1/effects/angbc1_t1_fx_01a.black",
    "res:/dx9/model/controller/shipstandard_fxstandalone.black"
];

test("shipped objects saved as .black come back byte for byte, and saved as .red read back to the shipped .black", { skip: resources.skip ?? false }, async t =>
{
    const { memory, resMan } = setup(t);

    for (const path of SHIPPED)
    {
        const shipped = Uint8Array.from(await resources.Read(path));
        const reader = new BlackReader();
        reader.SetDoInitialize(false);
        const object = reader.ReadFromStream(shipped);
        assert.notEqual(object, null, reader.GetErrorMessage());

        const name = path.slice(path.lastIndexOf("/") + 1, -".black".length);
        assert.equal(await resMan.SaveObjectW(object, `res:/saved/${name}.black`), true);
        assert.deepEqual(memory.Read(`res:/saved/${name}.black`), shipped, `${path} as .black`);

        assert.equal(await resMan.SaveObjectW(object, `res:/saved/${name}.red`), true);
        const restored = new YamlReader().CreateObjectFromString(new TextDecoder().decode(memory.Read(`res:/saved/${name}.red`)));
        assert.notEqual(restored, null);
        assert.equal(await resMan.SaveObjectW(restored, `res:/saved/${name}.red.black`), true);
        assert.deepEqual(memory.Read(`res:/saved/${name}.red.black`), shipped, `${path} through .red`);
        t.diagnostic(`${path}: ${shipped.byteLength} bytes, .black and .red round trips identical`);
    }
});
