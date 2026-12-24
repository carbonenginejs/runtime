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
        for (const folder of ["topinner/torso_nude", "bottominner/legs_nude", "hands/hands_nude", "feet/feet_nude"])
            if (folder !== body) files.set(root + folder + "/carrier.red", "");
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

test("supporting content uses full folder identities and completes both sexes identically in eager and lazy mode", async t =>
{
    const requests = await content(t, fixture());
    const lazy = new classes.CjsAvatarNextDataMgr();
    t.after(() => lazy.Clear());
    await lazy.LoadSources(true);
    const library = lazy.GetLibrary();
    assert.equal(library.female.parts.listing.length, 0);
    for (const sex of ["female", "male"])
    {
        const owner = library[sex];
        for (const name of ["cdshape", "cbshape"]) await lazy.LoadFoundationData(owner, name);
        assert.equal(owner.parts.listing.length, 6);
        assert.equal(owner.parts.Has("archetypes/cdshape"), false);
        assert.equal(owner.parts.Has("dependants/one/shared"), true);
        assert.equal(owner.parts.Has("dependants/two/shared"), true);
        const head = await owner.parts.Fetch("head/head_cdshape");
        assert.equal(head.dependantParts[0].weight.value, 1);
        assert.equal(head.dependantParts[1].weight.value, 0);
        assert.equal(head.metadataResFilePath, owner.foundation.root + "head/head_cdshape/metadata.yaml");
        const generic = await owner.parts.Fetch(owner.foundation.genericHead);
        assert.equal(generic.model, owner.foundation.root + "head/head_generic/head_generic.black");
        assert.equal(generic.maps.length, 6);
        assert.ok(generic.maps.every(row => row.tiers.length === 2));
        assert.equal(generic.shapes.requests[0].weight.value, 0.25);
        assert.equal(generic.alternativeTextureSourcePath, "head/other");
        assert.equal((await owner.parts.Fetch("dependants/two/shared")).metadataResFilePath, "");
        assert.equal((await owner.archetype.Fetch("cdshape")).metadataResFilePath, "");
        assert.equal((await owner.archetype.Fetch("cbshape")).metadataResFilePath, owner.foundation.root + "archetypes/cbshape/metadata.yaml");
    }
    for (const sex of ["female", "male"]) await lazy.LoadBodyData(library[sex]);
    assert.ok([...requests.values()].every(count => count === 1));
    const expected = blue.classes.graph.GetValues(library, { skipGUIDs: true });
    lazy.Clear();
    const eager = new classes.CjsAvatarNextDataMgr();
    t.after(() => eager.Clear());
    await eager.LoadSources(false);
    const actual = blue.classes.graph.GetValues(eager.GetLibrary(), { skipGUIDs: true });
    // Listing order follows the source index, independent of the caller's requested archetype order.
    for (const values of [expected, actual])
        for (const sex of ["female", "male"]) values[sex].parts.listing.sort((a, b) => a.name.localeCompare(b.name));
    assert.deepEqual(actual, expected);
});

test("saved supporting closure reloads without source access and fails visibly when required content is missing", async t =>
{
    const files = fixture();
    await content(t, files);
    const source = new classes.CjsAvatarNextDataMgr();
    await source.LoadSources(true);
    for (const sex of ["female", "male"]) await source.LoadFoundationData(source.GetLibrary()[sex], "cdshape");
    const values = blue.classes.graph.GetValues(source.GetLibrary(), { skipGUIDs: true });
    // Emit just the materialized subset for this bounded prebuilt case.
    for (const sex of ["female", "male"])
        for (const set of Object.values(values[sex]))
            if (set !== null && Array.isArray(set.listing)) set.listing = set.listing.filter(row => row.item !== null);
    source.Clear();
    const path = "res:/synthetic/prebuilt-foundations.cjsavatar";
    const requests = await content(t, new Map([[path, CjsYamlFormat.write(values)]]));
    const prebuilt = new classes.CjsAvatarNextDataMgr();
    t.after(() => prebuilt.Clear());
    await prebuilt.LoadData(path);
    for (const sex of ["female", "male"]) await prebuilt.LoadFoundationData(prebuilt.GetLibrary()[sex], "cdshape");
    assert.deepEqual([...requests], [[path, 1]]);
    prebuilt.GetLibrary().female.parts.Remove("dependants/one/shared");
    await assert.rejects(prebuilt.LoadFoundationData(prebuilt.GetLibrary().female, "cdshape"), /No entry: dependants\/one\/shared/);
    assert.deepEqual([...requests], [[path, 1]]);
});

