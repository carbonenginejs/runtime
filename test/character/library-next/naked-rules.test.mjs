import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { classes, runtime } from "./support.mjs";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
const { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } = await runtime("blue/index.js");
await runtime("trinity/index.js");
await runtime("character/index.js");
const { CjsAvatarDataMgr } = await runtime("character/avatar/data/CjsAvatarDataMgr.js");
const { CjsAvatarFactory } = await runtime("character/avatar/CjsAvatarFactory.js");
const { CjsAvatarDefinition } = await runtime("character/avatar/CjsAvatarDefinition.js");
const { CjsAvatarPart } = await runtime("character/avatar/CjsAvatarPart.js");
const { CjsAvatarDoll } = await runtime("character/avatar/CjsAvatarDoll.js");
const { CjsAvatarBuildMorph } = await runtime("character/avatar/build/CjsAvatarBuildMorph.js");
const { CjsAvatarNextBuildData } = await runtime("character/avatar/library-next/CjsAvatarNextBuildData.js");
const { CjsYamlFormat } = await runtime("resource/formats/yaml/CjsYamlFormat.js");
const { TriBatchType } = await runtime("global/consts/graphics/index.js");
const { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } = await runtime("trinity/index.js");
const { Tr2RenderContextALStub } = await runtime("trinityal/index.js");

function device(t)
{
    const resources = TriDevice._resourcesRegistered, generations = TriDevice._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = []; TriDevice._registeredGenerations = [];
    const al = new Tr2RenderContextALStub(); al.CreateDevice({ mode: { width: 64, height: 64 } }); context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();
    const current = new TriDevice(); current.SetRenderJobs(new Tr2RenderJobs()); trinity.device = current;
    t.after(() => { trinity.device = previousDevice; context.SetRenderContextAL(previousAL); TriDevice._resourcesRegistered = resources; TriDevice._registeredGenerations = generations; });
}

const resources = await clientResources();

async function content(paths, read)
{
    const cache = new RemoteFileCache();
    cache.AddFileIndex(paths.map((path, i) => `${path},naked/${i},checksum,1`).join("\n"));
    const indexed = new BluePaths(); indexed.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: read } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths: indexed, resMan });
    return () => { resMan.Clear(); Object.assign(blue, previous); };
}

function naked(sex)
{
    const definition = new CjsAvatarDefinition(); definition.sex = sex;
    const part = new CjsAvatarPart(); part.option = "archetypes/aashape"; part.enabled = true;
    definition.SetPart("archetype", part);
    return definition;
}


function buildSummary(factory, definition, prepared)
{
    const data = prepared.data, doll = new CjsAvatarDoll();
    factory.BuildPrepared(definition, doll, data, prepared.options, prepared.archetypeResPath);
    const effect = value => value === null ? null : ({ path: value.effectFilePath,
        resources: value.resources.map(row => [row.name, row.resourcePath]),
        parameters: value.parameters.map(row => [row.name, ArrayBuffer.isView(row.value) ? Array.from(row.value) : row.value]) });
    const weights = CjsAvatarBuildMorph.getWeights(data);
    return { meshes: doll.model.GetMeshes().map(mesh => ({name: mesh.name, geometry: mesh.geometryResPath, meshIndex: mesh.meshIndex, display: mesh.display,
        areas: Array.from({length: TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES}, (_, batch) => mesh.GetAreas(batch).map(area => ({name: area.name, index: area.index, count: area.count, effect: effect(area.effect)}))) })),
        slots: doll._slots.map(slot => ({name: slot.name, textures: slot.textures.map(entry => entry.path), geometry: slot.geometry.map(entry => entry.path), layers: JSON.parse(JSON.stringify(slot.layers))})),
        weights: { archetype: weights.archetype, strength: weights.strength, named: Array.from(weights.named), corrections: data.morphCorrections },
        lashes: { maps: data.lashes.maps, colors: data.lashes.colors.map(value => value === null ? null : Array.from(value)) },
        eyeWet: data.body.eyeWet.borrow, failures: data.failures };
}

