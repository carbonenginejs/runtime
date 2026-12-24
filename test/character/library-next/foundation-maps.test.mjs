import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { classes, ClassInfo, runtime } from "./support.mjs";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
const { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } = await runtime("blue/index.js");
await runtime("trinity/index.js");
const { CjsAvatarDataMgr } = await runtime("character/avatar/data/CjsAvatarDataMgr.js");
const { CjsCharacterTextureRoles } = await runtime("character/avatar/data/CjsCharacterTextureRoles.js");
const { CjsYamlFormat } = await runtime("resource/formats/yaml/CjsYamlFormat.js");
const resources = await clientResources();
const root = "res:/graphics/character/female/paperdoll/";

async function content(paths, read)
{
    const cache = new RemoteFileCache();
    cache.AddFileIndex(paths.map((path, i) => `${path},foundation/${i},checksum,1`).join("\n"));
    const indexed = new BluePaths();
    indexed.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: read } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths: indexed, resMan });
    return () => { resMan.Clear(); Object.assign(blue, previous); };
}

test("archetype maps keep every tier and competing family, independent of texture quality", async () =>
{
    const base = root + "archetypes/cdshape/";
    const paths = ["cd_head_d.png", "cd_head_d_4k.png", "cd_head_d_512.png", "cd_head_d_256.png",
        "other_head_d.png", "cd_head_n_4k.png", "cd_body_d.png", "unrelated.png", "v1/ignored_head_d.png"].map(name => base + name);
    const dispose = await content(paths, async path => assert.fail("Unexpected source request: " + path));
    const quality = CjsCharacterTextureRoles.characterTextureQuality;
    try
    {
        for (const value of ["4k", "2k", "512", "256"])
        {
            CjsCharacterTextureRoles.characterTextureQuality = value;
            const manager = new classes.CjsAvatarNextDataMgr();
            try
            {
                await manager.LoadSources(true);
                const item = await manager.GetLibrary().female.archetype.Fetch("cdshape");
                assert.equal(item.maps.length, 4);
                const diffuse = item.maps.filter(map => map.region === "head" && map.role === "d");
                assert.equal(diffuse.length, 2, "competing families must not be silently selected");
                assert.deepEqual(diffuse[0].tiers.map(tier => tier.tier), ["", "256", "4k", "512"]);
                assert.deepEqual(item.maps.flatMap(map => map.tiers.map(tier => tier.path)).sort(), paths.slice(0, 7).sort());
                assert.equal(ClassInfo.exposeToBlue(item.maps[0].constructor).classId, "CjsAvatarNextPartDataMap");
                assert.equal(ClassInfo.exposeToBlue(item.maps[0].tiers[0].constructor).classId, "CjsAvatarNextPartDataMapTier");
            }
            finally { manager.Clear(); }
        }
    }
    finally { CjsCharacterTextureRoles.characterTextureQuality = quality; dispose(); }
});

test("archetype population follows the foundation suffix declaration", async () =>
{
    const base = root + "archetypes/cdshape/";
    const dispose = await content([base + "cd_head_d.png", base + "custom_colour_d_512.png"], async path => assert.fail(path));
    const manager = new classes.CjsAvatarNextDataMgr();
    try
    {
        await manager.LoadSources(true);
        const library = manager.GetLibrary();
        library.generic.foundation.maps.find(row => row.name === "head.DiffuseMap").value = "colour_d";
        const item = await library.female.archetype.Fetch("cdshape");
        assert.equal(item.maps.length, 1);
        assert.equal(item.maps[0].region, "head");
        assert.equal(item.maps[0].role, "d");
        assert.equal(item.maps[0].tiers[0].path, base + "custom_colour_d_512.png");
    }
    finally { manager.Clear(); dispose(); }
});

