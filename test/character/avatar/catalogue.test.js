// The avatar catalogue over a real build (character plan, layer 1): its shipped part types and bake order are whole,
// and every item of every part type, both sexes, loads through LoadPartData and answers its facts from GetPartData:
// its part type, and its metadata, types and palettes read as records identified by their files.
//
// Game files are never committed (org rule). The real-content test reads through tools-core's service and skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// The items of a part type are listed here through Blue's paths by the part type's options rule: a folder holding a
// `types/` folder (`type`), a first-level folder (`folder`), or the category folder itself (`self`).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

// One variable for every corpus test: the service's address. The build is the one the service calls latest.
const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

/**
 * A part type's items for one sex, listed through Blue's paths by its options rule.
 * @returns {string[]} The part folders, sorted.
 */
function ListItems(root, partType)
{
    const folder = root + partType.category;
    if (partType.options === "self") return [ folder ];
    if (partType.options === "folder")
        return [ ...new Set(blue.paths.Filter(folder + "/", path => path.indexOf("/", folder.length + 1) > 0)
            .map(path => path.slice(0, path.indexOf("/", folder.length + 1)))) ].sort();
    return [ ...new Set(blue.paths.Filter(folder + "/", "**/*.type").map(path => path.slice(0, path.lastIndexOf("/types/")))) ].sort();
}

test("the shipped part types are whole, and the bake order names only part types", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData();

    const names = CjsAvatarDataMgr.shippedData().partType.map(partType => partType.name);
    assert.equal(names.length, 35);
    for (const name of names)
    {
        const partType = mgr.GetPartTypeData(name);
        assert.notEqual(CjsSchema.getConstructor(partType.buildClass), null, name + " names no registered build class: " + partType.buildClass);
        assert.ok(partType.targets.length > 0, name + " bakes into no target");
        assert.ok(partType.options !== "" && partType.category !== "" && partType.partCategory !== "", name + " has no options rule or category");
    }
    for (const name of generic.bakeOrder) assert.notEqual(mgr.GetPartTypeData(name), null, "the bake order names " + name);
    assert.deepEqual([ ...generic.bakeOrder ].sort(), [ ...names ].sort());

    // A part category with no rule row of its own reads the one below it with a maps rule.
    assert.equal(mgr.GetPartTypeData("tattoo").category, "tattoo/head");
    assert.equal(mgr.GetPartTypeData("tattoo").partCategory, "tattoo");
    assert.equal(mgr.GetPartTypeData("skin").category, "skintone/basic");
    assert.deepEqual(generic.sexes.map(sex => sex.name), [ "female", "male" ]);
});

test("SetData with a repeated part name logs and fails", () =>
{
    const data = CjsAvatarDataMgr.shippedData();
    const [ first ] = data.partType;
    data.partType.push(first);
    assert.equal(new CjsAvatarDataMgr().SetData(data), false);
});

test("every item of every part type, both sexes, resolves to its facts", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => Bytes(path.replace(/\.black$/u, ".red")) } });
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });

    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const failures = [], counts = [];

    for (const sex of mgr.GetGenericData().sexes)
    {
        for (const { name: partTypeName } of CjsAvatarDataMgr.shippedData().partType)
        {
            const partType = mgr.GetPartTypeData(partTypeName);
            const items = ListItems(sex.root, partType);
            counts.push(sex.name + " " + partTypeName + " " + items.length);
            if (!await mgr.LoadPartData(items)) failures.push(sex.name + " " + partTypeName + ": LoadPartData failed");

            for (const item of items)
            {
                const part = mgr.GetPartData(item);
                if (part === null) { failures.push(item + ": no part"); continue; }
                if (part._pdpID !== item) failures.push(item + ": _pdpID " + part._pdpID);
                if (part.partType !== partTypeName) failures.push(item + ": part type " + part.partType);

                const metadataPath = item + "/metadata.yaml";
                if (paths.FileExists(metadataPath) && (part.metadata === null || part.metadata._pdpID !== metadataPath))
                    failures.push(item + ": metadata not resolved");
                if (partType.options !== "self" && part.types.length === 0) failures.push(item + ": no types");
                for (const record of [ ...part.types, ...part.colorVariations, ...part.projectedDecals ])
                {
                    if (!record._pdpID.startsWith(item + "/")) failures.push(item + ": a record identified as " + record._pdpID);
                }
                for (const record of part.types)
                {
                    if (typeof record.partPath !== "string" || record.partPath === "") failures.push(record._pdpID + ": names no part");
                }
            }
        }
    }

    t.diagnostic("items: " + counts.join(", "));
    assert.deepEqual(failures, []);
});