test("female/male aashape carrier rules and model/effect inputs agree through source and prebuilt", { skip: resources.skip ?? false, timeout: 240000 }, async t =>
{
    device(t);
    const paths = [".type", ".yaml", ".color", ".base", ".proj", ".png", ".red", ".black", ".dds", ".gr2"].flatMap(ext => resources.Paths(ext));
    let dispose = await content(paths, path => resources.Read(path));
    const expected = new Map();
    for (const sex of ["female", "male"])
    {
        const manager = new CjsAvatarDataMgr(); manager.SetData(CjsAvatarDataMgr.shippedData());
        const factory = new CjsAvatarFactory(); factory.SetDataMgr(manager);
        const definition = naked(sex);
        try
        {
            assert.equal(await factory.LoadRecords(definition), true);
            const data = factory.ReadRulesData(definition);
            const root = data.generic.sexes.find(row => row.name === sex).root;
            const foundation = manager.GetFoundationData(sex, root + "archetypes/aashape");
            const inputs = foundation.models.map(row => ({ role: row.part, path: row.path, category: row.part.slice(0, row.part.lastIndexOf("/")) }));
            for (const carrier of data.carriers) inputs.push({ role: carrier.path, path: manager.GetPartModelData(root + carrier.path, ""), category: carrier.category });
            assert.equal(await manager.LoadModelData([...inputs.map(row => row.path), data.generic.sexes.find(row => row.name === sex).eyeWetReference]), true);
            const modelInputs = inputs.map(row => ({ ...row, areas: manager.GetModelAreaData(row.path, manager.GetModelData(row.path), row.category) }));
            const rules = factory.ApplyRules(definition);
            const build = buildSummary(factory, definition, { data: factory.ReadBuildData(definition, rules, []), options: data.options, archetypeResPath: root + "archetypes/aashape" });
            expected.set(sex, { build, modelInputs, eyeWetReference: data.generic.sexes.find(row => row.name === sex).eyeWetReference, carriers: data.carriers, rules,
                models: data.carriers.map(row => [row.path, manager.GetPartModelData(data.generic.sexes.find(row => row.name === sex).root + row.path, "")]) });
        }
        finally { manager._UnregisterBuilders(); }
    }
    dispose();
    dispose = await content(paths, path => resources.Read(path));
    const source = new classes.CjsAvatarNextDataMgr(), prepared = new Map();
    let document;
    try
    {
        await source.LoadSources(true);
        for (const sex of ["female", "male"])
        {
            const actual = await CjsAvatarNextBuildData.fetchNakedRules(source, naked(sex));
            assert.deepEqual(actual.data.carriers, expected.get(sex).carriers, sex + " carrier inputs");
            assert.deepEqual(actual.rules, expected.get(sex).rules, sex + " pre-model rules");
            const models = [];
            for (const row of actual.data.carriers) models.push([row.path, (await actual.owner.parts.Fetch(row.path)).model]);
            assert.deepEqual(models, expected.get(sex).models, sex + " carrier models");
            const modelInputs = await CjsAvatarNextBuildData.fetchModelInputs(source, actual);
            assert.deepEqual(modelInputs, expected.get(sex).modelInputs, sex + " model/effect inputs");
            const lashNames = actual.owner.eyelashes.ListNames();
            assert.equal(lashNames.length, 1, "this comparison names its one available lash item explicitly");
            const buildData = await CjsAvatarNextBuildData.fetchNaked(source, naked(sex), lashNames[0]);
            const build = buildSummary(new CjsAvatarFactory(), naked(sex), buildData);
            assert.deepEqual(build, expected.get(sex).build, sex + " realized doll");
            prepared.set(sex, { foundation: actual.foundation, carriers: actual.data.carriers, rules: actual.rules, modelInputs, build, eyelashName: lashNames[0], eyeWetReference: actual.owner.foundation.eyeWetReference });
        }
        const values = blue.classes.graph.GetValues(source.GetLibrary(), { skipGUIDs: true });
        for (const owner of [values.female, values.male, values])
            for (const list of Object.values(owner))
                if (list !== null && Array.isArray(list.listing)) list.listing = list.listing.filter(row => row.item !== null);
        document = CjsYamlFormat.write(values);
    }
    finally { source.Clear(); dispose(); }

    const prebuiltPath = "res:/naked-body-comparison.cjsavatar", requests = [];
    dispose = await content([prebuiltPath], async path =>
    {
        requests.push(path);
        if (path === prebuiltPath) return new TextEncoder().encode(document);
        assert.ok(!/\.(type|yaml|color|base|proj)$/u.test(path), "No authoring-source fallback: " + path);
        return resources.Read(path);
    });
    const prebuilt = new classes.CjsAvatarNextDataMgr();
    try
    {
        assert.equal(await prebuilt.LoadData(prebuiltPath), true);
        for (const sex of ["female", "male"])
        {
            const actual = await CjsAvatarNextBuildData.fetchNakedRules(prebuilt, naked(sex));
            const modelInputs = await CjsAvatarNextBuildData.fetchModelInputs(prebuilt, actual);
            const saved = prepared.get(sex);
            const buildData = await CjsAvatarNextBuildData.fetchNaked(prebuilt, naked(sex), saved.eyelashName);
            const build = buildSummary(new CjsAvatarFactory(), naked(sex), buildData);
            assert.deepEqual({ foundation: actual.foundation, carriers: actual.data.carriers, rules: actual.rules, modelInputs, build },
                { foundation: saved.foundation, carriers: saved.carriers, rules: saved.rules, modelInputs: saved.modelInputs, build: saved.build });
        }
        assert.equal(requests.filter(path => path === prebuiltPath).length, 1);
        const sourceRead = t.mock.method(prebuilt, "LoadSourceData", () => assert.fail("missing saved support must not request source data"));
        const owner = prebuilt.GetLibrary().female;
        owner.parts.Remove(owner.foundation.body);
        await assert.rejects(CjsAvatarNextBuildData.fetchNakedRules(prebuilt, naked("female")), "missing supporting content must fail");
        sourceRead.mock.restore();
    }
    finally { prebuilt.Clear(); dispose(); }
    if (process.env.CJS_NAKED_REPORT)
    {
        fs.writeFileSync(process.env.CJS_NAKED_REPORT, JSON.stringify({ build: resources.build, stage: "rules and model/effect inputs", authoringSourceFetchingForbidden: true,
            requests, rows: Array.from(prepared, ([sex, data]) => ({sex, ...data})), modelRealizationCompared: true, framesCompared: false }, null, 2));
        fs.writeFileSync(process.env.CJS_NAKED_REPORT.replace(/\.json$/u, ".cjsavatar"), document);
    }
});
