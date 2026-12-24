import assert from "node:assert/strict";
import test from "node:test";
import { classes, runtime } from "./support.mjs";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
const { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } = await runtime("blue/index.js");
const { CjsYamlFormat } = await runtime("resource/formats/yaml/CjsYamlFormat.js");
await runtime("trinity/index.js");
const root = "res:/graphics/character/female/paperdoll/";

async function content(t, files)
{
    const cache = new RemoteFileCache();
    cache.AddFileIndex([...files.keys()].map((path, i) => `${path},synthetic/${i},checksum,1`).join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const calls = [];
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: async path => {
        assert.ok(files.has(path), "Unexpected source " + path);
        calls.push(path);
        return new TextEncoder().encode(files.get(path));
    } } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() => { resMan.Clear(); Object.assign(blue, previous); });
    return calls;
}

test("eager loading includes wearable support closure before emission", async t =>
{
    const files = new Map([
        [root + "topouter/shirt/types/shirt.type", "!!python/tuple [topouter/shirt, v1, '']"],
        [root + "topouter/shirt/shirt.red", ""],
        [root + "topouter/shirt/metadata.yaml", "dependantModifiers: [{path: dependants/drape/standard}, {path: dependants/ragdoll/plain}, {path: utilityshapes/waist, weight: 2}]"],
        [root + "topouter/shirt/v1/colorize_body_l.png", ""],
        [root + "dependants/drape/standard/metadata.yaml", "dependantModifiers: [{path: utilityshapes/drape, weight: 0.5}]"],
        [root + "dependants/drape/standard/standard.red", ""],
        [root + "dependants/drape/standard/v1/metadata.yaml", "occludesModifiers: [{path: utilityshapes/drape, weight: 0}]"],
        [root + "dependants/drape/standard/v1/tuck.red", ""],
        [root + "dependants/ragdoll/plain/plain.red", ""]
    ]);
    const calls = await content(t, files), manager = new classes.CjsAvatarNextDataMgr();
    t.after(() => manager.Clear());
    await manager.LoadSources(false);
    const library = manager.GetLibrary(), owner = library.female;
    const item = await owner.topOuter.Fetch("shirt");
    const expectedNames = ["topouter/shirt", "topouter/shirt/v1", "dependants/drape/standard", "dependants/drape/standard/v1", "dependants/ragdoll/plain"];
    assert.deepEqual(owner.parts.ListNames(), expectedNames);
    const base = await owner.parts.Fetch("dependants/drape/standard"), variation = await owner.parts.Fetch("dependants/drape/standard/v1");
    assert.equal(base.shapes.requests[0].weight.value, 0.5);
    assert.equal(variation.shapes.occlusions[0].weight.value, 0);
    assert.equal((await owner.parts.Fetch("topouter/shirt/v1")).metadataResFilePath, "");
    assert.equal((await owner.parts.Fetch("dependants/ragdoll/plain")).metadataResFilePath, "");
    assert.equal(item.shapes.requests[0].weight.value, 2);
    await manager.LoadWearableData(owner, item);
    assert.deepEqual(owner.parts.ListNames(), expectedNames);
    assert.equal(new Set(calls).size, calls.length, "each authored source is fetched once");
    const values = blue.classes.graph.GetValues(library, {skipGUIDs: true});
    manager.Clear();
    const saved = "res:/synthetic/wearable-support.cjsavatar";
    const prebuiltCalls = await content(t, new Map([[saved, CjsYamlFormat.write(values)]]));
    const prebuilt = new classes.CjsAvatarNextDataMgr();
    t.after(() => prebuilt.Clear());
    assert.equal(await prebuilt.LoadData(saved), true);
    const restored = prebuilt.GetLibrary().female;
    await prebuilt.LoadWearableData(restored, await restored.topOuter.Fetch("shirt"));
    assert.deepEqual(blue.classes.graph.GetValues(restored.parts, {skipGUIDs: true}), blue.classes.graph.GetValues(owner.parts, {skipGUIDs: true}));
    assert.deepEqual(prebuiltCalls, [saved]);
    restored.parts.Remove("topouter/shirt");
    await assert.rejects(prebuilt.LoadWearableData(restored, await restored.topOuter.Fetch("shirt")), /No entry: topouter\/shirt/);
    assert.deepEqual(prebuiltCalls, [saved]);
});

test("empty eager catalogues and skipped garment rows do not require unrelated body content", async t =>
{
    await t.test("empty", async sub =>
    {
        const calls = await content(sub, new Map()), manager = new classes.CjsAvatarNextDataMgr();
        sub.after(() => manager.Clear());
        assert.equal(await manager.LoadSources(false), true);
        assert.deepEqual(manager.GetLibrary().female.parts.ListNames(), []);
        assert.deepEqual(manager.GetLibrary().male.parts.ListNames(), []);
        assert.deepEqual(calls, []);
    });
    await t.test("skipped", async sub =>
    {
        const files = new Map([[root + "topouter/broken/types/broken.type", "[invalid"]]);
        await content(sub, files);
        const manager = new classes.CjsAvatarNextDataMgr();
        sub.after(() => manager.Clear());
        assert.equal(await manager.LoadSources(false), true);
        const owner = manager.GetLibrary().female;
        assert.equal(owner.topOuter.Has("broken"), true);
        assert.equal(owner.topOuter.listing[0].item, null);
        assert.deepEqual(owner.parts.ListNames(), []);
        assert.equal(await owner.topOuter.Fetch("broken"), null);
        assert.equal(owner.topOuter.Has("broken"), true);
    });
});
