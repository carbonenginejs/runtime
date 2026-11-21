// The hair's batch rows (`avatarData.json`, the hair part type's `areaBatches`) against the client's baked characters
// (`res:/graphics/character/unique/characterselect/<name>/unique.black`): for every hair style a bake wears, each area
// of the style's own `.black` (the one beside the `.gr2` the bake draws), once the catalogue resolves the rows
// (`CjsAvatarDataMgr.GetAreaBatchData`), is compared with the batch type the bake draws it in. An area is keyed by its
// geometry, mesh index, area index and whether it is the reversed copy. Every area of the main hair mesh (effect
// `hairshader_*`) is drawn as its bake draws it, and every area the rows move goes where its bake has it. The bakes
// draw every other area of a style in the decal batch; the rows leave those as authored (drawn decal, a head shell
// clips to a hard-edged hairline), so each difference left must be one of them, and each is listed. The bakes hold every
// area of the style, and at least one area is moved, so the rows do work.
//
// Headless; no device. Game files are never committed (org rule): the test reads through tools-core's service and
// skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls
// latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { LOADOBJECT_INIT_FLAG } from "../../../npm/dist/global/consts/blue.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { normalizeResPath } from "../../../npm/dist/global/utils/path.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** The baked characters' folder and file. */
const BAKES = /^res:\/graphics\/character\/unique\/characterselect\/[^/]+\/unique\.black$/iu;

/** A hair style's geometry: below a sex's paper doll hair folder. */
const HAIR = /^res:\/graphics\/character\/(female|male)\/paperdoll\/hair\//u;

/** A batch type's name. */
const NAMES = Object.fromEntries(Object.entries(TriBatchType).map(([ name, value ]) => [ value, name ]));

/**
 * Installs Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<string[]>} The character paths of the build's index.
 */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return index.map(line => line.split(",")[0]);
}

/** An area's key: its mesh's geometry, lowercase, its mesh index, its area index and whether it is the reversed copy. */
function AreaKey(mesh, area)
{
    return normalizeResPath(mesh.geometryResPath).toLowerCase() + "#" + mesh.meshIndex + "#" + area.index + (area.reversed ? "#reversed" : "");
}

test("the hair's batch rows draw every baked style's main hair mesh as its bake draws it", { skip: resources.skip ?? false, timeout: 1800000 }, async t =>
{
    const paths = await Content(t), bakes = paths.filter(path => BAKES.test(path));
    assert.ok(bakes.length > 0, "the build has baked characters");

    // Each baked hair style: its geometry, which bakes wear it, and the batch type each bake draws each area in.
    const styles = new Map();
    for (const path of bakes)
    {
        const baked = await blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
        for (const mesh of baked.visualModel.meshes)
        {
            const geometry = normalizeResPath(mesh.geometryResPath).toLowerCase();
            if (!HAIR.test(geometry)) continue;
            if (!styles.has(geometry)) styles.set(geometry, { bakes: new Set(), batches: new Map() });
            const style = styles.get(geometry);
            style.bakes.add(path);
            for (let batchType = 0; batchType < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batchType++)
            {
                for (const area of mesh.GetAreas(batchType))
                {
                    const key = AreaKey(mesh, area);
                    if (!style.batches.has(key)) style.batches.set(key, new Set());
                    style.batches.get(key).add(batchType);
                }
            }
        }
    }
    assert.ok(styles.size > 0, "the bakes wear hair styles");

    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const models = [ ...styles.keys() ].map(geometry => geometry.replace(/\.gr2$/u, ".black"));
    for (const model of models) assert.ok(paths.includes(model), model + " is in the index");
    await mgr.LoadModelData(models);

    const rows = [], differ = [];
    let moved = 0, mains = 0;
    for (const [ geometry, style ] of styles)
    {
        const model = geometry.replace(/\.gr2$/u, ".black"), source = mgr.GetModelData(model);
        assert.ok(source !== null, model + " loads");
        const meshes = mgr.GetModelAreaData(model, source, "hair").meshes, keys = new Set();
        for (let i = 0; i < meshes.length; i++)
        {
            const mesh = source.meshes[i], records = meshes[i].areas;
            assert.equal(normalizeResPath(mesh.geometryResPath).toLowerCase(), geometry, model + " draws the bake's geometry");
            const drawn = mgr.GetAreaBatchData("hair", records);
            const counts = new Map();
            for (let j = 0; j < records.length; j++)
            {
                const ordinal = counts.get(records[j].batchType) ?? 0;
                counts.set(records[j].batchType, ordinal + 1);
                const area = mesh.GetAreas(records[j].batchType)[ordinal], key = AreaKey(mesh, area);
                keys.add(key);
                const baked = style.batches.get(key);
                if (drawn[j] !== records[j].batchType) moved++;
                const row = { model, area: area.name + (area.reversed ? " (reversed)" : ""), effect: records[j].effect,
                    authored: NAMES[records[j].batchType], drawn: NAMES[drawn[j]], baked: baked === undefined ? "none" : [ ...baked ].map(value => NAMES[value]).join("+") };
                rows.push(row);
                if (baked === undefined || baked.size !== 1 || !baked.has(drawn[j])) differ.push(row);
                if (/^hairshader_/u.test(records[j].effect)) mains++;
            }
        }
        for (const key of style.batches.keys()) if (!keys.has(key)) differ.push({ model, area: key, effect: "", authored: "none", drawn: "none", baked: [ ...style.batches.get(key) ].map(value => NAMES[value]).join("+") });
    }

    t.diagnostic(bakes.length + " bakes, " + styles.size + " baked hair styles, " + rows.length + " areas (" + mains + " of a main hair mesh), " + moved + " drawn in another batch than authored, " + differ.length + " drawn otherwise than baked");
    for (const row of differ) t.diagnostic("left as authored: " + JSON.stringify(row));
    assert.deepEqual(differ.filter(row => /^hairshader_/u.test(row.effect)), [], "every main hair mesh area is drawn as its bake draws it");
    assert.deepEqual(differ.filter(row => row.drawn !== row.authored), [], "every area the rows move goes where its bake has it");
    assert.deepEqual(differ.filter(row => row.baked !== "TRIBATCHTYPE_DECAL"), [], "every area drawn otherwise than baked is one the bakes draw decal");
    assert.ok(mains > 0 && moved > 0, "the bakes wear main hair meshes, and some .black authors other batches than its bake draws");
});
