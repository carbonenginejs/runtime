import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, BluePaths, BlueCallbackMan } from "../../../npm/dist/blue/index.js";
import * as blueModule from "../../../npm/dist/blue/blue.js";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { CjsLibrarySOF } from "../../../npm/dist/sof/CjsLibrarySOF.js";
import { freshOS } from "../../support/freshOS.js";

function fixture(t)
{
    const names = [ "resMan", "paths", "os", "callbackMan" ];
    const previous = Object.fromEntries(names.map(name => [ name, blue[name] ]));
    Object.assign(blue, {
        resMan: new BlueResMan(), paths: new BluePaths(), os: freshOS(),
        callbackMan: new BlueCallbackMan()
    });
    const library = cjs;
    t.after(async () =>
    {
        await library.Shutdown();
        Object.assign(blue, previous);
    });
    return library;
}

/** The fixture's options: callbackMan's settings, and any library sections. */
function configuration(library = {})
{
    return { library, callbackManUseWorkers: false, callbackManThreadCount: 3, callbackManMainThreadTimeSlice: 0.002 };
}

test("Library configures fixed Blue owners before awaiting domain startup", async t =>
{
    const library = fixture(t);
    const original = [ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan ];
    const events = [];
    let release;
    const wait = new Promise(resolve =>
    {
        release = resolve;
    });
    const configure = TriTextureRes.configureLoadCompression;
    t.mock.method(TriTextureRes, "configureLoadCompression", function(...args)
    {
        events.push("policy");
        return configure.apply(this, args);
    });
    // The library's SOF starts after Blue and Trinity: by then every policy and registration is in place.
    t.mock.method(library.sof, "Initialize", async function()
        {
            events.push("sof");
            assert.deepEqual(events, [ "policy", "sof" ]);
            assert.equal(blue.settings.GetValue("callbackManThreadCount"), 3);
            assert.equal(blue.callbackMan._ticker.mainThreadTimeSlice, 0.002);
            assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
            assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
            await wait;
            return this;
        });
    t.mock.method(library.audio, "Initialize", async function()
        {
            events.push("audio");
            return this;
        });
    const initialized = library.Initialize(configuration());
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(events, [ "policy", "sof" ], "audio waits for the SOF");
    release();
    assert.equal(await initialized, library);
    assert.deepEqual(events, [ "policy", "sof", "audio" ]);
    assert.deepEqual([ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan ], original);
    assert.equal(blue.os._tickers.filter(entry => entry.cookie === "BeCallbackMan").length, 1);
    assert.equal(blue.os._tickers.filter(entry => entry.cookie === "BeResMan").length, 1);
});

test("Library child failure propagates without rolling back completed Blue startup", async t =>
{
    const library = fixture(t);
    const failure = new Error("synthetic SOF readiness failure");
    t.mock.method(library.sof, "Initialize", async () => { throw failure; });
    const startAudio = t.mock.method(library.audio, "Initialize");
    await assert.rejects(library.Initialize(configuration()), error => error === failure);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
    assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
    assert.equal(startAudio.mock.callCount(), 0);
    assert.notEqual(library.backend.al, null, "explicit Shutdown releases the acquired backend");
    await library.Shutdown();
    assert.equal(library.backend.al, null);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
});

test("the library's SOF is its door, lazy by default, and starts with the library", async t =>
{
    const library = fixture(t);
    assert.equal(library.sof.constructor, CjsLibrarySOF);
    assert.equal(library.sof.lazyData, true);
    const initialize = t.mock.method(library.sof, "Initialize", async () => library.sof);
    await library.Initialize(configuration());
    assert.equal(initialize.mock.callCount(), 1);
    assert.equal("sof" in blue, false, "Blue holds no SOF");
});

test("Library shutdown ends its audio and backend while Blue stays initialized", async t =>
{
    const library = fixture(t);
    await library.Initialize(configuration());
    const original = [ blue.resMan, blue.os, blue.callbackMan ];
    const endAudio = t.mock.method(library.audio, "Shutdown");
    await library.Shutdown();
    assert.equal(endAudio.mock.callCount(), 1);
    assert.equal(library.backend.al, null);
    assert.deepEqual([ blue.resMan, blue.os, blue.callbackMan ], original);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
    assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
});

test("Blue exports no replaceable service installer", () =>
{
    assert.equal(Object.hasOwn(blueModule, "installBlueServices"), false);
});
