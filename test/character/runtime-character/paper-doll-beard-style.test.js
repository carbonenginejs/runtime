import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDollBeardSource } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/blue.js";

function deferred()
{
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

test("style preparation waits at every stage and returns the same prepared references", async t =>
{
    const stages = [ "maps", "fetch", "ready", "dependencies", "effect" ];
    const entered = stages.map(deferred), release = stages.map(deferred), calls = [];
    const layer = {}, paths = [ "first", "first" ], dependencies = [ {}, {} ], effect = {};
    const style = { option: {}, effectPath: "fur.black", category: "beard" };
    const results = [ layer, paths, paths, dependencies, effect ];
    async function stage(index)
    {
        calls.push(stages[index]);
        entered[index].resolve();
        await release[index].promise;
        return results[index];
    }
    const previous = blue.characterLibrary;
    t.after(() => { blue.characterLibrary = previous; });
    let fetchPromise;
    const library = { FetchBeardDependencyDiffuses(option)
    {
        assert.equal(this, library);
        assert.equal(option, style.option);
        fetchPromise = stage(1);
        return fetchPromise;
    } };
    blue.characterLibrary = { FetchBeardDependencyDiffuses: () => assert.fail("the captured library must be used") };
    const build = { async Ready(value)
    {
        assert.equal(value, fetchPromise);
        assert.equal(await value, paths);
        return stage(2);
    } };
    const source = new CjsPaperDollBeardSource({}, build);
    t.mock.method(source, "PrepareMaps", value => { assert.equal(value, style); return stage(0); });
    t.mock.method(source, "PrepareDependencies", value => { assert.equal(value, paths); return stage(3); });
    t.mock.method(source, "PrepareEffect", (path, category) =>
    {
        assert.equal(path, style.effectPath);
        assert.equal(category, style.category);
        return stage(4);
    });
    const pending = source.PrepareStyle(style, library);
    for (let i = 0; i < stages.length; i++)
    {
        await entered[i].promise;
        assert.deepEqual(calls, stages.slice(0, i + 1), "later stages must not start across a pending wait");
        release[i].resolve();
    }
    const result = await pending;
    assert.deepEqual(Object.keys(result), [ "layer", "dependencies", "effect" ]);
    assert.equal(result.layer, layer);
    assert.equal(result.dependencies, dependencies);
    assert.equal(result.effect, effect);
});

for (const failing of [ "maps", "fetch", "ready", "dependencies", "effect" ])
    test("a " + failing + " failure stops later style stages and preserves the exact error", async t =>
    {
        const calls = [], failure = Error(failing), stages = [ "maps", "fetch", "ready", "dependencies", "effect" ];
        const call = name =>
        {
            calls.push(name);
            if (name === failing) throw failure;
            return [];
        };
        const previous = blue.characterLibrary;
        t.after(() => { blue.characterLibrary = previous; });
        blue.characterLibrary = { FetchBeardDependencyDiffuses: () => call("fetch") };
        const source = new CjsPaperDollBeardSource({ Destruct: () => assert.fail("caller retains ownership") },
            { Ready: () => call("ready") });
        t.mock.method(source, "PrepareMaps", async () => call("maps"));
        t.mock.method(source, "PrepareDependencies", async () => call("dependencies"));
        t.mock.method(source, "PrepareEffect", async () => call("effect"));
        await assert.rejects(source.PrepareStyle({ option: {}, effectPath: null, category: "beard" }, blue.characterLibrary), error => error === failure);
        assert.deepEqual(calls, stages.slice(0, stages.indexOf(failing) + 1));
    });

test("actual baked style preparation retains duplicate dependency layers and skips an absent fur effect", async t =>
{
    const calls = [], created = [], option = {}, paths = [ "baked", "baked" ];
    const previous = blue.characterLibrary;
    t.after(() => { blue.characterLibrary = previous; });
    blue.characterLibrary = { FetchBeardDependencyDiffuses(value)
    {
        assert.equal(value, option);
        calls.push("dependencies");
        return Promise.resolve(paths);
    } };
    const compositor = {
        async Texture(path) { calls.push(path); return { path }; },
        async CreateMaterialLayer(maps, colors, options)
        {
            calls.push("layer");
            const layer = { maps, colors, options, DiffuseMap: {} };
            created.push(layer);
            return layer;
        },
        Destruct() { assert.fail("the supplied compositor retains ownership"); }
    };
    const source = new CjsPaperDollBeardSource(compositor, { async Ready(value) { return value; } });
    const result = await source.PrepareStyle({ option, diffuse: "own", zones: "zones", effectPath: null, category: "beard" }, blue.characterLibrary);
    assert.deepEqual(calls, [ "zones", "own", "layer", "dependencies", "baked", "layer", "baked", "layer" ]);
    assert.equal(result.layer, created[0]);
    assert.equal(result.layer.maps.detail.path, "own");
    assert.equal(result.layer.maps.zones.path, "zones");
    assert.deepEqual(result.layer.options, { coverage: true });
    assert.equal(result.dependencies.length, 2);
    assert.equal(result.dependencies[0], created[1].DiffuseMap);
    assert.equal(result.dependencies[1], created[2].DiffuseMap);
    assert.equal(result.effect, null);
});

test("a cancelled dependency wait preserves prepared maps and starts no dependency or effect work", async t =>
{
    const previous = blue.characterLibrary, controller = new AbortController(), fetched = deferred(), entered = deferred();
    t.after(() => { blue.characterLibrary = previous; });
    blue.characterLibrary = { FetchBeardDependencyDiffuses: () => fetched.promise };
    const layer = {}, source = new CjsPaperDollBeardSource({}, { async Ready(value)
    {
        entered.resolve();
        const result = await value;
        controller.signal.throwIfAborted();
        return result;
    } });
    t.mock.method(source, "PrepareMaps", async () => layer);
    t.mock.method(source, "PrepareDependencies", () => assert.fail("cancelled dependency wait"));
    t.mock.method(source, "PrepareEffect", () => assert.fail("cancelled dependency wait"));
    const pending = source.PrepareStyle({ option: {} }, blue.characterLibrary);
    await entered.promise;
    const reason = Error("cancelled");
    controller.abort(reason);
    fetched.resolve([]);
    await assert.rejects(pending, error => error === reason);
    assert.equal(source.PrepareMaps.mock.callCount(), 1);
});