test("foundation acquisition rejects unsupported definitions, ambiguous models, missing configured heads and cycles", async t =>
{
    for (const [label, change, error] of [
        ["variation", f => f.set(female + "archetypes/cdshape/types/cdshape.type", "!!python/tuple [archetypes/cdshape, v1, '']"), /Unsupported foundation definition/],
        ["colour", f => f.set(female + "archetypes/cdshape/types/cdshape.type", "!!python/tuple [archetypes/cdshape, '', red]"), /Unsupported foundation definition/],
        ["bloodline", f => f.set(female + "archetypes/cdshape/types/cdshape.type", "!!python/tuple [archetypes/cdshape, '', '', [1]]"), /Unsupported foundation definition/],
        ["wrong folder", f => f.set(female + "archetypes/cdshape/types/cdshape.type", "!!python/tuple [archetypes/cbshape, '', '']"), /names archetypes\/cbshape, not archetypes\/cdshape/],
        ["ambiguous body", f => f.set(female + "basenude/second.red", ""), /Ambiguous foundation model/],
        ["head model absent", f => f.delete(female + "head/head_generic/head_generic.red"), /Missing configured foundation head model/],
        ["missing dependency", f => f.set(female + "basenude/metadata.yaml", "dependantModifiers: [{path: dependants/missing}]"), /Missing foundation part dependants\/missing/],
        ["cycle", f => f.set(female + "archetypes/cdshape/metadata.yaml", "dependantModifiers: [{path: head/head_cdshape}]"), /Cyclic authored foundation dependency/]
    ]) await t.test(label, async sub =>
    {
        const files = fixture(); change(files);
        await content(sub, files);
        const manager = new classes.CjsAvatarNextDataMgr();
        sub.after(() => manager.Clear());
        await manager.LoadSources(true);
        await assert.rejects(manager.LoadFoundationData(manager.GetLibrary().female, "cdshape"), error);
    });
});

test("foundation resolution uses editable typed roles and tiers and rejects unresolved or ambiguous composition", async t =>
{
    await content(t, fixture());
    const manager = new classes.CjsAvatarNextDataMgr();
    t.after(() => manager.Clear());
    await manager.LoadSources(true);
    const library = manager.GetLibrary(), owner = library.female;
    await manager.LoadFoundationData(owner, "cdshape");
    const resolve = () => classes.CjsAvatarNextFoundation.fetch(library, owner, "cdshape");
    const original = await owner.archetype.Fetch("cdshape");
    let resolved = await resolve();
    assert.equal(resolved.origins.body.NormalMap.part, owner.foundation.genericHead);
    assert.equal(resolved.dependencies.find(row => row.to === "dependants/one/shared").weight, 0);
    assert.equal(resolved.dependencies.find(row => row.to === "archetypes/cdshape").weight, 1);
    const edited = await owner.archetype.Fetch("cdshape");
    const map = edited.maps.find(row => row.region === "head" && row.role === "d");
    for (const tier of map.tiers) tier.path = "res:/synthetic/replaced-" + (tier.tier || "base") + ".png";
    owner.archetype.Set("cdshape", edited);
    resolved = await resolve();
    assert.match(resolved.bindings.head.DiffuseMap, /synthetic\/replaced-/);
    edited.maps.push(map);
    owner.archetype.Set("cdshape", edited);
    await assert.rejects(resolve(), /Unknown foundation/);
    owner.archetype.Set("cdshape", original);
    const generic = await owner.parts.Fetch(owner.foundation.genericHead);
    const goodGeneric = await owner.parts.Fetch(owner.foundation.genericHead);
    generic.maps.push(generic.maps.find(row => row.role === "n" && row.region === "body"));
    owner.parts.Set(owner.foundation.genericHead, generic);
    await assert.rejects(resolve(), /Ambiguous foundation channel/);
    owner.parts.Set(owner.foundation.genericHead, goodGeneric);
    const head = await owner.parts.Fetch("head/head_cdshape");
    head.dependantParts[0].weight.value = -1;
    owner.parts.Set("head/head_cdshape", head);
    await assert.rejects(resolve(), /Invalid dependency weight/);
    head.dependantParts.Remove(0);
    owner.parts.Set("head/head_cdshape", head);
    await assert.rejects(resolve(), /Head does not declare/);
});
