// The stage's catalogue doors (cutover, step 4): the light rigs (`ListLightNames`, `LoadLightData`, `GetLightData`)
// and the character creator's backdrops (`ListBackdropNames`, `GetBackdropData`) move from today's library and
// `CjsCharacterBackdrops.list` into `CjsAvatarDataMgr`. While both exist, every rig and backdrop the old side lists is
// compared with the new door's answer on real content. Neither depends on the sex, so there is one comparison. Each
// answer is the caller's own: a write to it does not reach the next answer. Today's answers are a fixture,
// `fixtures/catalogue-stage/old-stage.json.gz` (`CjsCharacterBackdrops.directory` and `list`,
// `CjsCharacterLibraryManager.ListLightNames` and `GetLight`), captured by `fixtures/capture/catalogue-stage.mjs`. No
// character library service is installed.
//
// Game files are never committed (org rule). The real-content test reads through tools-core's service and skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterLibraryConfiguration, CjsCharacterLightRig
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import "../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** Today's answers (`fixtures/capture/catalogue-stage.mjs`). */
const TODAY = ReadFixture("catalogue-stage", "old-stage");

/** A catalogue with the shipped data. */
function Catalogue()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    return mgr;
}

/** A record's values, as the graph writes them, for comparing two copies. */
function Values(record)
{
    return CjsGraph.get(record, { roundTrip: true, typeTags: true, full: true, persistOnly: false });
}

/**
 * Values with every number at float32 precision. Today's copy keeps a light's scalar members as the YAML's doubles
 * (it assigns fields without their types); the catalogue's rebuilds them through their declared float32 types.
 */
function Float32Values(value)
{
    if (typeof value === "number") return Math.fround(value);
    if (Array.isArray(value)) return value.map(Float32Values);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([ key, item ]) => [ key, Float32Values(item) ]));
}

/**
 * The catalogue over the build's index below the character source roots, and today's answers.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<{ today: object, mgr: CjsAvatarDataMgr }>}
 */
async function Content(t)
{
    const roots = CjsCharacterLibraryConfiguration.shipped().roots;
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => roots.some(root => line.startsWith(root)));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    if (TODAY.clientBuild !== resources.build) t.diagnostic("today's answers are build " + TODAY.clientBuild + "'s; the content is build " + resources.build + "'s");
    return { today: TODAY.answer, mgr: Catalogue() };
}

test("the stage literals moved into data equal their old sources", () =>
{
    const generic = Catalogue().GetGenericData();
    assert.equal(generic.backdropFolder, TODAY.answer.backdropDirectory);
    assert.deepEqual(generic.lightSets.map(Values), CjsCharacterLibraryConfiguration.shippedGeneric().lightSets.map(Values));
});

test("every light rig and backdrop answers as today's, and each answer is the caller's own, on real content", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { today: answers, mgr } = await Content(t);

    // Every rig, then each light set's rigs.
    const all = mgr.ListLightNames();
    assert.deepEqual(all, answers.lightNames);
    assert.ok(all.length > 0, "the index lists light rigs");
    for (const set of mgr.GetGenericData().lightSets)
    {
        const names = mgr.ListLightNames(set.name);
        assert.deepEqual(names, answers.lightSetNames[set.name], set.name);
        assert.ok(names.length > 0, set.name + " lists rigs");
    }
    assert.throws(() => mgr.ListLightNames("no such set"), /no light set/);

    // Every rig's lights, read once through resMan.
    assert.equal(await mgr.LoadLightData(all), true);
    for (const name of all)
    {
        const rig = mgr.GetLightData(name), today = answers.rigs[name];
        assert.ok(CjsGraph.cast(rig, CjsCharacterLightRig), name);
        assert.equal(rig._pdpID, name);
        assert.deepEqual(Float32Values(Values(rig)), Float32Values(today), name);
    }

    // Every backdrop.
    const backdrops = answers.backdrops;
    assert.ok(backdrops.length > 0, "the index lists backdrops");
    assert.deepEqual(mgr.ListBackdropNames().map(name => mgr.GetBackdropData(name)), backdrops);
    assert.equal(mgr.GetBackdropData("no such backdrop"), null);

    // A write to an answer does not reach the next answer.
    const name = all[0], before = Values(mgr.GetLightData(name));
    const rig = mgr.GetLightData(name);
    rig._pdpID = "changed";
    if (rig.lights.length > 0) rig.lights[0].radius = -1;
    rig.lights.length = 0;
    assert.deepEqual(Values(mgr.GetLightData(name)), before, "a rig");

    const backdrop = mgr.GetBackdropData(backdrops[0].name);
    backdrop.path = "changed";
    backdrop.thumbnail = "changed";
    assert.deepEqual(mgr.GetBackdropData(backdrops[0].name), backdrops[0], "a backdrop");

    const lights = mgr.ListLightNames(), names = mgr.ListBackdropNames();
    lights.length = 0;
    names.length = 0;
    assert.deepEqual(mgr.ListLightNames(), all, "the rig list");
    assert.deepEqual(mgr.ListBackdropNames(), backdrops.map(entry => entry.name), "the backdrop list");

    t.diagnostic(`${all.length} light rigs, ${backdrops.length} backdrops`);
});
