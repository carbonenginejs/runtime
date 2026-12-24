import assert from "node:assert/strict";
import test from "node:test";
import {classes, runtime} from "./support.mjs";
import {configureResourceManager} from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import {clientResources} from "../../support/clientResources.js";
const {BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue} = await runtime("blue/index.js");
await runtime("trinity/index.js");
await runtime("character/index.js");
const {CjsAvatarDataMgr} = await runtime("character/avatar/data/CjsAvatarDataMgr.js");
const {CjsAvatarFactory} = await runtime("character/avatar/CjsAvatarFactory.js");
const {CjsAvatarDefinition} = await runtime("character/avatar/CjsAvatarDefinition.js");
const {CjsAvatarPart} = await runtime("character/avatar/CjsAvatarPart.js");
const {CjsAvatarNextBuildData} = await runtime("character/avatar/library-next/CjsAvatarNextBuildData.js");
const {CjsYamlFormat} = await runtime("resource/formats/yaml/CjsYamlFormat.js");
const resources = await clientResources();
const selected = {archetype:"aashape",topOuter:"shirtmilf01_lightgrey",outer:"spacesuit_01_top_f_white"};

function outfit(state)
{
    const definition = new CjsAvatarDefinition(); definition.sex = "female";
    for (const [name, option] of Object.entries(selected))
    {
        if (name === "outer" && state === 0) continue;
        const part = new CjsAvatarPart(); part.option = name === "archetype" ? "archetypes/" + option : option;
        part.enabled = name !== "topOuter" || state !== 2;
        definition.SetPart(name, part);
    }
    return definition;
}

async function content(paths, read)
{
    const cache = new RemoteFileCache();
    cache.AddFileIndex(paths.map((path, i) => `${path},wearable/${i},checksum,1`).join("\n"));
    const indexed = new BluePaths(); indexed.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({autoPurgePolicy:false, source:{Read:read}});
    await configureResourceManager(resMan);
    const previous = {paths:blue.paths, resMan:blue.resMan};
    Object.assign(blue, {paths:indexed, resMan});
    return () => {resMan.Clear(); Object.assign(blue, previous);};
}

test("shirt, suppressing outer and disabled shirt retain old rules through source-free saved content", {skip:resources.skip??false,timeout:180000}, async () =>
{
    assert.equal(typeof CjsAvatarNextBuildData.fetchPartSources, "function", "typed garment layer preparation exists");
    const paths = [".type",".yaml",".color",".base",".proj",".png",".red",".black",".dds",".gr2"].flatMap(ext => resources.Paths(ext));
    let dispose = await content(paths, path => resources.Read(path));
    const manager = new CjsAvatarDataMgr(); manager.SetData(CjsAvatarDataMgr.shippedData());
    const factory = new CjsAvatarFactory(); factory.SetDataMgr(manager);
    const expected = [], expectedSources = [];
    let expectedEdit;
    const editedColor = Float32Array.from([0.2,0.4,0.7,1]);
    try {
        for (let state=0;state<3;state++)
        {
            const definition = outfit(state);
            assert.equal(await factory.LoadRecords(definition), true);
            const rules = factory.ApplyRules(definition);
            expected.push(rules);
            const inputs = factory.ReadRulesData(definition);
            expectedSources.push(new Map(rules.parts.filter(name => name !== "archetype").map(name => {
                const read = factory._ReadPartSource(definition, name, inputs.generic, inputs.options, null);
                return [name, {maps:read.source.maps, layers:read.layers}];
            })));
        }
        const edited = outfit(0), inputs = factory.ReadRulesData(edited);
        const read = factory._ReadPartSource(edited,"topOuter",inputs.generic,inputs.options,null);
        const part = edited.GetPart("topOuter"); part.customColors=true;
        for(let i=0;i<3;i++)
        {
            part["color"+(i+1)] = Float32Array.from(read.source.palettes.colors[i]);
            part["specularColor"+(i+1)] = Float32Array.from(read.source.palettes.specularColors[i]);
        }
        part.color1=editedColor;
        expectedEdit=factory._ReadPartSource(edited,"topOuter",inputs.generic,inputs.options,null).layers;
    } finally {manager._UnregisterBuilders();dispose();}
    dispose = await content(paths, path => resources.Read(path));
    const next = new classes.CjsAvatarNextDataMgr(); let document;
    try {
        await next.LoadSources(true);
        for (let state=0;state<3;state++)
        {
            const actual = await CjsAvatarNextBuildData.fetchRules(next, outfit(state));
            assert.deepEqual(actual.failures, []);
            assert.deepEqual(actual.rules, expected[state], "source state " + state);
            const reads = await CjsAvatarNextBuildData.fetchPartSources(next, outfit(state), actual);
            for (const [name, read] of reads)
            {
                assert.deepEqual(read.source.maps, expectedSources[state].get(name).maps, "source maps " + state + "/" + name);
                assert.deepEqual(read.layers, expectedSources[state].get(name).layers, "source layers " + state + "/" + name);
            }
        }
        assert.ok(expected[0].parts.includes("topOuter"));
        assert.ok(expected[1].suppressed.includes("topOuter"));
        assert.notDeepEqual(expected[1].fitting, expected[2].fitting, "enabled suppressed shirt still contributes authored fitting");
        const library = next.GetLibrary(), saved = new classes.CjsAvatarNextLibrary();
        const edit = await library.female.topOuter.Fetch(selected.topOuter);
        edit.color.color1=editedColor;
        library.female.topOuter.Set(selected.topOuter,edit);
        const editedRules=await CjsAvatarNextBuildData.fetchRules(next,outfit(0));
        const editedReads=await CjsAvatarNextBuildData.fetchPartSources(next,outfit(0),editedRules);
        assert.deepEqual(editedReads.get("topOuter").layers,expectedEdit,"typed colour edit matches old custom colours");
        // This fixture explicitly includes only these three selected options and their acquired supporting records.
        for (const [name, option] of Object.entries(selected))
            for (const row of library.female[name].listing) if (row.name === option) saved.female[name].listing.Append(row);
        for (const row of library.female.parts.listing) saved.female.parts.listing.Append(row);
        const values = classes.CjsAvatarNextLibraryBuilder.getValues(saved);
        document = CjsYamlFormat.write(values);
    } finally {next.Clear();dispose();}
    const savedPath = "res:/wearable-rules.cjsavatar", calls = [];
    dispose = await content([savedPath], async path => {calls.push(path);assert.equal(path,savedPath);return new TextEncoder().encode(document);});
    const prebuilt = new classes.CjsAvatarNextDataMgr();
    try {
        assert.equal(await prebuilt.LoadData(savedPath), true);
        for(let state=0;state<3;state++)
        {
            const actual = await CjsAvatarNextBuildData.fetchRules(prebuilt, outfit(state));
            assert.deepEqual(actual.failures, []);
            assert.deepEqual(actual.rules, expected[state], "prebuilt state " + state);
            const reads = await CjsAvatarNextBuildData.fetchPartSources(prebuilt, outfit(state), actual);
            for (const [name, read] of reads) assert.deepEqual(read.layers, state===0?expectedEdit:expectedSources[state].get(name).layers, "saved layers " + state + "/" + name);
        }
        assert.deepEqual((await prebuilt.GetLibrary().female.topOuter.Fetch(selected.topOuter)).color.color1,editedColor,"saved typed edit");
        assert.deepEqual(calls,[savedPath]);
    } finally {prebuilt.Clear();dispose();}
});
