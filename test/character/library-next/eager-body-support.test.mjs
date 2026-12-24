import assert from "node:assert/strict";
import test from "node:test";
import { classes, runtime } from "./support.mjs";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
const { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } = await runtime("blue/index.js");
await runtime("trinity/index.js");
const { CjsYamlFormat } = await runtime("resource/formats/yaml/CjsYamlFormat.js");
const female = "res:/graphics/character/female/paperdoll/";

function fixture()
{
    const files = new Map();
    for (const sex of ["female", "male"])
    {
        const root = "res:/graphics/character/" + sex + "/paperdoll/";
        for (const name of ["cdshape", "cbshape"])
        {
            files.set(root + "archetypes/" + name + "/types/" + name + ".type", `!!python/tuple [archetypes/${name}, '', '']`);
            files.set(root + "archetypes/" + name + "/" + name + "_head_d.png", "");
            files.set(root + "archetypes/" + name + "/" + name + "_head_d_4k.png", "");
            files.set(root + "archetypes/" + name + "/" + name + "_body_d.png", "");
            files.set(root + "archetypes/" + name + "/" + name + "_head_n.png", "");
            files.set(root + "archetypes/" + name + "/" + name + "_head_s.png", "");
            files.set(root + "head/head_" + name + "/metadata.yaml", `dependantModifiers: [{path: archetypes/${name}}, {path: dependants/one/shared, weight: 0}]\noccludesModifiers: []`);
        }
        files.set(root + "archetypes/cbshape/metadata.yaml", "{}");
        files.set(root + "head/head_generic/head_generic.red", "");
        files.set(root + "head/head_generic/other.red", "");
        files.set(root + "head/head_generic/metadata.yaml", "dependantModifiers: [{path: dependants/two/shared, weight: 0.5}, {path: utilityshapes/test, weight: 0.25}]\nalternativeTextureSourcePath: head/other");
        for (const suffix of ["head_d", "head_n", "head_s", "head_m", "body_n", "body_s"])
            for (const tier of ["", "_4k"]) files.set(root + "head/head_generic/generic_" + suffix + tier + ".png", "");
        const body = sex === "female" ? "basenude" : "topinner/torso_nude";
        files.set(root + body + "/body.red", "");
        files.set(root + body + "/metadata.yaml", "dependantModifiers: [{path: dependants/one/shared}]");
        files.set(root + "dependants/one/shared/metadata.yaml", "{}");
        files.set(root + "dependants/two/shared/support.red", "");
    }
    return files;
}

async function content(t, files)
{
    const cache = new RemoteFileCache();
    cache.AddFileIndex([...files.keys()].map((path, i) => `${path},synthetic/${i},checksum,1`).join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const requests = new Map();
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: async path => {
        assert.ok(files.has(path), "Unexpected source request " + path);
        requests.set(path, (requests.get(path) ?? 0) + 1);
        return new TextEncoder().encode(files.get(path));
    } } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() => { resMan.Clear(); Object.assign(blue, previous); });
    return requests;
}

test("eager archetype content includes configured body carriers and their supporting folders", async t =>
{
    const files = fixture();
    const folders = ["topinner/torso_nude", "bottominner/legs_nude", "hands/hands_nude", "feet/feet_nude", "dependants/sleevesupper/plain"];
    for (const sex of ["female", "male"])
    {
        const root = "res:/graphics/character/" + sex + "/paperdoll/";
        for (const folder of folders)
        {
            const prefix = root + folder + "/";
            if (![...files.keys()].some(path => path.startsWith(prefix) && path.endsWith(".red")))
                files.set(prefix + "model.red", "");
        }
    }
    await content(t, files);
    const manager = new classes.CjsAvatarNextDataMgr();
    t.after(() => manager.Clear());
    await manager.LoadSources(false);
    for (const sex of ["female", "male"])
    {
        const owner = manager.GetLibrary()[sex];
        for (const folder of folders) assert.equal(owner.parts.Has(folder), true, sex + "/" + folder);
        const before = blue.classes.graph.GetValues(owner.parts, {skipGUIDs:true});
        await manager.LoadBodyData(owner);
        assert.deepEqual(blue.classes.graph.GetValues(owner.parts, {skipGUIDs:true}), before, "explicit body acquisition adds nothing after eager completion");
    }
});
