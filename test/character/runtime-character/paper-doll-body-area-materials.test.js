import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollInstance } from "../../../npm/dist/character/index.js";
import { Tr2Effect, TriTextureParameter } from "../../../npm/dist/trinity/index.js";
import { BlueResMan } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function fixture(t)
{
    const manager = new BlueResMan(), previous = installBlueServices({ resMan: manager }, false);
    t.after(() => installBlueServices(previous, previous.running));
    const calls = [], controller = new AbortController();
    const ready = t.mock.method(manager, "Ready", async resource => { calls.push([ "ready", resource ]); return resource; });
    const build = { async Ready(value) { const result = await value; controller.signal.throwIfAborted(); return result; } };
    const area = name => ({ effect: { effectResource: { name }, resources: [],
        SetResourceTexture2D(key, path) { calls.push([ "bind", name, key, path ]); } } });
    return { calls, controller, ready, build, area, manager };
}

test("body material binding creates native texture parameters and updates existing ones in place", async t =>
{
    const f = fixture(t), effect = new Tr2Effect();
    t.mock.method(f.manager, "GetResource", () => null);
    effect.SetResourceTexture2D("ExistingMap", "res:/old.png");
    const existing = effect.GetResourceByName("ExistingMap");
    await CjsPaperDollInstance.PrepareBodyAreaMaterials([{ effect }], {
        ExistingMap: "res:/updated.png", NewMap: "res:/new.png"
    }, f.build);
    assert.equal(effect.GetResourceByName("ExistingMap"), existing);
    assert.equal(existing.resourcePath, "res:/updated.png");
    const created = effect.GetResourceByName("NewMap");
    assert.equal(created.constructor, TriTextureParameter);
    assert.equal(created.resourcePath, "res:/new.png");
    assert.equal(effect.resources.length, 2);
});

test("body areas wait for shaders before ordered binding and for all current texture reads before the next area", { timeout: 5000 }, async t =>
{
    const shader = deferred(), textures = deferred(), textureStarted = deferred();
    t.after(() => { shader.resolve(); textures.resolve(); textureStarted.resolve(); });
    const f = fixture(t), first = f.area("first"), second = f.area("second"), shared = {}, extra = {};
    const bindings = { FirstMap: "res:/First.PNG", OtherMap: "res:/Other.PNG" };
    first.effect.resources = [ { GetResource: () => assert.fail("prebinding resource list used") } ];
    first.effect.SetResourceTexture2D = (key, path) =>
    {
        f.calls.push([ "bind", "first", key, path ]);
        first.effect.resources = [ shared, null, shared, extra ].map(resource => ({ GetResource() { f.calls.push([ "read", resource ]); return resource; } }));
    };
    let textureWaits = 0;
    f.ready.mock.mockImplementation(async resource =>
    {
        f.calls.push([ "ready", resource ]);
        if (resource === first.effect.effectResource) await shader.promise;
        else if (resource === shared || resource === extra)
        {
            if (++textureWaits === 3) textureStarted.resolve();
            await textures.promise;
        }
        return resource;
    });
    const operation = CjsPaperDollInstance.PrepareBodyAreaMaterials([ first, second ], bindings, f.build);
    assert.deepEqual(f.calls, [ [ "ready", first.effect.effectResource ] ]);
    shader.resolve();
    await Promise.race([ textureStarted.promise, operation.then(() => assert.fail("texture waits were bypassed")) ]);
    assert.equal(textureWaits, 3, "duplicate resources are retained and all waits start together");
    assert.deepEqual(f.calls.filter(call => call[0] === "bind"), [ [ "bind", "first", "FirstMap", bindings.FirstMap ], [ "bind", "first", "OtherMap", bindings.OtherMap ] ]);
    assert.deepEqual(f.calls.filter(call => call[0] === "read").map(call => call[1]), [ shared, null, shared, extra ]);
    assert.ok(!f.calls.some(call => call[0] === "ready" && call[1] === second.effect.effectResource));
    textures.resolve();
    await operation;
    assert.deepEqual(f.calls.filter(call => call[0] === "bind").slice(2), [ [ "bind", "second", "FirstMap", bindings.FirstMap ], [ "bind", "second", "OtherMap", bindings.OtherMap ] ]);
});

for (const cancel of [ false, true ])
{
    test(`body shader ${cancel ? "cancellation" : "failure"} prevents bindings and later area work`, async t =>
    {
        const f = fixture(t), first = f.area("first"), later = f.area("later"), error = Error("shader stopped");
        f.ready.mock.mockImplementation(async resource =>
        {
            f.calls.push([ "ready", resource ]);
            if (cancel) { f.controller.abort(error); return resource; }
            throw error;
        });
        await assert.rejects(CjsPaperDollInstance.PrepareBodyAreaMaterials([ first, later ], { Map: "res:/value" }, f.build), value => value === error);
        assert.deepEqual(f.calls, [ [ "ready", first.effect.effectResource ] ]);
    });
}

for (const cancel of [ false, true ])
{
    test(`body texture ${cancel ? "cancellation" : "failure"} retains completed and current bindings but stops later areas`, async t =>
    {
        const f = fixture(t), first = f.area("first"), current = f.area("current"), later = f.area("later");
        const texture = {}, error = Error("texture stopped");
        current.effect.resources = [ { GetResource: () => texture } ];
        f.ready.mock.mockImplementation(async resource =>
        {
            f.calls.push([ "ready", resource ]);
            if (resource === texture)
            {
                if (cancel) f.controller.abort(error);
                else throw error;
            }
            return resource;
        });
        await assert.rejects(CjsPaperDollInstance.PrepareBodyAreaMaterials([ first, current, later ], { Map: "res:/value" }, f.build), value => value === error);
        assert.deepEqual(f.calls.filter(call => call[0] === "bind").map(call => call[1]), [ "first", "current" ]);
        assert.ok(!f.calls.some(call => call[1] === later.effect.effectResource));
    });
}

test("a throwing material setter preserves earlier setters without starting texture reads or later areas", async t =>
{
    const f = fixture(t), current = f.area("current"), later = f.area("later"), error = Error("setter failed"), installed = [];
    current.effect.SetResourceTexture2D = (key, path) =>
    {
        if (key === "Second") throw error;
        installed.push([ key, path ]);
    };
    current.effect.resources = [ { GetResource: () => assert.fail("texture read after setter failure") } ];
    await assert.rejects(CjsPaperDollInstance.PrepareBodyAreaMaterials([ current, later ], { First: "res:/one", Second: "res:/two", Third: "res:/three" }, f.build), value => value === error);
    assert.deepEqual(installed, [ [ "First", "res:/one" ] ]);
    assert.deepEqual(f.calls, [ [ "ready", current.effect.effectResource ] ]);
});