test("all 29 archetypes retain maps and complete supporting closure; 24 foundations resolve equally after source-free prebuilt reload", { skip: resources.skip ?? false, timeout: 300000 }, async () =>
{
    const paths = [".type", ".yaml", ".color", ".base", ".proj", ".png", ".red", ".black", ".dds", ".gr2"].flatMap(ext => resources.Paths(ext));
    const old = [], rows = [];
    let dispose = await content(paths, path => resources.Read(path));
    const oldManager = new CjsAvatarDataMgr();
    let rules;
    try
    {
        oldManager.SetData(CjsAvatarDataMgr.shippedData());
        rules = oldManager.GetGenericData().foundationMaps.map(({ name, value }) => ({ name, value }));
        for (const sex of ["female", "male"])
            for (const path of oldManager.ListPartNames(sex, "archetype"))
            {
                assert.equal(await oldManager.LoadFoundationData(sex, path), true);
                const row = { sex, path, name: path.split("/").at(-1), bloodline: oldManager.GetBloodlineData(sex, path) };
                try { row.foundation = oldManager.GetFoundationData(sex, path); }
                catch (error) { row.error = error.message; }
                old.push(row);
            }
    }
    finally { oldManager._UnregisterBuilders(); dispose(); }
    assert.equal(old.length, 29);
    assert.equal(old.filter(row => row.foundation).length, 24);
    assert.deepEqual(old.filter(row => row.error).map(row => row.sex + "/" + row.name),
        ["female/aurashape", "female/drshape", "female/mannequinshape", "male/drshape", "male/mannequinshape"]);
    let document;
    const manager = new classes.CjsAvatarNextDataMgr();
    dispose = await content(paths, path => resources.Read(path));
    try
    {
        await manager.LoadSources(true);
        const library = manager.GetLibrary();
        assert.equal(library.female.archetype.listing.length + library.male.archetype.listing.length, old.length);
        for (const before of old)
        {
            const item = await library[before.sex].archetype.Fetch(before.name);
            assert.equal(item.head, before.bloodline === null ? "" : before.bloodline.head);
            assert.equal(item.bloodlineName, before.bloodline === null ? "" : before.bloodline.bloodline);
            assert.equal(item.morphTarget, before.bloodline === null ? "" : before.bloodline.morphTarget);
            const files = paths.filter(path => path.startsWith(before.path + "/") && path.lastIndexOf("/") === before.path.length);
            const expected = files.filter(path => rules.some(rule => ["", "_4k", "_512", "_256"].some(tier => path.endsWith(rule.value + tier + ".png"))));
            const actual = item.maps.flatMap(map => map.tiers.map(tier => tier.path));
            assert.deepEqual(actual.slice().sort(), expected.sort(), before.sex + "/" + before.name + " all map files");
            await manager.LoadFoundationData(library[before.sex], before.name);
            if (before.foundation)
            {
                for (const part of before.foundation.parts)
                {
                    const record = part.id === item.folder ? item : await library[before.sex].parts.Fetch(part.id);
                    assert.equal(record.metadataResFilePath, part.metadataPath === null ? "" : part.metadataPath, part.id + " metadata presence/provenance");
                    assert.equal(record.model || null, part.model, part.id + " selected model");
                    assert.equal(record.alternativeTextureSourcePath, part.metadata === null ? "" : part.metadata.alternativeTextureSourcePath);
                    assert.deepEqual(record.dependantParts.map(row => ({ part: row.path, weight: row.weight.value, source: record.metadataResFilePath })), part.dependencies);
                    for (const rule of rules)
                    {
                        const files = record.maps.flatMap(map => map.tiers.map(tier => tier.path));
                        assert.deepEqual(CjsCharacterTextureRoles.tierCandidates(files, rule.value), part.textures[rule.name] ? [part.textures[rule.name]] : [], part.id + " " + rule.name);
                    }
                }
                const own = before.foundation.parts.find(part => part.id === item.folder);
                for (const rule of rules)
                {
                    const region = rule.name.split(".")[0], role = rule.value.split("_").at(-1);
                    const candidates = item.maps.filter(map => map.region === region && map.role === role).flatMap(map => map.tiers.map(tier => tier.path));
                    assert.deepEqual(CjsCharacterTextureRoles.tierCandidates(candidates, rule.value), own.textures[rule.name] ? [own.textures[rule.name]] : [], rule.name);
                }
            }
            let resolved = null;
            if (before.foundation)
            {
                resolved = await classes.CjsAvatarNextFoundation.fetch(library, library[before.sex], before.name);
                for (const key of ["id", "head", "genericHead", "genericHeadCategory", "body", "skeleton", "fallbacks", "bindings", "origins", "supportBindings", "models", "dependencies"])
                    assert.deepEqual(resolved[key], before.foundation[key], before.sex + "/" + before.name + " " + key);
            }
            else await assert.rejects(classes.CjsAvatarNextFoundation.fetch(library, library[before.sex], before.name), /Unknown foundation/);
            rows.push({ sex: before.sex, name: before.name, oldError: before.error ?? null, resolved,
                maps: blue.classes.graph.GetValues(item, { skipGUIDs: true }).maps, ownMapFiles: actual.length, families: item.maps.length });
        }
        const values = blue.classes.graph.GetValues(library, { skipGUIDs: true });
        for (const owner of [values.female, values.male, values])
          for (const set of Object.values(owner))
            if (set !== null && Array.isArray(set.listing)) set.listing = set.listing.filter(row => row.item !== null);
        document = CjsYamlFormat.write(values);
    }
    finally { manager.Clear(); dispose(); }

    const prebuiltPath = "res:/foundation-map-comparison.yaml", requests = [];
    dispose = await content([prebuiltPath], async path =>
    {
        requests.push(path);
        assert.equal(path, prebuiltPath, "prebuilt loading must not fetch any source");
        return new TextEncoder().encode(document);
    });
    const prebuilt = new classes.CjsAvatarNextDataMgr();
    try
    {
        assert.equal(await prebuilt.LoadData(prebuiltPath), true);
        for (const row of rows)
        {
            await prebuilt.LoadFoundationData(prebuilt.GetLibrary()[row.sex], row.name);
            const item = await prebuilt.GetLibrary()[row.sex].archetype.Fetch(row.name);
            assert.deepEqual(blue.classes.graph.GetValues(item, { skipGUIDs: true }).maps, row.maps, row.sex + "/" + row.name);
            if (row.resolved !== null)
                assert.deepEqual(await classes.CjsAvatarNextFoundation.fetch(prebuilt.GetLibrary(), prebuilt.GetLibrary()[row.sex], row.name), row.resolved);
            else await assert.rejects(classes.CjsAvatarNextFoundation.fetch(prebuilt.GetLibrary(), prebuilt.GetLibrary()[row.sex], row.name), /Unknown foundation/);
        }
        assert.deepEqual(requests, [prebuiltPath]);
    }
    finally { prebuilt.Clear(); dispose(); }
    const report = { resourceBuild: resources.build, quality: CjsCharacterTextureRoles.characterTextureQuality,
        archetypes: rows.length, resolvedOld: 24, rows, prebuiltRequests: requests, sourceFetchingForbidden: true, resolvedFoundationParity: true, rawInventoryParityClaimed: false, sourceSubset: "all archetypes and their complete supporting closure; no unloaded wearable rows" };
    if (process.env.CJS_AVATAR_MAP_REPORT)
    {
        fs.writeFileSync(process.env.CJS_AVATAR_MAP_REPORT, JSON.stringify(report, null, 2));
        fs.writeFileSync(process.env.CJS_AVATAR_MAP_REPORT.replace(/\.json$/u, ".cjsavatar"), document);
    }
    console.log("foundation maps", rows.length, "archetypes;", rows.reduce((n, row) => n + row.ownMapFiles, 0), "map files; prebuilt source fetches 0");
});
